"use client";

import type { Handoff, HandoffsResponse } from "@dra/contracts";
import { apiRequest } from "@/lib/api";
import { invalidateCachedResources, useCachedResource } from "@/lib/cached-resource";

// Leitura só do nosso banco (sem serviço externo): pode ser mais frequente que os
// estados de conexão. Continua valendo a regra de só consultar com o painel em uso.
export function useHandoffs() {
  return useCachedResource("handoffs", () => apiRequest<HandoffsResponse>("/handoffs"), { keepPrevious: true, refreshMs: 60_000 });
}
export const reloadHandoffs = () => invalidateCachedResources("handoffs");

/** 5511987654321 → (11) 98765-4321; números de outros países ficam com o DDI. */
export function formatPhone(phone: string) {
  const local = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(phone);
  return local ? `(${local[1]}) ${local[2]}-${local[3]}` : `+${phone}`;
}
export const patientName = (item: Handoff) => item.name ?? formatPhone(item.phone);

export function formatMoment(value: string) {
  const date = new Date(value), zone = { timeZone: "America/Sao_Paulo" };
  const day = (moment: Date) => new Intl.DateTimeFormat("pt-BR", { ...zone, day: "2-digit", month: "2-digit" }).format(moment);
  const time = new Intl.DateTimeFormat("pt-BR", { ...zone, hour: "2-digit", minute: "2-digit" }).format(date);
  return `${day(date) === day(new Date()) ? "hoje" : day(date)} às ${time}`;
}
