"use client";

import { useRef, useState } from "react";
import type { Simulation, SimulationResponse } from "@dra/contracts";
import { apiRequest, ApiError } from "@/lib/api";

type Outgoing = { content: string; requestId: string };

export function useSimulationChat(setError: (message: string) => void, onSaved?: (conversation: Simulation) => void) {
  const [conversation, show] = useState<Simulation | null>(null);
  const [conflict, setConflict] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const queue = useRef<Outgoing[]>([]);
  const retry = useRef<Outgoing | null>(null);

  function setConversation(value: Simulation | null) {
    show(value);
    retry.current = null;
    setText("");
    setConflict(false);
  }

  async function send() {
    const content = text.trim();
    if (!conversation || conflict || !content) return;
    const outbox = queue.current;
    const message = retry.current?.content === content ? retry.current : { content, requestId: crypto.randomUUID() };
    retry.current = null;
    outbox.push(message);
    setError("");
    setText("");
    // Mostrar imediatamente. A API recebe cada mensagem com a revisão já confirmada.
    show(previous => previous && { ...previous, messages: [...previous.messages, { role: "user", ...message }] });
    if (outbox.length > 1) return;
    setSending(true);
    let saved = conversation;
    try {
      while (outbox.length) {
        const result = await apiRequest<SimulationResponse>(`/simulations/${saved.id}/messages`, {
          method: "POST", body: JSON.stringify({ ...outbox[0], revision: saved.revision }),
        });
        saved = result.simulation;
        outbox.shift();
        onSaved?.(saved);
        // Um "sim" digitado antes de ver a proposta nunca pode autorizar a gravação.
        if (outbox.length && saved.messages.at(-1)?.calendarConfirmation) {
          setError("Confira a proposta de horário antes de enviar o restante da mensagem.");
          break;
        }
        show({ ...saved, messages: [...saved.messages, ...outbox.map(item => ({ role: "user" as const, ...item }))] });
      }
    } catch (error) {
      retry.current = outbox[0];
      if (error instanceof ApiError && error.status === 409) setConflict(true);
      setError(error instanceof Error ? error.message : "Não foi possível enviar a mensagem.");
    } finally {
      if (outbox.length) {
        const unsent = outbox.splice(0).map(item => item.content);
        setText(draft => [...unsent, draft].filter(Boolean).join(" "));
      }
      show(saved);
      setSending(false);
    }
  }
  return { conversation, setConversation, text, setText, sending, conflict, send };
}
