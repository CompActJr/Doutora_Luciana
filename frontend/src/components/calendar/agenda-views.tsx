"use client";

import type { Appointment } from "@dra/contracts";
import { DayTimeline, type TimelineAppointment } from "@/components/app/day-timeline";
import { localDateTime } from "@/lib/calendar";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/app/status-badge";
import { appointmentCategory, appointmentStatusStyles } from "@/lib/appointment-status";

export const dateLabel = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { ...options, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
export const eventTime = (item: Appointment, zone: string) => item.allDay ? "Dia inteiro" : `${localDateTime(item.start, zone).slice(11)} – ${localDateTime(item.end, zone).slice(11)}`;
export const eventsOn = (items: Appointment[], day: string, zone: string) => items.filter(item => item.allDay ? item.start <= day && item.end > day : localDateTime(item.start, zone).slice(0, 10) <= day && localDateTime(new Date(new Date(item.end).getTime() - 1), zone).slice(0, 10) >= day);
const minute = (value: string) => Number(value.slice(11, 13)) * 60 + Number(value.slice(14, 16));

export function AgendaTimeline({ days, items, zone, busy, now, onOpen }: {
  days: string[]; items: Appointment[]; zone: string; busy: boolean; now: string; onOpen: (item: Appointment) => void;
}) {
  const appointments: TimelineAppointment[] = days.flatMap(date => eventsOn(items, date, zone).filter(item => !item.allDay).map(item => {
    const start = localDateTime(item.start, zone), end = localDateTime(item.end, zone);
    return { id: item.id, date, startMinute: start.slice(0, 10) < date ? 0 : minute(start), endMinute: end.slice(0, 10) > date ? 1440 : minute(end), time: eventTime(item, zone), name: item.title, status: item.appointmentStatus };
  }));
  const startHour = Math.max(0, Math.min(8, ...appointments.map(item => Math.floor(item.startMinute / 60))));
  const endHour = Math.min(24, Math.max(18, ...appointments.map(item => Math.ceil(item.endMinute / 60))));
  const hasAllDay = days.some(day => eventsOn(items, day, zone).some(item => item.allDay));
  return <div role="region" aria-label={days.length > 1 ? "Agenda semanal" : "Agenda do dia"} tabIndex={0} className="max-h-[678px] min-w-0 overflow-auto rounded-card bg-white p-5 shadow-card">
    <div className="grid" style={{ gridTemplateColumns: `44px repeat(${days.length}, minmax(${days.length > 1 ? 108 : 240}px, 1fr))` }}>
      <div aria-hidden="true" className="relative" style={{ paddingTop: hasAllDay ? 148 : 72 }}>{Array.from({ length: endHour - startHour + 1 }, (_, index) => <span key={index} className="absolute left-0 text-[10px] font-semibold text-ink-muted" style={{ top: (hasAllDay ? 148 : 72) + index * 56 - 8 }}>{String(startHour + index).padStart(2, "0")}h</span>)}</div>
      {days.map(day => <div key={day} className={cn("min-w-0 border-r border-line", day === now.slice(0, 10) && "bg-ivory-soft")}>
        <h2 className="flex h-[72px] flex-col items-center gap-1 text-xs font-bold text-ink-soft"><span>{dateLabel(day, { weekday: "short" }).replace(".", "")}</span><span className={cn("grid size-9 place-items-center rounded-full text-lg font-extrabold text-navy-900", day === now.slice(0, 10) && "bg-gold-500")}>{Number(day.slice(-2))}</span></h2>
        {hasAllDay && <div className="h-[76px] overflow-y-auto px-1">{eventsOn(items, day, zone).filter(item => item.allDay).map(item => <button key={item.id} type="button" disabled={busy} onClick={() => onOpen(item)} className="mb-1 w-full rounded-[12px] bg-stone-100 p-2 text-left text-xs break-words"><strong>{item.title}</strong><span className="block text-[10px] text-ink-soft">Dia inteiro · Somente visualização</span><span className="mt-1 block"><StatusBadge status={item.appointmentStatus ?? "unclassified"} /></span></button>)}</div>}
        <DayTimeline date={day} label={dateLabel(day, { dateStyle: "full" })} appointments={appointments} today={now.slice(0, 10)} nowMinute={minute(now)} startHour={startHour} endHour={endHour} showHours={false} showEmpty={days.length === 1} disabled={busy} onSelect={id => { const item = items.find(item => item.id === id); if (item) onOpen(item); }} />
      </div>)}
    </div>
  </div>;
}

export function CalendarEventList({ day, items, zone, busy, onOpen }: { day: string; items: Appointment[]; zone: string; busy: boolean; onOpen: (item: Appointment) => void }) {
  const selected = eventsOn(items, day, zone);
  return <section aria-label="Compromissos do dia" className="grid gap-3">
    <h2 className="text-xs font-extrabold tracking-wide text-ink-soft uppercase">{dateLabel(day, { weekday: "long", day: "numeric", month: "long" })} · {selected.length} {selected.length === 1 ? "compromisso" : "compromissos"}</h2>
    {selected.length ? selected.map(item => <button key={item.id} type="button" disabled={busy} onClick={() => onOpen(item)} className="flex min-w-0 items-start gap-3 rounded-card bg-white p-4 text-left">
      <span className="shrink-0 text-xs font-extrabold text-navy-900">{item.allDay ? "Dia inteiro" : localDateTime(item.start, zone).slice(11)}</span><span className={cn("min-w-0 border-l-[3px] pl-3", appointmentStatusStyles[appointmentCategory(item)].border)}><strong className="block text-sm break-words">{item.title}</strong><span className="mt-1 block text-xs text-ink-soft">{eventTime(item, zone)}{item.recurring ? " · Recorrente" : ""}{!item.editable ? " · Somente visualização" : ""}</span><span className="mt-2 block"><StatusBadge status={item.appointmentStatus ?? "unclassified"} /></span></span>
    </button>) : <p className="rounded-card bg-white p-5 text-sm text-ink-soft" role="status">Nenhuma consulta neste dia</p>}
  </section>;
}
