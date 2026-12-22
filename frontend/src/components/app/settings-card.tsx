import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AppCard } from "./app-card";

export function SettingsCard({ icon: Icon, title, description, children }: { icon: LucideIcon; title: string; description: string; children: ReactNode }) {
  return <AppCard role="region" aria-label={title} className="flex flex-col gap-5 p-5 md:p-[26px]">
    <div className="flex items-start gap-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-field bg-navy-50 text-navy-900"><Icon aria-hidden="true" className="size-5" /></span>
      <div className="min-w-0"><h2 className="text-lg font-extrabold text-navy-900">{title}</h2><p className="text-sm text-ink-soft">{description}</p></div>
    </div>
    {children}
  </AppCard>;
}
