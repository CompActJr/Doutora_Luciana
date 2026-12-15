import type { SimulationMessage } from "@dra/contracts";

/** No teste a conversa continua; no WhatsApp a assistente pararia neste ponto. */
export function HandoffNote({ message }: { message: SimulationMessage }) {
  if (!message.handoff) return null;
  return <p data-testid="handoff-note" className="wa-notice-pill mx-auto mt-2">
    <strong>Aqui ela passa a conversa para você.</strong> No WhatsApp, você é avisada e ela para de responder este paciente. Motivo: {message.handoff.reason}
  </p>;
}
