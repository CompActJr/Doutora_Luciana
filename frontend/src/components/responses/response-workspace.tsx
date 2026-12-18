"use client";

import { useFeedback } from "@/components/ui/feedback";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ResponseTemplate, ResponseTemplateInput, ResponseTemplateResponse, ResponseTemplatesResponse } from "@dra/contracts";
import { Copy } from "lucide-react";
import { ApiError, apiRequest } from "@/lib/api";
import { confirmDiscard, useUnsavedChanges } from "@/lib/unsaved-changes";
import { Button } from "@/components/ui/button";
import { VariationSuggestions } from "./variation-suggestions";
import { missingTopics, topics, usages } from "./topics";
import { CategoryPicker } from "@/components/content/category-picker";
import { QuestionChips, displayTitle, isExample } from "@/components/content/attendance-parts";
import { AttendanceEditor } from "@/components/content/attendance-editor";

// "O que ela sabe": um assunto por item. Substitui as antigas abas Respostas e Conhecimento.
type Form = Omit<ResponseTemplateInput, "questionExamples" | "variations"> & { questions: string; variationsText: string };
const emptyForm: Form = { title: "", category: "Geral", kind: "knowledge", questions: "", answer: "", variationsText: "", isActive: true };
const toForm = (item: ResponseTemplate): Form => ({ title: displayTitle(item.title), category: item.category, kind: item.kind,
  questions: item.questionExamples.join("\n"), answer: item.answer, variationsText: item.variations.join("\n\n"), isActive: item.isActive });
const splitVariations = (text: string) => text.split(/\n\s*\n/).map((item) => item.trim()).filter(Boolean);
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir a operação.";

let cachedResponses: ResponseTemplatesResponse | null = null;
export function clearCachedResponses() { cachedResponses = null; }

async function loadAll(search: string, signal: AbortSignal) {
  const page = (number: number) => apiRequest<ResponseTemplatesResponse>(`/responses?${new URLSearchParams({ search, state: "all", page: String(number) })}`, { signal });
  const first = await page(1);
  const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(first.total / first.pageSize) - 1) }, (_, index) => page(index + 2)));
  // Em uso primeiro; dentro de cada grupo, o mais recente.
  return { ...first, items: [first, ...rest].flatMap(({ items }) => items).sort((a, b) => Number(b.isActive) - Number(a.isActive)) };
}

