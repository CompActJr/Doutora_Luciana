"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageCircleWarning } from "lucide-react";
import { useHandoffs } from "@/lib/handoffs";

// Aparece em qualquer tela enquanto houver paciente esperando a doutora.
export function HandoffBanner() {
  const pathname = usePathname();
  const items = useHandoffs().data?.items ?? [];
  if (!items.length || pathname === "/conversas") return null;
  const text = items.length === 1 ? `${items[0].name ?? "Um paciente"} está esperando você no WhatsApp.` : `${items.length} pacientes estão esperando você no WhatsApp.`;
  return <div role="status" data-testid="handoff-banner" className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card bg-gold-500 px-4 py-2 text-sm text-navy-900">
    <MessageCircleWarning aria-hidden="true" className="size-5 shrink-0" />
    <p className="min-w-0 flex-1 font-bold break-words">{text}</p>
    <Link href="/conversas" className="flex min-h-11 items-center font-extrabold underline underline-offset-4">Ver conversas</Link>
  </div>;
}
