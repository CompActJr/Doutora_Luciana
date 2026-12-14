"use client";

import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import type { Appointment, CalendarEventsResponse, CalendarStatus } from "@dra/contracts";
import { addDays, calendarRequest, localDateTime, periodFor } from "@/lib/calendar";
import { AppCard } from "@/components/app/app-card";
import { MonthCalendar } from "@/components/app/month-calendar";
import { AppointmentItem } from "@/components/app/appointment-item";
import { DayTimeline, type TimelineAppointment } from "@/components/app/day-timeline";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const daysOf = (from: string, to: string) => { const days: string[] = []; for (let day = from; day < to; day = addDays(day, 1)) days.push(day); return days; };
const label = (day: string, options: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) => new Intl.DateTimeFormat("pt-BR", { ...options, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

export function DashboardCalendar({ status, statusError, reloadStatus, onConnect, connecting }: {
  status: CalendarStatus | null; statusError: string; reloadStatus: () => Promise<unknown>; onConnect: () => Promise<void>; connecting: boolean;
}) {
  const zone = status?.calendar?.timeZone ?? "America/Sao_Paulo";
  const [now, setNow] = useState(() => new Date());
  const today = localDateTime(now, zone).slice(0, 10);
  const [anchor, setAnchor] = useState(today);
  const [view, setView] = useState<"day" | "week" | "month">("week");
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [result, setResult] = useState<{ key: string; items: Appointment[]; error?: string } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<Appointment | null>(null);
  const month = periodFor(anchor, "month"), week = periodFor(anchor, "week");
  const from = month.from < week.from ? month.from : week.from, to = month.to > week.to ? month.to : week.to;
  const connected = Boolean(status?.configured && status.connected && status.calendar && !status.needsReconnect);
  const generation = status?.generation, revision = status?.revision;
  const key = `${from}:${to}:${generation}:${revision}:${refresh}`;
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 60_000); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    if (!connected || !generation || !revision) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ from, to, connectionRevision: String(revision), connectionGeneration: generation });
    calendarRequest<CalendarEventsResponse>(`/events?${query}`, { signal: controller.signal }).then(value => { if (!controller.signal.aborted) setResult({ key, items: value.items }); }).catch((e: Error) => { if (!controller.signal.aborted) { setResult({ key, items: [], error: e.message }); void reloadStatus().catch(() => {}); } });
    return () => controller.abort();
  }, [connected, generation, revision, from, to, key, reloadStatus]);
  const ready = connected && result?.key === key;
  const items = ready ? result.items : [];
  const onDay = (day: string) => items.filter(item => item.allDay ? item.start <= day && item.end > day : localDateTime(item.start, zone).slice(0, 10) <= day && localDateTime(new Date(new Date(item.end).getTime() - 1), zone).slice(0, 10) >= day).sort((a, b) => a.start.localeCompare(b.start));
  const counts = Object.fromEntries(daysOf(from, to).map(day => [day, onDay(day).length]));
  const time = (value: string) => localDateTime(value, zone).slice(11, 16);
  const nowTime = localDateTime(now, zone).slice(11, 16);
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const nowLine = <div aria-label={`Agora, ${nowTime}`} className="my-3 flex items-center gap-2 text-[10px] font-bold text-navy-900"><span className="rounded bg-gold-500 px-1">{nowTime}</span><span className="h-px flex-1 bg-gold-500" /></div>;
  const empty = statusError ? "Não foi possível consultar a conexão." : !status ? "Consultando conexão…" : !status.configured ? "Conexão com Google Agenda indisponível." : status.needsReconnect ? "Reconecte sua conta para consultar os compromissos." : status.connected ? "Escolha uma agenda para visualizar os compromissos." : "Conecte sua agenda para visualizar as consultas.";
  const connectionState = <div className="py-5 text-sm text-ink-soft" role="status"><p>{empty}</p>{status?.configured && (!status.connected || status.needsReconnect) ? <Button className="mt-4" disabled={connecting} onClick={() => void onConnect()}>Conectar Google Agenda</Button> : status?.connected && <Link className="mt-3 inline-block text-navy-900 underline" href="/agenda">Escolher agenda</Link>}</div>;
  function selectDay(day: string) { setAnchor(day); setSelected(null); if (view === "month") setView("day"); }
  function list(day: string, showNow = false) {
    const events = onDay(day);
    const later = events.findIndex(event => !event.allDay && time(event.start) > nowTime);
    return <div className="grid gap-2">{!events.length && <p className="py-4 text-sm text-ink-soft">Nenhuma consulta neste dia</p>}{events.map((event, index) => <Fragment key={event.id}>{showNow && day === today && index === later && nowLine}<button type="button" onClick={() => setSelected(event)} className="w-full cursor-pointer rounded-field text-left" aria-label={`Ver compromisso: ${event.title}`}><AppointmentItem time={event.allDay ? "Dia inteiro" : time(event.start)} name={event.title} procedure={event.allDay ? "Bloqueio de dia inteiro" : `Até ${time(event.end)}`} /></button></Fragment>)}{showNow && day === today && later === -1 && nowLine}</div>;
  }
  function timeline(day: string) {
    const all = onDay(day);
    const entries: TimelineAppointment[] = all.filter(e => !e.allDay).map(event => ({ id: event.id, date: day, startMinute: localDateTime(event.start, zone).slice(0, 10) < day ? 0 : minutes(time(event.start)), endMinute: localDateTime(event.end, zone).slice(0, 10) > day ? 1440 : minutes(time(event.end)), time: time(event.start), name: event.title }));
    const outside = all.filter(e => e.allDay || !entries.some(entry => entry.id === e.id && entry.endMinute > 480 && entry.startMinute < 1080));
    return <><DayTimeline date={day} label={label(day)} appointments={entries} today={today} nowMinute={minutes(nowTime)} pixelsPerHour={30} onSelect={id => setSelected(all.find(e => e.id === id) ?? null)} />{outside.length > 0 && <div className="mt-5 grid gap-2"><p className="text-xs text-ink-soft">Dia inteiro ou fora de 8h–18h</p>{outside.map(e => <button key={e.id} className="min-h-11 text-left text-sm" onClick={() => setSelected(e)}>{e.allDay ? "Dia inteiro" : time(e.start)} · {e.title}</button>)}</div>}</>;
  }
  const state = !connected ? connectionState : !ready ? <p role="status" className="py-5 text-sm text-ink-soft">Consultando compromissos…</p> : result.error ? <div role="alert" className="py-5 text-sm text-danger-700"><p>{result.error}</p><Button variant="secondary" className="mt-3" onClick={() => setRefresh(value => value + 1)}>Tentar novamente</Button></div> : null;
  const weekDays = daysOf(week.from, addDays(week.from, 6));
  return <div className="grid min-w-0 gap-5 md:grid-cols-2 xl:grid-cols-1">
    <AppCard className="hidden min-w-0 p-5 md:block"><div className="mb-4 flex items-center justify-between gap-2"><h2 className="text-base font-bold">Agenda de consultas</h2><Link href="/agenda" className="text-xs font-bold text-gold-700">Gerenciar</Link></div><MonthCalendar month={anchor.slice(0, 7)} selected={anchor} today={today} counts={counts} week={view === "week" ? { from: week.from, to: addDays(week.from, 5) } : undefined} onSelect={selectDay} onMonthChange={value => selectDay(`${value}-01`)} /></AppCard>
    <AppCard className="block min-w-0 p-4 md:p-5" aria-busy={connected && !ready}>
      <div className="mb-4 flex items-center justify-between gap-2"><h2 className="text-lg font-bold"><span className="md:hidden">Agenda</span><span className="hidden md:inline">Seus compromissos</span></h2><Link href="/agenda" className="min-h-11 content-center text-xs font-bold text-gold-700 md:hidden">Ver mês</Link></div>
      <div className="mb-4 grid grid-cols-6 gap-1 md:hidden">{weekDays.map(day => <button key={day} onClick={() => selectDay(day)} aria-pressed={anchor === day} aria-label={label(day)} className={cn("relative min-h-14 rounded-field text-sm font-extrabold text-navy-900", day === today && "bg-gold-100", anchor === day && "bg-navy-900 text-white")}><span className="block text-[10px] uppercase">{label(day, { weekday: "short" }).replace(".", "")}</span>{Number(day.slice(-2))}{counts[day] > 0 && <span className="absolute bottom-1 left-1/2 size-1 rounded-full bg-gold-500" />}</button>)}</div>
      <div className="hidden md:block"><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><Segmented label="Período dos compromissos" value={view} onValueChange={setView} options={[{ value: "day", label: "Dia" }, { value: "week", label: "Semana" }, { value: "month", label: "Mês" }]} />{view !== "month" && <Segmented label="Formato dos compromissos" value={layout} onValueChange={setLayout} options={[{ value: "list", label: "Lista" }, { value: "grid", label: "Grade" }]} />}</div><p className="mb-4 text-xs text-ink-soft">{view === "week" ? `${label(week.from, { day: "numeric", month: "short" })} – ${label(addDays(week.from, 5), { day: "numeric", month: "short" })}` : label(anchor, view === "month" ? { month: "long", year: "numeric" } : undefined)}</p></div>
      {state || <><div className="md:hidden">{list(anchor, true)}</div><div className="hidden max-h-[440px] overflow-auto md:block">{view === "month" ? <><div className="grid grid-cols-7 gap-1" aria-label="Consultas por dia do mês">{daysOf(month.from, month.to).map(day => <button key={day} aria-label={`${label(day)}, ${counts[day] ?? 0} consultas`} onClick={() => selectDay(day)} className={cn("min-h-9 rounded-lg text-xs", counts[day] > 2 ? "bg-gold-500" : counts[day] ? "bg-gold-100" : "bg-ivory")} style={day === month.from ? { gridColumnStart: (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7 + 1 } : undefined}>{Number(day.slice(-2))}</button>)}</div><p className="mt-4 text-sm text-ink-soft">{items.filter(e => e.allDay ? e.start < month.to && e.end > month.from : localDateTime(e.start, zone).slice(0, 10) < month.to && localDateTime(e.end, zone).slice(0, 10) >= month.from).length} compromissos no mês</p></> : view === "day" ? layout === "list" ? list(anchor, true) : timeline(anchor) : layout === "list" ? weekDays.map(day => <section key={day} className="mb-4"><h3 className="mb-2 text-[11px] font-extrabold tracking-wider text-ink-muted uppercase">{day === today ? "Hoje · " : ""}{label(day, { weekday: "long", day: "numeric" })}</h3>{list(day)}</section>) : <div className="grid grid-cols-6 gap-1" aria-label="Grade semanal">{weekDays.map(day => <section key={day} className="min-w-0"><h3 className="mb-2 text-center text-[10px] font-bold">{label(day, { weekday: "short", day: "numeric" })}</h3>{onDay(day).map(e => <button key={e.id} onClick={() => setSelected(e)} className="mb-1 min-h-11 w-full rounded-lg bg-ivory p-1 text-left text-[10px] break-words"><strong className="block">{e.allDay ? "Dia inteiro" : time(e.start)}</strong>{e.title}</button>)}</section>)}</div>}</div></>}
      {selected && ready && !result.error && <section aria-label="Detalhes do compromisso" className="mt-4 border-t border-line pt-4"><h3 className="font-bold break-words">{selected.title}</h3><p className="mt-2 text-sm whitespace-pre-wrap break-words">{selected.notes}</p><div className="mt-3 flex flex-wrap gap-3"><Link href="/agenda" className="text-sm text-navy-900 underline">Gerenciar na agenda</Link><button onClick={() => setSelected(null)} className="min-h-11 text-sm">Fechar detalhes</button></div></section>}
    </AppCard>
  </div>;
}
