import assert from "node:assert/strict";
import { test } from "node:test";
import { appointmentState, appointmentStateKey, appointmentStatusPatch, readAppointmentStatus } from "../src/modules/calendar/appointment-status.js";
import { publicAppointment, createGoogleCalendarProvider, type GoogleEvent } from "../src/modules/calendar/google.js";

const timing = { start: { dateTime: "2020-01-06T12:00:00Z", timeZone: "America/Sao_Paulo" }, end: { dateTime: "2020-01-06T13:00:00Z", timeZone: "America/Sao_Paulo" } };
const now = new Date("2020-01-07T12:00:00Z");

test("HML-02 reagendamento só remove situação que existe", () => {
  const moved = { start: { dateTime: "2020-01-06T14:00:00Z" }, end: { dateTime: "2020-01-06T15:00:00Z" } };
  for (const recurringEventId of [undefined, "serie"]) {
    const source = { ...event(), recurringEventId };
    for (const extendedProperties of [undefined, { private: { extra: "preservar" } }]) {
      assert.deepEqual(appointmentStatusPatch({ ...source, extendedProperties }, null, moved), {});
    }
    assert.deepEqual(appointmentStatusPatch(source, null, moved), { extendedProperties: { private: { [appointmentStateKey]: null } } });
  }
});
const event = (status: "waiting" | "confirmed" | "cancelled" | "no_show" = "confirmed"): GoogleEvent => ({ id: "testinstance", etag: '"v1"', ...timing, extendedProperties: { private: { draPayloadHash: "preserve", [appointmentStateKey]: appointmentState("testinstance", status, timing, now) } } });

test("situação administrativa não deriva de evento confirmado, convite aceito ou tempo passado", () => {
  const source = { ...timing, id: "legacy", etag: '"v1"', status: "confirmed", attendees: [{ email: "fixture@example.invalid" }] };
  assert.equal(publicAppointment(source).appointmentStatus, null);
  assert.equal(publicAppointment(event("waiting")).appointmentStatus, "waiting");
  for (const status of ["waiting", "confirmed", "cancelled", "no_show"] as const) assert.equal(readAppointmentStatus(event(status)).appointmentStatus, status);
});

test("metadados ausentes, inválidos, de outra ocorrência ou horário não confirmam a consulta", () => {
  const source = event();
  const raw = source.extendedProperties!.private![appointmentStateKey];
  for (const bad of ["{", "x".repeat(1025), JSON.stringify({ ...JSON.parse(raw), v: 9 }), JSON.stringify({ ...JSON.parse(raw), status: "invented" })]) {
    assert.equal(readAppointmentStatus({ ...source, extendedProperties: { private: { [appointmentStateKey]: bad } } }).statusIssue, "invalid");
  }
  assert.equal(readAppointmentStatus({ ...source, id: "otherinstance" }).statusIssue, "event_mismatch");
  assert.equal(readAppointmentStatus({ ...source, start: { dateTime: "2020-01-06T13:00:00Z" } }).statusIssue, "schedule_changed");
  assert.equal(readAppointmentStatus({ ...source, start: { dateTime: "2020-01-06T09:00:00-03:00" } }).appointmentStatus, "confirmed");
});

test("editar notas preserva estado; reagendar exige confirmação e reabertura de estado terminal", () => {
  assert.deepEqual(appointmentStatusPatch(event(), undefined, timing, now), {});
  const moved = { ...timing, start: { ...timing.start, dateTime: "2020-01-06T14:00:00Z" }, end: { ...timing.end, dateTime: "2020-01-06T15:00:00Z" } };
  const patch = appointmentStatusPatch(event(), undefined, moved, now);
  assert.equal(JSON.parse(patch.extendedProperties!.private[appointmentStateKey]!).status, "waiting");
  assert.equal(JSON.parse(appointmentStatusPatch(event(), "confirmed", moved, now).extendedProperties!.private[appointmentStateKey]!).status, "confirmed");
  for (const status of ["no_show"] as const) {
    assert.throws(() => appointmentStatusPatch(event(status), undefined, moved, now), /Corrija/);
    assert.throws(() => appointmentStatusPatch(event(status), status, moved, now), /Corrija/);
    assert.ok(appointmentStatusPatch(event(status), "waiting", moved, now).extendedProperties);
  }
});

test("limpar só afeta a chave própria; mesmo estado é no-op; IDs longos cabem no metadado", () => {
  assert.deepEqual(appointmentStatusPatch(event(), "confirmed", undefined, now), {});
  assert.deepEqual(appointmentStatusPatch(event(), null), { extendedProperties: { private: { [appointmentStateKey]: null } } });
  const raw = appointmentState("a".repeat(1024), "waiting", timing, now);
  assert.ok(raw.length < 1024);
  assert.equal(readAppointmentStatus({ ...event(), id: "a".repeat(1024), extendedProperties: { private: { [appointmentStateKey]: raw } } }).appointmentStatus, "waiting");
});

test("falta usa relógio do servidor e início; cancelamento pode ocorrer antes da consulta", () => {
  const before = new Date("2020-01-06T11:59:59Z");
  for (const status of ["no_show"] as const) {
    assert.throws(() => appointmentState("test", status, timing, before), /após o início/);
    assert.doesNotThrow(() => appointmentState("test", status, timing, new Date(timing.start.dateTime)));
  }
  assert.doesNotThrow(() => appointmentState("test", "cancelled", timing, before));
});

test("cancelamento libera horário, reativação recupera bloqueio e concluída legada não vira cancelada", () => {
  const patch = appointmentStatusPatch(event(), "cancelled", undefined, now);
  assert.equal(patch.transparency, "transparent");
  const cancelled = { ...event("cancelled"), transparency: "transparent" };
  assert.equal(appointmentStatusPatch(cancelled, "waiting", undefined, now).transparency, "opaque");
  assert.equal(appointmentStatusPatch(cancelled, null).transparency, "opaque");
  assert.deepEqual(appointmentStatusPatch(cancelled, "cancelled"), {});
  assert.equal(readAppointmentStatus({ ...cancelled, start: { dateTime: "2020-01-06T14:00:00Z" } }).appointmentStatus, "cancelled");
  const legacy = event();
  const state = JSON.parse(legacy.extendedProperties!.private![appointmentStateKey]);
  legacy.extendedProperties!.private![appointmentStateKey] = JSON.stringify({ ...state, status: "done" });
  assert.equal(readAppointmentStatus(legacy).appointmentStatus, null);
  assert.equal(readAppointmentStatus(legacy).statusIssue, "invalid");
});

test("adaptador aceita tombstone cancelado e PATCH parcial sem mudar título, horário ou convites", async () => {
  let sent: RequestInit | undefined;
  const provider = createGoogleCalendarProvider("fixture", "fixture", async (_url, init) => {
    sent = init;
    return Response.json(init?.method === "PATCH" ? event() : { id: "removed", status: "cancelled" });
  });
  assert.equal(publicAppointment(await provider.event("fixture", "calendar", "removed")).editable, false);
  await provider.update("fixture", "calendar", "testinstance", '"v1"', appointmentStatusPatch(event(), null));
  assert.equal((sent!.headers as Record<string, string>)["If-Match"], '"v1"');
  assert.deepEqual(JSON.parse(sent!.body as string), { extendedProperties: { private: { [appointmentStateKey]: null } } });
});
