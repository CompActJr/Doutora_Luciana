import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import type { Environment } from "../../config/env.js";
import type { createDatabase } from "../../plugins/database.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AccessError } from "../users/service.js";
import { decryptToken } from "../calendar/crypto.js";
import { CalendarAuthError, publicAppointment, type GoogleCalendarProvider, type GoogleEvent } from "../calendar/google.js";
import { appointmentState, appointmentStateKey, appointmentStatusPatch, readAppointmentStatus } from "../calendar/appointment-status.js";
import { localToInstant } from "../calendar/time.js";
import { datePlus, localDate, schedulingPolicySchema, slotsForDay } from "./policy.js";

type Database = ReturnType<typeof createDatabase>;
export const calendarDecisionSchema = z.strictObject({
  action: z.enum(["none", "availability", "list", "book", "reschedule", "cancel", "confirm"]),
  date: z.string(), start: z.string(), eventId: z.string(), name: z.string().max(80),
});
export type CalendarDecision = z.infer<typeof calendarDecisionSchema>;
export const pendingSchema = z.strictObject({
  action: z.enum(["book", "reschedule", "cancel", "confirm"]), eventId: z.string(), etag: z.string(),
  start: z.string(), name: z.string(), operationId: z.string(),
  revision: z.number(), generation: z.string(), calendarId: z.string(), policyRevision: z.number(), expiresAt: z.number(),
});
export type PendingBooking = z.infer<typeof pendingSchema>;
export const patientKey = (secret: string, key: string) => createHmac("sha256", secret).update(key).digest("hex");
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export function informationOnly(text: string) {
  const value = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (/\b(nao quero|nao e para|estou pensando em|se eu)\s+(cancelar|remarcar|reagendar|agendar|confirmar|desmarcar)\b/.test(value)) return true;
  return /\b(quanto tempo|quanto custa|qual o valor|como funciona|politica de|com que antecedencia|quantas horas|ate quando)\b/.test(value)
    || (/\b(prazo|antecedencia|multa|taxa)\b/.test(value) && (value.includes("?") || /\b(qual|quais|quanto|tem|existe|saber)\b/.test(value)));
}

export class NoticeExpired extends AccessError {
  constructor(hours: number) {
    super(409, 'Faltam menos de ' + hours + 'h para a consulta. Não alterei seu horário. Vou encaminhar seu pedido à Dra. Luciana.');
  }
}

export function affirmative(text:string,action?:PendingBooking["action"]){
  const answer=text.trim().toLowerCase().replace(/[.!\s]+$/,"");
  if (["sim","confirmo"].includes(answer)) return true;
  if (["confirmar","pode confirmar"].includes(answer)) return action !== "cancel" && action !== "reschedule";
  return action!==undefined&&answer===({book:"pode agendar",confirm:"pode confirmar",cancel:"pode cancelar",reschedule:"pode remarcar"})[action];
}
export const negative = (text: string) => /^(n[aã]o|desisto|deixa pra l[aá]|n[aã]o confirmar)[.!\s]*$/i.test(text.trim());

