"use client";

import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addDays } from "@/lib/calendar";
import { cn } from "@/lib/utils";

const dateFor = (day: string) => new Date(`${day}T12:00:00Z`);
const formatDate = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { ...options, timeZone: "UTC" }).format(dateFor(day));

export function MonthCalendar({ month, selected, today, counts = {}, week, onSelect, onMonthChange, compact = false }: {
  month: string; selected?: string; today?: string; counts?: Readonly<Record<string, number>>;
  week?: { from: string; to: string }; onSelect: (date: string) => void; onMonthChange: (month: string) => void; compact?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const first = `${month}-01`;
  const offset = (dateFor(first).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const focusDate = selected?.startsWith(month) ? selected : today?.startsWith(month) ? today : first;
  function moveMonth(delta: number) {
    const date = dateFor(first); date.setUTCMonth(date.getUTCMonth() + delta);
    onMonthChange(date.toISOString().slice(0, 7));
  }
  return <div ref={root} className="min-w-0" aria-label="Calendário mensal">
    <div className="mb-3 flex items-center justify-between gap-2">
      <Button variant="secondary" size="icon" className={compact ? "md:size-7" : undefined} aria-label="Mês anterior" onClick={() => moveMonth(-1)}><ChevronLeft aria-hidden="true" /></Button>
      <h3 aria-live="polite" className={cn("text-sm font-extrabold text-navy-900 capitalize", compact && "order-first mr-auto")}>{formatDate(first, { month: "long", year: "numeric" })}</h3>
      <Button variant="secondary" size="icon" className={compact ? "md:size-7" : undefined} aria-label="Próximo mês" onClick={() => moveMonth(1)}><ChevronRight aria-hidden="true" /></Button>
    </div>
    <div className="overflow-x-auto"><div className={cn("grid grid-cols-7 text-center md:min-w-0", compact ? "min-w-0" : "min-w-[308px]")}>
      {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map(day => <span key={day} className="py-2 text-[11px] font-bold text-ink-soft">{day}</span>)}
      {Array.from({ length: offset }, (_, index) => <span key={`empty-${index}`} aria-hidden="true" />)}
      {Array.from({ length }, (_, index) => {
        const date = addDays(first, index);
        const count = counts[date] ?? 0;
        const active = selected === date;
        const current = today === date;
        const sunday = dateFor(date).getUTCDay() === 0;
        return <button key={date} type="button" data-date={date} tabIndex={date === focusDate ? 0 : -1} aria-pressed={active}
          aria-current={current ? "date" : undefined} aria-label={`${formatDate(date, { day: "numeric", month: "long", year: "numeric" })}${count > 0 ? `, ${count} consulta${count > 1 ? "s" : ""}` : ""}`}
          onClick={() => onSelect(date)} onKeyDown={event => {
            const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -((dateFor(date).getUTCDay() + 6) % 7), End: 6 - ((dateFor(date).getUTCDay() + 6) % 7) };
            if (!(event.key in offsets)) return;
            event.preventDefault(); const next = addDays(date, offsets[event.key]);
            if (next.slice(0, 7) !== month) onMonthChange(next.slice(0, 7));
            onSelect(next);
            requestAnimationFrame(() => root.current?.querySelector<HTMLButtonElement>(`[data-date="${next}"]`)?.focus());
          }}
          className={cn("relative flex min-h-11 min-w-0 cursor-pointer items-center justify-center rounded-field text-xs font-semibold text-ink hover:bg-navy-50 md:min-h-9", compact && "md:min-h-8", sunday && "text-ink-muted", week && date >= week.from && date <= week.to && "bg-stone-100", current && "bg-gold-500 text-navy-900 hover:bg-gold-100", active && "bg-navy-900 text-white hover:bg-navy-800")}>
          {index + 1}{count > 0 && <span aria-hidden="true" className="absolute bottom-1 size-1 rounded-full bg-gold-500" />}
        </button>;
      })}
    </div></div>
  </div>;
}
