"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ResponseReviewStatus, ResponseTemplate, ResponseTemplateInput, ResponseTemplateResponse, ResponseTemplatesResponse } from "@dra/contracts";
import { ApiError, apiRequest } from "@/lib/api";
import { Icon } from "@/components/ui/icon";
import { VariationSuggestions } from "./variation-suggestions";
import { ContentFilters } from "@/components/content/content-filters";
import { QuestionChips, displayTitle, isExample } from "@/components/content/attendance-parts";
import { AttendanceEditor } from "@/components/content/attendance-editor";

type Form = Omit<ResponseTemplateInput, "questionExamples" | "variations"> & { questions: string; variationsText: string };
type Panel = "list" | "editor" | "preview";
const emptyForm: Form = { title: "", category: "Geral", questions: "", answer: "", variationsText: "", reviewStatus: "draft" };
const reviewLabels: Record<ResponseReviewStatus, string> = { draft: "Rascunho", needs_review: "Em revisão", reviewed: "Revisado" };
const toForm = (item: ResponseTemplate): Form => ({ title: displayTitle(item.title), category: item.category,
  questions: item.questionExamples.join("\n"), answer: item.answer, variationsText: item.variations.join("\n\n"), reviewStatus: item.reviewStatus });
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir a operação.";

export function ResponseWorkspace() {
  const [list, setList] = useState<ResponseTemplatesResponse | null>(null);
  const [filters, setFilters] = useState({ search: "", category: "", state: "active", reviewStatus: "", page: 1 });
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [saved, setSaved] = useState<ResponseTemplate | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const [panel, setPanel] = useState<Panel>("list");
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved ? toForm(saved) : emptyForm);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setListError("");
      try {
        const query = new URLSearchParams({ search: filters.search, state: filters.state, page: String(filters.page) });
        if (filters.category) query.set("category", filters.category);
        if (filters.reviewStatus) query.set("reviewStatus", filters.reviewStatus);
        const result = await apiRequest<ResponseTemplatesResponse>(`/responses?${query}`, { signal: controller.signal });
        for (let page = 2; result.items.length < result.total; page++) {
          query.set("page", String(page));
          const next = await apiRequest<ResponseTemplatesResponse>(`/responses?${query}`, { signal: controller.signal });
          if (!next.items.length) break;
          result.items.push(...next.items);
        }
        result.pageSize = result.items.length;
        if (!controller.signal.aborted) {
          const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
          if (filters.page > lastPage) setFilters((previous) => ({ ...previous, page: lastPage }));
          else setList(result);
        }
      } catch (error) {
        if (!controller.signal.aborted) setListError(errorMessage(error));
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [filters, refresh]);

  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const navigate = (event: MouseEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      const exit = event.target instanceof Element ? event.target.closest("button[data-panel-exit]") : null;
      if (exit) {
        if (!window.confirm("Há alterações não salvas. Deseja descartá-las e sair?")) { event.preventDefault(); event.stopPropagation(); }
        else setForm(saved ? toForm(saved) : emptyForm);
        return;
      }
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const target = new URL(link.href, window.location.href);
      if (target.pathname === window.location.pathname && target.search === window.location.search) return;
      if (!window.confirm("Há alterações não salvas. Deseja descartá-las e sair?")) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", navigate, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", navigate, true); };
  }, [dirty, saved]);

  function filter(key: keyof typeof filters, value: string | number) { setFilters((previous) => ({ ...previous, [key]: value, ...(key !== "page" ? { page: 1 } : {}) })); }
  function update<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((previous) => ({ ...previous, [key]: value,
      ...(key !== "reviewStatus" && previous.reviewStatus === "reviewed" ? { reviewStatus: "draft" as const } : {}) }));
    setNotice("");
  }
  function canLeave() { return !dirty || window.confirm("Há alterações não salvas. Deseja descartá-las?"); }
  function select(response: ResponseTemplate) {
    setSaved(response); setForm(toForm(response)); setConflict(false); setPanel("editor");
    window.setTimeout(() => heading.current?.focus(), 0);
  }
  function newResponse() {
    if (!canLeave()) return;
    setSaved(null); setForm(emptyForm); setError(""); setNotice(""); setConflict(false); setPanel("editor");
    window.setTimeout(() => heading.current?.focus(), 0);
  }
  async function open(id: string) {
    if (!canLeave()) return;
    setBusy(true); setError(""); setNotice("");
    try { select((await apiRequest<ResponseTemplateResponse>(`/responses/${id}`)).response); }
    catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  function mutationError(error: unknown) {
    if (error instanceof ApiError && error.status === 409) {
      setConflict(true); setError("Outra pessoa alterou este modelo. Seu texto foi preservado no formulário. Copie o que deseja manter e reabra a versão atual antes de salvar.");
    } else setError(errorMessage(error));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const input: ResponseTemplateInput = { title: saved && isExample(saved.title) ? `[EXEMPLO] ${form.title}` : form.title, category: form.category, answer: form.answer, reviewStatus: form.reviewStatus,
      questionExamples: form.questions.split("\n").map((text) => text.trim()).filter(Boolean),
      variations: form.variationsText.split(/\n\s*\n/).map((text) => text.trim()).filter(Boolean) };
    try {
      const result = await apiRequest<ResponseTemplateResponse>(saved ? `/responses/${saved.id}` : "/responses", {
        method: saved ? "PATCH" : "POST", body: JSON.stringify({ ...input, ...(saved ? { revision: saved.revision } : {}) }),
      });
      select(result.response); setNotice("Rascunho salvo. Nenhuma alteração foi enviada ao WhatsApp."); setRefresh((value) => value + 1);
    } catch (error) { mutationError(error); }
    finally { setBusy(false); }
  }
  async function duplicate() {
    if (!saved || dirty) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest<ResponseTemplateResponse>(`/responses/${saved.id}/duplicate`, { method: "POST", body: JSON.stringify({ revision: saved.revision }) });
      select(result.response); setNotice("Cópia criada como rascunho. O modelo original foi preservado."); setRefresh((value) => value + 1);
    } catch (error) { mutationError(error); }
    finally { setBusy(false); }
  }
  async function toggleActive() {
    if (!saved || dirty) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest<ResponseTemplateResponse>(`/responses/${saved.id}`, { method: "PATCH", body: JSON.stringify({ revision: saved.revision, isActive: !saved.isActive }) });
      select(result.response); setNotice(result.response.isActive ? "Modelo reativado nos rascunhos." : "Modelo desativado. Você pode encontrá-lo pelo filtro de desativados."); setRefresh((value) => value + 1);
    } catch (error) { mutationError(error); }
    finally { setBusy(false); }
  }

  return <AttendanceEditor kind="response" items={list?.items ?? []} saved={saved} loading={loading} listError={listError} busy={busy} conflict={conflict} dirty={dirty} title={form.title} answer={form.answer} question={form.questions.split("\n").find(text => text.trim())}
    panel={panel} onPanel={value => { if (value !== "list" || canLeave()) { if (value === "list") setForm(saved ? toForm(saved) : emptyForm); setPanel(value); } }} onOpen={id => void open(id)} onCreate={newResponse} onSave={save}
    onDiscard={() => { if (canLeave()) { setForm(saved ? toForm(saved) : emptyForm); setNotice(""); } }} onRetry={() => setRefresh(value => value + 1)} search={filters.search} onSearch={value => filter("search", value)} heading={heading}
    error={error && <div className="feedback feedback-error" role="alert"><p>{error}</p>{conflict && saved && <button className="button-secondary" disabled={busy} onClick={() => void open(saved.id)}>Reabrir versão atual</button>}</div>} notice={notice}
    filters={<ContentFilters search={filters.search} label="Buscar modelos" value={filters} onSearch={(value) => filter("search", value)} onQuickFilter={(value) => setFilters((previous) => ({ ...previous, ...value, page: 1 }))}>
          <label><span className="sr-only">Filtrar categoria</span><select aria-label="Filtrar categoria" className="field" value={filters.category} onChange={(event) => filter("category", event.target.value)}><option value="">Todas as categorias</option>{list?.categories.map((category) => <option key={category}>{category}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2"><label><span className="sr-only">Filtrar atividade</span><select aria-label="Filtrar atividade" className="field" value={filters.state} onChange={(event) => filter("state", event.target.value)}><option value="active">Ativos</option><option value="inactive">Desativados</option><option value="all">Todos</option></select></label><label><span className="sr-only">Filtrar revisão</span><select aria-label="Filtrar revisão" className="field" value={filters.reviewStatus} onChange={(event) => filter("reviewStatus", event.target.value)}><option value="">Toda revisão</option>{Object.entries(reviewLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
        </ContentFilters>}>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"><label>Título do modelo<input className="field" required minLength={3} maxLength={120} value={form.title} onChange={(event) => update("title", event.target.value)} placeholder="Ex.: Como funciona a primeira consulta" /></label><label>Categoria<input className="field" required maxLength={80} value={form.category} list="response-categories" onChange={(event) => update("category", event.target.value)} /><datalist id="response-categories">{list?.categories.map((category) => <option key={category} value={category} />)}</datalist></label></div>
            <QuestionChips value={form.questions} onChange={value => update("questions", value)} />
            <label>Revisão do modelo<select aria-label="Revisão do modelo" className="field" value={form.reviewStatus} onChange={event => update("reviewStatus", event.target.value as ResponseTemplateInput["reviewStatus"])}>{Object.entries(reviewLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label><span id="answer-label">A assistente responde</span><textarea className="field answer-field" rows={6} required maxLength={6000} value={form.answer} onChange={(event) => update("answer", event.target.value)} placeholder="Texto da resposta" aria-labelledby="answer-label" aria-describedby="answer-help" /><span className="field-help field-counter" id="answer-help"><span>Use informações revisadas pela clínica.</span><span>{form.answer.length}/6000</span></span></label>
            <details className="variations-section" open={Boolean(form.variationsText)}><summary>Variações de resposta <span>Opcional</span></summary><label className="mt-4"><span id="variations-label">Textos alternativos</span><textarea className="field" rows={5} maxLength={60020} value={form.variationsText} onChange={(event) => update("variationsText", event.target.value)} aria-labelledby="variations-label" aria-describedby="variations-help" /><span id="variations-help" className="field-help">Separe variações por uma linha em branco. Até 10 textos de 6000 caracteres.</span></label></details>
            <details><summary className="cursor-pointer text-sm font-bold">Sugestões por IA</summary>{saved && <VariationSuggestions key={`${saved.id}:${saved.revision}`} id={saved.id} revision={saved.revision} disabled={busy || dirty || conflict} onBusy={setBusy} onAdd={(text) => { const items = form.variationsText.split(/\n\s*\n/).map((item) => item.trim()).filter(Boolean); if (items.length >= 10) return false; update("variationsText", [...items, text].join("\n\n")); return true; }} />}</details>
            {saved && !saved.isActive && <p className="field-help">Este modelo está desativado. Reative-o para voltar à lista de ativos.</p>}
            {saved && <details className="editor-options"><summary>Mais ações</summary><div className="editor-actions"><button className="button-secondary" type="button" disabled={busy || dirty || conflict} onClick={() => void duplicate()}><Icon name="copy" className="size-4" />Duplicar</button><button className="text-action" type="button" disabled={busy || dirty || conflict} onClick={() => void toggleActive()}>{saved.isActive ? "Desativar" : "Reativar"}</button></div></details>}
            {dirty && saved && <p className="field-help">Salve suas alterações antes de duplicar ou alterar a atividade.</p>}
  </AttendanceEditor>;
}