export function ResponseWorkspace() {
  const [list, setList] = useState<ResponseTemplatesResponse | null>(() => cachedResponses);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(() => cachedResponses === null);
  const [listError, setListError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [saved, setSaved] = useState<ResponseTemplate | null>(null);
  const [initial, setInitial] = useState<Form>(emptyForm);
  const [form, setForm] = useState<Form>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useFeedback("error");
  const [notice, setNotice] = useFeedback("success");
  const [conflict, setConflict] = useState(false);
  const [panel, setPanel] = useState<"list" | "editor">("list");
  const heading = useRef<HTMLHeadingElement>(null);
  const previousSearch = useRef(search);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const hint = topics.find(({ title }) => title === form.title)?.hint ?? "Escreva como você explicaria a um paciente.";

  useEffect(() => {
    const controller = new AbortController();
    const delay = previousSearch.current !== search && search !== "" ? 200 : 0;
    previousSearch.current = search;
    const timer = window.setTimeout(() => {
      setListError("");
      loadAll(search, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        if (!search) cachedResponses = result;
        setList(result);
      }).catch((cause) => { if (!controller.signal.aborted) { setList(null); setListError(errorMessage(cause)); } })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, delay);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [search, refresh]);
  useUnsavedChanges(dirty, () => setForm(initial));

  function update<K extends keyof Form>(key: K, value: Form[K]) { setForm((previous) => ({ ...previous, [key]: value })); setNotice(""); }
  function show(item: ResponseTemplate | null, next: Form) {
    setSaved(item); setInitial(next); setForm(next); setConflict(false); setPanel("editor");
    window.setTimeout(() => heading.current?.focus(), 0);
  }
  function create(topic?: (typeof topics)[number]) {
    if (!confirmDiscard(dirty)) return;
    setError(""); setNotice("");
    show(null, topic ? { ...emptyForm, title: topic.title, kind: topic.kind, questions: topic.questions.join("\n") } : emptyForm);
  }
  async function open(id: string) {
    if (!confirmDiscard(dirty)) return;
    setBusy(true); setError(""); setNotice("");
    try { const { response } = await apiRequest<ResponseTemplateResponse>(`/responses/${id}`); show(response, toForm(response)); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  async function mutate(path: string, method: "POST" | "PATCH", body: object, message: (item: ResponseTemplate) => string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const { response } = await apiRequest<ResponseTemplateResponse>(path, { method, body: JSON.stringify(body) });
      show(response, toForm(response)); setNotice(message(response)); setRefresh((value) => value + 1);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setConflict(true); setError("Este assunto mudou em outra aba ou aparelho. Seu texto foi preservado no formulário. Copie o que deseja manter e reabra a versão atual antes de salvar.");
      } else setError(errorMessage(cause));
    } finally { setBusy(false); }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { questions, variationsText, ...fields } = form;
    // Um exemplo deixa de ser exemplo quando a doutora decide usá-lo no atendimento.
    const title = saved && isExample(saved.title) && !form.isActive ? `[EXEMPLO] ${form.title}` : form.title;
    const input: ResponseTemplateInput = { ...fields, title, questionExamples: questions.split("\n").map((text) => text.trim()).filter(Boolean), variations: splitVariations(variationsText) };
    void mutate(saved ? `/responses/${saved.id}` : "/responses", saved ? "PATCH" : "POST", saved ? { ...input, revision: saved.revision } : input,
      (item) => item.isActive ? "Assunto salvo e em uso." : "Assunto salvo. Está fora do atendimento.");
  }

  const suggestions = !search && list ? missingTopics(list.items.filter(({ title }) => !isExample(title)).map(({ title }) => title)) : [];
  return <AttendanceEditor countsKey={refresh} items={list?.items ?? []} saved={saved} loading={loading} listError={listError} busy={busy} conflict={conflict} dirty={dirty}
    title={form.title} answer={form.answer} question={form.questions.split("\n").find((text) => text.trim())} heading={heading} panel={panel}
    onBack={() => { if (confirmDiscard(dirty)) { setForm(initial); setPanel("list"); } }} onOpen={(id) => void open(id)} onCreate={() => create()} onSave={save}
    onDiscard={() => { if (confirmDiscard(dirty)) { setForm(initial); setNotice(""); } }} onRetry={() => setRefresh((value) => value + 1)} search={search} onSearch={setSearch}
    error={error && <div className="feedback feedback-error" role="alert"><p>{error}</p>{conflict && saved && <button className="button-secondary" disabled={busy} onClick={() => void open(saved.id)}>Reabrir versão atual</button>}</div>} notice={notice}
    suggestions={suggestions.length > 0 && <section aria-label="Assuntos que faltam" className="mb-3 rounded-field bg-navy-50 p-3"><h2 className="text-xs font-extrabold text-ink">Pacientes costumam perguntar</h2><p className="mt-1 text-xs text-ink-soft">Toque em um assunto para preencher.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">{suggestions.map((topic) => <button key={topic.title} type="button" disabled={busy} onClick={() => create(topic)} className="min-h-11 rounded-full bg-white px-3 text-xs font-bold text-navy-900 md:min-h-8">+ {topic.title}</button>)}</div></section>}>
    <label>Assunto<input className="field" required minLength={3} maxLength={120} value={form.title} onChange={(event) => update("title", event.target.value)} placeholder="Ex.: Endereço" /></label>
    <QuestionChips value={form.questions} onChange={(value) => update("questions", value)} />
    <label><span id="answer-label">O que ela deve saber ou responder</span><textarea className="field answer-field" rows={6} required maxLength={12000} value={form.answer} onChange={(event) => update("answer", event.target.value)} placeholder={hint} aria-labelledby="answer-label" aria-describedby="answer-help" /><span className="field-help field-counter" id="answer-help"><span>Ela só informa o que estiver escrito aqui.</span><span>{form.answer.length}/12000</span></span></label>
    <fieldset className="min-w-0"><legend className="mb-2 text-sm font-bold">Como usar este texto</legend><div className="grid gap-3 lg:grid-cols-2">{usages.map(({ value, title, help }) => <label key={value} className={`flex! cursor-pointer items-start gap-3! rounded-field border p-3 ${form.kind === value ? "border-navy-900 bg-navy-50 ring-1 ring-navy-900" : "border-line-strong bg-ivory-soft"}`}><input type="radio" name="content-usage" value={value} checked={form.kind === value} onChange={() => update("kind", value)} aria-describedby={`usage-${value}`} aria-label={title} className="mt-0.5 size-4 shrink-0 accent-navy-900" /><span className="min-w-0"><strong className="block text-sm">{title}</strong><span id={`usage-${value}`} className="mt-1 block text-xs font-normal text-ink-soft">{help}</span></span></label>)}</div></fieldset>
    <label className="flex! cursor-pointer items-center gap-3! rounded-field border border-line-strong bg-ivory-soft p-3"><input type="checkbox" role="switch" checked={form.isActive} onChange={(event) => update("isActive", event.target.checked)} aria-label="Usar no atendimento" aria-describedby="in-use-help" className="size-5 shrink-0 accent-navy-900" /><span className="min-w-0"><strong className="block text-sm">Usar no atendimento</strong><span id="in-use-help" className="mt-1 block text-xs font-normal text-ink-soft">{form.isActive ? "Ao salvar, a assistente passa a usar este assunto." : "Fica guardado aqui, mas a assistente não usa."}</span></span></label>
    <details className="editor-options"><summary className="min-h-11 py-3 text-sm font-bold text-ink">Mais opções</summary><div className="grid gap-5 pt-2">
      <CategoryPicker value={form.category} categories={list?.categories ?? []} onChange={(category) => update("category", category)} />
      {form.kind === "response" && <><label><span id="variations-label">Outras formas de dizer (opcional)</span><textarea className="field" rows={5} maxLength={60020} value={form.variationsText} onChange={(event) => update("variationsText", event.target.value)} aria-labelledby="variations-label" aria-describedby="variations-help" /><span id="variations-help" className="field-help">Separe os textos por uma linha em branco. Até 10.</span></label>
        {saved && <VariationSuggestions key={`${saved.id}:${saved.revision}`} id={saved.id} revision={saved.revision} disabled={busy || dirty || conflict} onBusy={setBusy} onAdd={(text) => { const items = splitVariations(form.variationsText); if (items.length >= 10) return false; update("variationsText", [...items, text].join("\n\n")); return true; }} />}</>}
      {saved && <div><Button type="button" variant="secondary" disabled={busy || dirty || conflict} onClick={() => void mutate(`/responses/${saved.id}/duplicate`, "POST", { revision: saved.revision }, () => "Cópia criada, fora do atendimento. O original foi preservado.")}><Copy />Duplicar</Button>{dirty && <p className="field-help mt-2">Salve antes de duplicar.</p>}</div>}
    </div></details>
  </AttendanceEditor>;
}
