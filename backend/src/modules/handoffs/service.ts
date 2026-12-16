import type { WhatsappAlert } from "@dra/contracts";
import type { createDatabase } from "../../plugins/database.js";

type Database = Pick<ReturnType<typeof createDatabase>,"whatsappHandoff"|"handoffAlert">;

// Variações do 9º dígito brasileiro: 55 + DDD + 9XXXXXXXX equivale a 55 + DDD + XXXXXXXX.
export const phoneKey = (digits: string) => /^55\d{2}9\d{8}$/.test(digits) ? digits.slice(0, 4) + digits.slice(5) : digits;

/** Aceita "(11) 98765-4321" ou número completo com DDI; devolve só dígitos ou null. */
export function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (value.trim().startsWith("+")) return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
  if (/^[1-9]\d{9,10}$/.test(digits)) return `55${digits}`;
  return /^55[1-9]\d{9,10}$/.test(digits) ? digits : null;
}

// Se o paciente insistir e a doutora ainda não tiver devolvido, lembrar no máximo a
// cada 12 horas. Aviso sem confirmação de envio pode ser tentado de novo após 5 minutos.
const REMIND_MS = 12 * 60 * 60_000, RETRY_MS = 5 * 60_000;

async function claimAlert(database: Database, key: string, panelUrl: string, again: boolean): Promise<WhatsappAlert | undefined> {
  const target = await database.handoffAlert.findUnique({ where: { id: "clinic" } });
  if (!target) return undefined;
  const now = Date.now();
  const claimed = await database.whatsappHandoff.updateMany({ where: { phoneKey: key, OR: [
    { alertRequestedAt: null },
    { alertRequestedAt: { lt: new Date(now - REMIND_MS) } },
    { alertSentAt: null, alertRequestedAt: { lt: new Date(now - RETRY_MS) } },
  ] }, data: { alertRequestedAt: new Date(now), alertSentAt: null } });
  if (!claimed.count) return undefined;
  const item = await database.whatsappHandoff.findUnique({ where: { phoneKey: key } });
  if (!item) return undefined;
  // Só nome e final do número: o motivo pode revelar saúde e fica apenas no painel.
  const who = `${item.name ?? "Um paciente"} (final ${item.phone.slice(-4)})`;
  return { id: item.id, number: target.phone, text: `Painel da Dra. Luciana\n\n${who} ${again ? "escreveu de novo e continua" : "está"} esperando você no WhatsApp da clínica. A assistente parou de responder essa conversa.\n\nQuando terminar, toque em "Devolver para a assistente" na aba Conversas do painel${panelUrl.startsWith("https://") ? `: ${panelUrl}/conversas` : "."}` };
}

/** A conversa está com a doutora? Registra que o paciente escreveu e, se for hora, devolve um lembrete. */
export async function touchPaused(database: Database, from: string, panelUrl: string): Promise<{ alert?: WhatsappAlert } | null> {
  const key = phoneKey(from);
  const { count } = await database.whatsappHandoff.updateMany({ where: { phoneKey: key }, data: { lastMessageAt: new Date() } });
  if (!count) return null;
  const alert = await claimAlert(database, key, panelUrl, true);
  return alert ? { alert } : {};
}

export const isPaused = async (database: Database, from: string) => Boolean(await database.whatsappHandoff.findUnique({ where: { phoneKey: phoneKey(from) }, select: { id: true } }));

/** Passa a conversa para a doutora. null: outra mensagem simultânea já passou. */
export async function openHandoff(database: Database, input: { from: string; name?: string; reason: string }, panelUrl: string): Promise<{ alert?: WhatsappAlert } | null> {
  const key = phoneKey(input.from);
  const { count } = await database.whatsappHandoff.createMany({ skipDuplicates: true, data: [{ phoneKey: key, phone: input.from, name: input.name || null, reason: input.reason.slice(0, 300) }] });
  if (!count) return null;
  const alert = await claimAlert(database, key, panelUrl, false);
  return alert ? { alert } : {};
}
