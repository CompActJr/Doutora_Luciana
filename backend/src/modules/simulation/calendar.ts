import type { ContentSnapshot, SimulationMessage } from "@dra/contracts";
import type { Prisma } from "../../generated/prisma/client.js";
import type { createDatabase } from "../../plugins/database.js";
import type { AiProvider } from "../ai/provider.js";
import { bookingUrl } from "../ai/booking-links.js";
import { alreadyForwarded } from "../handoffs/service.js";
import { guardMessage, asksHandoffStatus, handoffReason, respond } from "../ai/engine.js";
import { proposalReply, clarifyText, declineText, expiredText } from "../automation/proposal-reply.js";
import { classifyCalendar } from "../automation/classifier.js";
import { consultationQuestion, alternateBooking, repeatedConfirmation, calendarGreeting, digest, informationOnly, NoticeExpired, patientKey, pendingSchema,
  type createScheduling, type PendingBooking } from "../automation/scheduling.js";
import { AccessError } from "../users/service.js";

type Turn = { answer: SimulationMessage; pending?: PendingBooking };
export const proposalKey = (id: string) => "simulation:" + digest(id);

export async function calendarTurn(database: ReturnType<typeof createDatabase>, scheduling: ReturnType<typeof createScheduling>,
  provider: AiProvider, snapshot: ContentSnapshot, messages: SimulationMessage[], id: string, userId: string,
  beforeWrite: (tx: Prisma.TransactionClient) => Promise<void>): Promise<Turn> {
  const last = messages.at(-1)!;
  const text = last.content;
  const greeting = calendarGreeting(snapshot.assistant?.introduction, messages);
  const reply = (content: string): Turn => ({ answer: { role: "assistant", content: greeting + content, sources: [] } });
  const settings = await database.automationSettings.findUnique({ where: { id: "clinic" } });
  const chat = async (): Promise<Turn> => {
    const answer = await respond(snapshot, messages, "openai", provider, settings?.policy);
    if (answer.handoff && messages.some(m=>m.handoff)) return reply(alreadyForwarded);
    return bookingUrl.test(answer.content) ? reply("Para qual data você gostaria de consultar horários?") : { answer };
  };
  const guard=guardMessage(text);
  if (guard) return reply(guard);
  if (asksHandoffStatus(text) && messages.some(m=>m.handoff)) return reply(alreadyForwarded);
  if (handoffReason(text, snapshot.assistant?.handoffTriggers ?? [])) return chat();
  const question=consultationQuestion(text);
  if(question) return reply(question);
  const session = await database.automationSession.findUnique({ where: { key: proposalKey(id) } });
  const pending = session?.pending ? pendingSchema.parse(session.pending) : null;

  if (!settings?.schedulingEnabled) return pending ? reply("Não consegui alterar a consulta agora. Seu horário continua como estava.") : chat();
  // Cada conversa representa um paciente distinto, inclusive para leitura.
  const owner = patientKey(settings.identitySecret, "simulation:chat:" + userId + ":" + id);
  const repeated=!pending && repeatedConfirmation(text,messages.at(-2)?.content);
  if (repeated) return reply(repeated);
  const intent=pending ? await proposalReply(provider,pending,text) : "other";
  if(intent==="decline") return reply(declineText);
  if(intent==="expired") return reply(expiredText);
  if(intent==="unclear" && pending) {
    const notice=messages.at(-2)?.calendarConfirmation;
    return {answer:{role:"assistant",content:clarifyText(pending.action),sources:[],calendarConfirmation:notice},pending};
  }
  if (intent!=="accept" && informationOnly(text)) return chat();
  try {
    if (intent==="accept" && pending) return reply(await scheduling.commit(pending, owner, beforeWrite));
    const current = await scheduling.context(owner,text).catch(() => null);
    const context = current ?? { today: "", timeZone: "", appointments: [] };
    const decision = alternateBooking(text,pending,context.timeZone) ?? await classifyCalendar(provider, snapshot, messages,
      { today: context.today, timeZone: context.timeZone, appointments: context.appointments, policy: settings.policy });
    if (decision.action === "none") return chat();
    if (!current) return reply("Não consegui consultar os horários agora. Quer que eu deixe seu pedido para a Dra. Luciana?");
    decision.visibleVersions=current.visibleVersions;
    decision.verifiedIds=current.verifiedIds;
    if (!decision.privateQuery && !decision.verifiedIds && decision.eventId && !current.appointments.some(item => item.id === decision.eventId)) {
      return reply("Só posso alterar consultas vinculadas a esta conversa. A doutora pode conferir essa consulta.");
    }
    const result = await scheduling.prepare(decision, owner, digest(id + ":" + last.requestId));
    const c = await database.calendarConnection.findUnique({ where: { id: "clinic" } });
    if (!c || c.needsReconnect || c.generation !== current.calendar.generation || c.revision !== current.calendar.revision ||
        c.calendarId !== current.calendar.calendarId || (result.pending && result.pending.policyRevision !== settings.revision)) {
      return reply("A agenda ou as regras mudaram. Consulte os horários novamente.");
    }
    if (!result.pending) return reply(result.text);
    if (bookingUrl.test(result.text)) return reply("Informe apenas o nome para a consulta.");
    return { answer: { role: "assistant", content: greeting + result.text, sources: [],
      calendarConfirmation: { name: c.calendarName?.trim() || "Agenda selecionada", timeZone: c.timeZone } }, pending: result.pending };
  } catch (error) {
    if (error instanceof NoticeExpired) return {
      answer: { role: "assistant", content: snapshot.assistant!.handoffMessage, sources: [],
        handoff: { reason: "Prazo para cancelar ou remarcar encerrado" } },
    };
    if (error instanceof AccessError && error.statusCode === 409) return reply(/painel|Integrações|agendamento automático/i.test(error.message) ? "Não consegui alterar a consulta agora. Quer que eu deixe seu pedido para a Dra. Luciana?" : error.message);
    throw error;
  }
}
