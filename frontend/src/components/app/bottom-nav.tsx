"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar, LayoutGrid, Menu, MessageCircle, MessageSquare, Plug } from "lucide-react";
import { isNavigationActive, mobileItems } from "./navigation-items";

const icons = { calendar: Calendar, dashboard: LayoutGrid, menu: Menu, chat: MessageCircle, responses: MessageSquare, plug: Plug };

export function BottomNav() {
  const pathname = usePathname();
  return <nav aria-label="Navegação do celular"
    className="app-bottom-nav fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-20 grid h-[68px] grid-cols-5 items-center rounded-3xl bg-navy-900 px-1 shadow-float md:hidden">
    {mobileItems.map(({ href, label, icon }) => { const NavIcon = icons[icon]; return <Link key={href} href={href}
      aria-current={isNavigationActive(pathname, href) ? "page" : undefined}
      className="flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-full text-[10px] font-bold text-white/70 outline-offset-2 aria-[current=page]:text-gold-500 focus-visible:outline-gold-500 min-[360px]:text-[11px]">
      <NavIcon aria-hidden="true" className="size-[22px]" strokeWidth={1.75} /><span>{label}</span>
    </Link>; })}
  </nav>;
}
