import type { ReactNode } from "react";
import { requireUser } from "@/lib/session";
import { AppShell } from "@/components/app/app-shell";

export default async function PanelLayout({ children }: { children: ReactNode }) {
  await requireUser();
  return <AppShell>{children}</AppShell>;
}
