"use client";

import { useState, type ReactNode } from "react";
import { CalendarIntegrationCard } from "@/components/calendar/connection-panel";
import { AppCard } from "@/components/app/app-card";
import { IntegrationLogo } from "@/components/app/integration-logo";
import { StatusBadge } from "@/components/app/status-badge";
import { summarizeWhatsapp, useWhatsappStatus } from "@/lib/whatsapp";
import { summarizeOpenAiUsage, useAiStatus, useOpenAiUsage } from "@/lib/openai-usage";
import { WhatsappConnection } from "./whatsapp-connection";
import { AutomationSettings } from "./automation-settings";

// Cards enxutos: nome, se está configurado e só a informação que a doutora usa.
function CardHeader({ id, logo, title, badge }: { id: string; logo: "openai" | "whatsapp"; title: string; badge: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">
    <span className="grid size-11 place-items-center rounded-field bg-ivory"><IntegrationLogo integration={logo} decorative className="size-6" /></span>
    <h2 id={id} className="mr-auto text-lg font-extrabold text-navy-900">{title}</h2>
    {badge}
  </div>;
}

export function IntegrationsWorkspace() {
  const [refresh, setRefresh] = useState(0);
  const { status, error, loading } = useAiStatus(refresh);
  const whatsappStatus = useWhatsappStatus(refresh);
  const whatsapp = summarizeWhatsapp(whatsappStatus);
  const connection = whatsappStatus.status;
  const consumption = summarizeOpenAiUsage(useOpenAiUsage(refresh));
  const number = connection?.state === "connected" ? connection.numberEnding ? `Final ${connection.numberEnding}` : "Conectado" : "Nenhum";

  return <div data-testid="integrations">
    <header className="mb-6"><h1 className="text-[28px] font-bold tracking-tight text-navy-900 md:text-4xl">Integrações</h1><p className="mt-2 text-sm text-ink-soft">Conecte os serviços e escolha como a assistente atende. O ícone de informação explica cada opção.</p></header>
    <div className="grid min-w-0 items-start gap-5 md:grid-cols-[repeat(auto-fit,minmax(300px,1fr))]">
      <AppCard role="region" aria-labelledby="openai-heading" className="gap-4 p-[26px]" aria-busy={loading}>
        <CardHeader id="openai-heading" logo="openai" title="ChatGPT" badge={<StatusBadge status={status?.available ? "connected" : "disconnected"} dot>{loading ? "Consultando…" : error ? "Indisponível" : status?.available ? "Configurado" : "Não configurado"}</StatusBadge>} />
        <div><p className="text-sm text-ink-soft">Gasto no mês</p><p className="mt-1 text-[28px] leading-tight font-extrabold text-navy-900" data-testid="openai-usage">{consumption.headline}</p></div>
      </AppCard>
      <CalendarIntegrationCard />
      <AppCard role="region" aria-labelledby="whatsapp-heading" className="gap-4 p-[26px]">
        <CardHeader id="whatsapp-heading" logo="whatsapp" title="WhatsApp" badge={<StatusBadge status={whatsapp.badge} dot>{whatsapp.badgeLabel ?? whatsapp.label}</StatusBadge>} />
        <div><p className="text-sm text-ink-soft">Número conectado</p><p className="mt-1 text-[28px] leading-tight font-extrabold text-navy-900">{number}</p></div>
        <WhatsappConnection connection={connection} onChanged={() => setRefresh(value => value + 1)} />
      </AppCard>
    </div>
    <AutomationSettings onSaved={()=>setRefresh(n=>n+1)} />
  </div>;
}
