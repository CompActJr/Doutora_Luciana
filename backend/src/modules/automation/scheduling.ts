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
import { busy, datePlus, localDate, schedulingPolicySchema, siteOn, slotsForDay } from "./policy.js";

type Database = ReturnType<typeof createDatabase>;
export const calendarDecisionSchema = z.strictObject({
  action: z.enum(["none", "availability", "list", "book", "reschedule", "cancel", "confirm"]),
  site: z.enum(["pelotas","cassino"]).nullish(), firstVisit: z.boolean().nullish(),
  week: z.enum(["current","next"]).nullable().optional(),
  period: z.enum(["morning","afternoon","evening"]).nullable().transform(v=>v??undefined).optional(),
  date: z.string(), start: z.string(), eventId: z.string(), name: z.string().max(80),
});
export type CalendarDecision = z.infer<typeof calendarDecisionSchema> & {
  invalidReference?: boolean; privateQuery?: boolean; verifiedIds?: string[]; visibleVersions?: { id:string; etag:string }[]; until?: string; shown?: string[];
};
export const pendingSchema = z.strictObject({
  action: z.enum(["book", "reschedule", "cancel", "confirm"]), eventId: z.string(), etag: z.string(),
  start: z.string(), name: z.string(), operationId: z.string(),
  site: z.enum(["pelotas","cassino"]).optional(), durationMinutes: z.number().positive().optional(), firstVisit:z.boolean().optional(),
  revision: z.number(), generation: z.string(), calendarId: z.string(), policyRevision: z.number(), expiresAt: z.number(), proof: z.string().optional(),
});
export type PendingBooking = z.infer<typeof pendingSchema>;
export const patientKey = (secret: string, key: string) => createHmac("sha256", secret).update(key).digest("hex");
// A chave antiga descartava o nono dígito. Não adivinhar a titularidade desses eventos.
export const whatsappOwner = (secret: string, from: string) => patientKey(secret, "whatsapp:exact:" + from);
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
// Pedido sem operação nem detalhe específico. Não consultar a agenda para desambiguar.
export function consultationQuestion(text:string) {
  const value=text.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase()
    .replace(/[,!?.]+/g," ").replace(/\s+/g," ").trim();
  if (/^(?:(?:oi|ola|bom dia|boa tarde|boa noite) )?(?:(?:ja )?sou paciente (?:e )?)?(?:(?:eu )?(?:quero|queria|gostaria de) (?:saber(?: mais)?|informacoes)|tenho (?:uma )?duvida) (?:sobre|a respeito de) (?:(?:a|uma|minha|a minha) )?consulta$/.test(value))
    return "Você quer conferir o horário de uma consulta marcada, agendar uma nova ou saber como funciona a consulta?";
}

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
  if (/^(?:s+|s+i+u*m+|confirmo|claro que sim)(?:[, ]+por favor)?(?: *👍🏻?)?$/u.test(answer)) return true;
  if (["confirmar","pode confirmar"].includes(answer)) return action !== "cancel" && action !== "reschedule";
  return action!==undefined&&answer===({book:"pode agendar",confirm:"pode confirmar",cancel:"pode cancelar",reschedule:"pode remarcar"})[action];
}
// Uma condição nunca autoriza escrita. A nova proposta passa por todas as verificações.
export function alternateBooking(text:string, pending:PendingBooking|null, zone:string):CalendarDecision|undefined {
  if (!pending || pending.action!=="book" || pending.expiresAt<=Date.now() || !zone) return;
  const match=/^(?:s+|s+i+u*m+)[, ]+mas (?:s[oó] se for )?(?:[aà]s )?([01]?\d|2[0-3])(?:h|:([0-5]\d))[.!]?$/i.exec(text.trim());
  if (!match) return;
  const date=localDate(new Date(pending.start),zone);
  return {action:"book",date,start:date+"T"+match[1].padStart(2,"0")+":"+(match[2]??"00"),eventId:"",name:pending.name,site:pending.site,firstVisit:pending.firstVisit};
}

