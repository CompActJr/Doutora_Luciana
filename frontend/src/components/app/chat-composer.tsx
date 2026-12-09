"use client";

import { useRef } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ChatComposer({ value, onValueChange, onSend, disabled = false, busy = false }: {
  value: string; onValueChange: (value: string) => void; onSend: () => void; disabled?: boolean; busy?: boolean;
}) {
  const composing = useRef(false);
  return <form className="flex items-center gap-2 bg-ivory p-3" aria-label="Enviar mensagem de teste" aria-busy={busy}
    onSubmit={event => { event.preventDefault(); if (!disabled && !busy && value.trim() && !composing.current) onSend(); }}>
    <Input aria-label="Mensagem de teste" value={value} onChange={e => onValueChange(e.target.value)} disabled={disabled || busy} maxLength={4000}
      onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
      placeholder="Escreva como se fosse um paciente…" className="h-11 rounded-full border-0 bg-white" />
    <Button type="submit" size="icon" aria-label={busy ? "Enviando mensagem" : "Enviar mensagem"} disabled={disabled || busy || !value.trim()}><Send aria-hidden="true" className="size-5" strokeWidth={1.75} /></Button>
  </form>;
}
