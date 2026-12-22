import { z } from "zod";
import { localToInstant } from "../calendar/time.js";
import { readAppointmentStatus } from "../calendar/appointment-status.js";
import type { GoogleEvent } from "../calendar/google.js";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const schedulingPolicySchema = z.strictObject({
  audience: z.enum(["test", "all"]).optional(),
  // Cadastrados em Integrações. Ausente: vale a lista do servidor, até o primeiro salvamento.
  testNumbers: z.array(z.string().regex(/^\d{10,15}$/)).max(20).optional(),
  ignoredNumbers: z.array(z.string().regex(/^\d{10,15}$/)).max(200).optional(),
  durationMinutes: z.number().int().min(15).max(240),
  horizonDays: z.number().int().min(1).max(90),
  minimumNoticeMinutes: z.number().int().min(0).max(10080),
  cancellationNoticeHours: z.number().int().min(0).max(168),
  workingDays: z.array(z.number().int().min(0).max(6)).max(7),
  intervals: z.array(z.strictObject({ day: z.number().int().min(0).max(6), start: clock, end: clock })).max(21),
  daysOff: z.array(z.iso.date()).max(366),
}).superRefine((p, ctx) => {
  for (let i = 0; i < p.intervals.length; i++) {
    const a = p.intervals[i];
    if (a.start >= a.end) ctx.addIssue({ code: "custom", message: "Período inválido", path: ["intervals", i] });
    if (p.intervals.slice(0, i).some(b => a.day === b.day && a.start < b.end && a.end > b.start)) ctx.addIssue({ code: "custom", message: "Períodos sobrepostos", path: ["intervals", i] });
  }
});
/** Números de teste em vigor. A lista salva no painel, mesmo vazia, substitui a do servidor. */
export function testNumbers(policy: unknown, fallback?: string) {
  const saved = (policy as { testNumbers?: unknown } | null | undefined)?.testNumbers;
  return Array.isArray(saved) ? saved.map(String) : (fallback ?? "").split(",").map(item => item.trim()).filter(Boolean);
}
export type SchedulingPolicy = z.infer<typeof schedulingPolicySchema>;
// Configuração inicial fornecida pelo usuário em 15/12/2026; editável pela doutora.
export const emptyPolicy: SchedulingPolicy = { durationMinutes: 60, horizonDays: 30, minimumNoticeMinutes: 480, cancellationNoticeHours: 24, workingDays:[1,2,3,4,5], intervals: [{day:1,start:"10:00",end:"18:00"},{day:2,start:"14:00",end:"18:00"},{day:3,start:"08:30",end:"12:00"},{day:4,start:"08:30",end:"12:00"},{day:5,start:"08:30",end:"18:00"}], daysOff: [] };
export function localDate(now: Date, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const p = Object.fromEntries(parts.map(v => [v.type, v.value])); return `${p.year}-${p.month}-${p.day}`;
}
export function datePlus(date: string, days: number) { return new Date(Date.parse(date + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10); }
export function busy(event: GoogleEvent) { return event.status !== "cancelled" && event.transparency !== "transparent" && readAppointmentStatus(event).appointmentStatus !== "cancelled"; }
export function overlaps(event: GoogleEvent, start: Date, end: Date, zone: string) {
  if (!busy(event)) return false;
  const a = event.start.dateTime ? new Date(event.start.dateTime) : localToInstant(`${event.start.date}T00:00`, zone);
  const b = event.end.dateTime ? new Date(event.end.dateTime) : localToInstant(`${event.end.date}T00:00`, zone);
  return a < end && b > start;
}
export function slotsForDay(date: string, zone: string, p: SchedulingPolicy, events: GoogleEvent[], now = new Date(), except?: string) {
  if (date < localDate(now, zone) || date > datePlus(localDate(now, zone), p.horizonDays) || p.daysOff.includes(date)) return [];
  const day = new Date(`${date}T12:00:00Z`).getUTCDay(), duration = p.durationMinutes * 60000;
  if(!p.workingDays.includes(day))return [];
  return p.intervals.filter(v => v.day === day).sort((a,b) => a.start.localeCompare(b.start)).flatMap(v => {
    const stop = localToInstant(`${date}T${v.end}`, zone).getTime(), slots: string[] = [];
    for (let t = localToInstant(`${date}T${v.start}`, zone).getTime(); t + duration <= stop; t += duration) {
      if (t < now.getTime() + p.minimumNoticeMinutes * 60000) continue;
      if (!events.some(e => e.id !== except && overlaps(e, new Date(t), new Date(t + duration), zone))) slots.push(new Date(t).toISOString());
    } return slots;
  });
}
