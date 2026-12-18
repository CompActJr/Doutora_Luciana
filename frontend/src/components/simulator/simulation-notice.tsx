import type { SimulationMessage } from "@dra/contracts";

/** Orientações para a titular ficam fora do texto enviado ao modelo. */
export function SimulationNotice({ message }: { message: SimulationMessage }) {
  const calendar = message.calendarConfirmation;
  if (calendar) return <p className="mx-auto mt-2 max-w-full rounded-field bg-gold-50 px-3 py-2 text-xs break-words text-gold-700">
    <strong>Confirmar altera o Google Agenda.</strong> Agenda selecionada para esta proposta — {calendar.name} ({calendar.timeZone === "America/Sao_Paulo" ? "horário de Brasília" : calendar.timeZone}).
  </p>;
  if (!message.handoff) return null;
  return <p data-testid="handoff-note" className="wa-notice-pill mx-auto mt-2">
    <strong>Aqui ela passa a conversa para você.</strong> No WhatsApp, a pausa depende da configuração em Integrações. {message.handoff.reason}.
  </p>;
}
