import type { ContentSnapshot, SimulationMessage } from "@dra/contracts";
import type { Prisma } from "../../generated/prisma/client.js";
import type { createDatabase } from "../../plugins/database.js";
import type { AiProvider } from "../ai/provider.js";
import { alreadyForwarded } from "../handoffs/service.js";
import { urgentReason } from "../ai/engine.js";
import { proposalReply, clarifyText } from "../automation/proposal-reply.js";
import { continueAfter, converse, type ConversationReply } from "../automation/conversation.js";
import { calendarGreeting, digest, NoticeExpired, patientKey, pendingSchema, type createScheduling } from "../automation/scheduling.js";
import { AccessError } from "../users/service.js";

export const proposalKey = (id: string) => "simulation:" + digest(id);

export async function calendarTurn(database: ReturnType<typeof createDatabase>, scheduling: ReturnType<typeof createScheduling>,
  provider: AiProvider, snapshot: ContentSnapshot, messages: SimulationMessage[], id: string, userId: string,
  beforeWrite: (tx: Prisma.TransactionClient) => Promise<void>): Promise<ConversationReply> {
  const last = messages.at(-1)!;
  const text = last.content;
  const greeting = calendarGreeting(snapshot.assistant?.introduction, messages);
  const reply = (content: string): ConversationReply => ({ answer: { role: "assistant", content: greeting + content, sources: [] } });
  const settings = await database.automationSettings.findUnique({ where: { id: "clinic" } });
  const session = await database.automationSession.findUnique({ where: { key: proposalKey(id) } });
  const pending = session?.pending ? pendingSchema.parse(session.pending) : null;
  // Cada conversa representa um paciente distinto, inclusive para leitura.
  const owner = settings ? patientKey(settings.identitySecret, "simulation:chat:" + userId + ":" + id) : "";
  if (!settings?.schedulingEnabled && pending) return reply("Não consegui alterar a consulta agora. Seu horário continua como estava.");
  const connection = await database.calendarConnection.findUnique({ where: { id: "clinic" }, select: { calendarName: true, timeZone: true } });
  const accepted = pending && !urgentReason(text) ? await proposalReply(provider, pending, text, connection?.timeZone || undefined) : undefined;
  const intent = accepted?.intent;
  const agenda = { scheduling, owner, operationId: digest(id + ":" + last.requestId), timeZone: connection?.timeZone || undefined };
  const input = { provider, snapshot, messages, policy: settings?.policy, forwarded: messages.some((m) => m.handoff && !m.handoff.silent) };
  const finish = (result: ConversationReply): ConversationReply => {
    if (result.pending) result.answer.calendarConfirmation = { name: connection?.calendarName?.trim() || "Agenda selecionada", timeZone: connection?.timeZone || "America/Sao_Paulo" };
    return result;
  };
  if (intent === "unavailable" && pending) return { pending,
    answer: { role: "assistant", content: clarifyText(pending.action), sources: [], calendarConfirmation: messages.at(-2)?.calendarConfirmation } };
  if (intent === "accept" && pending) try {
    const recorded = await scheduling.commit(pending, owner, beforeWrite);
    const next = await continueAfter({ ...input, agenda }, { pending, text: recorded, more: accepted?.more });
    return next.answer.handoff && !next.answer.handoff.silent && input.forwarded ? reply(recorded) : finish(next);
  } catch (error) {
    if (error instanceof NoticeExpired) return { answer: { role: "assistant", content: error.message, sources: [], handoff: { reason: "Prazo para cancelar ou remarcar encerrado" } } };
    if (error instanceof AccessError && error.statusCode === 409) return reply(/painel|Integrações|agendamento automático/i.test(error.message) ? "Não consegui alterar a consulta agora. Quer que eu deixe seu pedido para a Dra. Luciana?" : error.message);
    throw error;
  }
  const result = await converse({ ...input,
    agenda: settings?.schedulingEnabled ? { ...agenda, previous: pending && intent && intent !== "accept" && intent !== "unavailable" ? { pending, answer: intent } : undefined } : undefined });
  return result.answer.handoff && !result.answer.handoff.silent && input.forwarded ? reply(alreadyForwarded) : finish(result);
}
