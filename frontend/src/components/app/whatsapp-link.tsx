import { IntegrationLogo } from "./integration-logo";
import { cn } from "@/lib/utils";

// Only accept an explicit international number; never infer a country or area code.
export function whatsappHref(phone?: string | null) {
  if (!phone || !/^\+?[1-9]\d{7,14}$/.test(phone)) return null;
  return `https://wa.me/${phone.replace(/^\+/, "")}`;
}

export function WhatsAppLink({ name, phone, className }: { name: string; phone?: string | null; className?: string }) {
  const href = whatsappHref(phone);
  if (!href) return null;
  return <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Chamar ${name} no WhatsApp`}
    className={cn("inline-flex size-11 shrink-0 items-center justify-center rounded-field", className)}>
    <IntegrationLogo integration="whatsapp" decorative className="size-[22px]" />
  </a>;
}
