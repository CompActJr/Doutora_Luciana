"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { Switch as SwitchPrimitive } from "radix-ui";
import { InfoHint } from "./info-hint";

/** Opção liga/desliga com explicação curta e detalhe no ícone de informação. */
export function SwitchRow({ label, description, hint, checked, disabled, onChange }: {
  label: string; description?: string; hint?: ReactNode; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return <div className="flex items-center gap-3 rounded-field bg-ivory px-4 py-3">
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-1"><label htmlFor={id} className="cursor-pointer text-sm font-bold text-ink">{label}</label>{hint && <InfoHint label={`Sobre: ${label}`}>{hint}</InfoHint>}</div>
      {description && <p id={`${id}-text`} className="text-xs text-ink-soft">{description}</p>}
    </div>
    <Switch id={id} aria-describedby={description ? `${id}-text` : undefined} checked={checked} disabled={disabled} onCheckedChange={onChange} />
  </div>;
}

export function Switch(props: ComponentProps<typeof SwitchPrimitive.Root>) {
  return <SwitchPrimitive.Root {...props} className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full bg-neutral-dot transition-colors after:absolute after:-inset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-navy-900">
    <SwitchPrimitive.Thumb className="block size-5 translate-x-1 rounded-full bg-white shadow-segment transition-transform data-[state=checked]:translate-x-6" />
  </SwitchPrimitive.Root>;
}
