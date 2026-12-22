import { randomUUID } from "node:crypto";
import type { WhatsappAlert } from "@dra/contracts";
import type { createDatabase } from "../../plugins/database.js";

type Database = Pick<ReturnType<typeof createDatabase>,"whatsappHandoff"|"handoffAlert"|"handoffSettings">;

// Variações do 9º dígito brasileiro: 55 + DDD + 9XXXXXXXX equivale a 55 + DDD + XXXXXXXX.
export const phoneKey = (digits: string) => /^55\d{2}9\d{8}$/.test(digits) ? digits.slice(0, 4) + digits.slice(5) : digits;

/** Aceita "(11) 98765-4321" ou número completo com DDI; devolve só dígitos ou null. */
export function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (value.trim().startsWith("+")) return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
  if (/^[1-9]\d{9,10}$/.test(digits)) return `55${digits}`;
  return /^55[1-9]\d{9,10}$/.test(digits) ? digits : null;
}

/** Desligada em Integrações: o encaminhamento só avisa a doutora e a assistente segue respondendo. */
export async function pauseEnabled(database: Pick<Database, "handoffSettings">) {
  return (await database.handoffSettings.findUnique({ where: { id: "clinic" }, select: { pauseEnabled: true } }))?.pauseEnabled ?? true;
}

async function resumeTime(database: Database, at: Date) {
  const config = await database.handoffSettings.findUnique({ where: { id: "clinic" } });
  return new Date(at.getTime() + (config?.minutes ?? 1440) * 60_000);
}

