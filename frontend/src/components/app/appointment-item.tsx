import { StatusBadge } from "./status-badge";
import { WhatsAppLink, whatsappHref } from "./whatsapp-link";
import { cn } from "@/lib/utils";

export type AppointmentStatus = "confirmed" | "waiting" | "done";
export type AppointmentItemProps = { time: string; name: string; procedure?: string; status?: AppointmentStatus; phone?: string | null; fadeCompleted?: boolean };
export const appointmentBar = { confirmed: "border-navy-900", waiting: "border-gold-500", done: "border-neutral-dot" };

export function AppointmentItem({ time, name, procedure, status, phone, fadeCompleted = false }: AppointmentItemProps) {
  return <article className={cn("relative flex min-w-0 gap-3 rounded-field bg-ivory p-3 text-sm", status === "done" && fadeCompleted && "opacity-60")}>
    <span className="shrink-0 font-extrabold text-navy-900">{time}</span>
    <div className={cn("min-w-0 flex-1 border-l-[3px] pl-3", status ? appointmentBar[status] : "border-neutral-dot", whatsappHref(phone) && "pr-12")}>
      <p className="font-bold break-words text-ink">{name}</p>
      {procedure && <p className="mt-1 text-xs break-words text-ink-soft">{procedure}</p>}
      {status && <div className="mt-1.5"><StatusBadge status={status} /></div>}
    </div>
    <WhatsAppLink name={name} phone={phone} className="absolute top-1 right-1" />
  </article>;
}
