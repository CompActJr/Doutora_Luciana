"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { HeaderActions } from "./header-actions";
import { NavLinkContent } from "./nav-link-content";
import { isNavigationActive, primaryItems } from "./navigation-items";

export function TopNav() {
  const pathname = usePathname();
  return <header className={`app-header items-center justify-between gap-3 px-[18px] pt-4 md:flex md:px-6 md:pt-5 md:pb-[22px] xl:gap-4 xl:px-7 xl:pb-7 ${pathname === "/dashboard" ? "flex" : "hidden"}`}>
    <Link href="/dashboard" prefetch={true} aria-label="Início — Dra. Luciana Conceição" className="flex min-h-11 shrink-0 items-center gap-2.5">
      <Image unoptimized src="/brand/simbolo-colorido.png" alt="" width={30} height={36} style={{ width: "auto" }} className="h-9 w-auto xl:h-[34px]" />
      <Image unoptimized src="/brand/wordmark-marinho.png" alt="" width={140} height={30} style={{ height: "auto" }} className="hidden h-auto w-[140px] xl:block" />
    </Link>
    <nav aria-label="Navegação principal" className="hidden items-center gap-0.5 rounded-full bg-white p-1 md:flex">
      {primaryItems.map(({ href, label }) => <Link key={href} href={href} prefetch={true}
        aria-current={isNavigationActive(pathname, href) ? "page" : undefined}
        className="flex min-h-9 items-center justify-center rounded-full px-4 text-sm font-semibold whitespace-nowrap text-ink-soft hover:bg-ivory aria-[current=page]:bg-navy-900 aria-[current=page]:text-white has-[[data-link-pending]]:cursor-progress not-aria-[current=page]:has-[[data-link-pending]]:bg-navy-50 not-aria-[current=page]:has-[[data-link-pending]]:text-navy-900">
        <NavLinkContent>{label}</NavLinkContent>
      </Link>)}
    </nav>
    <HeaderActions />
  </header>;
}
