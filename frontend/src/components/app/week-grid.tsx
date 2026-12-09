"use client";

import { DayTimeline, type TimelineAppointment } from "./day-timeline";
import { cn } from "@/lib/utils";

export function WeekGrid({ days, appointments, today, nowMinute, pixelsPerHour = 56, onSelect }: {
  days: readonly { date: string; label: string }[]; appointments: readonly TimelineAppointment[];
  today?: string; nowMinute?: number; pixelsPerHour?: 30 | 56; onSelect?: (id: string) => void;
}) {
  return <div role="region" aria-label="Agenda semanal" tabIndex={0} className="overflow-x-auto rounded-field">
    <div className="grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(160px, 1fr))` }}>
      {days.map((day, index) => <div key={day.date} className={cn("min-w-0 border-r border-line", day.date === today && "bg-ivory-soft")}>
        <h3 className={cn("mb-4 p-3 text-center text-xs font-extrabold text-navy-900", day.date === today && "rounded-t-field bg-gold-500")}>{day.label}</h3>
        <DayTimeline date={day.date} label={day.label} appointments={appointments} today={today} nowMinute={nowMinute} pixelsPerHour={pixelsPerHour} showHours={index === 0} onSelect={onSelect} />
      </div>)}
    </div>
  </div>;
}
