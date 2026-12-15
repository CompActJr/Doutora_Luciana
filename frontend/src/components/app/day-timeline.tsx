"use client";

import type { CSSProperties } from "react";
import { WhatsAppLink, whatsappHref } from "./whatsapp-link";
import type { AppointmentStatus } from "./appointment-item";
import { cn } from "@/lib/utils";
import { appointmentStatusLabels, appointmentStatusStyles } from "@/lib/appointment-status";

export type TimelineAppointment = {
  id: string; date: string; startMinute: number; endMinute: number;
  time: string; name: string; procedure?: string; status?: AppointmentStatus | null; phone?: string | null;
};

// Overlapping blocks share columns. The visual minimum is included in collisions.
function positions(events: readonly TimelineAppointment[], start: number, end: number, pixelsPerHour: number) {
  const visible = events.filter(e => e.endMinute > e.startMinute && e.endMinute > start && e.startMinute < end)
    .map(event => ({ event, start: Math.max(event.startMinute, start), end: Math.max(Math.min(event.endMinute, end), Math.max(event.startMinute, start) + (event.status === undefined ? 52 : 72) * 60 / pixelsPerHour) }))
    .sort((a, b) => a.start - b.start || a.event.id.localeCompare(b.event.id));
  const result: { event: TimelineAppointment; top: number; height: number; column: number; columns: number }[] = [];
  let group: typeof visible = [];
  let groupEnd = -Infinity;
  function flush() {
    const ends: number[] = [];
    const placed = group.map(item => {
      let column = ends.findIndex(end => end <= item.start);
      if (column < 0) column = ends.length;
      ends[column] = item.end;
      return { event: item.event, column, top: (item.start - start) / 60 * pixelsPerHour, height: (item.end - item.start) / 60 * pixelsPerHour };
    });
    result.push(...placed.map(item => ({ ...item, columns: ends.length })));
    group = [];
  }
  for (const item of visible) {
    if (item.start >= groupEnd) { flush(); groupEnd = item.end; }
    else groupEnd = Math.max(groupEnd, item.end);
    group.push(item);
  }
  flush(); return result;
}

export function DayTimeline({ date, label, appointments, today, nowMinute, startHour = 8, endHour = 18, pixelsPerHour = 56, showHours = true, onSelect, disabled = false, showEmpty = true }: {
  date: string; label: string; appointments: readonly TimelineAppointment[]; today?: string; nowMinute?: number;
  startHour?: number; endHour?: number; pixelsPerHour?: 30 | 56; showHours?: boolean; onSelect?: (id: string) => void; disabled?: boolean; showEmpty?: boolean;
}) {
  const start = startHour * 60, end = endHour * 60;
  const items = positions(appointments.filter(e => e.date === date), start, end, pixelsPerHour);
  const showNow = date === today && nowMinute !== undefined && nowMinute >= start && nowMinute < end;
  const height = Math.max((endHour - startHour) * pixelsPerHour, ...items.map(item => item.top + item.height));
  return <section aria-label={label} className={cn("relative min-w-0", showHours && "pl-12")}>
    <div className="relative" style={{ height }}>
      {Array.from({ length: endHour - startHour + 1 }, (_, index) => <div key={index} className="absolute right-0 left-0 border-t border-line" style={{ top: index * pixelsPerHour }}>
        {showHours && <span className="absolute -top-2 -left-12 text-[10px] text-ink-soft">{String(startHour + index).padStart(2, "0")}:00</span>}
      </div>)}
      {showEmpty && items.length === 0 && <p className="absolute inset-x-2 top-10 text-center text-xs text-ink-soft">Nenhuma consulta neste dia</p>}
      {items.map(({ event, top, height, column, columns }) => {
        const style: CSSProperties = { top, minHeight: height - 2, left: `${column * 100 / columns}%`, width: `calc(${100 / columns}% - 4px)` };
        const content = <><span className="block font-bold break-words">{event.name}</span><span className="mt-1 block text-[10px] break-words">{event.time}{event.procedure ? ` · ${event.procedure}` : ""}</span>{event.status !== undefined && <span className="mt-1 block text-[10px] font-semibold break-words">{appointmentStatusLabels[event.status ?? "unclassified"]}</span>}</>;
        return <article key={event.id} style={style} className={cn("absolute rounded-[12px] border-l-[3px] text-xs", appointmentStatusStyles[event.status ?? "unclassified"].surface, appointmentStatusStyles[event.status ?? "unclassified"].border)}>
          {onSelect ? <button type="button" disabled={disabled} onClick={() => onSelect(event.id)} className={cn("block min-h-[50px] w-full cursor-pointer rounded-[12px] p-2 text-left", whatsappHref(event.phone) && "pr-12")} aria-label={`Abrir consulta de ${event.name}, ${event.time}`}>{content}</button>
            : <div className={cn("p-2", whatsappHref(event.phone) && "pr-12")}>{content}</div>}
          <WhatsAppLink name={event.name} phone={event.phone} className="absolute top-0 right-0" />
        </article>;
      })}
      {showNow && <div aria-label={`Agora, ${String(Math.floor(nowMinute / 60)).padStart(2, "0")}:${String(nowMinute % 60).padStart(2, "0")}`} className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-gold-500" style={{ top: (nowMinute - start) / 60 * pixelsPerHour }}><span className="absolute -top-1.5 size-2 rounded-full bg-gold-500" /></div>}
    </div>
  </section>;
}
