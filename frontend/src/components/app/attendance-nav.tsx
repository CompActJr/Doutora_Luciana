"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavLinkContent } from "./nav-link-content";
import { useHandoffs } from "@/lib/handoffs";
import { attendanceItems, isAttendancePath } from "./navigation-items";

export function AttendanceNav({ inUse }: { inUse?: number }) {
  const pathname = usePathname();
  const waiting = useHandoffs().data?.items.length ?? 0;
  if (!isAttendancePath(pathname)) return null;
  return <nav aria-label="Áreas de atendimento" className="flex w-full items-center gap-1 rounded-full bg-stone-100 p-1 md:ml-auto md:w-fit md:bg-white">
    {attendanceItems.map(({ href, label }) => <Link key={href} href={href} prefetch={true}
      aria-label={label}
      aria-current={pathname === href ? "page" : undefined}
      className="flex min-h-11 min-w-0 flex-auto items-center justify-center rounded-full px-2 text-xs font-bold whitespace-nowrap text-ink-soft aria-[current=page]:bg-navy-900 aria-[current=page]:text-white has-[[data-link-pending]]:cursor-progress not-aria-[current=page]:has-[[data-link-pending]]:bg-navy-50 not-aria-[current=page]:has-[[data-link-pending]]:text-navy-900 md:min-h-9 md:px-4 md:text-sm">
      <NavLinkContent>{label}{href === "/respostas" && <span data-attendance-count className="ml-2 hidden rounded-full bg-stone-100 px-1.5 text-xs text-ink-soft md:inline" title="Assuntos em uso">{inUse ?? "—"}</span>}{href === "/conversas" && waiting > 0 && <span className="ml-1.5 rounded-full bg-gold-500 px-1.5 text-xs text-navy-900" title="Esperando você">{waiting}</span>}</NavLinkContent>
    </Link>)}
  </nav>;
}
