"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Field } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// A API guarda dias soltos (AAAA-MM-DD, até 366). Aqui a doutora escolhe períodos de
// início e fim, e dias seguidos aparecem juntos como um período.
const MAX_DAYS = 366;
const DAY_MS = 86_400_000;
const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
const toDate = (time: number) => new Date(time).toISOString().slice(0, 10);
const br = (date: string) => date.split("-").reverse().join("/");

function expand(start: string, end: string) {
  const days: string[] = [];
  for (let time = toTime(start); time <= toTime(end) && days.length <= MAX_DAYS; time += DAY_MS) days.push(toDate(time));
  return days;
}

function periods(days: string[]) {
  const result: { start: string; end: string; days: string[] }[] = [];
  for (const day of [...days].sort()) {
    const last = result.at(-1);
    if (last && toTime(day) - toTime(last.end) === DAY_MS) { last.end = day; last.days.push(day); }
    else result.push({ start: day, end: day, days: [day] });
  }
  return result;
}

export function DaysOff({ days, disabled, onChange }: { days: string[]; disabled?: boolean; onChange: (days: string[]) => void }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState("");
  function add() {
    const last = end || start;
    if (last < start) { setError("O fim precisa ser no mesmo dia ou depois do início."); return; }
    const next = [...new Set([...days, ...expand(start, last)])].sort();
    if (next.length > MAX_DAYS) { setError(`Cabem até ${MAX_DAYS} dias no total. Remova períodos antigos.`); return; }
    onChange(next); setStart(""); setEnd(""); setError("");
  }
  const list = periods(days);
  return <div className="grid gap-3">
    <Field label="Dias sem atendimento" error={error || undefined} description="Para um dia só, deixe o fim em branco."
      hint="Feriados, férias e folgas. A assistente não oferece vagas em nenhum dia do período, incluindo o início e o fim.">
      {props => <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs font-bold text-ink-soft">Início
          <Input {...props} type="date" disabled={disabled} value={start} onChange={event => { setStart(event.target.value); if (end && event.target.value > end) setEnd(""); setError(""); }} /></label>
        <label className="grid gap-1 text-xs font-bold text-ink-soft">Fim
          <Input type="date" aria-label="Fim do período sem atendimento" disabled={disabled || !start} min={start || undefined} value={end} onChange={event => { setEnd(event.target.value); setError(""); }} /></label>
        <Button variant="secondary" className="min-h-12" aria-label="Adicionar período sem atendimento" disabled={disabled || !start} onClick={add}><Plus />Adicionar</Button>
      </div>}
    </Field>
    {list.length ? <ul aria-label="Dias sem atendimento" className="flex flex-wrap gap-2">{list.map(period => {
      const label = period.start === period.end ? br(period.start) : `${br(period.start)} a ${br(period.end)}`;
      const count = period.days.length > 1 ? ` · ${period.days.length} dias` : "";
      return <li key={period.start} className="flex items-center rounded-full bg-navy-50 pl-4 text-sm font-bold text-navy-900">{label}<span className="ml-1 font-normal text-ink-soft">{count}</span>
        <button type="button" disabled={disabled} aria-label={`Remover ${label}`} onClick={() => onChange(days.filter(day => !period.days.includes(day)))} className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-navy-100 focus-visible:outline-2"><X aria-hidden="true" className="size-4" /></button></li>;
    })}</ul> : <p className="text-xs text-ink-soft">Nenhuma data cadastrada.</p>}
  </div>;
}
