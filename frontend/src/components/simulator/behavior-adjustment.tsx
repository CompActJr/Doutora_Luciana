"use client";

import { useState } from "react";
import type { Simulation } from "@dra/contracts";
import { AdjustmentPanel } from "./adjustment-panel";
import { BehaviorRuleEditor } from "@/components/assistant/behavior-rule-editor";
import { Segmented } from "@/components/app/segmented";
import { AppCard } from "@/components/app/app-card";
import { Button } from "@/components/ui/button";
import { confirmDiscard } from "@/lib/unsaved-changes";

export function BehaviorAdjustment(props: { compact?: boolean; conversation: Simulation; messageIndex: number; available: boolean; dirty: boolean; onClose: () => void; onApplied: () => void; onDirtyChange: (dirty: boolean) => void }) {
  const [scope, setScope] = useState<"always" | "answer">("always");
  return <AppCard className={props.compact ? "relative z-10 col-start-1 row-start-1 mx-4 mb-4 block self-end rounded-card p-4 shadow-card xl:col-start-2 xl:m-0 xl:self-stretch xl:rounded-none xl:border-l xl:border-line xl:p-5 xl:shadow-none" : "mt-4"}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">Ajustar resposta</h2>
      <Segmented label="Aplicar ajuste em" value={scope} onValueChange={next => { if (confirmDiscard(props.dirty)) setScope(next); }} options={[{ value: "always", label: "Sempre · regra" }, { value: "answer", label: "Ajustar texto existente" }]} />
    </div>
    {scope === "always" ? <>
      <blockquote className={props.compact ? "mb-4 hidden rounded-field bg-ivory p-3 text-sm whitespace-pre-wrap xl:block" : "mb-4 rounded-field bg-ivory p-3 text-sm whitespace-pre-wrap"}>{props.conversation.messages[props.messageIndex].content}</blockquote>
      <BehaviorRuleEditor compact={props.compact} source={{ simulationId: props.conversation.id, messageIndex: props.messageIndex }} onDirtyChange={props.onDirtyChange} onSaved={props.onApplied} />
      <Button variant="ghost" className="mt-3" onClick={() => { if (confirmDiscard(props.dirty)) props.onClose(); }}>Fechar ajuste</Button>
    </> : <AdjustmentPanel {...props} responseOnly={props.compact} />}
  </AppCard>;
}
