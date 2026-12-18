import type { Appointment, AppointmentStatus } from "@dra/contracts";

export type AppointmentFilter = AppointmentStatus | "unclassified";
export const appointmentFilters: { value: AppointmentFilter; label: string }[] = [
  { value: "confirmed", label: "Confirmadas" },
  { value: "waiting", label: "Aguardando confirmação" },
  { value: "cancelled", label: "Cancelados" },
  { value: "no_show", label: "Não compareceu" },
  { value: "unclassified", label: "Sem status" },
];
export const appointmentStatusLabels = { confirmed: "Confirmada", waiting: "Aguardando confirmação", cancelled: "Cancelada", no_show: "Não compareceu", unclassified: "Sem status" };
export const appointmentStatusStyles = {
  confirmed: { badge: "bg-success-50 text-success-700", surface: "bg-success-50 text-success-700", border: "border-success-700", dot: "bg-success-700", accent: "accent-success-700" },
  waiting: { badge: "bg-gold-50 text-gold-700", surface: "bg-gold-50 text-gold-700", border: "border-gold-700", dot: "bg-gold-700", accent: "accent-gold-700" },
  cancelled: { badge: "bg-danger-50 text-danger-700", surface: "bg-danger-50 text-danger-700", border: "border-danger-700", dot: "bg-danger-700", accent: "accent-danger-700" },
  no_show: { badge: "bg-absence-50 text-absence-700", surface: "bg-absence-50 text-absence-700", border: "border-absence-700", dot: "bg-absence-700", accent: "accent-absence-700" },
  unclassified: { badge: "bg-stone-100 text-ink-soft", surface: "bg-stone-100 text-ink-soft", border: "border-neutral-dot", dot: "bg-ink-soft", accent: "accent-ink-soft" },
} as const;
export const appointmentCategory = (item: Pick<Appointment, "appointmentStatus">): AppointmentFilter => item.appointmentStatus ?? "unclassified";
