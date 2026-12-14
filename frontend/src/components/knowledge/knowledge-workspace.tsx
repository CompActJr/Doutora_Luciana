"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { KnowledgeEntriesResponse, KnowledgeEntry, KnowledgeEntryInput, KnowledgeEntryResponse, ResponseReviewStatus } from "@dra/contracts";
import { ApiError, apiRequest } from "@/lib/api";
import { confirmDiscard, useUnsavedChanges } from "@/lib/unsaved-changes";
import { AttendanceEditor } from "@/components/content/attendance-editor";
import { displayTitle, isExample } from "@/components/content/attendance-parts";
import { ContentFilters } from "@/components/content/content-filters";

const emptyForm: KnowledgeEntryInput = { title: "", category: "Geral", content: "", reviewStatus: "draft" };
const reviewLabels: Record<ResponseReviewStatus, string> = { draft: "Rascunho", needs_review: "Em revisão", reviewed: "Revisado" };
const toForm = (entry: KnowledgeEntry): KnowledgeEntryInput => ({ title: displayTitle(entry.title), category: entry.category, content: entry.content, reviewStatus: entry.reviewStatus });
const message = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir a operação.";

export function KnowledgeWorkspace() {
  const [list, setList] = useState<KnowledgeEntriesResponse | null>(null);
  const [filters, setFilters] = useState({ search: "", category: "", state: "active", reviewStatus: "", page: 1 });
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [saved, setSaved] = useState<KnowledgeEntry | null>(null);
  const [form, setForm] = useState<KnowledgeEntryInput>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [panel, setPanel] = useState<"list" | "editor">("list");
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved ? toForm(saved) : emptyForm);
  useUnsavedChanges(dirty, () => setForm(saved ? toForm(saved) : emptyForm));

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setListError("");
      try {
        const query = new URLSearchParams({ search: filters.search, state: filters.state, page: String(filters.page) });
        if (filters.category) query.set("category", filters.category);
        if (filters.reviewStatus) query.set("reviewStatus", filters.reviewStatus);
        const result = await apiRequest<KnowledgeEntriesResponse>(`/knowledge?${query}`, { signal: controller.signal });
        for (let page = 2; result.items.length < result.total; page++) {
          query.set("page", String(page));
          const next = await apiRequest<KnowledgeEntriesResponse>(`/knowledge?${query}`, { signal: controller.signal });
          if (!next.items.length) break;
          result.items.push(...next.items);
        }
        result.pageSize = result.items.length;
        if (!controller.signal.aborted) {
          const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
          if (filters.page > lastPage) setFilters((previous) => ({ ...previous, page: lastPage }));
          else setList(result);
        }
      } catch (error) { if (!controller.signal.aborted) setListError(message(error)); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [filters, refresh]);

  function filter(key: keyof typeof filters, value: string | number) { setFilters((previous) => ({ ...previous, [key]: value, ...(key !== "page" ? { page: 1 } : {}) })); }
  function update<K extends keyof KnowledgeEntryInput>(key: K, value: KnowledgeEntryInput[K]) {
    setForm((previous) => ({ ...previous, [key]: value, ...(key !== "reviewStatus" && previous.reviewStatus === "reviewed" ? { reviewStatus: "draft" as const } : {}) })); setNotice("");
  }
  function select(entry: KnowledgeEntry) {
    setSaved(entry); setForm(toForm(entry)); setConflict(false); setPanel("editor");
    window.setTimeout(() => heading.current?.focus(), 0);
  }
  function newEntry() {
    if (!confirmDiscard(dirty)) return;
    setSaved(null); setForm(emptyForm); setError(""); setNotice(""); setConflict(false); setPanel("editor");
    window.setTimeout(() => heading.current?.focus(), 0);
  }
  async function open(id: string) {
    if (!confirmDiscard(dirty)) return;
    setBusy(true); setError(""); setNotice("");
    try { select((await apiRequest<KnowledgeEntryResponse>(`/knowledge/${id}`)).entry); }
    catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  function failed(error: unknown) {
    if (error instanceof ApiError && error.status === 409) {
      setConflict(true); setError("Outra pessoa alterou esta informação. Seu texto foi preservado. Copie o que deseja manter antes de reabrir a versão atual.");
    } else setError(message(error));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest<KnowledgeEntryResponse>(saved ? `/knowledge/${saved.id}` : "/knowledge", {
        method: saved ? "PATCH" : "POST", body: JSON.stringify({ ...form, title: saved && isExample(saved.title) ? `[EXEMPLO] ${form.title}` : form.title, ...(saved ? { revision: saved.revision } : {}) }),
      });
      select(result.entry); setNotice("Informação salva no painel. Nenhuma alteração foi publicada no WhatsApp."); setRefresh((value) => value + 1);
    } catch (error) { failed(error); }
    finally { setBusy(false); }
  }
  async function toggle() {
    if (!saved || dirty) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest<KnowledgeEntryResponse>(`/knowledge/${saved.id}`, { method: "PATCH", body: JSON.stringify({ revision: saved.revision, isActive: !saved.isActive }) });
      select(result.entry); setNotice(result.entry.isActive ? "Informação reativada." : "Informação desativada. O conteúdo foi preservado."); setRefresh((value) => value + 1);
    } catch (error) { failed(error); }
    finally { setBusy(false); }
  }

  return <AttendanceEditor kind="knowledge" items={list?.items ?? []} saved={saved} loading={loading} listError={listError} busy={busy} conflict={conflict} dirty={dirty} title={form.title} answer={form.content}
    panel={panel} onPanel={value => { if (value !== "list" || confirmDiscard(dirty)) { if (value === "list") setForm(saved ? toForm(saved) : emptyForm); setPanel(value); } }} onOpen={id => void open(id)} onCreate={newEntry} onSave={save}
    onDiscard={() => { if (confirmDiscard(dirty)) { setForm(saved ? toForm(saved) : emptyForm); setNotice(""); } }} onRetry={() => setRefresh(value => value + 1)} search={filters.search} onSearch={value => filter("search", value)} heading={heading}
    error={error && <div className="feedback feedback-error" role="alert"><p>{error}</p>{conflict && saved && <button className="button-secondary" disabled={busy} onClick={() => void open(saved.id)}>Reabrir versão atual</button>}</div>} notice={notice}
    filters={<ContentFilters search={filters.search} label="Buscar informações" value={filters} onSearch={(value) => filter("search", value)} onQuickFilter={(value) => setFilters((previous) => ({ ...previous, ...value, page: 1 }))}>
          <label><span className="sr-only">Filtrar categoria</span><select aria-label="Filtrar categoria" className="field" value={filters.category} onChange={(event) => filter("category", event.target.value)}><option value="">Todas as categorias</option>{list?.categories.map((category) => <option key={category}>{category}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2"><label><span className="sr-only">Filtrar atividade</span><select aria-label="Filtrar atividade" className="field" value={filters.state} onChange={(event) => filter("state", event.target.value)}><option value="active">Ativas</option><option value="inactive">Desativadas</option><option value="all">Todas</option></select></label><label><span className="sr-only">Filtrar revisão</span><select aria-label="Filtrar revisão" className="field" value={filters.reviewStatus} onChange={(event) => filter("reviewStatus", event.target.value)}><option value="">Toda revisão</option>{Object.entries(reviewLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
        </ContentFilters>}>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"><label>Título da informação<input className="field" required minLength={3} maxLength={120} value={form.title} onChange={(event) => update("title", event.target.value)} placeholder="Ex.: Orientações para o primeiro atendimento" /></label><label>Categoria<input className="field" required maxLength={80} value={form.category} list="knowledge-categories" onChange={(event) => update("category", event.target.value)} /><datalist id="knowledge-categories">{list?.categories.map((category) => <option key={category} value={category} />)}</datalist></label></div>
          <label><span id="knowledge-content-label">Conteúdo</span><textarea className="field" rows={14} required maxLength={12000} value={form.content} onChange={(event) => update("content", event.target.value)} aria-labelledby="knowledge-content-label" aria-describedby="knowledge-content-help" placeholder="Registre apenas informações confirmadas pela clínica…" /><span className="field-help field-counter" id="knowledge-content-help"><span>Não inclua dados pessoais de pacientes. Informações clínicas precisam de revisão da doutora.</span><span>{form.content.length}/12000</span></span></label>
          <label>Revisão da informação<select aria-label="Revisão da informação" className="field" value={form.reviewStatus} onChange={event => update("reviewStatus", event.target.value as KnowledgeEntryInput["reviewStatus"])}>{Object.entries(reviewLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          {saved && !saved.isActive && <p className="field-help">Esta informação está desativada e continua preservada no painel.</p>}
          {saved && <details className="editor-options"><summary>Mais ações</summary><button type="button" className="text-action" disabled={busy || dirty || conflict} onClick={() => void toggle()}>{saved.isActive ? "Desativar" : "Reativar"}</button></details>}
          <p className="field-help">As informações ficam no painel. A consulta pelo bot depende das próximas etapas.</p>
  </AttendanceEditor>;
}
