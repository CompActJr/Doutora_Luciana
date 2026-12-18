"use client";

import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, List } from "lucide-react";
import type { Appointment, CalendarEventsResponse, CalendarStatus } from "@dra/contracts";
import { addDays, calendarRequest, localDateTime, periodFor } from "@/lib/calendar";
import { useCachedResource } from "@/lib/cached-resource";
import { AppCard } from "@/components/app/app-card";
import { AppointmentItem } from "@/components/app/appointment-item";
import { DayTimeline, type TimelineAppointment } from "@/components/app/day-timeline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/app/status-badge";

type View = "day" | "week" | "month" | "custom";
type Range = { from: string; to: string };

const VIEWS: { value: View; label: string }[] = [{ value: "day", label: "Dia" }, { value: "week", label: "Semana" }, { value: "month", label: "Mês" }, { value: "custom", label: "Personalizado" }];

/** Período personalizado salvo neste navegador (somente as datas escolhidas). */
const CUSTOM_KEY = "dra.inicio.periodo-personalizado";
/** A API consulta no máximo 42 dias por vez. */
const MAX_CUSTOM_DAYS = 42;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const daysOf = (from: string, to: string) => { const days: string[] = []; for (let day = from; day < to; day = addDays(day, 1)) days.push(day); return days; };
const label = (day: string, options: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) => new Intl.DateTimeFormat("pt-BR", { ...options, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
const short = (day: string) => label(day, { day: "numeric", month: "short" }).replace(".", "");
const spanDays = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;

function readSavedRange(): Range | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(CUSTOM_KEY) ?? "null") as Partial<Range> | null;
    if (saved && typeof saved.from === "string" && typeof saved.to === "string" && DATE.test(saved.from) && DATE.test(saved.to) && saved.from <= saved.to && spanDays(saved.from, saved.to) <= MAX_CUSTOM_DAYS) return { from: saved.from, to: saved.to };
  } catch { /* preferência ilegível: ignora */ }
  return null;
}

function shiftMonth(day: string, delta: number) {
  const date = new Date(`${day.slice(0, 7)}-01T12:00:00Z`); date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 10);
}

