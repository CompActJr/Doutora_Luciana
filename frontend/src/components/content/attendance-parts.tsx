"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { ResponseTemplatesResponse } from "@dra/contracts";
import { AlertTriangle, ChevronRight, Plus, Search, X } from "lucide-react";
import { AttendanceNav } from "@/components/app/attendance-nav";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";

export const isExample = (title: string) => /^\s*\[EXEMPLO\]\s*/i.test(title);
export const displayTitle = (title: string) => title.replace(/^\s*\[EXEMPLO\]\s*/i, "");
export const fieldLabel = "grid min-w-0 gap-2 text-sm font-bold text-ink";

// Uma frase por aba, para deixar claro o papel de cada uma.
const areaHints = {
  known: "As informações e respostas que a assistente usa com os pacientes.",
  assistant: "Como ela se comporta em qualquer conversa.",
  conversations: "Os pacientes que a assistente passou para você.",
};

let cachedInUse: number | undefined;

// A aba mostra o total de assuntos em uso (sem busca ou filtros), lido do campo
// `total` da API. `countsKey` muda após cada mutação bem-sucedida; a leitura
// anterior é abortada para que uma resposta antiga não sobrescreva a recente.
// Falhas viram "—", nunca zero.
export function AttendanceHeading({ kind, action, hidden = false, countsKey = 0 }: { kind: keyof typeof areaHints; action?: ReactNode; hidden?: boolean; countsKey?: number }) {
  const [inUse, setInUse] = useState<number | undefined>(cachedInUse);
  useEffect(() => {
    const controller = new AbortController();
    const show = (total: number | undefined) => { if (!controller.signal.aborted) { cachedInUse = total; setInUse(total); } };
    apiRequest<ResponseTemplatesResponse>("/responses?state=active&page=1", { signal: controller.signal }).then(({ total }) => show(total), () => show(undefined));
    return () => controller.abort();
  }, [countsKey]);
  return <header className={`mb-6 flex flex-wrap items-end justify-between gap-4 ${hidden ? "hidden md:flex" : ""}`}>
    <div className="flex w-full items-center justify-between gap-3 md:w-auto"><div><h1 className="text-[26px] font-extrabold tracking-tight text-navy-900 md:text-[34px]">Atendimento</h1><p className="mt-1 text-sm text-ink-soft">{areaHints[kind]}</p></div><div className="md:hidden">{action}</div></div>
    <AttendanceNav inUse={inUse} />
  </header>;
}

export function ContentBadge({ title, inUse }: { title: string; inUse: boolean }) {
  return <>{isExample(title) && <StatusBadge status="example" />}<StatusBadge status={inUse ? "in_use" : "off"} /></>;
}

export function ExampleNotice({ count, onReview }: { count: number; onReview: () => void }) {
  if (!count) return null;
  return <div className="mb-6 hidden items-center gap-3 rounded-card bg-gold-50 px-4 py-3 text-sm text-gold-700 md:flex"><span className="flex size-9 shrink-0 items-center justify-center rounded-field bg-gold-500 text-navy-900"><AlertTriangle className="size-5" /></span><p className="flex-1"><strong>{count} {count === 1 ? "assunto é só um exemplo" : "assuntos são só exemplos"}.</strong> Para aproveitar um deles, deixe com as suas palavras e ligue “Usar no atendimento”.</p><button className="font-extrabold underline underline-offset-4" onClick={onReview}>Abrir um exemplo</button></div>;
}

export function LibrarySearch({ search, onSearch, onCreate, createLabel, searchLabel, children }: { search: string; onSearch: (value: string) => void; onCreate: () => void; createLabel: string; searchLabel: string; children: ReactNode }) {
  return <><div className="flex items-center gap-2"><label className="relative min-w-0 flex-1"><Search className="absolute top-3 left-3 size-5 text-ink-muted" /><input className="h-11 w-full rounded-full bg-white pr-3 pl-10 text-sm outline-offset-2 md:bg-ivory" aria-label={searchLabel} placeholder={searchLabel} value={search} onChange={event => onSearch(event.target.value)} /></label><Button size="icon" className="hidden md:inline-flex" aria-label={createLabel} onClick={onCreate}><Plus /></Button></div>{children}</>;
}

export type UseFilter = "all" | "on" | "off";
export function UseFilters({ value, onChange, total, active }: { value: UseFilter; onChange: (value: UseFilter) => void; total: number; active: number }) {
  return <div className="my-3 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filtrar por uso">{([["all", `Todos · ${total}`], ["on", `Em uso · ${active}`], ["off", `Fora de uso · ${total - active}`]] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className="min-h-11 shrink-0 rounded-full bg-white px-3 text-xs font-bold text-ink-soft aria-pressed:bg-navy-900 aria-pressed:text-white md:min-h-8 md:bg-ivory">{label}</button>)}</div>;
}

export function LibraryItem({ title, category, active, disabled, onClick, inUse }: { title: string; category: string; active: boolean; disabled?: boolean; onClick: () => void; inUse: boolean }) {
  return <button disabled={disabled} aria-current={active ? "true" : undefined} onClick={onClick} className="flex min-h-[72px] w-full items-center justify-between gap-2 rounded-field border border-transparent bg-white p-3 text-left aria-current:border-navy-900 aria-current:bg-navy-50 md:aria-current:ring-1 md:aria-current:ring-navy-900"><span className="min-w-0"><strong className="block text-sm font-extrabold break-words text-ink">{displayTitle(title)}</strong><span className="mt-1 flex flex-wrap items-center gap-1"><ContentBadge title={title} inUse={inUse} /><span className="rounded-full bg-stone-100 px-2 text-[10px] font-extrabold text-ink-soft">{category}</span></span></span><ChevronRight className="size-4 shrink-0 text-ink-muted md:hidden" /></button>;
}

export function QuestionChips({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const questions = value.split("\n");
  return <fieldset className="min-w-0"><legend className="mb-2 text-sm font-bold">Como o paciente pergunta</legend><div className="flex flex-wrap gap-2 rounded-field border border-line-strong bg-ivory-soft p-2.5">{questions.map((question, index) => <label key={index} className="flex! min-w-0 max-w-full items-center rounded-full border border-line-strong bg-white pl-3 focus-within:ring-2 focus-within:ring-navy-900"><input aria-label={`Pergunta ${index + 1}`} className="min-h-11 min-w-0 md:min-h-8 bg-transparent text-sm font-medium outline-none" style={{ width: `${Math.min(40, Math.max(12, question.length + 1))}ch`, maxWidth: "100%" }} value={question} maxLength={500} onChange={event => onChange(questions.map((item, i) => i === index ? event.target.value : item).join("\n"))} /><button type="button" aria-label={`Remover pergunta ${index + 1}`} className="flex size-11 shrink-0 items-center justify-center md:size-8" onClick={() => onChange(questions.filter((_, i) => i !== index).join("\n"))}><X className="size-3" /></button></label>)}<button type="button" className="min-h-11 px-2 text-sm md:min-h-9 text-ink-soft" disabled={questions.length >= 20} onClick={() => onChange([...questions, ""].join("\n"))}>+ adicionar pergunta</button></div><p className="mt-2 text-xs text-ink-soft">{questions.filter(text => text.trim()).length} de 20 exemplos. Ajudam a assistente a reconhecer o assunto.</p></fieldset>;
}
