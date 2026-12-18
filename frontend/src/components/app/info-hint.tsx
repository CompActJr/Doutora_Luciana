"use client";

import { useRef, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";

/** Ícone de informação: abre o texto ao passar o mouse ou ao tocar/clicar. */
export function InfoHint({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const closing = useRef<number | undefined>(undefined);
  const show = () => { window.clearTimeout(closing.current); setOpen(true); };
  const hide = () => { closing.current = window.setTimeout(() => setOpen(false), 120); };
  const hover = (event: React.PointerEvent) => event.pointerType === "mouse";
  return <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
    <PopoverPrimitive.Trigger type="button" aria-label={label}
      onPointerEnter={e => { if (hover(e)) show(); }} onPointerLeave={e => { if (hover(e)) hide(); }}
      className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-soft hover:bg-ivory hover:text-navy-900 focus-visible:outline-2 focus-visible:outline-ring">
      <Info className="size-4" />
    </PopoverPrimitive.Trigger>
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content side="bottom" align="start" sideOffset={6}
        onPointerEnter={e => { if (hover(e)) show(); }} onPointerLeave={e => { if (hover(e)) hide(); }}
        onOpenAutoFocus={e => e.preventDefault()}
        className="z-50 max-w-64 rounded-field border border-line bg-white px-3 py-2 text-xs text-ink shadow-card outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0">
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  </PopoverPrimitive.Root>;
}
