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
  firstVisitMinutes: z.number().int().min(15).max(240).default(90),
  cassinoAnchor: z.iso.date().optional(),
  cassinoDay: z.number().int().min(0).max(6).default(3),
  durationMinutes: z.number().int().min(15).max(240),
  horizonDays: z.number().int().min(1).max(90),
  minimumNoticeMinutes: z.number().int().min(0).max(10080),
  cancellationNoticeHours: z.number().int().min(0).max(168),
  workingDays: z.array(z.number().int().min(0).max(6)).max(7),
  intervals: z.array(z.strictObject({ day: z.number().int().min(0).max(6), start: clock, end: clock })).max(21),
  daysOff: z.array(z.iso.date()).max(366),
}).superRefine((p, ctx) => {
  if (p.cassinoAnchor && new Date(p.cassinoAnchor).getUTCDay() !== p.cassinoDay)
    ctx.addIssue({code:"custom",message:"A data de referência precisa coincidir com o dia do Cassino.",path:["cassinoAnchor"]});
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
export const emptyPolicy: SchedulingPolicy = { firstVisitMinutes:90, cassinoDay:3, durationMinutes: 60, horizonDays: 30, minimumNoticeMinutes: 480, cancellationNoticeHours: 24, workingDays:[1,2,3,4,5], intervals: [{day:1,start:"10:00",end:"18:00"},{day:2,start:"14:00",end:"18:00"},{day:3,start:"08:30",end:"12:00"},{day:4,start:"08:30",end:"12:00"},{day:5,start:"08:30",end:"18:00"}], daysOff: [] };
export function siteOn(date:string, policy:SchedulingPolicy) {
  if (new Date(date).getUTCDay() !== policy.cassinoDay) return "pelotas";
  // Datas civis em UTC. Uma folga não muda a semana das próximas visitas.
  if (policy.cassinoAnchor && (Date.parse(date) - Date.parse(policy.cassinoAnchor)) % (14 * 86400000) !== 0) return "pelotas";
  return "cassino";
}

const nationalHolidays: Record<string,string> = {"01-01":"Confraternização Universal","04-21":"Tiradentes","05-01":"Dia do Trabalho","09-07":"Independência","10-12":"Nossa Senhora Aparecida","11-02":"Finados","11-15":"Proclamação da República","11-20":"Consciência Negra","12-25":"Natal"};
/** Feriados nacionais. Informação para a assistente: só a doutora fecha um dia, em Integrações. */
export function holiday(date:string) {
  const y=Number(date.slice(0,4)),a=y%19,b=Math.floor(y/100),c=y%100,h=(19*a+b-Math.floor(b/4)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30;
  const l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114;
  const easter=`${y}-${String(Math.floor(n/31)).padStart(2,"0")}-${String(n%31+1).padStart(2,"0")}`;
  return date===datePlus(easter,-2) ? "Sexta-feira Santa" : nationalHolidays[date.slice(5)];
}

export function visitInstructions(raw:unknown) {
  const policy = schedulingPolicySchema.safeParse(raw).data ?? emptyPolicy;
  const { firstVisitMinutes, durationMinutes, cassinoDay } = policy;
  const days = ["domingo","segunda-feira","terça-feira","quarta-feira","quinta-feira","sexta-feira","sábado"];
  const weekday = days[cassinoDay];
  const open = days.flatMap((name,day) => {
    const hours = policy.workingDays.includes(day) ? policy.intervals.filter(v => v.day === day).map(v => v.start + " às " + v.end) : [];
    return hours.length ? [name + " " + hours.join(" e ") + (day === cassinoDay ? " (dia do Cassino)" : " (Pelotas)")] : [];
  });
  const closed = days.filter(name => !open.some(line => line.startsWith(name + " ")));
  const off = policy.daysOff.filter(date => date >= new Date().toISOString().slice(0,10)).slice(0,20).map(date => date.split("-").reverse().join("/"));
  return "Regras atuais da agenda, prioritárias sobre durações antigas. A primeira consulta dura " + firstVisitMinutes +
    " minutos e as demais " + durationMinutes + " minutos. O sistema já reserva o tempo certo: a duração da primeira consulta não é motivo para passar a conversa à doutora, mesmo que uma orientação ou gatilho antigo cite esse tempo. Um procedimento que ela mandou encaminhar pelo nome continua indo para ela. Expediente: " + (open.join("; ") || "não informado") + ". Sem atendimento: " + (closed.join(", ") || "nenhum dia fixo") + (off.length ? ". Folgas: " + off.join(", ") : "") + ". O expediente responde se há atendimento em um dia; vaga livre só a agenda informa. Em feriado nacional, como Natal e Ano-Novo, não afirme que há atendimento: a doutora precisa confirmar. Atendimentos presenciais em Pelotas ou Cassino (Rio Grande). No Cassino o atendimento é exclusivo nas datas da agenda, somente no dia da semana indicado (" +
    weekday + "). Não informe a frequência nem presuma que toda semana tem atendimento. Consulte apenas os endereços atuais dos assuntos. A cidade e a duração são de cada consulta: pessoas da mesma família podem ser atendidas em cidades diferentes. Para marcar, descubra a cidade desejada e se é a primeira consulta de cada pessoa. Se disserem apenas Rio Grande, confirme uma vez se é no Cassino. Um endereço só é do Cassino se o assunto disser isso: se constar apenas Rio Grande, informe-o assim e diga que a doutora confirma o local do atendimento no Cassino. Nunca invente vagas.";
}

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
