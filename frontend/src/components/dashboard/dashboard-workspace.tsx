"use client";

import { useFeedback } from "@/components/ui/feedback";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, RotateCw } from "lucide-react";
import { calendarRequest } from "@/lib/calendar";
import { invalidateCachedResources } from "@/lib/cached-resource";
import { AppCard } from "@/components/app/app-card";
import { IntegrationLogo } from "@/components/app/integration-logo";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { useCalendarStatus } from "@/components/calendar/connection-panel";
import { SimulatorWorkspace } from "@/components/simulator/simulator-workspace";
import { summarizeWhatsapp, useWhatsappStatus } from "@/lib/whatsapp";
import { summarizeOpenAiUsage, useAiStatus, useOpenAiUsage } from "@/lib/openai-usage";
import { DashboardCalendar } from "./dashboard-calendar";

export function DashboardWorkspace() {
  const { status: calendar, error: calendarError, reload } = useCalendarStatus();
  const [error, setError] = useFeedback("error");
  const [refresh, setRefresh] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [adjustmentSlot, setAdjustmentSlot] = useState<HTMLDivElement | null>(null);
  const whatsapp = summarizeWhatsapp(useWhatsappStatus(refresh));
  const consumption = summarizeOpenAiUsage(useOpenAiUsage(refresh));
  const aiStatus = useAiStatus(refresh);
  const ai = aiStatus.status ?? null;
  async function connect() {
    setConnecting(true); setError("");
    try { const { authorizationUrl } = await calendarRequest<{ authorizationUrl: string }>("/connect", { method: "POST", body: "{}" }); window.location.assign(authorizationUrl); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível conectar a agenda."); setConnecting(false); }
  }
  const connected = Boolean(calendar?.connected && !calendar.needsReconnect);
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone: calendar?.calendar?.timeZone ?? "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const calendarAction = !calendar ? <span>Consultando conexão…</span> : !calendar.configured ? <span>Conexão indisponível</span> : connected ? <Link href="/agenda">{calendar.calendar ? "Abrir agenda" : "Escolher agenda"}</Link> : <button type="button" disabled={connecting} onClick={() => void connect()} className="min-h-11 cursor-pointer underline underline-offset-4 md:min-h-0">{connecting ? "Conectando…" : calendar.needsReconnect ? "Reconectar agenda" : "Conectar agenda"}</button>;
  return <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-x-6" data-testid="dashboard">
    <header className="flex items-end justify-between gap-3 xl:col-start-1">
      <div><p className="text-xs font-semibold text-ink-soft capitalize md:hidden">{date}</p><h1 className="text-[26px] leading-tight font-bold tracking-tight text-navy-900 md:text-[32px] xl:text-4xl"><span className="md:hidden">Olá, Dra. Luciana</span><span className="hidden md:inline">Olá, Dra. Luciana Conceição</span></h1><p className="mt-2 hidden text-sm text-ink-soft md:block">Suas conexões, consultas e testes da assistente em um só lugar.</p></div>
      <Button variant="secondary" className="hidden shrink-0 bg-white md:inline-flex" onClick={() => { setRefresh(v => v + 1); invalidateCachedResources("calendar-events"); void reload().catch((e: Error) => setError(e.message)); }}><RotateCw className="size-4" />Atualizar</Button>
    </header>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:col-start-1" aria-label="Conexões do painel">
      <AppCard className="block p-4 md:min-h-[148px] xl:min-h-[176px] md:p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="flex size-9 items-center justify-center rounded-field bg-ivory md:size-[46px]"><IntegrationLogo integration="whatsapp" decorative /></span><span className="hidden lg:block"><StatusBadge status={whatsapp.badge} dot>{whatsapp.badgeLabel}</StatusBadge></span></div><h2 className="text-sm font-bold md:text-base">WhatsApp</h2><p className="text-xs text-ink-soft" data-testid="dashboard-whatsapp-state">{whatsapp.label}</p><p className="mt-1 hidden text-xs text-ink-soft md:block">{whatsapp.detail}</p></AppCard>
      <AppCard className="block p-4 md:p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="flex size-9 items-center justify-center rounded-field bg-ivory md:size-[46px]"><IntegrationLogo integration="google-calendar" decorative /></span><span className="hidden lg:block"><StatusBadge status={connected ? "connected" : "disconnected"} dot /></span></div><h2 className="text-sm font-bold md:text-base">Google Agenda</h2><div className="text-xs font-semibold text-navy-900">{calendarAction}</div></AppCard>
      <AppCard className="col-span-2 flex flex-row items-center gap-4 bg-navy-900 p-4 text-white md:col-span-1 md:block md:p-5"><div className="flex items-center justify-between gap-3"><span className="flex size-[46px] shrink-0 items-center justify-center rounded-field bg-white"><IntegrationLogo integration="openai" decorative /></span><h2 className="hidden text-xs font-bold md:block">ChatGPT</h2></div><div className="min-w-0 md:mt-3"><p className="text-xs text-navy-100 md:hidden">ChatGPT</p><p className="text-lg font-extrabold" data-testid="dashboard-openai-usage">{consumption.headline}</p><p className="mt-1 text-xs text-navy-100">{consumption.available ? "Gasto no mês, segundo a OpenAI" : !ai ? "Consultando IA…" : ai.available ? "IA disponível para testes" : "IA não configurada"}</p></div></AppCard>
    </div>
    {(error || aiStatus.error || calendarError) && <p role="alert" className="text-sm text-danger-700 xl:col-start-1">{error || aiStatus.error || calendarError}</p>}
    {/* Ao ajustar uma resposta, o painel do simulador ocupa a outra metade desta linha. */}
    <div className="min-w-0 xl:col-start-1 xl:flex xl:items-start xl:gap-5"><aside className="min-w-0 xl:flex-1" aria-label="Seus compromissos"><DashboardCalendar status={calendar} statusError={calendarError} reloadStatus={reload} onConnect={connect} connecting={connecting} /></aside><div ref={setAdjustmentSlot} className="mt-5 min-w-0 empty:hidden xl:mt-0 xl:flex-1" data-testid="adjustment-slot" /></div>
    <section className="hidden min-w-0 md:block xl:col-start-2 xl:row-start-1 xl:row-span-4" aria-label="Simulador de atendimento"><SimulatorWorkspace embedded adjustmentSlot={adjustmentSlot} /></section>
    <Link href="/simulador" className="block rounded-card bg-gold-500 p-5 text-navy-900 md:hidden"><span className="flex items-center justify-between text-[11px] font-extrabold tracking-[0.12em] uppercase">Simulador<span className="flex size-9 items-center justify-center rounded-full bg-navy-900 text-gold-500"><ArrowUpRight className="size-4" /></span></span><h2 className="mt-3 text-xl leading-tight font-extrabold">Teste uma conversa como se fosse um paciente</h2><p className="mt-3 text-sm">Ajuste as respostas e as regras da assistente.</p></Link>
  </div>;
}
