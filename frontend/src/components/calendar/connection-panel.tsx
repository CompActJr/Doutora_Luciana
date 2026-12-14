"use client";
import { useCallback, useEffect, useId, useState } from "react";
import type { CalendarChoice, CalendarStatus } from "@dra/contracts";
import { calendarRequest } from "@/lib/calendar";
import Image from "next/image";
import { StatusBadge } from "@/components/app/status-badge";
import { Check } from "lucide-react";

export function useCalendarStatus() {
  const [status, setStatus] = useState<CalendarStatus | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => { const value = await calendarRequest<CalendarStatus>("/status"); setStatus(value); setError(""); return value; }, []);
  useEffect(() => {
    const controller = new AbortController();
    calendarRequest<CalendarStatus>("/status", { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) { setStatus(value); setError(""); } })
      .catch((error: Error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, []);
  return { status, error, reload };
}
export function CalendarConnectionPanel({ status, reload, disabled = false, integration = false }: { status: CalendarStatus | null; reload: () => Promise<unknown>; disabled?: boolean; integration?: boolean }) {
  const selectId = useId();
  const [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<CalendarChoice[] | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const inactive = busy || disabled;
  async function connect() {
    setBusy(true); setError("");
    try { const { authorizationUrl } = await calendarRequest<{ authorizationUrl: string }>("/connect", { method: "POST", body: "{}" }); window.location.assign(authorizationUrl); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível iniciar a conexão."); setBusy(false); }
  }
  async function loadChoices() {
    setBusy(true); setError("");
    try { const { items } = await calendarRequest<{ items: CalendarChoice[] }>("/calendars"); setChoices(items); setSelected(status?.calendar?.id ?? ""); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível consultar agendas."); await reload().catch(() => {}); }
    finally { setBusy(false); }
  }
  async function choose() {
    if (!status || !selected) return;
    setBusy(true); setError(""); setNotice("");
    try { await calendarRequest("/selection", { method: "PUT", body: JSON.stringify({ calendarId: selected, connectionRevision: status.revision, connectionGeneration: status.generation }) }); setChoices(null); await reload(); setNotice("Agenda selecionada. As consultas são lidas diretamente do Google."); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível selecionar."); }
    finally { setBusy(false); }
  }
  async function disconnect() {
    if (!status || !window.confirm("Desconectar o Google Agenda deste painel? Os compromissos existentes no Google serão preservados.")) return;
    setBusy(true); setError(""); setNotice("");
    try { const result = await calendarRequest<{ revoked: boolean }>("/disconnect", { method: "POST", body: JSON.stringify({ connectionRevision: status.revision, connectionGeneration: status.generation }) }); setChoices(null); await reload(); setNotice(result.revoked ? "Conta desconectada. Os compromissos foram preservados no Google." : "Conta removida do painel. A revogação no Google não foi confirmada; confira as permissões da conta Google."); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível desconectar."); }
    finally { setBusy(false); }
  }
  return <section aria-label="Integração Google Agenda" className={`grid min-w-0 gap-3 rounded-card bg-white shadow-card [&_p]:text-sm [&_.editor-actions]:flex-wrap ${integration ? "p-[26px]" : "p-5"}`} aria-busy={busy}><div className="flex flex-wrap items-start gap-3">{integration ? <span className="mr-auto grid size-14 place-items-center rounded-field bg-ivory"><Image src="/integrations/google-calendar.svg" alt="" width={32} height={32} /></span> : <><Image src="/integrations/google-calendar.svg" alt="" width={36} height={36} /><div className="mr-auto"><h2 className="text-lg font-extrabold text-navy-900">Google Agenda</h2><span className="text-xs text-ink-soft">Consultas da clínica</span></div></>}<StatusBadge status={status?.connected && !status.needsReconnect ? "connected" : "disconnected"}>{!status ? "Consultando…" : status.connected ? status.needsReconnect ? "Reconectar" : "Conta conectada" : "Sem conexão"}</StatusBadge></div>
    {integration && <><div className="mt-2"><h2 className="text-xl font-extrabold text-ink">Google Agenda</h2><p className="mt-1 text-ink-soft">Consultas da clínica no painel, com gestão manual.</p></div><ul className="my-1 grid gap-3 text-sm text-ink-soft">{["Ver consultas por dia, semana e mês", "Criar, reagendar e cancelar consultas", "Independente do WhatsApp e da IA"].map(text => <li key={text} className="flex items-start gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-navy-50 text-navy-900"><Check className="size-3" aria-hidden="true" /></span>{text}</li>)}</ul></>}
    {!status ? <p role="status">Consultando conexão…</p> : <>
    {!status.configured && <p>A conexão com o Google Agenda ainda não está disponível.</p>}
    {status.connected && <><p className="break-words">Conta: <strong>{status.email}</strong></p><p className="field-help break-words">{status.calendar ? `${status.calendar.name} · ${status.calendar.timeZone}` : "Escolha a agenda de consultas para começar."}</p>{status.needsReconnect && <p className="feedback feedback-error">O Google solicitou uma nova autorização. Reconecte a conta para consultar e gerenciar as consultas.</p>}</>}
    <div className={`editor-actions mt-4 ${integration ? "[&>.button]:w-full [&>.button]:gap-2" : ""}`}>{status.configured && <button className="button" type="button" disabled={inactive || !status.configured} onClick={() => void connect()}>{integration && <Image src="/integrations/google-calendar.svg" alt="" width={20} height={20} />}{busy ? "Aguarde…" : status.connected ? "Reconectar conta Google" : integration ? "Conectar com Google" : "Conectar Google Agenda"}</button>}{status.connected && <><button className="button-secondary" type="button" disabled={inactive || status.needsReconnect || !status.configured} onClick={() => void loadChoices()}>{status.calendar ? "Alterar agenda" : "Escolher agenda"}</button><button className="text-action" type="button" disabled={inactive} onClick={() => void disconnect()}>Desconectar</button></>}</div>
    {choices && <div className="content-form"><label htmlFor={selectId}>Agenda de consultas</label><select id={selectId} className="field" value={selected} disabled={inactive} onChange={(e) => setSelected(e.target.value)}><option value="">Selecione uma agenda</option>{choices.map((item) => <option key={item.id} value={item.id}>{item.name}{item.primary ? " · Principal" : ""} · {item.timeZone}</option>)}</select>{!choices.length && <p className="field-help">Nenhuma agenda com permissão de edição. Confira o compartilhamento no Google.</p>}<button className="button-secondary" disabled={inactive || !selected} onClick={() => void choose()}>Usar esta agenda</button></div>}
    </>}{error && <p role="alert" className="feedback feedback-error mt-4">{error}</p>}{notice && <p role="status" className="feedback mt-4">{notice}</p>}{!integration && <p className="text-xs! text-ink-soft">Acesso exclusivo da doutora. A agenda é independente do WhatsApp e da IA.</p>}
  </section>;
}
export function CalendarIntegrationCard() {
  const { status, error, reload } = useCalendarStatus();
  return <div className="min-w-0">{error && <p role="alert" className="feedback feedback-error">{error}</p>}<CalendarConnectionPanel status={status} reload={reload} integration /></div>;
}
