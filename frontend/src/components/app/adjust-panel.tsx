"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "./field";
import { Segmented } from "./segmented";

export type AdjustScope = "always" | "answer";
export type AdjustPanelProps = {
  quote: string; instruction: string; onInstructionChange: (value: string) => void;
  scope: AdjustScope; onScopeChange: (scope: AdjustScope) => void;
  onSave?: () => void; busy?: boolean; canSave?: boolean; rulesAvailable?: boolean;
  unavailableReason?: string; feedback?: ReactNode; saveLabel?: string;
};

export function AdjustPanel({ quote, instruction, onInstructionChange, scope, onScopeChange, onSave, busy = false, canSave = false, rulesAvailable = false, unavailableReason, feedback, saveLabel = "Salvar ajuste" }: AdjustPanelProps) {
  const permitted = canSave && Boolean(onSave) && (scope !== "always" || rulesAvailable);
  return <form aria-label="Ajustar resposta" aria-busy={busy} className="flex min-w-0 flex-col gap-4 bg-white p-5"
    onSubmit={event => { event.preventDefault(); if (permitted && !busy && instruction.trim()) onSave?.(); }}>
    <div><p className="mb-2 text-[11px] font-extrabold tracking-[0.12em] text-ink-muted uppercase">Resposta selecionada</p><blockquote className="rounded-field bg-ivory p-3 text-sm whitespace-pre-wrap break-words text-ink-soft">{quote}</blockquote></div>
    <div className="flex flex-wrap gap-2" aria-label="Sugestões de ajuste">
      {["Mais curta", "Mais acolhedora", "Não informar valores", "Oferecer horário"].map(text => <Button key={text} variant="outline" size="sm" disabled={busy} onClick={() => onInstructionChange(instruction ? `${instruction}\n${text}` : text)}>{text}</Button>)}
    </div>
    <Field label="O que deve mudar?">{props => <Textarea {...props} value={instruction} onChange={e => onInstructionChange(e.target.value)} rows={3} maxLength={2000} disabled={busy} />}</Field>
    <div><p className="mb-2 text-sm font-bold text-ink">Aplicar em</p><Segmented label="Aplicar ajuste em" value={scope} onValueChange={onScopeChange} disabled={busy}
      options={[{ value: "always", label: "Sempre", disabled: !rulesAvailable }, { value: "answer", label: "Só esta" }]} /></div>
    {!rulesAvailable && <p className="text-xs text-ink-soft">Regras da assistente indisponíveis no momento.</p>}
    {!permitted && <p className="text-xs text-ink-soft">{unavailableReason ?? "Salvamento indisponível no momento."}</p>}
    {feedback}
    <Button type="submit" disabled={!permitted || busy || !instruction.trim()}>{busy ? "Salvando…" : saveLabel}</Button>
  </form>;
}
