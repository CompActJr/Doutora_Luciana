import { bookingUrl } from "../ai/booking-links.js";
import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import type { Environment } from "../../config/env.js";
import type { createDatabase } from "../../plugins/database.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { AccessError } from "../users/service.js";
import { decryptToken } from "../calendar/crypto.js";
import { lockCalendar, syncCalendarZone } from "../calendar/zone-sync.js";
import { CalendarAuthError, publicAppointment, type GoogleCalendarProvider, type GoogleEvent } from "../calendar/google.js";
import { appointmentState, appointmentStateKey, appointmentStatusPatch, readAppointmentStatus } from "../calendar/appointment-status.js";
import { localToInstant } from "../calendar/time.js";
import { busy, datePlus, holiday, localDate, schedulingPolicySchema, siteOn, slotsForDay, type SchedulingPolicy } from "./policy.js";

type Database = ReturnType<typeof createDatabase>;
export type Site = "pelotas" | "cassino";
/** Pedido de alteração já interpretado pela IA. Tudo aqui é conferido de novo antes de virar proposta. */
export type BookingRequest = {
  action: "book" | "reschedule" | "cancel" | "confirm"; site?: Site | null; firstVisit?: boolean | null;
  start: string; eventId: string; name: string; followUp?: string;
  verifiedIds?: string[]; visibleVersions?: { id: string; etag: string }[];
};
export type AvailabilityRequest = {
  site?: Site | null; firstVisit?: boolean | null; from?: string; until?: string; period?: "morning" | "afternoon" | "evening" | null;
  /** Consulta que será remarcada: mantém cidade e duração e não ocupa o próprio horário. */
  eventId?: string; verifiedIds?: string[]; visibleVersions?: { id: string; etag: string }[];
};
export const pendingSchema = z.strictObject({
  action: z.enum(["book", "reschedule", "cancel", "confirm"]), eventId: z.string(), etag: z.string(),
  start: z.string(), name: z.string(), operationId: z.string(),
  site: z.enum(["pelotas","cassino"]).optional(), durationMinutes: z.number().positive().optional(), firstVisit:z.boolean().optional(),
  revision: z.number(), generation: z.string(), calendarId: z.string(), policyRevision: z.number(), expiresAt: z.number(), proof: z.string().optional(),
  // Anotação da assistente sobre o que falta depois desta gravação. Só a IA lê; não altera a operação.
  followUp: z.string().max(300).optional(),
});
export type PendingBooking = z.infer<typeof pendingSchema>;
export const patientKey = (secret: string, key: string) => createHmac("sha256", secret).update(key).digest("hex");
// A chave antiga descartava o nono dígito. Não adivinhar a titularidade desses eventos.
export const whatsappOwner = (secret: string, from: string) => patientKey(secret, "whatsapp:exact:" + from);
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export class NoticeExpired extends AccessError {
  constructor(hours: number) {
    super(409, 'Faltam menos de ' + hours + 'h para a consulta. Não alterei seu horário. Vou encaminhar seu pedido à Dra. Luciana.');
  }
}

export function affirmative(text:string,action?:PendingBooking["action"]){
  const answer=text.trim().toLowerCase().replace(/[.!\s]+$/,"");
  if (/^(?:s+|s+i+u*m+|confirmo|claro que sim)(?:[, ]+por favor)?(?: *👍🏻?)?$/u.test(answer)) return true;
  if (["confirmar","pode confirmar"].includes(answer)) return action !== "cancel" && action !== "reschedule";
  return action!==undefined&&answer===({book:"pode agendar",confirm:"pode confirmar",cancel:"pode cancelar",reschedule:"pode remarcar"})[action];
}
export const negative = (text: string) => /^(n+|n+[aã]+o+|desisto|deixa pra l[aá]|n[aã]o confirmar)[.!\s]*$/i.test(text.trim());

export const conversationWindowMs = 24 * 60 * 60 * 1000;

// A agenda já tem uma pergunta específica. Evite perguntar também como ajudar.
export function calendarGreeting(introduction: string | undefined, history: readonly { role: string }[]) {
  if (history.some(message => message.role === "assistant")) return "";
  const intro = (introduction && !bookingUrl.test(introduction) ? introduction : undefined)?.trim().replace(/\b(?:como (?:posso|poderia) (?:te |lhe )?ajudar|em que posso (?:te |lhe )?ajudar)\s*\?$/iu, "").trim();
  return (intro || "Olá!") + "\n\n";
}