export function repeatedConfirmation(text:string, last?:string) {
  if (affirmative(text) && last && /(?:Consulta (?:agendada|remarcada) para|Sua consulta foi cancelada|Sua presença foi confirmada|Essa solicitação já foi concluída)/.test(last))
    return "Essa solicitação já foi concluída. Posso ajudar com mais alguma coisa?";
}

export const negative = (text: string) => /^(n+|n+[aã]+o+|desisto|deixa pra l[aá]|n[aã]o confirmar)[.!\s]*$/i.test(text.trim());

export const conversationWindowMs = 24 * 60 * 60 * 1000;

// A agenda já tem uma pergunta específica. Evite perguntar também como ajudar.
export function calendarGreeting(introduction: string | undefined, history: readonly { role: string }[]) {
  if (history.some(message => message.role === "assistant")) return "";
  const intro = (introduction && !bookingUrl.test(introduction) ? introduction : undefined)?.trim().replace(/\b(?:como (?:posso|poderia) (?:te |lhe )?ajudar|em que posso (?:te |lhe )?ajudar)\s*\?$/iu, "").trim();
  return (intro || "Olá!") + "\n\n";
}

const minutes = (time: string) => Number(time.slice(0,2))*60 + Number(time.slice(3));
const clock = (time: string) => time.slice(0,2)+"h"+(time.endsWith(":00") ? "" : time.slice(3));
const dayLabel = (date:string, today:string) => date===today ? "hoje" : date===datePlus(today,1) ? "amanhã" : "no dia "+date.slice(5).split("-").reverse().join("/");

