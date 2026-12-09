"use client";

import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { AdjustPanel, type AdjustPanelProps } from "./adjust-panel";

export function AdjustSheet({ open, onOpenChange, trigger, ...props }: AdjustPanelProps & { open: boolean; onOpenChange: (open: boolean) => void; trigger: ReactNode }) {
  return <Sheet open={open} onOpenChange={next => { if (!props.busy) onOpenChange(next); }}>
    <SheetTrigger asChild>{trigger}</SheetTrigger>
    <SheetContent side="bottom" className="mx-auto max-h-[90dvh] max-w-xl gap-0 pb-[env(safe-area-inset-bottom)]" showCloseButton={!props.busy}
      onEscapeKeyDown={event => { if (props.busy) event.preventDefault(); }} onPointerDownOutside={event => { if (props.busy) event.preventDefault(); }}>
      <SheetHeader className="p-5 pr-16 pb-0"><SheetTitle>Ajustar resposta</SheetTitle><SheetDescription>Revise a orientação antes de salvar.</SheetDescription></SheetHeader>
      <AdjustPanel {...props} />
    </SheetContent>
  </Sheet>;
}
