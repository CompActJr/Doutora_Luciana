import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { appointmentStatusStyles } from "@/lib/appointment-status";

const statuses = {
  connected: ["Conectado", "bg-success-50 text-success-700"],
  disconnected: ["Desconectado", "bg-stone-100 text-ink-soft"],
  example: ["Exemplo", "bg-gold-50 text-gold-700"],
  in_use: ["Em uso", "bg-success-50 text-success-700"],
  off: ["Fora de uso", "bg-stone-100 text-ink-soft"],
  confirmed: ["Confirmada", appointmentStatusStyles.confirmed.badge],
  waiting: ["Aguardando confirmação", appointmentStatusStyles.waiting.badge],
  cancelled: ["Cancelada", appointmentStatusStyles.cancelled.badge],
  no_show: ["Não compareceu", appointmentStatusStyles.no_show.badge],
  unclassified: ["Sem status", appointmentStatusStyles.unclassified.badge],
} as const;
export type Status = keyof typeof statuses;

export function StatusBadge({ status, dot = false, className, children, ...props }: ComponentProps<typeof Badge> & { status: Status; dot?: boolean }) {
  const [label, colors] = statuses[status];
  return <Badge className={cn("h-auto max-w-full gap-1.5 rounded-full border-0 px-2.5 py-1 text-left text-[11px] leading-tight font-extrabold whitespace-normal", colors, className)} {...props}>
    {dot && <span aria-hidden="true" className={cn("size-1.5 rounded-full bg-current", status === "disconnected" && "bg-neutral-dot")} />}
    {children ?? label}
  </Badge>;
}
