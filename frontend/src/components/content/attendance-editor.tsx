"use client";

import { useState, type FormEvent, type ReactNode, type Ref } from "react";
import { ArrowLeft, Check, MessageCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AttendanceHeading, ContentBadge, ExampleNotice, LibraryItem, LibrarySearch, OriginFilters, displayTitle, isExample } from "./attendance-parts";
import { ContentTestPanel } from "./content-test-panel";

type Item = { id: string; title: string; category: string; isActive: boolean; updatedAt: string };
export function AttendanceEditor({ kind, items, saved, loading, listError, busy, conflict, dirty, title, answer, question, panel, onPanel, onOpen, onCreate, onSave, onDiscard, onRetry, search, onSearch, filters, children, actions, heading, error, notice }: {
  kind: "response" | "knowledge"; items: Item[]; saved: Item | null; loading: boolean; listError: string; busy: boolean; conflict: boolean; dirty: boolean;
  title: string; answer: string; question?: string; panel: string; onPanel: (value: "list" | "editor") => void; onOpen: (id: string) => void; onCreate: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void; onDiscard: () => void; onRetry: () => void; search: string; onSearch: (value: string) => void;
  filters: ReactNode; children: ReactNode; actions?: ReactNode; heading: Ref<HTMLHeadingElement>; error?: ReactNode; notice?: string;
}) {
  const [showTest, setShowTest] = useState(false);
  const [origin, setOrigin] = useState<"all" | "examples" | "yours">("all");
  const examples = items.filter(item => isExample(item.title));
  const visible = items.filter(item => origin === "all" || isExample(item.title) === (origin === "examples"));
  const createLabel = kind === "response" ? "Nova resposta" : "Nova informação";
  return <div data-testid={kind === "response" ? "responses" : "knowledge"} data-panel={panel} data-attendance-editor={panel !== "list" ? "" : undefined}>
    <AttendanceHeading hidden={panel !== "list"} action={<Button size="icon" aria-label={createLabel} disabled={busy} onClick={onCreate}><Plus /></Button>} />
    <ExampleNotice count={examples.length} onReview={() => onOpen(examples[0].id)} />
    <div className={`mb-4 items-center justify-between gap-2 ${panel === "list" ? "hidden" : "flex md:hidden"}`}><Button variant="secondary" size="icon" aria-label={kind === "response" ? "Voltar aos modelos" : "Voltar às informações"} onClick={() => onPanel("list")}><ArrowLeft /></Button><strong>{kind === "response" ? "Editar resposta" : "Editar informação"}</strong><Button variant="secondary" size="icon" aria-label="Testar no simulador" onClick={() => setShowTest(true)}><MessageCircle /></Button></div>
    {error}{notice && <p className="mb-4 text-sm text-success-700" role="status">{notice}</p>}
    <div className={`grid min-w-0 items-start gap-5 md:grid-cols-[260px_minmax(0,1fr)] ${showTest ? "xl:grid-cols-[minmax(260px,1fr)_minmax(0,1.9fr)_320px]" : "xl:grid-cols-[332px_minmax(0,1fr)]"}`} aria-busy={busy}>
      <section className={`min-w-0 md:min-h-[708px] md:max-h-[708px] md:overflow-y-auto md:rounded-card md:bg-white md:p-4 md:shadow-card ${panel === "list" ? "" : "hidden md:block"}`} aria-label={kind === "response" ? "Seus modelos" : "Informações cadastradas"}>
        <LibrarySearch search={search} onSearch={onSearch} onCreate={onCreate} createLabel={createLabel} searchLabel={kind === "response" ? "Buscar respostas" : "Buscar informações"}><OriginFilters value={origin} onChange={setOrigin} examples={examples.length} yours={items.length - examples.length} /></LibrarySearch>
        <details className="mb-3 text-xs text-ink-soft"><summary className="cursor-pointer py-2 font-bold">Mais filtros</summary>{filters}</details>
        {loading ? <p className="p-3 text-sm" role="status">Carregando…</p> : listError ? <div role="alert"><p>{listError}</p><Button variant="secondary" onClick={onRetry}>Tentar novamente</Button></div> : !visible.length ? <div className="p-3 text-sm text-ink-soft"><h2>{kind === "response" ? "Nenhum modelo cadastrado" : "Nenhuma informação cadastrada"}</h2><p>Cadastre um conteúdo ou ajuste os filtros.</p><Button variant="ghost" onClick={onCreate}>{createLabel}</Button></div> : <ul className="grid gap-2">{visible.map(item => <li key={item.id}><LibraryItem title={item.title} category={item.category} active={saved?.id === item.id} inactive={!item.isActive} disabled={busy} onClick={() => onOpen(item.id)} /></li>)}</ul>}
      </section>
      <section className={`min-w-0 md:overflow-hidden md:rounded-card md:bg-white md:shadow-card ${panel === "list" ? "hidden md:block" : ""}`} aria-labelledby={`${kind}-editor-title`}>
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3 md:mb-0 md:border-b md:border-line md:px-6 md:py-5"><div className="flex min-w-0 flex-wrap items-center gap-2"><h2 id={`${kind}-editor-title`} ref={heading} tabIndex={-1} className="hidden text-xl font-extrabold break-words md:block">{saved ? displayTitle(saved.title) : createLabel}</h2>{saved && <ContentBadge title={saved.title} />}</div><Button variant={showTest ? "default" : "secondary"} className="hidden md:inline-flex" onClick={() => setShowTest(value => !value)}><MessageCircle />{showTest ? "Fechar teste" : "Testar no simulador"}</Button></header>
        <form onSubmit={onSave} className="flex min-h-[620px] flex-col max-md:pb-20">
          <fieldset disabled={busy} className="grid min-w-0 gap-5 md:p-6 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-2 [&_label]:text-sm [&_label]:font-bold [&_textarea]:font-normal [&_input]:font-normal">{children}{actions}</fieldset>
          <footer className="mt-auto flex flex-wrap items-center justify-end gap-3 border-t border-line py-4 md:px-6 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:rounded-t-[24px] max-md:bg-white max-md:px-[18px] max-md:pb-[max(12px,env(safe-area-inset-bottom))] max-md:shadow-float"><p className="mr-auto text-xs text-ink-soft">{dirty ? "Alterações não salvas" : saved ? `Salvo às ${new Date(saved.updatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · rascunho no painel` : "Novo rascunho"}</p><Button variant="ghost" disabled={busy || !dirty} onClick={onDiscard}>Descartar</Button><Button className="max-md:order-first max-md:w-full" type="submit" disabled={busy || conflict || Boolean(saved && !dirty)}><Check />{busy ? "Aguarde…" : "Salvar"}</Button></footer>
        </form>
      </section>
      {showTest && <ContentTestPanel key={saved?.id ?? "new"} title={title} question={question} answer={answer} dirty={dirty || !saved} onClose={() => setShowTest(false)} />}
    </div>
  </div>;
}
