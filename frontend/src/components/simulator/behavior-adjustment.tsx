"use client";

import { useState } from "react";
import type { Simulation } from "@dra/contracts";
import { AdjustmentPanel } from "./adjustment-panel";
import { BehaviorRuleEditor } from "@/components/assistant/behavior-rule-editor";
import { Segmented } from "@/components/app/segmented";
import { AppCard } from "@/components/app/app-card";
import { Button } from "@/components/ui/button";
import { confirmDiscard } from "@/lib/unsaved-changes";
import { useMobile } from "@/lib/use-mobile";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";

export function BehaviorAdjustment(props: { compact?: boolean; stacked?: boolean; docked?: boolean; conversation: Simulation; messageIndex: number; available: boolean; dirty: boolean; onClose: () => void; onApplied: () => void; onDirtyChange: (dirty: boolean) => void }) {
  const [scope, setScope] = useState<"always" | "answer">("always");
  const mobile = useMobile();
  const compact = mobile || props.compact;
  const scopeControl = <Segmented label="Aplicar ajuste em" className={mobile ? "w-full" : undefined} value={scope} onValueChange={next => { if (confirmDiscard(props.dirty)) setScope(next); }} options={[{ value: "always", label: mobile ? "Sempre" : "Sempre · regra" }, { value: "answer", label: mobile ? "Só esta" : "Ajustar texto existente" }]} />;
  const content = <>
    {(!mobile || scope === "answer") && <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      {!mobile && <h2 className="text-lg font-bold">Ajustar resposta</h2>}
      {scopeControl}
    </div>}
    {scope === "always" ? <>
      <blockquote className={props.compact && !mobile ? "mb-4 hidden rounded-field bg-ivory p-3 text-sm whitespace-pre-wrap xl:block" : "mb-4 rounded-field bg-ivory p-3 text-sm whitespace-pre-wrap break-words"}>{props.conversation.messages[props.messageIndex].content}</blockquote>
      <BehaviorRuleEditor compact={compact} scopeControl={mobile ? scopeControl : undefined} source={{ simulationId: props.conversation.id, messageIndex: props.messageIndex }} onDirtyChange={props.onDirtyChange} onSaved={props.onApplied} />
      {!mobile && <Button variant="ghost" className="mt-3" onClick={() => { if (confirmDiscard(props.dirty)) props.onClose(); }}>Fechar ajuste</Button>}
    </> : <AdjustmentPanel {...props} responseOnly={compact} />}
  </>;
  if (mobile) return <Sheet open onOpenChange={open => { if (!open && confirmDiscard(props.dirty)) props.onClose(); }}><SheetContent side="bottom" className="max-h-[90dvh] gap-0 px-[18px] pb-[max(18px,env(safe-area-inset-bottom))]">
    <SheetTitle className="pt-4 pr-12 pb-3 text-xl">Ajustar resposta</SheetTitle>
    <SheetDescription className="sr-only">Revise uma regra para as próximas respostas ou solicite uma proposta para o texto existente.</SheetDescription>
    {content}
  </SheetContent></Sheet>;
  return <AppCard role="region" aria-label="Ajustar resposta" className={props.docked ? "block min-w-0 p-4 md:p-5" : props.stacked ? "mx-4 mb-4 block rounded-card border border-line p-4" : props.compact ? "relative z-10 col-start-1 row-start-1 mx-4 mb-4 block self-end rounded-card p-4 shadow-card" : "mt-4"}>{content}</AppCard>;
}
