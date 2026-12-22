import type { ContentSnapshot, SimulationMessage } from "@dra/contracts";
import type { AiProvider } from "../ai/provider.js";
import { respond } from "../ai/engine.js";
import { agendaTurn, type PreviousProposal, type RecordedChange } from "./agenda-tools.js";
import type { createScheduling, PendingBooking } from "./scheduling.js";

export type ConversationReply = { answer: SimulationMessage; pending?: PendingBooking };

type ConversationInput = {
  provider: AiProvider; snapshot: ContentSnapshot; messages: SimulationMessage[]; policy?: unknown;
  /** Ausente quando o agendamento automático está desligado. */
  agenda?: { scheduling: ReturnType<typeof createScheduling>; owner: string; operationId: string; timeZone?: string; previous?: PreviousProposal; recorded?: RecordedChange };
  forwarded?: boolean; onError?: (error: unknown) => void;
};
/**
 * Uma resposta da assistente, igual no WhatsApp e no simulador. A IA conduz a
 * conversa com as ferramentas da agenda; nenhuma chamada daqui grava na agenda.
 */
export async function converse(input: ConversationInput): Promise<ConversationReply> {
  const { provider, snapshot, messages, policy, agenda, forwarded, onError } = input;
  const session = agenda && agendaTurn({ ...agenda, timeZone: agenda.timeZone ?? "America/Sao_Paulo", messages, forwarded, onError });
  const answer = await respond(snapshot, messages, "openai", provider, policy, session?.access);
  if (!session) return { answer };
  // O prazo definido pela doutora vale independentemente do que a IA escreveu.
  if (session.turn.expired) return { answer: { role: "assistant", content: session.turn.expired.message, sources: [], handoff: { reason: "Prazo para cancelar ou remarcar encerrado" } } };
  const proposal = session.turn.proposal;
  if (!proposal || answer.handoff) return { answer };
  return { answer: { ...answer, content: [answer.content, proposal.text].filter(Boolean).join("\n\n") }, pending: proposal.pending };
}

/**
 * Depois de gravar o que o paciente aceitou, a assistente segue na mesma resposta
 * com o que ele também pediu ou com o que ficou anotado. A gravação já aconteceu:
 * nenhuma falha daqui pode esconder o resultado dela.
 */
export async function continueAfter(input: ConversationInput & { agenda: NonNullable<ConversationInput["agenda"]> }, done: { pending: PendingBooking; text: string; more?: boolean }): Promise<ConversationReply> {
  const result = (content: string, reply?: ConversationReply): ConversationReply => ({ answer: { role: "assistant", sources: [], ...reply?.answer, content: [done.text, content].filter(Boolean).join("\n\n") }, ...(reply?.pending ? { pending: reply.pending } : {}) });
  if (!done.more && !done.pending.followUp) return result("");
  try {
    const reply = await converse({ ...input, agenda: { ...input.agenda, previous: undefined, recorded: { pending: done.pending } } });
    return result(reply.answer.content, reply);
  } catch (error) {
    input.onError?.(error);
    return result("Sobre o restante do que você pediu, como prefere seguir?");
  }
}
