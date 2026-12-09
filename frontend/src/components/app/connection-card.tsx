import type { ReactNode } from "react";
import { AppCard } from "./app-card";
import { IntegrationLogo, type Integration } from "./integration-logo";
import { StatusBadge, type Status } from "./status-badge";
import { cn } from "@/lib/utils";

export function ConnectionCard({ integration, title, status, detail, dark = false, children, action }: {
  integration: Integration; title: string; status?: Extract<Status, "connected" | "disconnected">;
  detail?: string; dark?: boolean; children?: ReactNode; action?: ReactNode;
}) {
  return <AppCard className={cn("flex flex-col gap-3", dark && "bg-navy-900 text-white")}>
    <div className="flex items-center justify-between gap-2">
      <div className={cn("flex size-[46px] shrink-0 items-center justify-center rounded-field bg-ivory", dark && "bg-white")}><IntegrationLogo integration={integration} decorative /></div>
      {status && <StatusBadge status={status} dot />}
    </div>
    <div><h3 className="text-base font-bold">{title}</h3>{detail && <p className={cn("mt-1 text-sm text-ink-soft", dark && "text-navy-100")}>{detail}</p>}</div>
    {children}{action && <div className="mt-auto">{action}</div>}
  </AppCard>;
}
