"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ExternalLink, RotateCw } from "lucide-react";
import type { AiStatusResponse } from "@dra/contracts";
import { apiRequest } from "@/lib/api";
import { CalendarIntegrationCard } from "@/components/calendar/connection-panel";
import { AppCard } from "@/components/app/app-card";
import { IntegrationLogo } from "@/components/app/integration-logo";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";

export function IntegrationsWorkspace() {
  const [refresh, setRefresh] = useState(0);
  const [resource, setResource] = useState<{ key: number; status?: AiStatusResponse; error?: string } | null>(null);
  const loading = resource?.key !== refresh;
  const status = !loading ? resource?.status : undefined;
  const error = !loading ? resource?.error : undefined;
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<AiStatusResponse>("/ai/status", { signal: controller.signal })
      .then(status => { if (!controller.signal.aborted) setResource({ key: refresh, status }); })
      .catch((error: Error) => { if (!controller.signal.aborted) setResource({ key: refresh, error: error.message }); });
    return () => controller.abort();
  }, [refresh]);

  return <div data-testid="integrations">
    <header className="mb-6"><h1 className="text-[28px] font-bold tracking-tight text-navy-900 md:text-4xl">Integrações</h1><p className="mt-2 text-sm text-ink-soft">Os serviços do painel. Acesso exclusivo da Dra. Luciana.</p></header>
    <div className="grid min-w-0 items-start gap-5 md:grid-cols-[repeat(auto-fit,minmax(340px,1fr))]">
      <AppCard role="region" aria-labelledby="openai-heading" className="gap-0 bg-navy-900 p-[26px] text-white" aria-busy={loading}>
        <div className="flex flex-wrap items-start justify-between gap-2"><span className="grid size-14 place-items-center rounded-field bg-white"><IntegrationLogo integration="openai" decorative className="size-8" /></span><div className="flex items-center gap-2"><StatusBadge status={status?.available ? "connected" : "disconnected"} dot>{loading ? "Consultando…" : error ? "Indisponível" : status?.available ? "Configurada" : "Não configurada"}</StatusBadge><Button variant="ghost" size="icon" className="text-white hover:bg-navy-800 hover:text-white focus-visible:outline-white!" aria-label="Atualizar estado da IA" disabled={loading} onClick={() => setRefresh(value => value + 1)}><RotateCw /></Button></div></div>
        <h2 id="openai-heading" className="mt-5 text-xl font-extrabold">ChatGPT · OpenAI</h2><p className="mt-1 text-sm text-navy-100">Simulador, respostas e sugestões de ajuste</p>
        <div className="mt-5"><p className="text-sm text-navy-100">Saldo e consumo</p><p className="mt-1 text-[28px] leading-tight font-extrabold">Consumo indisponível</p></div>
        <div className="my-4 flex min-h-[76px] items-center justify-center rounded-field bg-navy-800 p-4 text-center text-sm text-navy-100">Histórico de consumo indisponível</div>
        <dl className="flex min-w-0 flex-wrap justify-between gap-2 rounded-field bg-navy-800 px-4 py-3 text-sm"><dt className="text-navy-100">Modelo</dt><dd className="min-w-0 font-extrabold break-all">{loading ? "Consultando…" : status?.model ?? "Indisponível"}</dd></dl>
        {error ? <p role="alert" className="mt-3 text-sm text-white">{error}</p> : <p className="mt-3 text-xs text-navy-100">{loading ? "Consultando configuração da IA…" : status?.available ? "Configuração presente. Saldo e acesso ao modelo não foram verificados." : "A demonstração sem IA continua disponível."}</p>}
        <Button asChild variant="highlight" className="mt-5 w-full focus-visible:outline-white!"><a href="https://platform.openai.com/" target="_blank" rel="noopener noreferrer">Adicionar créditos<ExternalLink aria-hidden="true" /></a></Button>
      </AppCard>
      <CalendarIntegrationCard />
      <AppCard role="region" aria-labelledby="whatsapp-heading" className="gap-0 p-[26px]">
        <div className="flex flex-wrap items-start justify-between gap-2"><span className="grid size-14 place-items-center rounded-field bg-ivory"><IntegrationLogo integration="whatsapp" decorative className="size-8" /></span><StatusBadge status="disconnected" dot /></div>
        <h2 id="whatsapp-heading" className="mt-5 text-xl font-extrabold">WhatsApp</h2><p className="mt-1 text-sm text-ink-soft">Atendimento real aos pacientes, via n8n</p>
        <dl className="mt-5 overflow-hidden rounded-field bg-ivory text-sm [&>div]:flex [&>div]:flex-wrap [&>div]:justify-between [&>div]:gap-2 [&>div]:px-4 [&>div]:py-3 [&>div+div]:border-t [&>div+div]:border-line [&_dt]:text-ink-soft [&_dd]:font-bold"><div><dt>Número</dt><dd>Indisponível</dd></div><div><dt>Automação n8n</dt><dd>Em preparação</dd></div><div><dt>Última resposta enviada</dt><dd>Indisponível</dd></div></dl>
        <p className="mt-3 text-xs text-ink-soft">O atendimento pelo WhatsApp ainda não foi ativado.</p>
        <Button asChild variant="secondary" className="mt-5 w-full"><Link href="/simulador">Testar no simulador</Link></Button>
      </AppCard>
    </div>
  </div>;
}
