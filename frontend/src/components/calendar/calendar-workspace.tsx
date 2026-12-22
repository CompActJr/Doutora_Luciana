"use client";

import { maskPhone } from "@/lib/handoffs";
import { useFeedback } from "@/components/ui/feedback";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Plus, Settings } from "lucide-react";
import Image from "next/image";
import type { Appointment, AppointmentInput, AppointmentStatus, CalendarEventsResponse } from "@dra/contracts";
import { ApiError } from "@/lib/api";
import { useCachedResource, useForcedRefresh } from "@/lib/cached-resource";
import { calendarRequest, localDateTime, addDays, periodFor } from "@/lib/calendar";
import { confirmDiscard, useUnsavedChanges } from "@/lib/unsaved-changes";
import { CalendarConnectionPanel, useCalendarStatus } from "./connection-panel";
import { AgendaTimeline, CalendarEventList, dateLabel, eventsOn, eventTime } from "./agenda-views";
import { MonthCalendar } from "@/components/app/month-calendar";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { StatusBadge } from "@/components/app/status-badge";
import { appointmentCategory, appointmentFilters, appointmentStatusLabels, appointmentStatusStyles, type AppointmentFilter } from "@/lib/appointment-status";
import { cn } from "@/lib/utils";

type EditorForm = AppointmentInput & { appointmentStatus: AppointmentStatus | null };
const blank: EditorForm = { title: "", notes: "", startLocal: "", endLocal: "", appointmentStatus: "waiting" };
const labelDate = (day: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
const subscribeLocation = (listener: () => void) => { window.addEventListener("popstate", listener); return () => window.removeEventListener("popstate", listener); };
export function CalendarWorkspace() {
  const { status, error: statusError, reload } = useCalendarStatus();
  const zone = status?.calendar?.timeZone ?? "America/Sao_Paulo";
  const [anchor, setAnchor] = useState(() => localDateTime(new Date(), "America/Sao_Paulo").slice(0, 10));
  const [view, setView] = useState<"day" | "week" | "month">("week");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useFeedback("error");
  const [notice, setNotice] = useFeedback("success");
  const [linkPhone,setLinkPhone]=useState("");
  const [refresh, setRefresh] = useState(0);
  const [saved, setSaved] = useState<Appointment | null>(null);
  const [form, setForm] = useState<EditorForm>(blank);
  const [filters, setFilters] = useState<AppointmentFilter[]>(appointmentFilters.map(option => option.value));
  const [editing, setEditing] = useState(false);
  const [newDate, setNewDate] = useState("");
  const [editorConnection, setEditorConnection] = useState<{ connectionRevision: number; connectionGeneration: string | null } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [connectionOpen, setConnectionOpen] = useState(false);
  const callback = useSyncExternalStore(subscribeLocation, () => new URLSearchParams(window.location.search).get("connection"), () => null);
  const [clock, setClock] = useState<Date | null>(null);
  useEffect(() => { const tick = () => setClock(new Date()); const first = window.setTimeout(tick, 0); const timer = window.setInterval(tick, 60000); return () => { clearTimeout(first); clearInterval(timer); }; }, []);
  const titleField = useRef<HTMLInputElement>(null);
  const pending = useRef<{ payload: string; requestId: string } | null>(null);
  const initial = useMemo(() => saved ? { title: saved.title, notes: saved.notes, startLocal: saved.allDay ? "" : localDateTime(saved.start, zone), endLocal: saved.allDay ? "" : localDateTime(saved.end, zone), appointmentStatus: saved.appointmentStatus } : blank, [saved, zone]);
  const dirty = editing && JSON.stringify(form) !== JSON.stringify(initial);
  useUnsavedChanges(dirty || busy, () => { setForm(initial); });
  const period = periodFor(anchor, view);
  const connected = Boolean(status?.configured && status.connected && status.calendar && !status.needsReconnect);
  const generation = status?.generation, revision = status?.revision;
  const month = periodFor(anchor, "month");
  const from = month.from < period.from ? month.from : period.from;
  const to = month.to > period.to ? month.to : period.to;
  const query = connected && generation && revision ? new URLSearchParams({ from, to, connectionRevision: String(revision), connectionGeneration: generation }).toString() : null;
  const events = useCachedResource(query ? `calendar-events:${query}` : null, () => calendarRequest<CalendarEventsResponse>(`/events?${query}`));
  useForcedRefresh(refresh, events.refresh);
  useEffect(() => { if (events.error) void reload().catch(() => {}); }, [events.error, reload]);
  const data = connected ? events.data : undefined;
  const fetchError = connected ? events.error ?? "" : "";
  const loading = connected && events.loading;
  const now = clock ? localDateTime(clock, zone) : "";
  const days: string[] = [];
  for (let day = period.from; day < period.to; day = addDays(day, 1)) days.push(day);
  const items = data?.items ?? [];
  const periodItems = items.filter(item => days.some(day => eventsOn([item], day, zone).length));
  const filteredItems = items.filter(item => filters.includes(appointmentCategory(item)));
  const visibleItems = periodItems.filter(item => filters.includes(appointmentCategory(item)));
  const hasFilter = filters.length !== appointmentFilters.length;
  const statusCounts = Object.fromEntries(appointmentFilters.map(option => [option.value, new Set(periodItems.filter(item => appointmentCategory(item) === option.value).map(item => item.id)).size]));
  const monthDays: string[] = [];
  for (let day = month.from; day < month.to; day = addDays(day, 1)) monthDays.push(day);
  const counts = Object.fromEntries(monthDays.map(day => [day, eventsOn(items, day, zone).length]));
  const time = (value: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
  function open(item: Appointment) {
    setLinkPhone("");
    if (!confirmDiscard(dirty)) return;
    setEditorConnection(status ? { connectionRevision: status.revision, connectionGeneration: status.generation } : null);
    setSaved(item); setForm({ title: item.title, notes: item.notes, startLocal: item.allDay ? "" : localDateTime(item.start, zone), endLocal: item.allDay ? "" : localDateTime(item.end, zone), appointmentStatus: item.appointmentStatus }); setEditing(true); setConflict(false); setError(""); setNotice(""); pending.current = null;
    window.setTimeout(() => titleField.current?.focus(), 0);
  }
  function create(day = anchor) {
    if (!confirmDiscard(dirty)) return;
    setEditorConnection(status ? { connectionRevision: status.revision, connectionGeneration: status.generation } : null);
    setNewDate(day);
    setSaved(null); setForm(blank); setEditing(true); setConflict(false); setError(""); setNotice(""); pending.current = null;
    window.setTimeout(() => titleField.current?.focus(), 0);
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!status) return;
    if (form.appointmentStatus === "cancelled" && saved?.appointmentStatus !== "cancelled" && !window.confirm("Cancelar esta consulta? Ela permanecerá visível como cancelada e o horário será liberado.")) return;
    setBusy(true); setError(""); setNotice("");
    const payload = JSON.stringify({ ...form, ...editorConnection });
    if (!pending.current || pending.current.payload !== payload) pending.current = { payload, requestId: crypto.randomUUID() };
    try {
      const statusOnly = saved && form.title === initial.title && form.notes === initial.notes && form.startLocal === initial.startLocal && form.endLocal === initial.endLocal;
      const body = statusOnly ? { appointmentStatus: form.appointmentStatus, ...editorConnection, etag: saved.etag } : { ...form, ...editorConnection, ...(saved ? { etag: saved.etag } : { requestId: pending.current.requestId }) };
      await calendarRequest<{ event: Appointment }>(saved ? `/events/${saved.id}${statusOnly ? "/status" : ""}` : "/events", { method: saved ? "PATCH" : "POST", body: JSON.stringify(body) });
      setEditing(false); setSaved(null); setForm(blank); setConflict(false); pending.current = null; setRefresh((v) => v + 1); setNotice(saved ? "Consulta atualizada no Google Agenda." : "Consulta criada no Google Agenda.");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); if (e instanceof ApiError && e.status === 409 || saved && (!(e instanceof ApiError) || e.status >= 500)) setConflict(true); }
    finally { setBusy(false); }
  }
  async function deleteCancelled() {
    if (!saved || saved.appointmentStatus !== "cancelled" || !status || dirty || conflict || busy) return;
    if (!window.confirm(`Excluir “${saved.title}” do Google Agenda? A consulta cancelada sairá do histórico.${saved.recurring ? " Apenas esta ocorrência será excluída." : ""}`)) return;
    setBusy(true);
    setError("");
    try {
      await calendarRequest(`/events/${encodeURIComponent(saved.id)}/cancelled`, { method: "DELETE", body: JSON.stringify({ etag: saved.etag, ...editorConnection, confirmDeletion: true }) });
      setEditing(false); setSaved(null); setForm(blank); setRefresh(v => v + 1); setNotice("Consulta excluída do Google Agenda.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível excluir a consulta.");
      if (e instanceof ApiError && e.status === 409) setConflict(true);
    } finally { setBusy(false); }
  }
  async function cancelAppointment() {
    if (!saved || !status || !window.confirm(`Cancelar “${saved.title}”? A consulta ficará no histórico e o horário será liberado.${saved.recurring ? " Somente esta ocorrência será cancelada." : ""}`)) return;
    setBusy(true); setError(""); setNotice("");
    try { await calendarRequest(`/events/${saved.id}`, { method: "DELETE", body: JSON.stringify({ etag: saved.etag, ...editorConnection, confirmCancellation: true }) }); setEditing(false); setSaved(null); setForm(blank); setRefresh((v) => v + 1); setNotice("Consulta cancelada no Google Agenda."); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível cancelar."); if (e instanceof ApiError && e.status === 409) setConflict(true); }
    finally { setBusy(false); }
  }
  function close() {
    if (!confirmDiscard(dirty)) return;
    // Keep the refresh action available after a concurrent edit.
    if (!saved || !conflict) setError("");
    setEditing(false); setSaved(null); setForm(blank); setConflict(false);
  }
  function move(direction: number) {
    if (view === "month") { const date = new Date(`${anchor.slice(0, 7)}-01T12:00:00Z`); date.setUTCMonth(date.getUTCMonth() + direction); setAnchor(date.toISOString().slice(0, 10)); }
    else setAnchor(addDays(anchor, direction * (view === "week" ? 7 : 1)));
  }
  function selectDay(day: string) { if (!busy) setAnchor(day); }
  function changeTime(field: "startLocal" | "endLocal", value: string) {
    setForm(current => ({ ...current, [field]: value, appointmentStatus: current.appointmentStatus === "confirmed" ? "waiting" : current.appointmentStatus }));
    if (conflict) setError("");
    setConflict(false);
  }
  const moved = Boolean(saved && (form.startLocal !== initial.startLocal || form.endLocal !== initial.endLocal));
  const filterControls = <fieldset disabled={busy || loading || Boolean(fetchError)} className="grid gap-2">
    <legend className="mb-2 text-sm font-extrabold">Mostrar</legend>
    {appointmentFilters.map(option => <label key={option.value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-ink-soft"><input aria-label={option.label} type="checkbox" checked={filters.includes(option.value)} onChange={event => setFilters(current => event.target.checked ? [...current, option.value] : current.filter(value => value !== option.value))} className={cn("size-4 shrink-0", appointmentStatusStyles[option.value].accent)} /><span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", appointmentStatusStyles[option.value].dot)} /><span>{option.label}</span><span className={cn("ml-auto min-w-7 shrink-0 rounded-full px-2 py-1 text-center text-xs tabular-nums", appointmentStatusStyles[option.value].badge)} aria-label={`${option.label}: ${data && !fetchError ? statusCounts[option.value] : "indisponível"}`}>{data && !fetchError ? statusCounts[option.value] : "—"}</span></label>)}
    <Button type="button" variant="ghost" size="sm" onClick={() => setFilters(appointmentFilters.map(option => option.value))}>Mostrar todos</Button>
    <p className="text-xs text-ink-soft">Contagem no período selecionado.</p>
  </fieldset>;
  const miniCalendar = <MonthCalendar compact month={anchor.slice(0, 7)} selected={anchor} today={now.slice(0, 10)} counts={counts} week={view === "week" ? { from: period.from, to: addDays(period.to, -1) } : undefined} onSelect={selectDay} onMonthChange={month => selectDay(`${month}-01`)} />;
  const message = error || fetchError || statusError;
  return <div data-testid="agenda" className="min-w-0">
    <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-[28px] font-bold tracking-tight text-navy-900 md:text-4xl">Agenda</h1><p className="mt-1 hidden text-sm text-ink-soft md:block">{view === "month" ? dateLabel(anchor, { month: "long", year: "numeric" }) : `${dateLabel(period.from, { day: "numeric", month: "long" })}${view === "week" ? ` a ${dateLabel(addDays(period.to, -1), { day: "numeric", month: "long" })}` : ""}`}{connected && data ? ` · ${visibleItems.length}${hasFilter ? ` de ${periodItems.length}` : ""} compromissos` : ""}</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="hidden items-center gap-1 md:flex"><Button variant="secondary" size="icon" disabled={busy} aria-label="Período anterior" onClick={() => move(-1)}><ChevronLeft /></Button><Button variant="secondary" disabled={busy} onClick={() => setAnchor(localDateTime(new Date(), zone).slice(0, 10))}>Hoje</Button><Button variant="secondary" size="icon" disabled={busy} aria-label="Próximo período" onClick={() => move(1)}><ChevronRight /></Button></div>
        <Segmented label="Visualização da agenda" className="hidden bg-white md:inline-flex [&_[data-state=on]]:bg-navy-900 [&_[data-state=on]]:text-white" value={view} disabled={busy} onValueChange={setView} options={[{ value: "day", label: "Dia" }, { value: "week", label: "Semana" }, { value: "month", label: "Mês" }]} />
        <Button disabled={!connected || loading || busy} onClick={() => create()}><Plus /><span className="hidden md:inline">Nova consulta</span><span className="md:hidden">Consulta</span></Button>
      </div>
    </header>
    <Segmented label="Visualização da agenda no celular" className="mb-4 w-full md:hidden" value={view} disabled={busy} onValueChange={setView} options={[{ value: "day", label: "Dia" }, { value: "week", label: "Semana" }, { value: "month", label: "Mês" }]} />
    {callback && (callback !== "connected" || status?.connected && !status.calendar) && <p className="feedback mb-4" role="status">{callback === "connected" ? "Conta Google autorizada. Escolha a agenda da clínica para continuar." : callback === "denied" ? "A autorização foi cancelada. Você pode tentar conectar novamente." : "Não foi possível concluir a autorização. Inicie a conexão novamente."}</p>}
    {!editing && message && <div role="alert" className="feedback feedback-error mb-4"><p>{message}</p><Button variant="ghost" disabled={busy || loading} onClick={() => { setError(""); setRefresh(value => value + 1); void reload().catch(() => {}); }}>Atualizar agenda</Button></div>}
    {notice && <p className="feedback mb-4" role="status">{notice}</p>}
    {(!connected || connectionOpen) && <div className="mb-5"><CalendarConnectionPanel status={status} reload={reload} disabled={busy || editing} /></div>}
    {connected && <>
      <details className="mb-4 rounded-card bg-white p-4 md:hidden"><summary className="min-h-11 cursor-pointer content-center text-sm font-bold">Filtrar compromissos{hasFilter ? ` · ${visibleItems.length} de ${periodItems.length}` : ""}</summary>{filterControls}</details>
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[260px_minmax(0,1fr)]" aria-busy={loading || busy}>
        <aside className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-1">
          <section className="rounded-card bg-white p-4 shadow-card">{miniCalendar}<p className="mt-2 text-xs text-ink-soft">Total por dia, incluindo itens ocultos pelos filtros.</p></section>
          <div className="hidden gap-4 md:grid">
            <section className="rounded-card bg-white p-4 shadow-card">{filterControls}</section>
            <section className="flex items-center gap-3 rounded-card bg-white p-4 shadow-card"><Image src="/integrations/google-calendar.svg" alt="" width={30} height={30} /><div className="min-w-0 flex-1"><h2 className="text-sm font-extrabold">Google Agenda</h2><p className="text-xs font-semibold text-success-700">{loading ? "Consultando…" : data ? `Consultado às ${time(data.fetchedAt)}` : "Conectado"}</p></div><Button variant="ghost" size="icon" aria-label="Conexão Google" disabled={busy || dirty} onClick={() => setConnectionOpen(value => !value)}><Settings /></Button></section>
          </div>
        </aside>
        <div className="min-w-0">
          {loading ? <p role="status" className="rounded-card bg-white p-6">Consultando horários no Google…</p> : data ? <>
            {hasFilter && !visibleItems.length && <p role="status" className="mb-3 rounded-card bg-white p-4 text-sm text-ink-soft">Nenhum compromisso corresponde aos filtros. Use Mostrar todos para ver a agenda completa.</p>}
            <div className="hidden md:block">{view !== "month" ? <AgendaTimeline days={days} items={filteredItems} zone={zone} busy={busy} now={now} onOpen={open} /> : <section aria-label="Compromissos do mês" className="overflow-x-auto rounded-card bg-white p-5 shadow-card"><div className="grid min-w-[640px] grid-cols-7">{["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map(label => <span key={label} className="p-2 text-center text-xs font-bold text-ink-soft">{label}</span>)}{Array.from({ length: (new Date(`${month.from}T12:00:00Z`).getUTCDay() + 6) % 7 }, (_, index) => <span key={`empty-${index}`} />)}{monthDays.map(day => <section key={day} className="min-h-28 min-w-0 border-t border-line p-1"><button type="button" disabled={busy} aria-label={`Ver dia ${day}`} className={`mb-1 grid size-9 place-items-center rounded-full text-xs font-bold ${day === anchor ? "bg-navy-900 text-white" : day === now.slice(0, 10) ? "bg-gold-500 text-navy-900" : "text-ink-soft"}`} onClick={() => { selectDay(day); setView("day"); }}>{Number(day.slice(-2))}</button>{eventsOn(filteredItems, day, zone).map(item => <button key={item.id} type="button" disabled={busy} className={cn("mb-1 w-full rounded-[12px] border-l-[3px] p-2 text-left text-xs break-words", appointmentStatusStyles[appointmentCategory(item)].surface, appointmentStatusStyles[appointmentCategory(item)].border)} onClick={() => open(item)}><strong>{item.title}</strong><span className="block text-[10px] text-ink-soft">{eventTime(item, zone)}</span><span className="mt-1 block"><StatusBadge status={item.appointmentStatus ?? "unclassified"} /></span></button>)}</section>)}</div></section>}</div>
            <div className="md:hidden"><CalendarEventList day={anchor} items={filteredItems} zone={zone} busy={busy} onOpen={open} /></div>
          </> : <p className="rounded-card bg-white p-6 text-sm text-ink-soft">Não foi possível carregar os horários. Use Atualizar agenda.</p>}
        </div>
      </div>
      <details className="mt-4 text-xs text-ink-soft"><summary className="cursor-pointer py-2 font-bold">Opções da agenda</summary><div className="flex flex-wrap items-center gap-3 py-3"><label className="grid gap-2">Data da agenda<input type="date" className="field" value={anchor} disabled={busy} onChange={event => { if (event.target.value) setAnchor(event.target.value); }} /></label><Button variant="secondary" disabled={busy} onClick={() => setAnchor(localDateTime(new Date(), zone).slice(0, 10))}>Ir para hoje</Button><Button variant="secondary" disabled={busy || loading} onClick={() => setRefresh(value => value + 1)}>Atualizar</Button><Button variant="secondary" disabled={busy || dirty} onClick={() => setConnectionOpen(value => !value)}>Conexão Google</Button></div><p className="mb-2">{status?.calendar?.name} · Fuso: {zone}</p><p>Os horários são consultados diretamente no Google. Não há agendamento automático por IA. Salvar altera o Google Agenda; não envia mensagens ou lembretes.</p></details>
    </>}
    <Sheet open={editing} onOpenChange={value => { if (!value && !busy) close(); }}><SheetContent side="right" showCloseButton={false} className="w-full! max-w-lg! p-6" onOpenAutoFocus={event => { if (titleField.current) { event.preventDefault(); titleField.current.focus(); } }} onInteractOutside={event => { if (busy) event.preventDefault(); }} onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}>
      <div className="flex items-center justify-between gap-3"><SheetTitle>{saved ? saved.editable ? "Editar consulta" : "Detalhes do evento" : "Nova consulta"}</SheetTitle><Button variant="ghost" disabled={busy} onClick={close}>Fechar</Button></div><SheetDescription>Gerencie este compromisso diretamente no Google Agenda.</SheetDescription>
      {message && <p className="feedback feedback-error" role="alert">{message}</p>}
      {saved && <StatusBadge status={saved.appointmentStatus ?? "unclassified"} />}
      {saved?.statusIssue && saved.statusIssue !== "missing" && <p className="feedback">{saved.statusIssue === "schedule_changed" ? "O horário mudou no Google. Revise a situação desta consulta." : "A situação anterior precisa de revisão. Escolha uma situação para este compromisso."}</p>}
      {saved?.statusUpdatedAt && <p className="text-xs text-ink-soft">Situação registrada no painel em {localDateTime(saved.statusUpdatedAt, zone).replace("T", " ")}.</p>}
      {moved && saved?.appointmentStatus === "confirmed" && <p className="feedback">O novo horário precisa de confirmação. A situação volta para Aguardando confirmação; escolha Confirmada apenas se o novo horário já foi confirmado.</p>}
      {moved && saved?.appointmentStatus === "no_show" && <p className="feedback">Para reagendar esta consulta, corrija a situação para Aguardando confirmação, Confirmada ou Sem status.</p>}
      {saved?.appointmentStatus === "cancelled" && <p className="text-xs text-danger-700">Consulta cancelada: não bloqueia o horário. Para reativar, escolha outra situação e salve; o horário será conferido novamente.</p>}
      {saved?.recurring && <p className="feedback">As alterações afetam somente esta ocorrência.</p>}
      {!saved && newDate && <p className="text-xs text-ink-soft">Dia escolhido: {labelDate(newDate)}. Informe início e término; a duração não é definida automaticamente.</p>}
      {saved && !saved.editable ? <><p className="break-words">{saved.title}</p><p>{saved.allDay ? `${saved.start} · Dia inteiro` : `${localDateTime(saved.start, zone).replace("T", " ")} – ${time(saved.end)}`}</p><p className="whitespace-pre-wrap break-words">{saved.notes}</p><p className="text-xs text-ink-soft">Eventos de dia inteiro, especiais, bloqueados ou com convidados devem ser gerenciados no Google Agenda.</p></> : <form onSubmit={save}><fieldset disabled={busy} className="grid min-w-0 gap-4 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-2 [&_label]:text-sm [&_label]:font-bold [&_input]:w-full [&_input]:min-w-0 [&_textarea]:font-normal">
        <label htmlFor="appointment-title">Título da consulta<input ref={titleField} id="appointment-title" className="field" required minLength={3} maxLength={120} value={form.title} onChange={event => { setForm({ ...form, title: event.target.value }); setConflict(false); }} /></label>
        <label htmlFor="appointment-start">Início<input id="appointment-start" className="field" type="datetime-local" required value={form.startLocal} onChange={event => { changeTime("startLocal", event.target.value); }} /></label>
        <label htmlFor="appointment-end">Término<input id="appointment-end" className="field" type="datetime-local" required value={form.endLocal} onChange={event => { changeTime("endLocal", event.target.value); }} /></label>
        <label htmlFor="appointment-notes">Observações administrativas<textarea id="appointment-notes" rows={3} className="field" maxLength={2000} value={form.notes} onChange={event => { setForm({ ...form, notes: event.target.value }); setConflict(false); }} /></label>
        <label htmlFor="appointment-status">Situação da consulta<select id="appointment-status" aria-label="Situação da consulta" className="field w-full min-w-0" value={form.appointmentStatus ?? "unclassified"} onChange={event => { const value = event.target.value; setForm({ ...form, appointmentStatus: value === "unclassified" ? null : value as AppointmentStatus }); setConflict(false); }}>
          {saved && <option value="unclassified">Sem status</option>}
          {appointmentFilters.filter(option => option.value !== "unclassified" && (saved || option.value === "waiting" || option.value === "confirmed")).map(option => <option key={option.value} value={option.value} disabled={option.value === "no_show" && (!now || form.startLocal > now)}>{appointmentStatusLabels[option.value]}</option>)}
        </select></label>
        <p className="text-xs text-ink-soft">A situação é registrada manualmente. Cancelar mantém a consulta no histórico e libera o horário. Falta fica disponível após o início.</p>
        <p className="text-xs text-ink-soft">Horários em {zone}. Evite dados clínicos sensíveis. Salvar altera diretamente o Google Agenda; não envia WhatsApp nem cria lembretes pelo painel.</p>
        <Button type="submit" disabled={busy || conflict || saved !== null && !dirty}>{busy ? "Salvando…" : "Salvar no Google Agenda"}</Button>{saved && saved.appointmentStatus !== "cancelled" && <Button variant="secondary" disabled={busy || dirty || conflict} onClick={() => void cancelAppointment()}>Cancelar consulta</Button>}
        {saved?.appointmentStatus === "cancelled" && <Button type="button" variant="secondary" className="text-danger-700" disabled={busy || dirty || conflict} onClick={() => void deleteCancelled()}>Excluir consulta cancelada</Button>}
        {dirty && <p role="status" className="text-xs text-ink-soft">Alterações ainda não salvas no Google.</p>}
      </fieldset></form>}
      {saved?.editable&&<div className="mt-5 space-y-3 border-t border-line pt-4"><h3 className="font-bold">WhatsApp do paciente</h3><p className="text-sm text-ink-soft">{saved.whatsappLinked?"Confira o número completo com DDI e DDD. Para renovar um vínculo antigo, informe novamente o WhatsApp do paciente.":"Para a assistente consultar ou alterar esta consulta, vincule o WhatsApp correto do paciente. O número não será escrito nas observações."}</p><label className="block text-sm" htmlFor="appointment-phone">Número com DDD<input id="appointment-phone" type="tel" inputMode="tel" autoComplete="off" placeholder="(11) 98765-4321" className="field mt-2 w-full" disabled={busy} value={linkPhone} onChange={e=>setLinkPhone(maskPhone(e.target.value))}/></label><Button variant="secondary" disabled={busy||dirty||conflict||!linkPhone.trim()} onClick={async()=>{
        if(!status?.generation||!window.confirm("Confirma que este WhatsApp pertence ao paciente desta consulta?"))return;setBusy(true);setError("");
        try{const r=await calendarRequest<{event:Appointment}>(`/events/${encodeURIComponent(saved.id)}/whatsapp`,{method:"PUT",body:JSON.stringify({phone:linkPhone,etag:saved.etag,connectionRevision:status.revision,connectionGeneration:status.generation})});setSaved(r.event);setLinkPhone("");setNotice("WhatsApp vinculado à consulta.");setRefresh(v=>v+1);}catch{setError("Não foi possível vincular. Confira o número e atualize a consulta.");}finally{setBusy(false);}
      }}>Vincular WhatsApp</Button>{saved.whatsappLinked&&<Button variant="ghost" disabled={busy||dirty||conflict} onClick={async()=>{if(!status?.generation||!window.confirm("Remover o acesso desta consulta pelo WhatsApp?"))return;setBusy(true);try{const r=await calendarRequest<{event:Appointment}>(`/events/${encodeURIComponent(saved.id)}/whatsapp`,{method:"PUT",body:JSON.stringify({phone:"",etag:saved.etag,connectionRevision:status.revision,connectionGeneration:status.generation})});setSaved(r.event);setRefresh(v=>v+1);}catch{setError("Não foi possível remover o vínculo. Atualize a consulta.");}finally{setBusy(false);}}}>Remover vínculo</Button>}</div>}
    </SheetContent></Sheet>
  </div>;
}
