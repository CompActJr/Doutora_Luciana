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

async function resumeTime(database: Database, at: Date) {
  const config = await database.handoffSettings.findUnique({ where: { id: "clinic" } });
  return new Date(at.getTime() + (config?.hours ?? 24) * 3_600_000);
}

// Lembrete a cada 12h no máximo. Repetir aviso sem confirmação só após 5 minutos.
const REMIND_MS = 12 * 60 * 60_000, RETRY_MS = 5 * 60_000;

async function claimAlert(database: Database, key: string, panelUrl: string, again: boolean): Promise<WhatsappAlert | undefined> {
  const target = await database.handoffAlert.findUnique({ where: { id: "clinic" } });
  if (!target) return undefined;
  const now = Date.now();
  const claimed = await database.whatsappHandoff.updateMany({ where: { phoneKey: key, resumeAt: { gt: new Date(now) }, OR: [
    { alertRequestedAt: null },
    { alertRequestedAt: { lt: new Date(now - REMIND_MS) } },
    { alertSentAt: null, alertRequestedAt: { lt: new Date(now - RETRY_MS) } },
  ] }, data: { alertRequestedAt: new Date(now), alertSentAt: null } });
  if (!claimed.count) return undefined;
  const item = await database.whatsappHandoff.findUnique({ where: { phoneKey: key } });
  if (!item) return undefined;
  // Só nome e final do número: o motivo pode revelar saúde e fica apenas no painel.
  const who = `${item.name ?? "Um paciente"} (final ${item.phone.slice(-4)})`;
  return { id: item.id, number: target.phone, text: `Painel da Dra. Luciana\n\n${who} ${again ? "escreveu de novo e continua" : "está"} esperando você no WhatsApp da clínica. A assistente parou de responder essa conversa.\n\nA retomada é automática após inatividade. Para antecipar, toque em "Devolver para a assistente" na aba Conversas do painel${panelUrl.startsWith("https://") ? `: ${panelUrl}/conversas` : "."}` };
}

/** A conversa está com a doutora? Registra que o paciente escreveu e, se for hora, devolve um lembrete. */
export async function touchPaused(database: Database, from: string, panelUrl: string, at = new Date()): Promise<{ alert?: WhatsappAlert } | null> {
  const key = phoneKey(from);
  if (!await renewPause(database, from, at)) return null;
  const alert = await claimAlert(database, key, panelUrl, true);
  return alert ? { alert } : {};
}

// A fila pode entregar um evento antigo depois de um novo. Nunca recue o relógio.
export async function renewPause(database: Database, from: string, at: Date) {
  const key = phoneKey(from);
  const { count } = await database.whatsappHandoff.updateMany({
    where: { phoneKey: key, resumeAt: { gt: at }, createdAt: { lte: at },
      OR: [{ lastMessageAt: null }, { lastMessageAt: { lte: at } }] },
    data: { lastMessageAt: at, resumeAt: await resumeTime(database, at) },
  });
  return count > 0 || isPaused(database, from);
}

export const isPaused = async (database: Database, from: string) => Boolean(await database.whatsappHandoff.findUnique({ where: { phoneKey: phoneKey(from), resumeAt: { gt: new Date() } }, select: { id: true } }));

/** Passa a conversa para a doutora. null: outra mensagem simultânea já passou. */
export async function openHandoff(database: Database, input: { from: string; name?: string; reason: string }, panelUrl: string): Promise<{ alert?: WhatsappAlert } | null> {
  const key = phoneKey(input.from);
  const now = new Date();
  const data = { id: randomUUID(), phoneKey: key, phone: input.from, name: input.name || null,
    reason: input.reason.slice(0, 300), createdAt: now, resumeAt: await resumeTime(database, now) };
  // Um novo id impede que um botão ou aviso antigo afete o novo atendimento.
  const renewed = await database.whatsappHandoff.updateMany({
    where: { phoneKey: key, resumeAt: { lte: now } },
    data: { ...data, lastMessageAt: null, alertRequestedAt: null, alertSentAt: null },
  });
  if (!renewed.count && !(await database.whatsappHandoff.createMany({ skipDuplicates: true, data: [data] })).count) return null;
  const alert = await claimAlert(database, key, panelUrl, false);
  return alert ? { alert } : {};
}
