"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { accountInitials } from "./navigation-items";

export function HeaderActions({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return <div className="flex shrink-0 items-center gap-2">
    <div ref={container} className="relative md:hidden xl:block" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <Button ref={trigger} type="button" size="icon" variant="ghost" aria-label="Notificações" aria-expanded={open}
        aria-controls="panel-notifications" onClick={() => setOpen(!open)}
        className="flex size-11 cursor-pointer items-center justify-center rounded-field bg-white text-navy-900 hover:bg-navy-50">
        <Bell aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
      </Button>
      <div id="panel-notifications" hidden={!open} className="absolute right-0 top-14 z-30 w-64 rounded-card border border-line bg-white p-5 text-sm text-ink-soft shadow-card">
        Notificações indisponíveis no momento.
      </div>
    </div>
    <Link href="/mais" aria-label="Opções do painel" title="Opções do painel"
      className="hidden size-11 items-center justify-center rounded-field bg-white text-navy-900 hover:bg-navy-50 xl:flex">
      <Settings aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
    </Link>
    <Link href="/mais#conta" aria-label={`Conta de ${name}`} title={name}
      className="flex size-11 items-center justify-center rounded-full border-[3px] border-white bg-navy-900 text-[13px] font-extrabold text-gold-500">
      {accountInitials(name)}
    </Link>
  </div>;
}