export function DashboardCalendar({ status, statusError, reloadStatus, onConnect, connecting }: {
  status: CalendarStatus | null; statusError: string; reloadStatus: () => Promise<unknown>; onConnect: () => Promise<void>; connecting: boolean;
}) {
  const zone = status?.calendar?.timeZone ?? "America/Sao_Paulo";
  const [now, setNow] = useState(() => new Date());
  const today = localDateTime(now, zone).slice(0, 10);
  const [anchor, setAnchor] = useState(today);
  const [view, setView] = useState<View>("week");
  // Formato sempre começa em lista; grade fica no menu do ícone.
  const [layout, setLayout] = useState<"list" | "grid">("list");
  // Só aparece na opção Personalizado, então ler o navegador aqui não altera a primeira renderização.
  const [custom, setCustom] = useState<Range>(() => (typeof window === "undefined" ? null : readSavedRange()) ?? { from: today, to: addDays(today, 6) });
  const [draft, setDraft] = useState<Range>(custom);
  const [customError, setCustomError] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const [selected, setSelected] = useState<Appointment | null>(null);

  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 60_000); return () => window.clearInterval(timer); }, []);

  const period = view === "custom" ? { from: custom.from, to: addDays(custom.to, 1) } : periodFor(anchor, view);
  const connected = Boolean(status?.configured && status.connected && status.calendar && !status.needsReconnect);
  const generation = status?.generation, revision = status?.revision;
  const query = connected && generation && revision ? new URLSearchParams({ from: period.from, to: period.to, connectionRevision: String(revision), connectionGeneration: generation }).toString() : null;
  // Compromissos do painel inicial com o mesmo cache (5 min, só com o painel em uso).
  const events = useCachedResource(query ? `calendar-events:${query}` : null, () => calendarRequest<CalendarEventsResponse>(`/events?${query}`));
  useEffect(() => { if (events.error) void reloadStatus().catch(() => {}); }, [events.error, reloadStatus]);

  const ready = Boolean(query) && !events.loading;
  const items = ready && !events.error ? events.data?.items ?? [] : [];
  const onDay = (day: string) => items.filter(item => item.allDay ? item.start <= day && item.end > day : localDateTime(item.start, zone).slice(0, 10) <= day && localDateTime(new Date(new Date(item.end).getTime() - 1), zone).slice(0, 10) >= day).sort((a, b) => a.start.localeCompare(b.start));
  const periodDays = daysOf(period.from, period.to);
  const counts = Object.fromEntries(periodDays.map(day => [day, onDay(day).length]));
  const total = new Set(periodDays.flatMap(day => onDay(day).map(item => item.id))).size;
  const time = (value: string) => localDateTime(value, zone).slice(11, 16);
  const nowTime = localDateTime(now, zone).slice(11, 16);
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  // Semana de segunda a sábado; domingo só aparece quando houver compromisso.
  const weekDays = periodDays.filter((day, index) => index < 6 || counts[day] > 0);

  // "Personalizado" abre o modal; o período só muda ao salvar.
  function changeView(next: View) { if (next === "custom") return; setView(next); setSelected(null); }
  function openCustom() { setDraft(custom); setCustomError(""); setCustomOpen(true); }
  function selectDay(day: string) { setAnchor(day); setSelected(null); setView("day"); }
  function move(delta: number) { setSelected(null); setAnchor(view === "day" ? addDays(anchor, delta) : view === "week" ? addDays(anchor, 7 * delta) : shiftMonth(anchor, delta)); }
  function saveCustom(event: React.FormEvent) {
    event.preventDefault();
    if (!DATE.test(draft.from) || !DATE.test(draft.to)) return setCustomError("Informe as duas datas.");
    if (draft.from > draft.to) return setCustomError("A data final deve ser igual ou posterior à inicial.");
    if (spanDays(draft.from, draft.to) > MAX_CUSTOM_DAYS) return setCustomError(`Escolha um período de até ${MAX_CUSTOM_DAYS} dias.`);
    setCustomError(""); setSelected(null); setCustom(draft); setView("custom"); setCustomOpen(false);
    try { window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(draft)); } catch { /* sem armazenamento: vale só nesta visita */ }
  }

  const periodLabel = view === "day" ? label(anchor) : view === "week" ? `${short(weekDays[0])} – ${short(weekDays[weekDays.length - 1])}` : view === "month" ? label(anchor, { month: "long", year: "numeric" }) : `${spanDays(custom.from, custom.to)} ${spanDays(custom.from, custom.to) === 1 ? "dia" : "dias"} · ${short(custom.from)} – ${short(custom.to)}`;
  const isCurrent = view === "custom" || periodFor(today, view).from === period.from;

  const nowLine = <div aria-label={`Agora, ${nowTime}`} className="my-3 flex items-center gap-2 text-[10px] font-bold text-navy-900"><span className="rounded bg-gold-500 px-1">{nowTime}</span><span className="h-px flex-1 bg-gold-500" /></div>;
  const empty = statusError ? "Não foi possível consultar a conexão." : !status ? "Consultando conexão…" : !status.configured ? "Conexão com Google Agenda indisponível." : status.needsReconnect ? "Reconecte sua conta para consultar os compromissos." : status.connected ? "Escolha uma agenda para visualizar os compromissos." : "Conecte sua agenda para visualizar as consultas.";
  const connectionState = <div className="py-5 text-sm text-ink-soft" role="status"><p>{empty}</p>{status?.configured && (!status.connected || status.needsReconnect) ? <Button className="mt-4" disabled={connecting} onClick={() => void onConnect()}>Conectar Google Agenda</Button> : status?.connected && <Link className="mt-3 inline-block text-navy-900 underline" href="/agenda">Escolher agenda</Link>}</div>;

  function list(day: string, showNow = false) {
    const dayEvents = onDay(day);
    const later = dayEvents.findIndex(event => !event.allDay && time(event.start) > nowTime);
    return <div className="grid gap-2">{!dayEvents.length && <p className="py-4 text-sm text-ink-soft">Nenhuma consulta neste dia</p>}{dayEvents.map((event, index) => <Fragment key={event.id}>{showNow && day === today && index === later && nowLine}<button type="button" onClick={() => setSelected(event)} className="w-full cursor-pointer rounded-field text-left" aria-label={`Ver compromisso: ${event.title}`}><AppointmentItem status={event.appointmentStatus} time={event.allDay ? "Dia inteiro" : time(event.start)} name={event.title} procedure={event.allDay ? "Bloqueio de dia inteiro" : `Até ${time(event.end)}`} /></button></Fragment>)}{showNow && day === today && later === -1 && nowLine}</div>;
  }
  function daySection(day: string) {
    return <section key={day} className="mb-4"><h3 className="mb-2 text-[11px] font-extrabold tracking-wider text-ink-muted uppercase">{day === today ? "Hoje · " : ""}{label(day, view === "week" ? { weekday: "long", day: "numeric" } : { weekday: "short", day: "numeric", month: "short" })}</h3>{list(day, true)}</section>;
  }
  function timeline(day: string) {
    const all = onDay(day);
    const entries: TimelineAppointment[] = all.filter(e => !e.allDay).map(event => ({ id: event.id, date: day, startMinute: localDateTime(event.start, zone).slice(0, 10) < day ? 0 : minutes(time(event.start)), endMinute: localDateTime(event.end, zone).slice(0, 10) > day ? 1440 : minutes(time(event.end)), time: time(event.start), name: event.title, status: event.appointmentStatus }));
    const outside = all.filter(e => e.allDay || !entries.some(entry => entry.id === e.id && entry.endMinute > 480 && entry.startMinute < 1080));
    return <><DayTimeline date={day} label={label(day)} appointments={entries} today={today} nowMinute={minutes(nowTime)} pixelsPerHour={30} onSelect={id => setSelected(all.find(e => e.id === id) ?? null)} />{outside.length > 0 && <div className="mt-5 grid gap-2"><p className="text-xs text-ink-soft">Dia inteiro ou fora de 8h–18h</p>{outside.map(e => <button key={e.id} className="min-h-11 text-left text-sm" onClick={() => setSelected(e)}>{e.allDay ? "Dia inteiro" : time(e.start)} · {e.title}<span className="mt-1 block"><StatusBadge status={e.appointmentStatus ?? "unclassified"} /></span></button>)}</div>}</>;
  }
  function heatGrid() {
    return <div className="grid grid-cols-7 gap-1" aria-label="Consultas por dia do período">{["S", "T", "Q", "Q", "S", "S", "D"].map((initial, index) => <span key={index} aria-hidden="true" className="text-center text-[10px] font-bold text-ink-soft">{initial}</span>)}{periodDays.map((day, index) => <button key={day} aria-label={`${label(day)}, ${counts[day] ?? 0} consultas`} onClick={() => selectDay(day)} className={cn("min-h-9 rounded-lg text-xs", counts[day] > 2 ? "bg-gold-500" : counts[day] ? "bg-gold-100" : "bg-ivory", day === today && "ring-2 ring-navy-900")} style={index === 0 ? { gridColumnStart: (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7 + 1 } : undefined}>{Number(day.slice(-2))}</button>)}</div>;
  }

  const busyDays = periodDays.filter(day => counts[day] > 0);
  const listView = view === "day" ? list(anchor, true) : busyDays.length ? busyDays.map(daySection) : <p className="py-4 text-sm text-ink-soft">Nenhum compromisso neste período</p>;
  const gridView = view === "day" ? timeline(anchor) : view === "week" ? <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${weekDays.length}, minmax(0, 1fr))` }} aria-label="Grade semanal">{weekDays.map(day => <section key={day} className="min-w-0"><h3 className="mb-2 text-center text-[10px] font-bold">{label(day, { weekday: "short", day: "numeric" })}</h3>{onDay(day).map(e => <button key={e.id} onClick={() => setSelected(e)} className="mb-1 min-h-11 w-full rounded-lg bg-ivory p-1 text-left text-[10px] break-words"><strong className="block">{e.allDay ? "Dia inteiro" : time(e.start)}</strong>{e.title}<span className="mt-1 block"><StatusBadge status={e.appointmentStatus ?? "unclassified"} /></span></button>)}</section>)}</div> : heatGrid();
  const state = !connected ? connectionState : !ready ? <p role="status" className="py-5 text-sm text-ink-soft">Consultando compromissos…</p> : events.error ? <div role="alert" className="py-5 text-sm text-danger-700"><p>{events.error}</p><Button variant="secondary" className="mt-3" onClick={() => void events.refresh().catch(() => {})}>Tentar novamente</Button></div> : null;

  return <AppCard className="block min-w-0 p-4 md:p-5" aria-busy={connected && !ready}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">Seus compromissos</h2>
      <div className="flex items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="sm" aria-label={`Período dos compromissos: ${VIEWS.find(option => option.value === view)?.label}`}>{VIEWS.find(option => option.value === view)?.label}<ChevronDown className="size-3.5" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent aria-label="Período dos compromissos">
            <DropdownMenuLabel>Período</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={view} onValueChange={next => changeView(next as View)}>{VIEWS.map(option => <DropdownMenuRadioItem key={option.value} value={option.value} onSelect={option.value === "custom" ? openCustom : undefined}>{option.label}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="hidden md:block">
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon-sm" aria-label={`Formato dos compromissos: ${layout === "list" ? "lista" : "grade"}`}>{layout === "list" ? <List /> : <LayoutGrid />}</Button></DropdownMenuTrigger>
            <DropdownMenuContent aria-label="Formato dos compromissos" className="min-w-36">
              <DropdownMenuLabel>Formato</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={layout} onValueChange={next => setLayout(next as "list" | "grid")}><DropdownMenuRadioItem value="list"><List />Lista</DropdownMenuRadioItem><DropdownMenuRadioItem value="grid"><LayoutGrid />Grade</DropdownMenuRadioItem></DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
    <div className="mb-4 flex items-center justify-between gap-2">
      <p className="text-xs font-semibold text-ink-soft first-letter:uppercase" aria-live="polite" data-testid="period-label">{periodLabel}</p>
      {view === "custom" && <Button type="button" variant="ghost" size="sm" onClick={openCustom}>Alterar datas</Button>}
      {view !== "custom" && <div className="flex shrink-0 items-center gap-1">{!isCurrent && <Button type="button" variant="ghost" size="sm" onClick={() => { setAnchor(today); setSelected(null); }}>Hoje</Button>}<Button type="button" variant="ghost" size="icon-sm" aria-label="Período anterior" onClick={() => move(-1)}><ChevronLeft /></Button><Button type="button" variant="ghost" size="icon-sm" aria-label="Próximo período" onClick={() => move(1)}><ChevronRight /></Button></div>}
    </div>
    {state || <>
      <div className={cn("max-h-[520px] overflow-auto", layout === "grid" && "md:hidden")}>{listView}</div>
      {layout === "grid" && <div className="hidden max-h-[520px] overflow-auto md:block">{gridView}</div>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs"><p className="text-ink-soft">{view !== "day" && `${total} ${total === 1 ? "compromisso" : "compromissos"} no período`}</p><Link href="/agenda" className="min-h-11 content-center font-bold text-gold-700 md:min-h-0">Gerenciar na agenda</Link></div>
    </>}
    {selected && ready && !events.error && <section aria-label="Detalhes do compromisso" className="mt-4 border-t border-line pt-4"><h3 className="font-bold break-words">{selected.title}</h3><div className="mt-2"><StatusBadge status={selected.appointmentStatus ?? "unclassified"} /></div><p className="mt-2 text-sm whitespace-pre-wrap break-words">{selected.notes}</p><div className="mt-3 flex flex-wrap gap-3"><Link href="/agenda" className="text-sm text-navy-900 underline">Gerenciar na agenda</Link><button onClick={() => setSelected(null)} className="min-h-11 text-sm">Fechar detalhes</button></div></section>}
    <Dialog open={customOpen} onOpenChange={setCustomOpen}>
      <DialogContent>
        <DialogTitle>Período personalizado</DialogTitle>
        <DialogDescription>Escolha as datas dos compromissos que quer ver.</DialogDescription>
        <form onSubmit={saveCustom} className="grid gap-3" aria-label="Período personalizado">
          <div className="grid grid-cols-2 gap-3"><label className="grid gap-1 text-xs font-bold text-ink">De<Input type="date" value={draft.from} max={draft.to || undefined} onChange={e => { setCustomError(""); setDraft(d => ({ ...d, from: e.target.value })); }} className="h-11" /></label><label className="grid gap-1 text-xs font-bold text-ink">Até<Input type="date" value={draft.to} min={draft.from || undefined} onChange={e => { setCustomError(""); setDraft(d => ({ ...d, to: e.target.value })); }} className="h-11" /></label></div>
          <p className="text-xs text-ink-soft" data-testid="custom-days">{DATE.test(draft.from) && DATE.test(draft.to) && draft.from <= draft.to && <><strong className={cn("text-navy-900", spanDays(draft.from, draft.to) > MAX_CUSTOM_DAYS && "text-danger-700")}>{spanDays(draft.from, draft.to)} {spanDays(draft.from, draft.to) === 1 ? "dia" : "dias"}</strong> · </>}{MAX_CUSTOM_DAYS} dias no máximo</p>
          {customError && <p role="alert" className="text-xs text-danger-700">{customError}</p>}
          <div className="flex flex-wrap justify-end gap-2"><DialogClose asChild><Button type="button" variant="ghost">Cancelar</Button></DialogClose><Button type="submit">Salvar período</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  </AppCard>;
}
