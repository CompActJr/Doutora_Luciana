"use client";

import { useState, type FormEvent, type ReactNode, type Ref } from "react";
import { ArrowLeft, Check, MessageCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AttendanceHeading, ContentBadge, ExampleNotice, LibraryItem, LibrarySearch, UseFilters, displayTitle, isExample, type UseFilter } from "./attendance-parts";
import { ContentTestPanel } from "./content-test-panel";

type Item = { id: string; title: string; category: string; isActive: boolean; updatedAt: string };
export function AttendanceEditor({ items, saved, loading, listError, busy, conflict, dirty, title, answer, question, panel, onBack, onOpen, onCreate, onSave, onDiscard, onRetry, search, onSearch, suggestions, children, heading, error, notice, countsKey }: {
  countsKey: number; items: Item[]; saved: Item | null; loading: boolean; listError: string; busy: boolean; conflict: boolean; dirty: boolean;
  title: string; answer: string; question?: string; panel: "list" | "editor"; onBack: () => void; onOpen: (id: string) => void; onCreate: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void; onDiscard: () => void; onRetry: () => void; search: string; onSearch: (value: string) => void;
  suggestions?: ReactNode; children: ReactNode; heading: Ref<HTMLHeadingElement>; error?: ReactNode; notice?: string;
}) {
  const [showTest, setShowTest] = useState(false);
  const [use, setUse] = useState<UseFilter>("all");
  const examples = items.filter(item => isExample(item.title));
  const active = items.filter(item => item.isActive).length;
  const visible = items.filter(item => use === "all" || item.isActive === (use === "on"));
  const inUse = Boolean(saved?.isActive);
  return <div data-testid="responses" data-panel={panel} data-attendance-editor={panel !== "list" ? "" : undefined}>
    <AttendanceHeading kind="known" countsKey={countsKey} hidden={panel !== "list"} action={<Button size="icon" aria-label="Novo assunto" disabled={busy} onClick={onCreate}><Plus /></Button>} />
    <ExampleNotice count={examples.length} onReview={() => onOpen((examples.find(item => item.id !== saved?.id) ?? examples[0]).id)} />
    <div className={`mb-4 items-center justify-between gap-2 ${panel === "list" ? "hidden" : "flex md:hidden"}`}><Button variant="secondary" size="icon" aria-label="Voltar aos assuntos" onClick={onBack}><ArrowLeft /></Button><strong>{saved ? "Editar assunto" : "Novo assunto"}</strong><Button variant="secondary" size="icon" aria-label="Testar no simulador" onClick={() => setShowTest(true)}><MessageCircle /></Button></div>
    {error}{notice && <p className="mb-4 text-sm text-success-700" role="status">{notice}</p>}
    <div className={`grid min-w-0 items-start gap-5 md:grid-cols-[260px_minmax(0,1fr)] ${showTest ? "xl:grid-cols-[minmax(240px,1fr)_minmax(0,1.75fr)_348px]" : "xl:grid-cols-[332px_minmax(0,1fr)]"}`} aria-busy={busy}>
      <section className={`min-w-0 md:min-h-[708px] md:max-h-[940px] md:overflow-y-auto md:rounded-card md:bg-white md:p-4 md:shadow-card ${panel === "list" ? "" : "hidden md:block"}`} aria-label="Assuntos cadastrados">
        <LibrarySearch search={search} onSearch={onSearch} onCreate={onCreate} createLabel="Novo assunto" searchLabel="Buscar assuntos"><UseFilters value={use} onChange={setUse} total={items.length} active={active} /></LibrarySearch>
        {suggestions}
        {loading ? <p className="p-3 text-sm" role="status">Carregando…</p> : listError ? <div role="alert"><p>{listError}</p><Button variant="secondary" onClick={onRetry}>Tentar novamente</Button></div> : !visible.length ? <div className="p-3 text-sm text-ink-soft"><h2>Nenhum assunto encontrado</h2><p>{search || use !== "all" ? "Ajuste a busca ou o filtro." : "Cadastre o primeiro assunto."}</p><Button variant="ghost" onClick={onCreate}>Novo assunto</Button></div> : <ul className="grid gap-2">{visible.map(item => <li key={item.id}><LibraryItem title={item.title} category={item.category} active={saved?.id === item.id} inUse={item.isActive} disabled={busy} onClick={() => onOpen(item.id)} /></li>)}</ul>}
      </section>
      <section className={`min-w-0 md:overflow-hidden md:rounded-card md:bg-white md:shadow-card ${panel === "list" ? "hidden md:block" : ""}`} aria-labelledby="content-editor-title">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3 md:mb-0 md:border-b md:border-line md:px-6 md:py-5"><div className="flex min-w-0 flex-wrap items-center gap-2"><h2 id="content-editor-title" ref={heading} tabIndex={-1} className="hidden text-xl font-extrabold break-words md:block">{saved ? displayTitle(saved.title) : "Novo assunto"}</h2>{saved && <ContentBadge title={saved.title} inUse={inUse} />}</div><Button variant={showTest ? "default" : "secondary"} className="hidden md:inline-flex" onClick={() => setShowTest(value => !value)}><MessageCircle />{showTest ? "Fechar teste" : "Testar no simulador"}</Button></header>
        <form onSubmit={onSave} className="flex min-h-[620px] flex-col max-md:pb-20">
          <fieldset disabled={busy} className="grid min-w-0 gap-5 md:p-6 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-2 [&_label]:text-sm [&_label]:font-bold [&_textarea]:font-normal [&_input]:font-normal">{children}</fieldset>
          <footer className="mt-auto flex flex-wrap items-center justify-end gap-3 border-t border-line py-4 md:px-6 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:rounded-t-[24px] max-md:bg-white max-md:px-[18px] max-md:pb-[max(12px,env(safe-area-inset-bottom))] max-md:shadow-float"><p className="mr-auto text-xs text-ink-soft">{dirty ? "Alterações não salvas" : saved ? `Salvo às ${new Date(saved.updatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · ${inUse ? "em uso" : "fora do atendimento"}` : "Novo assunto"}</p><Button variant="ghost" disabled={busy || !dirty} onClick={onDiscard}>Descartar</Button><Button className="max-md:order-first max-md:w-full" type="submit" disabled={busy || conflict || Boolean(saved && !dirty)}><Check />{busy ? "Aguarde…" : "Salvar"}</Button></footer>
        </form>
      </section>
      {showTest && <ContentTestPanel key={saved?.id ?? "new"} title={title} question={question} answer={answer} dirty={dirty || !saved} inUse={inUse} onClose={() => setShowTest(false)} />}
    </div>
  </div>;
}
