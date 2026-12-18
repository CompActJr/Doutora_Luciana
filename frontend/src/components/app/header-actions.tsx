"use client";

import Link from "next/link";
import { Settings } from "lucide-react";
import { NavLinkContent } from "./nav-link-content";

export function HeaderActions() {
  return <div className="flex shrink-0 items-center gap-2">
    <Link href="/mais" prefetch={true} aria-label="Opções do painel" title="Opções do painel"
      className="flex size-11 items-center justify-center rounded-field bg-white text-navy-900 hover:bg-navy-50 has-[[data-link-pending]]:cursor-progress has-[[data-link-pending]]:bg-navy-50">
      <NavLinkContent><Settings aria-hidden="true" className="size-[18px]" strokeWidth={1.75} /></NavLinkContent>
    </Link>
  </div>;
}
