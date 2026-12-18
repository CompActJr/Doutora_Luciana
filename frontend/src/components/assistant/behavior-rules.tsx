"use client";

import { useFeedback } from "@/components/ui/feedback";

import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import type { AssistantBehaviorRule, BehaviorRulesResponse, BehaviorRuleResponse } from "@dra/contracts";
import { apiRequest, ApiError } from "@/lib/api";
import { confirmDiscard } from "@/lib/unsaved-changes";
import { Button } from "@/components/ui/button";
import { AppCard } from "@/components/app/app-card";
import { BehaviorRuleEditor, getCachedBehaviorRules, setCachedBehaviorRules, upsertCachedBehaviorRule } from "./behavior-rule-editor";

export function BehaviorRules({ compact = false }: { compact?: boolean }) {
  const [items, setItems] = useState<AssistantBehaviorRule[]>(() => getCachedBehaviorRules() ?? []);
  const [busy, setBusy] = useState(() => getCachedBehaviorRules() === null);
  const [error, setError] = useFeedback("error");
  const [notice, setNotice] = useFeedback("success");
  const [editing, setEditing] = useState<AssistantBehaviorRule | "new" | null>(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<BehaviorRulesResponse>("/assistant-rules", { signal: controller.signal }).then(({ items }) => {
      if (!controller.signal.aborted) { setCachedBehaviorRules(items); setItems(items); }
    }).catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [setError]);
  async function reload() {
    if (!confirmDiscard(dirty)) return;
    setEditing(null); setBusy(true); setError(""); setNotice("");
    try { const next = (await apiRequest<BehaviorRulesResponse>("/assistant-rules")).items; setCachedBehaviorRules(next); setItems(next); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar as regras."); }
    finally { setBusy(false); }
  }
  function saved(rule: AssistantBehaviorRule) {
    upsertCachedBehaviorRule(rule);
    setItems(current => current.some(item => item.id === rule.id) ? current.map(item => item.id === rule.id ? rule : item) : [rule, ...current]);
  }
  async function toggle(rule: AssistantBehaviorRule) {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest<BehaviorRuleResponse>(`/assistant-rules/${rule.id}`, { method: "PATCH", body: JSON.stringify({ revision: rule.revision, isActive: !rule.isActive }) });
      saved(result.rule); setNotice(`Regra ${result.rule.isActive ? "habilitada e em uso" : "desativada e fora do atendimento"}.`);
    } catch (e) { setError(e instanceof ApiError && e.status === 409 ? "A regra mudou ou o limite foi atingido. Atualize a lista antes de tentar novamente." : e instanceof Error ? e.message : "Não foi possível alterar a regra."); }
    finally { setBusy(false); }
  }
  const Wrapper = compact ? "div" : AppCard;
  return <Wrapper className={compact ? "min-w-0" : "mt-6 mb-24 md:mb-0"} role="region" aria-label="Regras de comportamento" aria-busy={busy}>
    <header className="mb-3 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-bold text-navy-900">Regras de comportamento</h2><p className="text-xs text-ink-soft">Correções pontuais, cadastradas aqui ou ao ajustar uma resposta no simulador. Cada uma pode ser desativada sem mexer no texto acima.</p></div><Button variant="ghost" size="sm" disabled={busy || dirty} onClick={() => void reload()}>Atualizar regras</Button></header>
    <p className="mb-3 text-xs text-ink-soft">Regras habilitadas valem na próxima resposta da assistente, inclusive no simulador.</p>
    {error && <p role="alert" className="mb-3 text-sm text-danger-700">{error}</p>}
    {notice && <p role="status" className="mb-3 text-sm text-success-700">{notice}</p>}
    {busy && <p role="status">Carregando…</p>}
    {!busy && !error && !items.length && <p className="mb-4 text-sm text-ink-soft">Nenhuma regra de comportamento cadastrada.</p>}
    <ul className="grid gap-3">{items.map(rule => <li key={rule.id} className="rounded-field bg-navy-50 p-3">
      <p className="text-sm whitespace-pre-wrap break-words">{rule.text}</p>
      <p className="mt-2 text-xs text-ink-soft">{rule.origin === "simulator" ? "Simulador" : "Cadastro manual"} · {new Date(rule.createdAt).toLocaleDateString("pt-BR")} · {rule.isActive ? "Em uso" : "Desativada"}</p>
      <div className="mt-2 flex items-center gap-2"><Button variant="ghost" size="icon" aria-label="Editar regra" title="Editar regra" disabled={busy || editing !== null} onClick={() => setEditing(rule)}><Pencil /></Button><Button variant="ghost" disabled={busy || editing !== null} onClick={() => void toggle(rule)}>{rule.isActive ? "Desativar regra" : "Reativar regra"}</Button></div>
    </li>)}</ul>
    {editing ? <div className="mt-5"><BehaviorRuleEditor key={editing === "new" ? "new" : `${editing.id}:${editing.revision}`} rule={editing === "new" ? undefined : editing} onSaved={saved} onDirtyChange={setDirty} /><Button className="mt-3" variant="ghost" onClick={() => { if (confirmDiscard(dirty)) setEditing(null); }}>Fechar edição</Button></div>
      : <Button className="mt-4" disabled={busy || Boolean(error)} onClick={() => setEditing("new")}>Nova regra</Button>}
  </Wrapper>;
}