export function createScheduling(database: Database, env: Environment, google?: GoogleCalendarProvider) {
  async function connected() {
    if (!google || !env.GOOGLE_CALENDAR_TOKEN_KEY) throw new AccessError(503, "Agenda indisponível. Vou pedir ajuda à doutora.");
    const c = await database.calendarConnection.findUnique({ where: { id: "clinic" } });
    if (!c?.calendarId || c.needsReconnect) throw new AccessError(409, "A agenda precisa ser conectada no painel.");
    try {
      const { accessToken } = await google.refresh(decryptToken(c.refreshTokenCipher, env.GOOGLE_CALENDAR_TOKEN_KEY));
      return { c: { ...c, calendarId: c.calendarId }, token: accessToken, google };
    } catch (e) {
      if (e instanceof CalendarAuthError) await database.calendarConnection.updateMany({ where: { id: "clinic", generation: c.generation }, data: { needsReconnect: true } });
      throw e;
    }
  }
  async function settings() {
    const s = await database.automationSettings.findUnique({ where: { id: "clinic" } });
    if (!s?.enabled || !s.schedulingEnabled) throw new AccessError(409, "O agendamento automático está desligado.");
    const policy = schedulingPolicySchema.parse(s.policy);
    if (!policy.intervals.length) throw new AccessError(409, "A doutora precisa definir o expediente no painel.");
    return { s, policy };
  }
  const label = (start: string, zone: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: zone, dateStyle: "short", timeStyle: "short" }).format(new Date(start));
  function owned(e: GoogleEvent, owner: string) { return e.extendedProperties?.private?.draPatientKey === owner; }
  async function list(owner: string) {
    const { c, token, google } = await connected();
    const { policy } = await settings();
    const now = new Date();
    const events = await google.events(token, c.calendarId, now.toISOString(), localToInstant(`${datePlus(localDate(now,c.timeZone),policy.horizonDays+1)}T00:00`,c.timeZone).toISOString());
    return { c, events: events.filter(e => owned(e,owner) && e.status !== "cancelled" && readAppointmentStatus(e).appointmentStatus !== "cancelled") };
  }
  async function context(owner: string) {
    const {c, events} = await list(owner);
    return { today: localDate(new Date(), c.timeZone), timeZone: c.timeZone, appointments: events.map(e => ({ id:e.id, start:e.start.dateTime, status:readAppointmentStatus(e).appointmentStatus })) };
  }
  async function prepare(d: CalendarDecision, owner: string, operationId: string): Promise<{ text: string; pending?: PendingBooking; outcome?:"empty"|"missing" }> {
    const {s,policy} = await settings();
    const {c,token,google} = await connected();
    if (d.action === "list") {
      const {events} = await list(owner);
      return {outcome:events.length?undefined:"empty",text: events.length ? events.map(e => `Consulta em ${label(e.start.dateTime!,c.timeZone)}.`).join("\n") : "Não encontrei consulta vinculada a este WhatsApp na agenda atual. Se foi marcada por outro canal, a doutora pode conferir."};
    }
    if (d.action === "availability") {
      if(!d.date)return {outcome:"missing",text:"Para qual data você quer consultar horários?"};
      const date = z.iso.date().parse(d.date);
      const events = await google.events(token,c.calendarId,localToInstant(`${date}T00:00`,c.timeZone).toISOString(),localToInstant(`${datePlus(date,1)}T00:00`,c.timeZone).toISOString());
      const slots = slotsForDay(date,c.timeZone,policy,events);
      return {outcome:slots.length?undefined:"empty",text:slots.length ? `Horários disponíveis (${c.timeZone}):\n${slots.slice(0,3).map(v=>label(v,c.timeZone)).join("\n")}\nQual você prefere? A reserva depende de nova verificação.` : "Não há horários disponíveis nessa data dentro do expediente e da antecedência configurados. Qual outra data você prefere?"};
    }
    if (!["book","reschedule","cancel","confirm"].includes(d.action)) return {text:"Qual operação deseja realizar?"};
    let source: GoogleEvent | undefined;
    if (d.action !== "book") {
      if (!d.eventId) {
        const {events}=await list(owner);
        if(!events.length)throw new AccessError(409,"A doutora precisa conferir esta consulta, que não está vinculada ao WhatsApp na agenda atual.");
        return {text:`Qual consulta deseja alterar?\n${events.map(e=>label(e.start.dateTime!,c.timeZone)).join("\n")}`};
      }
      source = await google.event(token,c.calendarId,d.eventId);
      if (!owned(source,owner) || !publicAppointment(source).editable || source.status === "cancelled" || ["cancelled","no_show"].includes(readAppointmentStatus(source).appointmentStatus??"") || Date.parse(source.start.dateTime!) <= Date.now()) throw new AccessError(409,"Não foi possível alterar esta consulta automaticamente. A doutora precisa conferir.");
      if (["cancel","reschedule"].includes(d.action) && Date.parse(source.start.dateTime!) - Date.now() < policy.cancellationNoticeHours*3600000) throw new NoticeExpired(policy.cancellationNoticeHours);
    }
    if(["book","reschedule"].includes(d.action)&&!d.start){
      if(d.date)return prepare({...d,action:"availability"},owner,operationId);
      return {text:"Para qual data você gostaria de consultar horários?"};
    }
    const start = ["book","reschedule"].includes(d.action) ? localToInstant(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).parse(d.start),c.timeZone).toISOString() : source!.start.dateTime!;
    if (["book","reschedule"].includes(d.action)) {
      if (d.action === "book" && d.name.trim().length < 2) return {text:"Qual é o seu nome para marcar a consulta?"};
      const date = localDate(new Date(start),c.timeZone);
      const events = await google.events(token,c.calendarId,localToInstant(`${date}T00:00`,c.timeZone).toISOString(),localToInstant(`${datePlus(date,1)}T00:00`,c.timeZone).toISOString());
      if (!slotsForDay(date,c.timeZone,policy,events,new Date(),source?.id).includes(start)) throw new AccessError(409,"Esse horário não está disponível. Podemos consultar outro horário.");
    }
    const action = d.action as PendingBooking["action"];
    const pending: PendingBooking = {action,eventId:source?.id??"",etag:source?.etag??"",start,name:d.name.trim(),operationId,revision:c.revision,generation:c.generation,calendarId:c.calendarId,policyRevision:s.revision,expiresAt:Date.now()+10*60000};
    if (action === "cancel") return {text: "Você confirma que deseja cancelar a consulta de " + label(start,c.timeZone) + "? Responda apenas Sim ou Não.", pending};
    if (action === "reschedule") return {text: "Você confirma que deseja remarcar a consulta de " + label(source!.start.dateTime!,c.timeZone) + " para " + label(start,c.timeZone) + "? Responda apenas Sim ou Não.", pending};
    const verb = {book:"agendar uma consulta",confirm:"confirmar sua presença"}[action];
    return {text:`Você confirma que deseja ${verb} para ${label(start,c.timeZone)}${action === "book" ? `, com duração de ${policy.durationMinutes} minutos, em nome de ${pending.name}` : ""}? Responda apenas Sim ou Não.`,pending};
  }
  async function commit(raw: unknown, owner: string, beforeWrite?: (tx: Prisma.TransactionClient) => Promise<void>) {
    const p = pendingSchema.parse(raw);
    if (p.expiresAt < Date.now()) throw new AccessError(409,"A confirmação expirou. Vamos consultar o horário novamente.");
    return database.$transaction(async tx=> {
      // Mesmo bloqueio das alterações manuais e da seleção/OAuth da agenda.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(773946201)::text`;
      if(p.expiresAt<Date.now())throw new AccessError(409,"A confirmação expirou. Consulte os horários novamente.");
      const {s,policy} = await settings(); const {c,token,google} = await connected();
      if (c.revision !== p.revision || c.generation !== p.generation || c.calendarId !== p.calendarId || s.revision !== p.policyRevision) throw new AccessError(409,"A agenda ou suas regras mudaram no painel. Consulte os horários novamente.");
      await beforeWrite?.(tx);
      const start = new Date(p.start), end = new Date(start.getTime()+policy.durationMinutes*60000);
      const body = {start:{dateTime:start.toISOString(),timeZone:c.timeZone},end:{dateTime:end.toISOString(),timeZone:c.timeZone}};
      const op = digest(`${owner}:${p.operationId}`);
      let source: GoogleEvent | undefined;
      const id = p.action === "book" ? digest(`${c.generation}:${c.calendarId}:bot:${op}`) : p.eventId;
      try {
        source = await google.event(token,c.calendarId,id);
        if (owned(source,owner) && source.extendedProperties?.private?.draLastOperation === op) return "Operação já realizada. Sua solicitação foi concluída.";
        if(p.action === "book") throw new AccessError(409,"A consulta desta tentativa mudou. A doutora precisa conferir.");
      } catch(e){if(!(p.action === "book" && e instanceof AccessError && e.statusCode===404))throw e;}
      if (p.action !== "book" && (!source || !owned(source,owner) || source.etag !== p.etag || !publicAppointment(source).editable || source.status === "cancelled" || ["cancelled","no_show"].includes(readAppointmentStatus(source).appointmentStatus??""))) throw new AccessError(409,"A consulta mudou. Consulte novamente antes de confirmar.");
      if (["book","reschedule"].includes(p.action)) {
        const date=localDate(start,c.timeZone);
        const events=await google.events(token,c.calendarId,localToInstant(`${date}T00:00`,c.timeZone).toISOString(),localToInstant(`${datePlus(date,1)}T00:00`,c.timeZone).toISOString());
        if(!slotsForDay(date,c.timeZone,policy,events,new Date(),source?.id).includes(p.start)) throw new AccessError(409,"O horário foi ocupado ou deixou de estar disponível. Escolha outro horário.");
      }
      if (source && Date.parse(source.start.dateTime!) <= Date.now()) throw new AccessError(409,"A consulta já começou. A doutora precisa conferir.");
      if (source && ["cancel","reschedule"].includes(p.action) && Date.parse(source.start.dateTime!)-Date.now()<policy.cancellationNoticeHours*3600000) throw new NoticeExpired(policy.cancellationNoticeHours);
      await beforeWrite?.(tx);
      try {
      if(p.action === "book") {
        await google.insert(token,c.calendarId,{...body,id,summary:`Consulta - ${p.name}`.slice(0,120),description:"Agendada pela assistente do painel.",extendedProperties:{private:{draPatientKey:owner,draLastOperation:op,[appointmentStateKey]:appointmentState(id,"waiting",body)}}});
      } else {
        const status = p.action === "cancel" ? "cancelled" : p.action === "confirm" ? "confirmed" : "waiting";
        const patch=appointmentStatusPatch(source!,status,p.action === "reschedule" ? body : undefined);
        await google.update(token,c.calendarId,id,p.etag,{...(p.action === "reschedule" ? body : {}),...patch,extendedProperties:{private:{...patch.extendedProperties?.private,draLastOperation:op}}});
      }
      } catch(error) {
        // Após timeout, uma leitura pelo ID determinístico pode comprovar a escrita.
        // Nunca repetir a mutação só porque a resposta do Google não chegou.
        const saved=await google.event(token,c.calendarId,id).catch(()=>null);
        if(!saved||!owned(saved,owner)||saved.extendedProperties?.private?.draLastOperation!==op)throw error;
      }
      return {book:`Consulta agendada para ${label(p.start,c.timeZone)}.`,reschedule:`Consulta remarcada para ${label(p.start,c.timeZone)}.`,cancel:"Sua consulta foi cancelada. O registro permanece na agenda da doutora.",confirm:"Sua presença foi confirmada."}[p.action];
    },{maxWait:10000,timeout:90000});
  }
  return {context,prepare,commit};
}
