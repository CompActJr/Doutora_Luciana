"use client";

import type { WhatsappStatusResponse } from "@dra/contracts";
import type { Status } from "@/components/app/status-badge";
import { apiRequest } from "@/lib/api";
import { useCachedResource, useForcedRefresh } from "@/lib/cached-resource";

// Estado real da conexão WhatsApp, consultado pela API (nunca presumido no navegador).
export function useWhatsappStatus(refresh = 0) {
  const resource = useCachedResource("whatsapp-status", () => apiRequest<WhatsappStatusResponse>("/whatsapp/status"));
  useForcedRefresh(refresh, resource.refresh);
  return { status: resource.data, error: resource.error, loading: resource.loading };
}

export type WhatsappSummary = { badge: Status; badgeLabel?: string; label: string; detail: string };

export function summarizeWhatsapp({ status, error, loading }: ReturnType<typeof useWhatsappStatus>): WhatsappSummary {
  if (loading) return { badge: "waiting", badgeLabel: "Consultando", label: "Consultando…", detail: "Consultando a conexão do WhatsApp…" };
  if (error || !status) return { badge: "disconnected", badgeLabel: "Indisponível", label: "Indisponível", detail: "Não foi possível consultar a conexão do WhatsApp." };
  if (!status.provider) return { badge: "disconnected", label: "Desconectado", detail: "Atendimento ainda não ativado." };
  if (status.mode==="paused") return { badge:"waiting", badgeLabel:"Pausada", label:"Pausada", detail:"Respostas automáticas suspensas por segurança. Assuma o atendimento pelo WhatsApp da clínica." };
  const mode = status.mode==="off"?" Assistente desligada.":status.mode==="all"?" Atende todos, exceto contatos ignorados.":status.testMode?" Modo de teste.":" Nenhum número de teste cadastrado.";
  switch (status.state) {
    case "connected": return { badge: "connected", label: "Conectado", detail: `${status.numberEnding ? `Número com final ${status.numberEnding}.` : "Número conectado."}${mode}` };
    case "connecting": return { badge: "waiting", badgeLabel: "Conectando", label: "Conectando…", detail: "O WhatsApp está se conectando." };
    case "disconnected": return { badge: "disconnected", label: "Desconectado", detail: "O número não está conectado. O atendimento está parado." };
    default: return { badge: "disconnected", badgeLabel: "Indisponível", label: "Indisponível", detail: "Não foi possível consultar a conexão do WhatsApp." };
  }
}
