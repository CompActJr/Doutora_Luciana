import { createHash } from "node:crypto";
import { z } from "zod";
import type { Appointment, AppointmentStatus, AppointmentStatusIssue } from "@dra/contracts";
import { AccessError } from "../users/service.js";
import type { GoogleEvent, GoogleEventPatch } from "./google.js";

export const appointmentStatusSchema = z.enum(["waiting", "confirmed", "cancelled", "no_show"]);
export const appointmentStateKey = "draAppointmentState";
const stateSchema = z.strictObject({
  v: z.literal(1), eventKey: z.string().regex(/^[a-f0-9]{64}$/), status: appointmentStatusSchema,
  start: z.iso.datetime(), end: z.iso.datetime(), updatedAt: z.iso.datetime(), source: z.literal("panel"),
});
type PublicState = Pick<Appointment, "appointmentStatus" | "statusUpdatedAt" | "statusSource" | "statusIssue">;
type Timing = { start: { dateTime: string }; end: { dateTime: string } };
const eventKey = (id: string) => createHash("sha256").update(id).digest("hex");
const empty = (statusIssue: AppointmentStatusIssue): PublicState => ({ appointmentStatus: null, statusUpdatedAt: null, statusSource: null, statusIssue });
const sameInstant = (a: string | undefined, b: string | undefined) => Boolean(a && b && Number.isFinite(Date.parse(a)) && Date.parse(a) === Date.parse(b));

export function readAppointmentStatus(event: GoogleEvent): PublicState {
  const raw = event.extendedProperties?.private?.[appointmentStateKey];
  if (raw === undefined) return empty("missing");
  try {
    if (raw.length > 1024) return empty("invalid");
    const parsed = stateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || Date.parse(parsed.data.end) <= Date.parse(parsed.data.start)) return empty("invalid");
    const state = parsed.data;
    if (state.eventKey !== eventKey(event.id)) return empty("event_mismatch");
    if (state.status !== "cancelled" && (!sameInstant(state.start, event.start.dateTime) || !sameInstant(state.end, event.end.dateTime))) return empty("schedule_changed");
    return { appointmentStatus: state.status, statusUpdatedAt: state.updatedAt, statusSource: state.source, statusIssue: null };
  } catch { return empty("invalid"); }
}

export function appointmentState(id: string, status: AppointmentStatus, body: Timing, now = new Date()): string {
  if (status === "no_show" && Date.parse(body.start.dateTime) > now.getTime()) {
    throw new AccessError(400, "Falta só pode ser registrada após o início da consulta.");
  }
  const value = stateSchema.parse({ v: 1, eventKey: eventKey(id), status, start: new Date(body.start.dateTime).toISOString(), end: new Date(body.end.dateTime).toISOString(), updatedAt: now.toISOString(), source: "panel" });
  return JSON.stringify(value);
}

/** Não inferir confirmação de presença a partir do status técnico do Google. */
export function appointmentStatusPatch(source: GoogleEvent, requested: AppointmentStatus | null | undefined, body?: Timing, now = new Date()): GoogleEventPatch {
  const current = readAppointmentStatus(source).appointmentStatus;
  const changedTime = Boolean(body && (!sameInstant(source.start.dateTime, body.start.dateTime) || !sameInstant(source.end.dateTime, body.end.dateTime)));
  if (changedTime && current === "no_show" && (requested === undefined || requested === "no_show")) {
    throw new AccessError(400, "Corrija a situação da consulta antes de reagendar uma falta.");
  }
  const desired = requested === undefined ? (changedTime && current === "confirmed" ? "waiting" : current) : requested;
  if (!changedTime && desired === current && (desired !== null || source.extendedProperties?.private?.[appointmentStateKey] === undefined)) {
    return desired === "cancelled" && source.transparency !== "transparent" ? { transparency: "transparent" } : {};
  }
  const availability = desired === "cancelled" ? { transparency: "transparent" as const } : current === "cancelled" ? { transparency: "opaque" as const } : {};
  if (desired === null) {
    // Estado obsoleto só é apagado por escolha explícita; GET nunca o altera.
    if (requested !== null || source.extendedProperties?.private?.[appointmentStateKey] === undefined) return {};
    return { ...availability, extendedProperties: { private: { [appointmentStateKey]: null } } };
  }
  const timing = body ?? { start: { dateTime: source.start.dateTime! }, end: { dateTime: source.end.dateTime! } };
  return { ...availability, extendedProperties: { private: { [appointmentStateKey]: appointmentState(source.id, desired, timing, now) } } };
}
