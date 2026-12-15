"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AssistantBehaviorRule, BehaviorRuleCreateInput, BehaviorRuleResponse } from "@dra/contracts";
import { ApiError, apiRequest } from "@/lib/api";
import { useUnsavedChanges } from "@/lib/unsaved-changes";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/app/field";

let cachedBehaviorRules: AssistantBehaviorRule[] | null = null;
export function getCachedBehaviorRules() { return cachedBehaviorRules; }
export function setCachedBehaviorRules(items: AssistantBehaviorRule[] | null) { cachedBehaviorRules = items; }
export function upsertCachedBehaviorRule(rule: AssistantBehaviorRule) {
  if (!cachedBehaviorRules) return;
  cachedBehaviorRules = cachedBehaviorRules.some(item => item.id === rule.id)
    ? cachedBehaviorRules.map(item => item.id === rule.id ? rule : item)
    : [rule, ...cachedBehaviorRules];
}

export function BehaviorRuleEditor({ rule, source, onSaved, onDirtyChange, compact = false, scopeControl }: {
  rule?: AssistantBehaviorRule; source?: BehaviorRuleCreateInput["source"];
  onSaved?: (rule: AssistantBehaviorRule) => void; onDirtyChange?: (dirty: boolean) => void; compact?: boolean; scopeControl?: ReactNode;
}) {
  const [text, setText] = useState(rule?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<{ payload: string; requestId: string } | null>(null);
  const dirty = !saved && text !== (rule?.text ?? "");
  useUnsavedChanges(dirty || busy, () => setText(rule?.text ?? ""));
  useEffect(() => { onDirtyChange?.(dirty || busy); return () => onDirtyChange?.(false); }, [dirty, busy, onDirtyChange]);
  async function save() {
    if (busy || saved || conflict || text.trim().length < 3) return;
    setBusy(true); setError("");
    try {
      const payload = JSON.stringify({ text: text.trim(), ...(source ? { source } : {}) });
      if (!pending.current || pending.current.payload !== payload) pending.current = { payload, requestId: crypto.randomUUID() };
      const { rule: result } = await apiRequest<BehaviorRuleResponse>(rule ? `/assistant-rules/${rule.id}` : "/assistant-rules", {
        method: rule ? "PATCH" : "POST",
        body: JSON.stringify(rule ? { text: text.trim(), revision: rule.revision } : { ...JSON.parse(payload), requestId: pending.current.requestId }),
      });
      upsertCachedBehaviorRule(result);
      setSaved(true); onSaved?.(result);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setConflict(true); setError("Não foi possível salvar: a regra mudou ou o limite de regras foi atingido. Seu texto foi preservado. Confira as regras na Assistente antes de tentar novamente.");
      } else setError(error instanceof Error ? error.message : "Não foi possível salvar a regra.");
    } finally { setBusy(false); }
  }
  return <form aria-label={rule ? "Editar regra de comportamento" : "Nova regra de comportamento"} aria-busy={busy} className={compact ? "grid gap-3 md:max-xl:grid-cols-[minmax(0,1fr)_auto] md:max-xl:[&>p]:col-span-2 md:max-xl:[&>button]:col-start-2 md:max-xl:[&>button]:row-start-2 md:max-xl:[&>button]:self-center" : "grid gap-4"} onSubmit={event => { event.preventDefault(); void save(); }}>
    {compact && <div className="flex flex-wrap gap-1.5 md:max-xl:col-span-2">{[["Mais curta", "Responda de forma mais curta, preservando as informações necessárias."], ["Mais acolhedora", "Use um tom acolhedor e respeitoso nas respostas."], ["Não informar valores", "Não informe preços. Explique que o orçamento é definido na avaliação."], ["Oferecer horário", "Encaminhe o agendamento pelo canal aprovado. Não prometa horários sem consultar disponibilidade."]].map(([label, instruction]) => <Button key={label} variant="outline" size="sm" disabled={busy || saved} onClick={() => setText(instruction)}>{label}</Button>)}</div>}
    <Field label={compact ? "O que deve mudar?" : "Regra de comportamento"} description={compact ? "Até 1.000 caracteres. Sem geração por IA." : "Escreva a orientação completa. Até 1.000 caracteres; não precisa gerar com IA."}>{props => <Textarea {...props} rows={compact ? 2 : 4} value={text} minLength={3} maxLength={1000} required disabled={busy || saved} onChange={e => setText(e.target.value)} placeholder="Ex.: Não informar preços. Explique que o orçamento é definido na avaliação." />}</Field>
    {scopeControl}
    <p className="text-xs text-ink-soft">{compact ? "Ao salvar, passa a valer para a assistente e para novos testes com IA. Conversas existentes não mudam." : "Ao salvar, a regra passa a valer para a assistente e para novas conversas com IA. A demonstração sem IA não interpreta regras. Conversas existentes não mudam; o WhatsApp ainda não está ligado."}</p>
    {error && <p role="alert" className="text-sm text-danger-700">{error}</p>}
    {saved && <p role="status" className="text-sm text-success-700">Regra salva e em uso. Inicie outra conversa com IA para testar.</p>}
    <Button type="submit" disabled={busy || saved || conflict || !dirty || text.trim().length < 3}>{busy ? "Salvando…" : saved ? "Regra salva" : compact ? "Salvar ajuste" : "Salvar regra"}</Button>
  </form>;
}
