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

/**
 * Máscara enquanto digita: (11) 98765-4321 ou (11) 3456-7890. Começando com +,
 * vira número internacional (+ e até 15 dígitos). Colar 5511987654321 tira o 55.
 */
export function maskPhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (value.trim().startsWith("+")) return `+${digits.slice(0, 15)}`;
  if (digits.length > 11 && digits.startsWith("55")) digits = digits.slice(2);
  digits = digits.slice(0, 11);
  if (!digits) return "";
  if (digits.length <= 2) return `(${digits}`;
  const ddd = digits.slice(0, 2), rest = digits.slice(2);
  if (rest.length <= 4) return `(${ddd}) ${rest}`;
  const split = rest.length === 9 ? 5 : 4;
  return `(${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}`;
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
