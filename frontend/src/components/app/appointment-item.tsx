import { StatusBadge } from "./status-badge";
import { WhatsAppLink, whatsappHref } from "./whatsapp-link";
import { cn } from "@/lib/utils";
import type { AppointmentStatus } from "@dra/contracts";
import { appointmentStatusStyles } from "@/lib/appointment-status";

export type { AppointmentStatus } from "@dra/contracts";
export type AppointmentItemProps = { time: string; name: string; procedure?: string; status?: AppointmentStatus | null; phone?: string | null };

export function AppointmentItem({ time, name, procedure, status, phone }: AppointmentItemProps) {
  return <article className="relative flex min-w-0 gap-3 rounded-field bg-ivory p-3 text-sm">
    <span className="shrink-0 font-extrabold text-navy-900">{time}</span>
    <div className={cn("min-w-0 flex-1 border-l-[3px] pl-3", appointmentStatusStyles[status ?? "unclassified"].border, whatsappHref(phone) && "pr-12")}>
      <p className="font-bold break-words text-ink">{name}</p>
      {procedure && <p className="mt-1 text-xs break-words text-ink-soft">{procedure}</p>}
      {status !== undefined && <div className="mt-1.5"><StatusBadge status={status ?? "unclassified"} /></div>}
    </div>
    <WhatsAppLink name={name} phone={phone} className="absolute top-1 right-1" />
  </article>;
}
