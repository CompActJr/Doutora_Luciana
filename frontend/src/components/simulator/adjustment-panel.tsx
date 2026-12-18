"use client";

import { useFeedback } from "@/components/ui/feedback";

import { useEffect, useRef, useState } from "react";
import type { Simulation, SimulationAdjustment, SimulationAdjustmentResponse } from "@dra/contracts";
import { apiRequest, ApiError } from "@/lib/api";
import { clearCachedAssistantSettings } from "@/components/assistant/assistant-workspace";
import { clearCachedResponses } from "@/components/responses/response-workspace";
import { confirmDiscard, useUnsavedChanges } from "@/lib/unsaved-changes";

export function AdjustmentPanel({ conversation, messageIndex, available, onClose, onApplied, onDirtyChange, responseOnly = false }: { conversation: Simulation; messageIndex: number; available: boolean; onClose: () => void; onApplied: () => void; onDirtyChange: (dirty: boolean) => void; responseOnly?: boolean }) {
  const message = conversation.messages[messageIndex];
  const sources = message.sources ?? [];
  const [target, setTarget] = useState(sources[0]?.id ?? (responseOnly ? "" : "assistant"));
  const [instruction, setInstruction] = useState("");
  const [proposal, setProposal] = useState<SimulationAdjustment | null>(null);
  const [text, setText] = useState("");
  const [history, setHistory] = useState<SimulationAdjustment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useFeedback("error");
  const [notice, setNotice] = useFeedback("success");
  const [conflict, setConflict] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const pending = useRef<{ payload: string; id: string } | null>(null);
  const dirty = Boolean(instruction.trim()) && !proposal || Boolean(proposal && text !== proposal.proposedText);
  useEffect(() => { onDirtyChange(dirty || busy); return () => onDirtyChange(false); }, [dirty, busy, onDirtyChange]);
  useUnsavedChanges(dirty || busy, () => { setInstruction(""); setText(proposal?.proposedText ?? ""); });
  useEffect(() => {
    heading.current?.focus(); const controller = new AbortController();
    apiRequest<{ items: SimulationAdjustment[] }>(`/simulations/${conversation.id}/adjustments`, { signal: controller.signal }).then((result) => { if (!controller.signal.aborted) setHistory(result.items.filter((item) => item.messageIndex === messageIndex)); }).catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [conversation.id, messageIndex, setError]);
  async function generate() {
    if (responseOnly && !sources.some(source => source.id === target)) return;
    if (proposal && !confirmDiscard(text !== proposal.proposedText)) return;
    setBusy(true); setError(""); setNotice(""); setConflict(false); setProposal(null); setText("");
    try {
      const payload = JSON.stringify({ messageIndex, instruction, target: target === "assistant" ? "assistant" : "response", responseId: target === "assistant" ? null : target });
      if (!pending.current || pending.current.payload !== payload) pending.current = { payload, id: crypto.randomUUID() };
      const result = await apiRequest<SimulationAdjustmentResponse>(`/simulations/${conversation.id}/adjustments`, { method: "POST", body: JSON.stringify({ ...JSON.parse(payload), requestId: pending.current.id }) });
      setProposal(result.adjustment); setText(result.adjustment.proposedText ?? ""); setHistory((items) => [result.adjustment, ...items]);
      pending.current = null;
    } catch (e) { if (e instanceof ApiError && e.status === 503) pending.current = null; setError(e instanceof Error ? e.message : "Não foi possível gerar o ajuste."); }
    finally { setBusy(false); }
  }
  async function apply() {
    if (!proposal) return;
    setBusy(true); setError("");
    try {
      const result = await apiRequest<SimulationAdjustmentResponse>(`/simulation-adjustments/${proposal.id}/apply`, { method: "POST", body: JSON.stringify({ text, confirmDraft: true }) });
      clearCachedResponses(); clearCachedAssistantSettings();
      setProposal(result.adjustment); setHistory((items) => items.map((item) => item.id === proposal.id ? result.adjustment : item)); setInstruction("");
      setNotice("Ajuste salvo e em uso. Teste na próxima mensagem."); onApplied();
    } catch (e) { if (e instanceof ApiError && e.status === 409) { setConflict(true); setError("O conteúdo mudou. Gere uma nova proposta antes de salvar."); } else setError(e instanceof Error ? e.message : "Não foi possível salvar o ajuste."); }
    finally { setBusy(false); }
  }
  return <section className="simulation-adjustment" aria-busy={busy} aria-label="Modo de ajuste">
    <div className="section-heading"><h3 ref={heading} tabIndex={-1}>Ajustar esta resposta</h3><button className="text-action" disabled={busy} onClick={() => { if (confirmDiscard(dirty)) onClose(); }}>Fechar ajuste</button></div>
    <blockquote>{message.content}</blockquote>
    <div className="content-form"><label>O que deseja ajustar?<select className="field" disabled={busy} value={target} onChange={(e) => { setTarget(e.target.value); setProposal(null); setText(""); }}>{sources.map((source) => <option key={source.id} value={source.id}>Assunto: {source.title}</option>)}{!responseOnly && <option value="assistant">Comportamento da assistente · limites e orientações</option>}{responseOnly && !sources.length && <option value="">Nenhum assunto vinculado</option>}</select></label>
      <label>Como você quer que a IA responda?<textarea className="field" rows={3} maxLength={2000} value={instruction} disabled={busy} onChange={(e) => setInstruction(e.target.value)} placeholder="Ex.: seja mais objetiva e acolhedora, sem mudar as informações." /></label>
      <p className="field-help">A geração consome a API OpenAI. Você revisa antes de salvar. Isso atualiza o conteúdo do painel; não treina o modelo.</p>
      {!available && <p className="feedback">Configure a OpenAI para gerar propostas.</p>}
      <button className="button-secondary" disabled={busy || !available || instruction.trim().length < 3 || (responseOnly && !target)} onClick={() => void generate()}>{busy ? "Processando…" : "Gerar proposta com IA"}</button>
    </div>
    {proposal && <div className="content-form adjustment-proposal"><details><summary>Texto atual</summary><p>{proposal.baseText}</p></details><label>Proposta editável<textarea className="field" rows={6} disabled={busy || proposal.status === "applied"} maxLength={proposal.target === "assistant" ? 4000 : 6000} value={text} onChange={(e) => setText(e.target.value)} /></label><p className="field-help">{proposal.target === "response" ? "Salvar altera o texto do assunto e limpa as outras formas de dizer." : "Salvar atualiza os limites e orientações da assistente."} O ajuste vale na próxima resposta, inclusive nesta conversa.</p><button className="button" disabled={busy || conflict || !text.trim() || proposal.status !== "ready"} onClick={() => void apply()}>{proposal.status === "applied" ? "Ajuste salvo" : "Salvar ajuste"}</button></div>}
    {error && <p className="feedback feedback-error" role="alert">{error}</p>}{notice && <p className="feedback" role="status">{notice}</p>}
    {history.length > 0 && <details className="adjustment-history"><summary>Histórico de ajustes desta mensagem ({history.length})</summary><ul className="plain-list">{history.map((item) => <li key={item.id}><strong>{item.status === "applied" ? "Salvo" : item.status === "ready" ? "Proposta" : item.status === "failed" ? "Falhou" : "Em processamento"}</strong> · {item.instruction}{item.status === "ready" && <button className="text-action" disabled={busy} onClick={() => { if (!confirmDiscard(dirty)) return; setProposal(item); setText(item.proposedText ?? ""); setConflict(false); setError(""); }}>Reabrir proposta</button>}</li>)}</ul></details>}
  </section>;
}