export function timeReply(date:string, today:string, time:string, policy:z.infer<typeof schedulingPolicySchema>, free:string[]) {
  const day = dayLabel(date,today);
  const weekday = new Date(date+"T12:00Z").getUTCDay();
  const shifts = policy.intervals.filter(i=>i.day===weekday).sort((a,b)=>a.start.localeCompare(b.start));
  if (date<today || date>datePlus(today,policy.horizonDays)) return "Essa data está fora do período de agendamento. Quer consultar os próximos horários?";
  if (!policy.workingDays.includes(weekday) || policy.daysOff.includes(date) || !shifts.length)
    return `Não temos atendimento ${day}. Quer que eu procure o próximo dia disponível?`;
  if (free.includes(time)) return `Tenho esse horário livre ${day}, às ${clock(time)}. Quer agendar?`;
  const start = minutes(time);
  const duration = policy.durationMinutes===60 ? "uma hora" : policy.durationMinutes+" minutos";
  const shift = shifts.find(i=>i.start<=time && time<i.end);
  const closing = shifts[shifts.length-1].end;
  let reason = `Às ${clock(time)} não tenho disponibilidade ${day}.`;
  if (time<shifts[0].start) reason = `Às ${clock(time)} não consigo, pois ${day} começamos às ${clock(shifts[0].start)}.`;
  else if (start+policy.durationMinutes>minutes(closing))
    reason = `Às ${clock(time)} não consigo, pois a consulta dura ${duration} e ${day} encerramos às ${clock(closing)}. 😊`;
  else if (!shift) reason = `Às ${clock(time)} estamos em intervalo ${day}.`;
  else if (start+policy.durationMinutes>minutes(shift.end))
    reason = `Às ${clock(time)} não consigo, pois a consulta dura ${duration} e o intervalo começa às ${clock(shift.end)}.`;
  const distance = (slot:string) => Math.abs(minutes(slot)-start);
  const nearest = free.slice().sort((a,b)=>distance(a)-distance(b))[0];
  return reason + (nearest ? `\n\nConsigo te atender às ${clock(nearest)}. Esse horário funciona para você?` : " Quer que eu procure outro dia?");
}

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
    return { c, events: events.filter(e => !!e.start.dateTime && !!e.end.dateTime && Date.parse(e.start.dateTime)>Date.now() && owned(e,owner) && e.status !== "cancelled" && readAppointmentStatus(e).appointmentStatus !== "cancelled") };
  }
  async function context(owner: string, requestText = "") {
    const {c, events} = await list(owner).catch(error => {
      if (!(error instanceof AccessError) || error.statusCode !== 503) throw error;
      return list(owner); // Uma nova tentativa de leitura, nunca de escrita.
    });
    const calendar = { calendarId: c.calendarId, generation: c.generation, revision: c.revision, needsReconnect: c.needsReconnect };
    // Um telefone pode ser usado por uma família. Nunca sugerir nomes ou horários
    // para desambiguar pacientes. O nome só restringe o vínculo já comprovado.
    const normalize = (s:string) => s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}]+/gu," ").trim();
    const names = events.map(e=>normalize(e.summary?.match(/^Consulta - (.+)$/)?.[1] ?? ""));
    const shared = events.length>1 && (new Set(names).size>1 || names.includes(""));
    const mentioned = [...new Set(names.filter(name => name.includes(" ") && (" "+normalize(requestText)+" ").includes(" "+name+" ")))];
    const visible = shared ? events.filter((_,index)=>mentioned.length===1 && names[index]===mentioned[0]) : events;
    return { calendar, visibleVersions:visible.map(({id,etag})=>({id,etag})), ...(shared ? {verifiedIds:visible.map(e=>e.id)} : {}), today: localDate(new Date(), c.timeZone), timeZone: c.timeZone, appointments: visible.map(e => ({ id:e.id, start:e.start.dateTime, status:readAppointmentStatus(e).appointmentStatus })) };
  }
  // Se a titular trocar o dia do Cassino, não misturar cidades em datas já ocupadas.
  function compatible(day:string, zone:string, events:GoogleEvent[], site:string|undefined, except?:string) {
    return !events.some(e=>{
      const other=e.extendedProperties?.private?.draSite;
      return e.id!==except && (other==="pelotas" || other==="cassino") && other!==site &&
        e.start.dateTime && localDate(new Date(e.start.dateTime),zone)===day && busy(e);
    });
  }
  async function prepare(d: CalendarDecision, owner: string, operationId: string, originalDuration?:number): Promise<{ text: string; pending?: PendingBooking; outcome?:"empty"|"missing" }> {
    const {s,policy:rules} = await settings();
    const policy = {...rules, durationMinutes:originalDuration ?? (d.firstVisit ? rules.firstVisitMinutes : rules.durationMinutes)};
    const {c,token,google} = await connected();
    if (d.invalidReference) return {outcome:"missing",text:"Só posso alterar consultas vinculadas a esta conversa. A doutora pode conferir essa consulta."};
    if (d.privateQuery) return {text:"Para proteger a privacidade dos pacientes, só posso consultar seus próprios agendamentos. Quer saber os horários livres?"};
    if (d.verifiedIds && !["book","availability"].includes(d.action) &&
        (!d.verifiedIds.length || (d.eventId && !d.verifiedIds.includes(d.eventId)))) {
      return {outcome:"missing",text:"Para proteger sua privacidade, informe o nome completo usado no agendamento e o que deseja fazer com a consulta."};
    }
    const verified = (event:GoogleEvent) => (!d.verifiedIds || d.verifiedIds.includes(event.id)) &&
      (!d.visibleVersions || d.visibleVersions.some(v=>v.id===event.id && v.etag===event.etag));
    if (d.action === "list") {
      const events = (await list(owner)).events.filter(verified);
      return {outcome:events.length?undefined:"empty",text: events.length ? events.map(e => `Consulta em ${label(e.start.dateTime!,c.timeZone)}.`).join("\n") : "Não encontrei uma consulta vinculada a esta conversa. Se você marcou por outro canal, a doutora pode conferir."};
    }
    let site = d.site ?? undefined;
    const cassinoDays = ["aos domingos","às segundas-feiras","às terças-feiras","às quartas-feiras","às quintas-feiras","às sextas-feiras","aos sábados"];
    const notice = () => site==="cassino" ? "No Cassino, a Dra. Luciana atende somente " + cassinoDays[policy.cassinoDay] + ". " : "";
    const wrongDay = () => ({ outcome:"empty" as const, text: site === "cassino"
      ? notice()+"Não há atendimento nessa data. Posso procurar a próxima vaga?"
      : "Nesse dia o atendimento é só no Cassino. Quer que eu procure outra data em Pelotas?" });
    if (d.action === "availability" || d.action === "book") {
      if (!site) return {outcome:"missing",text:"Em qual cidade você quer agendar, Cassino ou Pelotas?"};
      if (d.firstVisit == null && !originalDuration) return {outcome:"missing",text:notice()+"Você já é paciente da Dra. Luciana?"};
    }
    if (d.action === "availability") {
      const today = localDate(new Date(), c.timeZone);
      const horizon = datePlus(today, policy.horizonDays);
      const exact = !d.until && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(d.start) &&
        (!d.date || d.date===d.start.slice(0,10));
      const first = exact ? d.start.slice(0,10) : d.date || today;
      const last = exact ? first : d.until || d.date || horizon;
      if (!z.iso.date().safeParse(first).success || !z.iso.date().safeParse(last).success || first > last)
        return { outcome:"missing", text:"Pode me confirmar o dia e o mês que prefere?" };
      if (first > horizon || last < today) return { outcome:"empty", text:"Essa data está fora do período de agendamento. Quer consultar os próximos horários?" };
      const end = last > horizon ? horizon : last;
      const events = await google.events(token,c.calendarId,localToInstant(first+"T00:00",c.timeZone).toISOString(),localToInstant(datePlus(end,1)+"T00:00",c.timeZone).toISOString());
      let repeated = false;
      for (let day = first; day <= end; day = datePlus(day,1)) {
        if (siteOn(day,policy)!==site) { if(first===end) return wrongDay(); continue; }
        if (!compatible(day,c.timeZone,events,site)) continue;
        const free = slotsForDay(day,c.timeZone,policy,events).map(v=>label(v,c.timeZone));
        if (exact) {
          const time = d.start.slice(-5);
          const times = free.map(v=>v.slice(-5));
          return {text:notice()+timeReply(day,today,time,policy,times), outcome:times.includes(time) ? undefined : "empty"};
        }
        const slots = free.filter(v => {
          const hour = Number(v.slice(-5,-3));
          return !d.period || (d.period==="morning" ? hour<12 : d.period==="afternoon" ? hour>=12 && hour<18 : hour>=18);
        });
        const fresh = slots.filter(v => !d.shown?.includes(v));
        if (fresh.length===1 && site==="cassino") {
          const [date,time]=fresh[0].split(", ");
          return {text:notice()+"Tenho uma vaga em "+date+" às "+clock(time)+". Esse horário funciona para você?"};
        }
        if (fresh.length) return { text: notice()+"Horários disponíveis:\n"+fresh.slice(0,3).join("\n")+(fresh.length===1?"\nEsse horário funciona para você?":"\nQual você prefere?") };
        if (slots.length) repeated = true;
      }
      const when = first===end ? dayLabel(first,today) : "nesse período";
      const turn = d.period ? {morning:" de manhã",afternoon:" à tarde",evening:" à noite"}[d.period] : "";
      return { outcome:"empty", text: notice()+`Não tenho ${repeated ? "outros " : ""}horários livres ${when}${turn}. Quer que eu procure em outro período?` };
    }
    if (!["book","reschedule","cancel","confirm"].includes(d.action)) return {text:"Qual operação deseja realizar?"};
    let source: GoogleEvent | undefined;
    if (d.action !== "book") {
      if (!d.eventId) {
        const events=(await list(owner)).events.filter(verified);
        if(!events.length)throw new AccessError(409,"A doutora precisa conferir esta consulta, pois ela não está vinculada a esta conversa.");
        return {text:`Qual consulta deseja alterar?\n${events.map(e=>label(e.start.dateTime!,c.timeZone)).join("\n")}`};
      }
      source = await google.event(token,c.calendarId,d.eventId);
      if (!verified(source) || !owned(source,owner) || !publicAppointment(source).editable || source.status === "cancelled" || ["cancelled","no_show"].includes(readAppointmentStatus(source).appointmentStatus??"") || Date.parse(source.start.dateTime!) <= Date.now()) throw new AccessError(409,"Não foi possível alterar esta consulta automaticamente. A doutora precisa conferir.");
      if (["cancel","reschedule"].includes(d.action) && Date.parse(source.start.dateTime!) - Date.now() < policy.cancellationNoticeHours*3600000) throw new NoticeExpired(policy.cancellationNoticeHours);
    }
    if (source && d.action==="reschedule") {
      const previous = source.extendedProperties?.private?.draSite;
      if (previous==="cassino" || previous==="pelotas") {
        if (site && site!==previous) return {outcome:"missing",text:"Para mudar a cidade da consulta, a doutora precisa conferir a alteração."};
        site=previous;
      }
      if (!site) return {outcome:"missing",text:"Em qual cidade será a consulta que deseja remarcar, Pelotas ou Cassino?"};
      policy.durationMinutes=(Date.parse(source.end.dateTime!)-Date.parse(source.start.dateTime!))/60000;
      if (!(policy.durationMinutes>0)) throw new AccessError(409,"A doutora precisa conferir a duração da consulta.");
    }
    if(["book","reschedule"].includes(d.action)&&!d.start){
      return prepare({...d,site,action:"availability"},owner,operationId,policy.durationMinutes);
    }
    if (["book","reschedule"].includes(d.action) &&
        (!z.iso.date().safeParse(d.start.slice(0,10)).success || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(d.start)))
      return {outcome:"missing",text:"Pode confirmar o dia e o horário que prefere?"};
    const start = ["book","reschedule"].includes(d.action) ? localToInstant(d.start,c.timeZone).toISOString() : source!.start.dateTime!;
    if (["book","reschedule"].includes(d.action)) {

      const date = localDate(new Date(start),c.timeZone);
      if (siteOn(date,policy)!==site) return wrongDay();
      const events = await google.events(token,c.calendarId,localToInstant(`${date}T00:00`,c.timeZone).toISOString(),localToInstant(`${datePlus(date,1)}T00:00`,c.timeZone).toISOString());
      if (!compatible(date,c.timeZone,events,site,source?.id)) return {outcome:"empty",text:"Essa data não está disponível para essa cidade. Quer procurar outro dia?"};
      const now = new Date();
      const free = slotsForDay(date,c.timeZone,policy,events,now,source?.id);
      if (!free.includes(start)) {
        const times = free.filter(v=>!source || Date.parse(v)!==Date.parse(source.start.dateTime!)).map(v=>label(v,c.timeZone).slice(-5));
        throw new AccessError(409,notice()+timeReply(date,localDate(now,c.timeZone),d.start.slice(-5),policy,times));
      }
      if (d.action === "book" && bookingUrl.test(d.name)) return {text:"Informe apenas o nome para a consulta."};
      if (d.action === "book" && d.name.trim().length < 2) return {text:notice()+"Qual é o seu nome para marcar a consulta?"};
    }
    const action = d.action as PendingBooking["action"];
    const pending: PendingBooking = {action,...(action==="book" || action==="reschedule" ? {site,durationMinutes:policy.durationMinutes,firstVisit:d.firstVisit??undefined} : {}),eventId:source?.id??"",etag:source?.etag??"",start,name:d.name.trim(),operationId,revision:c.revision,generation:c.generation,calendarId:c.calendarId,policyRevision:s.revision,expiresAt:Date.now()+10*60000};
    pending.proof = proposalProof(s.identitySecret,owner,pending);
    const place = site==="cassino" ? "no Cassino" : "em Pelotas";
    if (action === "cancel") return {text: "Você confirma que deseja cancelar a consulta de " + label(start,c.timeZone) + "?", pending};
    if (action === "reschedule") return {text: "Você confirma que deseja remarcar a consulta de " + label(source!.start.dateTime!,c.timeZone) + " para " + label(start,c.timeZone) + " " + place + "?", pending};
    const verb = {book:"agendar uma consulta",confirm:"confirmar sua presença"}[action];
    return {text:(action==="book"?notice():"")+`Você confirma que deseja ${verb} para ${label(start,c.timeZone)}${action === "book" ? `, com duração de ${policy.durationMinutes} minutos, ${place}, em nome de ${pending.name}` : ""}?`,pending};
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
      return {book:`Consulta agendada para ${label(p.start,c.timeZone)}.`,reschedule:`Consulta remarcada para ${label(p.start,c.timeZone)}.`,cancel: "Sua consulta foi cancelada.",confirm:"Sua presença foi confirmada."}[p.action];
    },{maxWait:10000,timeout:90000});
  }
  return {context,prepare,commit};
}
