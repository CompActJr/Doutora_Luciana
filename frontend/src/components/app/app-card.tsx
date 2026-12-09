import type { ComponentProps } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function AppCard({ className, ...props }: ComponentProps<typeof Card>) {
  return <Card className={cn("min-w-0 rounded-card border-0 bg-white p-5 text-ink shadow-card", className)} {...props} />;
}