const weekdayName = (date: string) => ["domingo","segunda-feira","terça-feira","quarta-feira","quinta-feira","sexta-feira","sábado"][new Date(date+"T12:00Z").getUTCDay()];
const siteName = (site: Site) => site === "cassino" ? "Cassino" : "Pelotas";
const validStart = (value: string) => z.iso.date().safeParse(value.slice(0,10)).success && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const MAX_DAYS = 6;

export function createScheduling(database: Database, env: Environment, google?: GoogleCalendarProvider, channel: "whatsapp" | "simulador" = "whatsapp") {
  const simulation = channel === "simulador";
  async function connected() {
    if (!google || !env.GOOGLE_CALENDAR_TOKEN_KEY) throw new AccessError(503, "Agenda indisponível. Vou pedir ajuda à doutora.");
    const c = await database.calendarConnection.findUnique({ where: { id: "clinic" } });
    if (!c?.calendarId || c.needsReconnect) throw new AccessError(409, "A agenda precisa ser conectada no painel.");
    try {
      const { accessToken } = await google.refresh(decryptToken(c.refreshTokenCipher, env.GOOGLE_CALENDAR_TOKEN_KEY));
      const current = await syncCalendarZone(database, google, accessToken, { ...c, calendarId: c.calendarId });
      return { c: current, token: accessToken, google };
    } catch (e) {
      if (e instanceof CalendarAuthError) await database.calendarConnection.updateMany({ where: { id: "clinic", generation: c.generation }, data: { needsReconnect: true } });
      throw e;
    }
  }
  async function settings() {
    const s = await database.automationSettings.findUnique({ where: { id: "clinic" } });
    if (!s?.schedulingEnabled || (!simulation && !s.enabled)) throw new AccessError(409, "O agendamento automático está desligado.");
    const policy = schedulingPolicySchema.parse(s.policy);
    if (!policy.intervals.length) throw new AccessError(409, "A doutora precisa definir o expediente no painel.");
    return { s, policy };
  }
  const label = (start: string, zone: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: zone, dateStyle: "short", timeStyle: "short" }).format(new Date(start));
  const ownerField = simulation ? "draSimulatorKey" : "draPatientKey";
  function owned(e: GoogleEvent, owner: string) { const fields = e.extendedProperties?.private;
    return !!owner && fields?.[ownerField] === owner && !fields[simulation ? "draPatientKey" : "draSimulatorKey"]; }
  function proposalProof(secret:string, owner:string, p:PendingBooking) {
    return patientKey(secret, JSON.stringify([ownerField, owner, p.operationId, p.action, p.eventId, p.etag,
      p.start, p.name, p.site, p.firstVisit, p.durationMinutes, p.revision, p.generation, p.calendarId, p.policyRevision, p.expiresAt]));
  }
  async function list(owner: string) {
    const { c, token, google } = await connected();
    const { policy } = await settings();
    const now = new Date();
    const events = await google.events(token, c.calendarId, now.toISOString(), localToInstant(`${datePlus(localDate(now,c.timeZone),policy.horizonDays+1)}T00:00`,c.timeZone).toISOString());
    const mine = events.filter(e => !!e.start.dateTime && !!e.end.dateTime && Date.parse(e.start.dateTime)>Date.now() && owned(e,owner) && e.status !== "cancelled");
    const cancelled = (e: GoogleEvent) => readAppointmentStatus(e).appointmentStatus === "cancelled";
    return { c, events: mine.filter(e => !cancelled(e)), cancelled: mine.filter(cancelled) };
  }
  /** Só o primeiro nome, para ninguém confirmar a alteração da consulta errada. */
  const firstName = (event?: GoogleEvent) => event?.summary?.match(/^Consulta - ([\p{L}\p{M}'’-]+)/u)?.[1] ?? "";
  async function context(owner: string, person: { name?: string | null; said?: string } = {}) {
    const {c, events, cancelled} = await list(owner).catch(error => {
      if (!(error instanceof AccessError) || error.statusCode !== 503) throw error;
      return list(owner); // Uma nova tentativa de leitura, nunca de escrita.
    });
    // Um telefone pode ser usado por uma família. Nunca sugerir nomes ou horários
    // para desambiguar pacientes. O nome só restringe o vínculo já comprovado e
    // precisa ter sido escrito pelo paciente, não apenas informado pela IA.
    const normalize = (s:string) => s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}]+/gu," ").trim();
    const names = events.map(e=>normalize(e.summary?.match(/^Consulta - (.+)$/)?.[1] ?? ""));
    const shared = events.length>1 && (new Set(names).size>1 || names.includes(""));
    const within = (text:string | null | undefined, name:string) => (" "+normalize(text ?? "")+" ").includes(" "+name+" ");
    const mentioned = [...new Set(names.filter(name => name.includes(" ") && within(person.name,name) && within(person.said,name)))];
    // Um vínculo único também não serve para outra pessoa: “cancela a da minha amiga” não alcança a consulta de quem escreve.
    const asked = normalize(person.name ?? "").split(" ").filter(word=>word.length>2);
    const sameName = (name:string) => { const saved=name.split(" ").filter(word=>word.length>2); return !name || asked.every(word=>saved.includes(word)) || saved.every(word=>asked.includes(word)); };
    const otherName = !shared && events.length>0 && asked.length>0 && !names.some(sameName);
    const visible = shared ? events.filter((_,index)=>mentioned.length===1 && names[index]===mentioned[0]) : otherName ? [] : events;
    // Quem cancelou e se arrependeu não precisa repetir cidade e horário. Só quando não há dúvida de quem era.
    const undone = !events.length && new Set(cancelled.map(e=>e.summary)).size===1 && (!asked.length || sameName(normalize(cancelled[0].summary?.replace(/^Consulta - /,"") ?? "")));
    return { cancelled: undone ? cancelled.map(e=>({ patient:firstName(e), start:e.start.dateTime!, site:e.extendedProperties?.private?.draSite })) : [], visibleVersions:visible.map(({id,etag})=>({id,etag})), needsName: shared && !visible.length, otherName,
      ...(shared ? {verifiedIds:visible.map(e=>e.id)} : {}), today: localDate(new Date(), c.timeZone), timeZone: c.timeZone,
      appointments: visible.map(e => ({ id:e.id, patient:firstName(e), start:e.start.dateTime!, site:e.extendedProperties?.private?.draSite, status:readAppointmentStatus(e).appointmentStatus })) };
  }
  // Se a titular trocar o dia do Cassino, não misturar cidades em datas já ocupadas.
  function compatible(day:string, zone:string, events:GoogleEvent[], site:string|undefined, except?:string) {
    return !events.some(e=>{
      const other=e.extendedProperties?.private?.draSite;
      return e.id!==except && (other==="pelotas" || other==="cassino") && other!==site &&
        e.start.dateTime && localDate(new Date(e.start.dateTime),zone)===day && busy(e);
    });
  }
  type Scope = { verifiedIds?: string[]; visibleVersions?: { id: string; etag: string }[] };
  const verified = (d: Scope, event: GoogleEvent) => (!d.verifiedIds || d.verifiedIds.includes(event.id)) &&
    (!d.visibleVersions || d.visibleVersions.some(v=>v.id===event.id && v.etag===event.etag));
  async function linked(d: Scope & { eventId: string }, owner: string, connection: Awaited<ReturnType<typeof connected>>) {
    const source = await connection.google.event(connection.token,connection.c.calendarId,d.eventId);
    if (!verified(d,source) || !owned(source,owner) || !publicAppointment(source).editable || source.status === "cancelled" || ["cancelled","no_show"].includes(readAppointmentStatus(source).appointmentStatus??"") || Date.parse(source.start.dateTime!) <= Date.now())
      throw new AccessError(409,"Não foi possível alterar esta consulta automaticamente. A doutora precisa conferir.");
    return source;
  }
  const savedSite = (event?: GoogleEvent) => { const site = event?.extendedProperties?.private?.draSite; return site==="cassino" || site==="pelotas" ? site : undefined; };
  const savedMinutes = (event: GoogleEvent) => {
    const minutes = (Date.parse(event.end.dateTime!)-Date.parse(event.start.dateTime!))/60000;
    if (!(minutes>0)) throw new AccessError(409,"A doutora precisa conferir a duração da consulta.");
    return minutes;
  };
  /** Situação de um dia, em fatos. Quem escreve para o paciente é a assistente. */
  function dayFacts(day: string, zone: string, policy: SchedulingPolicy, events: GoogleEvent[], site: Site, except?: string) {
    const weekday = new Date(day+"T12:00Z").getUTCDay();
    const base: { data: string; dia_semana: string; feriado?: string; horarios: string[]; expediente?: string[]; motivo?: string } = { data: day, dia_semana: weekdayName(day), ...(holiday(day) ? { feriado: holiday(day) } : {}), horarios: [] };
    const shifts = policy.intervals.filter(i=>i.day===weekday).sort((a,b)=>a.start.localeCompare(b.start)).map(i=>i.start+" às "+i.end);
    if (!policy.workingDays.includes(weekday) || policy.daysOff.includes(day) || !shifts.length) return { ...base, motivo: "Não há atendimento nesse dia." };
    const other = siteOn(day,policy);
    if (other !== site || !compatible(day,zone,events,site,except)) return { ...base, motivo: `Não há atendimento em ${siteName(site)} nesse dia.${other !== site ? ` Nessa data o atendimento é em ${siteName(other)}.` : ""}` };
    const horarios = slotsForDay(day,zone,policy,events,new Date(),except).map(v=>label(v,zone).slice(-5));
    return { ...base, expediente: shifts, horarios, ...(horarios.length ? {} : { motivo: "Sem horário livre nesse dia." }) };
  }
  async function availability(d: AvailabilityRequest, owner: string) {
    const { policy: rules } = await settings();
    const connection = await connected();
    const { c, token, google } = connection;
    const source = d.eventId ? await linked({ ...d, eventId: d.eventId },owner,connection) : undefined;
    const site = savedSite(source) ?? d.site;
    if (!site) return { falta: "cidade" };
    if (!source && d.firstVisit == null) return { falta: "primeira_consulta" };
    const policy = { ...rules, durationMinutes: source ? savedMinutes(source) : d.firstVisit ? rules.firstVisitMinutes : rules.durationMinutes };
    const today = localDate(new Date(),c.timeZone), horizon = datePlus(today,policy.horizonDays);
    const from = d.from || today, until = d.until || d.from || horizon;
    if (!z.iso.date().safeParse(from).success || !z.iso.date().safeParse(until).success || from > until) return { erro: "Período inválido. Use datas reais no formato AAAA-MM-DD, da menor para a maior." };
    const facts = { cidade: siteName(site), duracao_minutos: policy.durationMinutes, agenda_aberta_ate: horizon };
    const events = await google.events(token,c.calendarId,localToInstant(today+"T00:00",c.timeZone).toISOString(),localToInstant(datePlus(horizon,1)+"T00:00",c.timeZone).toISOString());
    const inPeriod = (time: string) => { const hour = Number(time.slice(0,2)); return !d.period || (d.period==="morning" ? hour<12 : d.period==="afternoon" ? hour>=12 && hour<18 : hour>=18); };
    const day = (date: string) => dayFacts(date,c.timeZone,policy,events,site,source?.id);
    const search = (first: string, last: string, filter: (time: string) => boolean) => {
      const days = [];
      for (let date = first < today ? today : first; date <= last && date <= horizon; date = datePlus(date,1)) {
        const { motivo: _reason, ...item } = day(date);
        const horarios = item.horarios.filter(filter);
        if (horarios.length) days.push({ ...item, horarios });
        if (days.length > MAX_DAYS) break;
      }
      return { dias: days.slice(0,MAX_DAYS), ...(days.length > MAX_DAYS ? { ha_mais_dias: true } : {}) };
    };
    const found = search(from,until,inPeriod);
    if (found.dias.length) return { ...facts, ...found };
    // Nada no que foi pedido: já devolve o porquê e as alternativas mais próximas.
    const reasons = [];
    for (let date = from; date <= until && reasons.length < 7; date = datePlus(date,1))
      reasons.push(date < today || date > horizon ? { data: date, dia_semana: weekdayName(date), motivo: "Data fora do período aberto da agenda." } : day(date));
    const later = until < today || from > horizon ? today : datePlus(until,1);
    const next = search(later,horizon,inPeriod);
    return { ...facts, dias: [], periodo_pedido: reasons, proximas_opcoes: (next.dias.length ? next : search(later,horizon,()=>true)).dias.slice(0,3) };
  }
  async function prepare(d: BookingRequest, owner: string, operationId: string): Promise<{ text: string; pending: PendingBooking; problem?: undefined } | { problem: Record<string, unknown>; text?: undefined; pending?: undefined }> {
    const { s, policy: rules } = await settings();
    const policy = { ...rules, durationMinutes: d.firstVisit ? rules.firstVisitMinutes : rules.durationMinutes };
    const connection = await connected();
    const { c, token, google } = connection;
    const moves = d.action === "book" || d.action === "reschedule";
    let site = d.site ?? undefined;
    let source: GoogleEvent | undefined;
    if (d.action !== "book") {
      source = await linked(d,owner,connection);
      if (d.action !== "confirm" && Date.parse(source.start.dateTime!) - Date.now() < policy.cancellationNoticeHours*3600000) throw new NoticeExpired(policy.cancellationNoticeHours);
      if (d.action === "reschedule") {
        const previous = savedSite(source);
        if (previous && site && site !== previous) return { problem: { recusado: "Mudar a cidade de uma consulta marcada depende da doutora." } };
        site = previous ?? site;
        policy.durationMinutes = savedMinutes(source);
      }
    }
    if (moves && !site) return { problem: { falta: "cidade" } };
    if (d.action === "book" && d.firstVisit == null) return { problem: { falta: "primeira_consulta" } };
    if (moves && !validStart(d.start)) return { problem: { falta: "inicio", erro: "Use uma data real e o horário no formato AAAA-MM-DDTHH:mm." } };
    const start = moves ? localToInstant(d.start,c.timeZone).toISOString() : source!.start.dateTime!;
    if (moves) {
      const date = d.start.slice(0,10), today = localDate(new Date(),c.timeZone);
      if (date < today || date > datePlus(today,policy.horizonDays)) return { problem: { recusado: "Data fora do período aberto da agenda.", agenda_aberta_ate: datePlus(today,policy.horizonDays) } };
      const events = await google.events(token,c.calendarId,localToInstant(`${date}T00:00`,c.timeZone).toISOString(),localToInstant(`${datePlus(date,1)}T00:00`,c.timeZone).toISOString());
      const day = dayFacts(date,c.timeZone,policy,events,site!,source?.id);
      if (!day.horarios.includes(d.start.slice(-5))) return { problem: { recusado: "Esse horário não está livre.", duracao_minutos: policy.durationMinutes, dia: day } };
      if (source && Date.parse(start) === Date.parse(source.start.dateTime!)) return { problem: { recusado: "A consulta já está marcada para esse horário." } };
      if (d.action === "book" && (d.name.trim().length < 2 || bookingUrl.test(d.name))) return { problem: { falta: "nome" } };
    }
    const pending: PendingBooking = {action:d.action,...(moves ? {site,durationMinutes:policy.durationMinutes,firstVisit:d.firstVisit??undefined} : {}),eventId:source?.id??"",etag:source?.etag??"",start,name:source ? firstName(source) : d.name.trim(),operationId,revision:c.revision,generation:c.generation,calendarId:c.calendarId,policyRevision:s.revision,expiresAt:Date.now()+10*60000,...(d.followUp ? {followUp:d.followUp} : {})};
    pending.proof = proposalProof(s.identitySecret,owner,pending);
    // A pergunta de confirmação é sempre do sistema: o paciente aceita exatamente o que será gravado.
    const when = label(start,c.timeZone), place = site==="cassino" ? "no Cassino" : "em Pelotas";
    const whose = firstName(source) ? " de " + firstName(source) : "";
    const text = {
      book: `Você confirma que deseja agendar uma consulta para ${when}, com duração de ${policy.durationMinutes} minutos, ${place}, em nome de ${pending.name}?`,
      reschedule: `Você confirma que deseja remarcar a consulta${whose} de ${source ? label(source.start.dateTime!,c.timeZone) : ""} para ${when} ${place}?`,
      cancel: `Você confirma que deseja cancelar a consulta${whose} de ${when}?`,
      confirm: `Você confirma que deseja confirmar a presença${whose} na consulta de ${when}?`,
    }[d.action];
    return { text, pending };
  }
  async function commit(raw: unknown, owner: string, beforeWrite?: (tx: Prisma.TransactionClient) => Promise<void>) {
    const p = pendingSchema.parse(raw);
    if (p.expiresAt < Date.now()) throw new AccessError(409,"A confirmação expirou. Vamos consultar o horário novamente.");
    const {token,google} = await connected();
    return database.$transaction(async tx=> {
      // Mesmo bloqueio das alterações manuais e da seleção/OAuth da agenda.
      await lockCalendar(tx);
      if(p.expiresAt<Date.now())throw new AccessError(409,"A confirmação expirou. Consulte os horários novamente.");
      const {s,policy:rules} = await settings();
      const policy = {...rules,durationMinutes:p.durationMinutes??rules.durationMinutes};
      if (!owner || p.proof !== proposalProof(s.identitySecret,owner,p))
        throw new AccessError(409,"Esta proposta não é válida para esta conversa. Solicite uma nova proposta.");
      const c = await tx.calendarConnection.findUnique({where:{id:"clinic"}});
      if (!c?.calendarId || c.needsReconnect || c.revision !== p.revision || c.generation !== p.generation || c.calendarId !== p.calendarId || s.revision !== p.policyRevision) throw new AccessError(409,"A agenda ou suas regras mudaram. Consulte os horários novamente.");
      await beforeWrite?.(tx);
      const start = new Date(p.start), end = new Date(start.getTime()+policy.durationMinutes*60000);
      const body = {location:p.site==="cassino"?"Cassino, Rio Grande - RS":"Pelotas - RS",start:{dateTime:start.toISOString(),timeZone:c.timeZone},end:{dateTime:end.toISOString(),timeZone:c.timeZone}};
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
        if (siteOn(date,policy)!==p.site) throw new AccessError(409,"Confira a cidade e a data antes de agendar.");
        const events=await google.events(token,c.calendarId,localToInstant(`${date}T00:00`,c.timeZone).toISOString(),localToInstant(`${datePlus(date,1)}T00:00`,c.timeZone).toISOString());
        if(!compatible(date,c.timeZone,events,p.site,source?.id) || !slotsForDay(date,c.timeZone,policy,events,new Date(),source?.id).includes(p.start)) throw new AccessError(409,"O horário foi ocupado ou deixou de estar disponível. Escolha outro horário.");
      }
      if (source && Date.parse(source.start.dateTime!) <= Date.now()) throw new AccessError(409,"A consulta já começou. A doutora precisa conferir.");
      if (source && ["cancel","reschedule"].includes(p.action) && Date.parse(source.start.dateTime!)-Date.now()<policy.cancellationNoticeHours*3600000) throw new NoticeExpired(policy.cancellationNoticeHours);
      await beforeWrite?.(tx);
      try {
      if(p.action === "book") {
        await google.insert(token,c.calendarId,{...body,id,summary:`Consulta - ${p.name}`.slice(0,120),description:"Agendada pela assistente do painel.",extendedProperties:{private:{[ownerField]:owner,draSite:p.site!,draLastOperation:op,[appointmentStateKey]:appointmentState(id,"waiting",body)}}});
      } else {
        const status = p.action === "cancel" ? "cancelled" : p.action === "confirm" ? "confirmed" : "waiting";
        const patch=appointmentStatusPatch(source!,status,p.action === "reschedule" ? body : undefined);
        await google.update(token,c.calendarId,id,p.etag,{...(p.action === "reschedule" ? body : {}),...patch,extendedProperties:{private:{...patch.extendedProperties?.private,...(p.site?{draSite:p.site}:{}),draLastOperation:op}}});
      }
      } catch(error) {
        // Após timeout, uma leitura pelo ID determinístico pode comprovar a escrita.
        // Nunca repetir a mutação só porque a resposta do Google não chegou.
        const saved=await google.event(token,c.calendarId,id).catch(()=>null);
        if(!saved||!owned(saved,owner)||saved.extendedProperties?.private?.draLastOperation!==op)throw error;
      }
      return {book:`Consulta agendada para ${label(p.start,c.timeZone)}.`,reschedule:`Consulta remarcada para ${label(p.start,c.timeZone)}.`,cancel: p.name ? `A consulta de ${p.name} foi cancelada.` : "Sua consulta foi cancelada.",confirm:"Sua presença foi confirmada."}[p.action];
    },{maxWait:10000,timeout:90000});
  }
  return {context,availability,prepare,commit};
}
