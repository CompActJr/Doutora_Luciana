"use client";

import { useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { Field } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPhone, maskPhone, parsePhone, samePhone } from "@/lib/handoffs";

export function NumberList({ label, hint, empty, max, numbers, disabled, onChange }: {
  label: string; hint: ReactNode; empty: string; max: number; numbers: string[]; disabled?: boolean; onChange: (numbers: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  function add() {
    const phone = parsePhone(draft);
    if (!phone) { setError("Informe o DDD e o número, por exemplo (11) 98765-4321."); return; }
    if (numbers.some(item => samePhone(item, phone))) { setError("Este número já está na lista."); return; }
    if (numbers.length >= max) { setError(`A lista aceita até ${max} números.`); return; }
    onChange([...numbers, phone]); setDraft(""); setError("");
  }
  return <div className="grid gap-3">
    <Field label={label} hint={hint} error={error || undefined}>
      {props => <div className="flex gap-2">
        <Input {...props} type="tel" inputMode="tel" autoComplete="off" placeholder="(11) 98765-4321" disabled={disabled} value={draft}
          onChange={event => { setDraft(maskPhone(event.target.value)); setError(""); }}
          onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(); } }} />
        <Button variant="secondary" className="min-h-12" aria-label={`Adicionar em ${label}`} disabled={disabled || !draft.trim()} onClick={add}><Plus />Adicionar</Button>
      </div>}
    </Field>
    {numbers.length ? <ul aria-label={label} className="flex flex-wrap gap-2">{numbers.map(number => <li key={number} className="flex items-center rounded-full bg-navy-50 pl-4 text-sm font-bold text-navy-900">{formatPhone(number)}
      <button type="button" disabled={disabled} aria-label={`Remover ${formatPhone(number)}`} onClick={() => onChange(numbers.filter(item => item !== number))} className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-navy-100 focus-visible:outline-2"><X aria-hidden="true" className="size-4" /></button></li>)}</ul>
      : <p className="text-xs text-ink-soft">{empty}</p>}
  </div>;
}