// O nome de exibição vem de terceiros. Aceitar somente nomes simples no aviso.
export function profileName(raw?:string | null) {
  const value=raw?.normalize("NFKC").trim().replace(/\s+/g," ");
  if (!value || value.length>60 || !/^[\p{L}\p{M}]+(?:[ ’'-][\p{L}\p{M}]+){0,5}$/u.test(value)
      || /\b(?:aviso|clique|https?|www|pix|senha|cpf|urgente|acesse|link|pague|suporte|codigo|código)\b/i.test(value)) return null;
  return value;
}

export const manual = "Intervenção manual pelo celular";
/** Aviso só para a doutora: o paciente não é informado e a assistente continua respondendo. Sem motivo clínico. */
export const urgentNotice = "Mensagem urgente de um paciente";
export const alreadyForwarded = "Já encaminhei seu pedido para a Dra. Luciana. Ela vai responder assim que puder.";

// Só categorias administrativas. Nunca copiar texto livre, sintomas ou procedimento.
function subject(reason: string) {
  if (/urgente|emergência|inchad|inchaço/i.test(reason)) return "Pedido de atendimento prioritário";
  if (/cancel|remarc|reagend/i.test(reason)) return "Alteração de consulta";
  if (/agend|marcar|horário/i.test(reason)) return "Agendamento";
  if (/valor|pagamento|preço/i.test(reason)) return "Valores e pagamento";
  if (/falha|limite/i.test(reason)) return "Falha no atendimento automático";
  return "Pedido de atendimento pela doutora";
}

export async function pauseForDoctor(database: Database, from: string, at: Date) {
  const key = phoneKey(from);
  const data = { reason: manual, lastMessageAt: at, resumeAt: new Date(at.getTime()+600000) };
  await database.whatsappHandoff.upsert({where:{phoneKey:key},create:{phoneKey:key,phone:from,...data},update:{}});
  await database.whatsappHandoff.updateMany({where:{phoneKey:key,OR:[{lastMessageAt:null},{lastMessageAt:{lte:at}}]},data});
}

async function claimAlert(database: Database, key: string, body: (who: string) => string, topic: string): Promise<WhatsappAlert | undefined> {
  const target = await database.handoffAlert.findUnique({ where: { id: "clinic" } });
  if (!target) return undefined;
  const now = Date.now();
  const claimed = await database.whatsappHandoff.updateMany({ where: { phoneKey: key, resumeAt: { gt: new Date(now) }, alertRequestedAt: null }, data: { alertRequestedAt: new Date(now), alertSentAt: null } });
  if (!claimed.count) return undefined;
  const item = await database.whatsappHandoff.findUnique({ where: { phoneKey: key } });
  if (!item) return undefined;
  // O assunto é sempre escolhido da lista fixa.
  const who = `${profileName(item.name) ?? "Um paciente"} (final ${item.phone.slice(-4)})`;
  return { id: item.id, number: target.phone, text: `Painel da Dra. Luciana\n\n${body(who)}\nAssunto: ${topic}.` };
}
const forwardedText = (paused: boolean) => (who: string) => paused
    ? `${who} está esperando você no WhatsApp da clínica. A assistente parou de responder essa conversa.\n\nA retomada é automática após inatividade. Confira a conversa no WhatsApp da clínica.`
    : `${who} foi encaminhado para você no WhatsApp da clínica. A pausa está desligada: a assistente continua respondendo essa conversa.\n\nConfira a conversa no WhatsApp da clínica.`;

/**
 * Avisa a doutora sem pausar nem contar ao paciente. O registro usa chave própria:
 * não se mistura com um encaminhamento comum, e o aviso sai uma vez por 24 horas.
 */
export async function alertDoctor(database: Database, input: { from: string; name?: string }): Promise<WhatsappAlert | undefined> {
  const key = "c" + phoneKey(input.from).slice(-14), now = new Date();
  const data = { id: randomUUID(), phoneKey: key, phone: input.from, name: profileName(input.name), reason: urgentNotice,
    createdAt: now, resumeAt: new Date(now.getTime() + 86400000), lastMessageAt: null, alertRequestedAt: null, alertSentAt: null };
  const renewed = await database.whatsappHandoff.updateMany({ where: { phoneKey: key, resumeAt: { lte: now } }, data });
  if (!renewed.count) await database.whatsappHandoff.createMany({ skipDuplicates: true, data: [data] });
  return claimAlert(database, key, (who) => `${who} enviou uma mensagem que precisa da sua atenção o quanto antes no WhatsApp da clínica. A assistente continua respondendo e não disse ao paciente que você foi avisada.\n\nConfira a conversa no WhatsApp da clínica.`, "Atenção urgente");
}

/** Uma pausa ativa não gera lembretes nem repete o aviso. */
export async function touchPaused(database: Database, from: string, _panelUrl: string, at = new Date()): Promise<{ alert?: WhatsappAlert } | null> {
  if (await manualPause(database,from)) return {};
  return await renewPause(database, from, at) ? {} : null;
}

// A fila pode entregar um evento antigo depois de um novo. Nunca recue o relógio.
export async function renewPause(database: Database, from: string, at: Date) {
  if (!await pauseEnabled(database)) return false;
  const key = phoneKey(from);
  const { count } = await database.whatsappHandoff.updateMany({
    where: { phoneKey: key, reason: {not:manual}, resumeAt: { gt: at }, createdAt: { lte: at },
      OR: [{ lastMessageAt: null }, { lastMessageAt: { lte: at } }] },
    data: { lastMessageAt: at, resumeAt: await resumeTime(database, at) },
  });
  return count > 0 || isPaused(database, from);
}

async function manualPause(database: Database, from: string) {
  return !!await database.whatsappHandoff.findUnique({ where: { phoneKey: phoneKey(from), reason:manual, resumeAt: { gt:new Date() } }, select:{id:true} });
}
export async function isPaused(database: Database, from: string) {
  const row = await database.whatsappHandoff.findUnique({ where:{phoneKey:phoneKey(from),resumeAt:{gt:new Date()}},select:{reason:true} });
  return !!row && (row.reason===manual || await pauseEnabled(database));
}

export const pauseMatches = async (database: Database, from: string, handoff: boolean) =>
  !await manualPause(database,from) && (!await pauseEnabled(database) || handoff === await isPaused(database, from));

/** Passa a conversa para a doutora. null: outra mensagem simultânea já passou. */
export async function openHandoff(database: Database, input: { from: string; name?: string; reason: string; text?: string }, _panelUrl: string): Promise<{ alert?: WhatsappAlert; repeated?: boolean } | null> {
  const key = phoneKey(input.from);
  const now = new Date();
  const paused = await pauseEnabled(database);
  const data = { id: randomUUID(), phoneKey: key, phone: input.from, name: profileName(input.name),
    reason: input.reason.slice(0, 300), createdAt: now, resumeAt: paused ? await resumeTime(database, now) : new Date(now.getTime()+86400000) };
  // Um novo id impede que um botão ou aviso antigo afete o novo atendimento.
  const renewed = await database.whatsappHandoff.updateMany({
    where: { phoneKey: key, resumeAt: { lte: now } },
    data: { ...data, lastMessageAt: null, alertRequestedAt: null, alertSentAt: null },
  });
  if (!renewed.count && !(await database.whatsappHandoff.createMany({ skipDuplicates: true, data: [data] })).count) {
    if (paused || await manualPause(database,input.from)) return null;
    return { repeated:true };
  }
  const alert = await claimAlert(database, key, forwardedText(paused), subject((input.text ?? "")+" "+input.reason));
  return alert ? { alert } : {};
}
