"use client";

import type { HandoffsResponse } from "@dra/contracts";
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

/** Aceita "(11) 98765-4321" ou número com +DDI. Mesma regra da API. */
export function parsePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (value.trim().startsWith("+")) return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
  if (/^[1-9]\d{9,10}$/.test(digits)) return `55${digits}`;
  return /^55[1-9]\d{9,10}$/.test(digits) ? digits : null;
}
const phoneKey = (digits: string) => /^55\d{2}9\d{8}$/.test(digits) ? digits.slice(0, 4) + digits.slice(5) : digits;
export const samePhone = (a: string, b: string) => phoneKey(a) === phoneKey(b);
