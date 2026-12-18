"use client";

import type { AiStatusResponse, OpenAiUsageResponse } from "@dra/contracts";
import { apiRequest } from "@/lib/api";
import { useCachedResource, useForcedRefresh } from "@/lib/cached-resource";

// Gasto do mês informado pela OpenAI (consultado pela API do painel; sem soma local).
export function useOpenAiUsage(refresh = 0) {
  const resource = useCachedResource("openai-usage", () => apiRequest<OpenAiUsageResponse>("/ai/usage"));
  useForcedRefresh(refresh, resource.refresh);
  return { usage: resource.data, error: resource.error, loading: resource.loading };
}

// Configuração da IA (modelo/disponibilidade), com o mesmo cache.
export function useAiStatus(refresh = 0) {
  const resource = useCachedResource("ai-status", () => apiRequest<AiStatusResponse>("/ai/status"));
  useForcedRefresh(refresh, resource.refresh);
  return { status: resource.data, error: resource.error, loading: resource.loading, refresh: resource.refresh };
}

const usd = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const integer = new Intl.NumberFormat("pt-BR");

export function summarizeOpenAiUsage({ usage, error, loading }: ReturnType<typeof useOpenAiUsage>) {
  if (loading) return { available: false, headline: "Consultando…", detail: "Consultando consumo na OpenAI…" };
  if (error || !usage || usage.state === "unavailable") return { available: false, headline: "Consumo indisponível", detail: "Não foi possível consultar o consumo na OpenAI." };
  if (usage.state === "unconfigured") return { available: false, headline: "Consumo indisponível", detail: "Consulta de consumo não configurada." };
  const tokens = (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
  return {
    available: true,
    headline: usd.format(usage.costUsd ?? 0),
    detail: `Gasto no mês, segundo a OpenAI. ${integer.format(tokens)} tokens em ${integer.format(usage.requests ?? 0)} chamadas.`,
    tokens: `${integer.format(usage.inputTokens ?? 0)} enviados · ${integer.format(usage.outputTokens ?? 0)} recebidos`,
    requests: integer.format(usage.requests ?? 0)
  };
}
