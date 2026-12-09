import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const statuses = {
  connected: ["Conectado", "bg-success-50 text-success-700"],
  disconnected: ["Desconectado", "bg-stone-100 text-ink-soft"],
  example: ["Exemplo", "bg-gold-50 text-gold-700"],
  yours: ["Sua", "bg-success-50 text-success-700"],
  confirmed: ["Confirmada", "bg-success-50 text-success-700"],
  waiting: ["Aguardando", "bg-gold-50 text-gold-700"],
  done: ["Concluída", "bg-stone-100 text-ink-soft"],
} as const;
export type Status = keyof typeof statuses;

export function StatusBadge({ status, dot = false, className, children, ...props }: ComponentProps<typeof Badge> & { status: Status; dot?: boolean }) {
  const [label, colors] = statuses[status];
  return <Badge className={cn("gap-1.5 rounded-full border-0 px-2.5 py-1 text-[11px] leading-none font-extrabold", colors, className)} {...props}>
    {dot && <span aria-hidden="true" className={cn("size-1.5 rounded-full bg-current", status === "disconnected" && "bg-neutral-dot")} />}
    {children ?? label}
  </Badge>;
}
