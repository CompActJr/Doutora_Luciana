"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export function Segmented<T extends string>({ label, value, onValueChange, options, dark = false, disabled = false, className }: {
  label: string; value: T; onValueChange: (value: T) => void;
  options: readonly { value: T; label: ReactNode; accessibleLabel?: string; disabled?: boolean }[];
  dark?: boolean; disabled?: boolean; className?: string;
}) {
  return <ToggleGroup type="single" aria-label={label} value={value} disabled={disabled}
    onValueChange={(next) => { if (next && options.some(option => option.value === next)) onValueChange(next as T); }}
    className={cn("inline-flex max-w-full flex-wrap gap-0 rounded-full bg-stone-100 p-1", dark && "bg-white/10", className)}>
    {options.map(option => <ToggleGroupItem key={option.value} value={option.value} disabled={option.disabled}
      aria-label={option.accessibleLabel} className={cn("min-h-11 min-w-11 flex-1 rounded-full px-4 text-xs font-bold text-ink-soft data-[state=on]:bg-white data-[state=on]:text-navy-900 data-[state=on]:shadow-segment md:min-h-8", dark && "text-white hover:bg-white/10 hover:text-white")}>
      {option.label}
    </ToggleGroupItem>)}
  </ToggleGroup>;
}
