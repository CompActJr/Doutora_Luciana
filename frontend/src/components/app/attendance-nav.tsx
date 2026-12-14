"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { attendanceItems, isAttendancePath } from "./navigation-items";

export function AttendanceNav({ counts }: { counts?: { responses?: number; knowledge?: number } }) {
  const pathname = usePathname();
  if (!isAttendancePath(pathname)) return null;
  return <nav aria-label="Áreas de atendimento" className="flex w-full items-center gap-1 rounded-full bg-stone-100 p-1 md:ml-auto md:w-fit md:bg-white">
    {attendanceItems.map(({ href, label }) => <Link key={href} href={href}
      aria-label={href === "/conhecimento" ? "Base de conhecimento" : label}
      aria-current={pathname === href ? "page" : undefined}
      className="flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-full px-2 text-xs font-bold text-ink-soft aria-[current=page]:bg-navy-900 aria-[current=page]:text-white md:min-h-9 md:px-4 md:text-sm">
      {label}{counts && href !== "/assistente" && <span className="ml-2 hidden rounded-full bg-stone-100 px-1.5 text-xs text-ink-soft md:inline">{counts[href === "/respostas" ? "responses" : "knowledge"] ?? "—"}</span>}
    </Link>)}
  </nav>;
}
