"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ChatBubble({ role, children, time, selected = false, onSelect }: {
  role: "patient" | "assistant"; children: ReactNode; time?: string; selected?: boolean; onSelect?: () => void;
}) {
  const selectable = role === "assistant" && onSelect;
  const content = <><span className="block whitespace-pre-wrap break-words">{children}</span>{time && <span className="mt-1 block text-right text-[10px] text-ink-soft">{time}</span>}</>;
  const className = cn("max-w-[88%] rounded-field px-3 py-2 text-left text-sm text-ink", role === "patient" ? "ml-auto rounded-br-sm bg-gold-100" : "mr-auto rounded-bl-sm bg-white",
    selectable && "min-h-11 cursor-pointer border border-line-strong", selected && "ring-2 ring-navy-900 ring-offset-4 ring-offset-navy-100");
  return <div className="flex w-full py-1">{selectable
    ? <button type="button" className={className} aria-label="Selecionar resposta para ajuste" aria-pressed={selected} onClick={onSelect}>{content}</button>
    : <div className={className}>{content}</div>}</div>;
}
