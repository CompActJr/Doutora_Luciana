import { cn } from "@/lib/utils";
import Image from "next/image";

export type Integration = "whatsapp" | "google-calendar" | "openai";
const names = { whatsapp: "WhatsApp", "google-calendar": "Google Agenda", openai: "ChatGPT" };

export function IntegrationLogo({ integration, decorative = false, className }: { integration: Integration; decorative?: boolean; className?: string }) {
  return <Image unoptimized src={`/integrations/${integration}.svg`} alt={decorative ? "" : names[integration]} width={28} height={28} className={cn("size-7 shrink-0 object-contain", className)} />;
}
