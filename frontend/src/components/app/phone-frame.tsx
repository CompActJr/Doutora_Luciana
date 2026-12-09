import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import Image from "next/image";

export function PhoneFrame({ children, title, subtitle, action, className }: { children: ReactNode; title: string; subtitle?: string; action?: ReactNode; className?: string }) {
  return <section aria-label={title} className={cn("mx-auto flex w-full max-w-[380px] min-w-0 flex-col overflow-hidden rounded-[44px] border-[7px] border-navy-900 bg-chat shadow-float", className)}>
    <div aria-hidden="true" className="flex h-6 justify-center bg-navy-900"><span className="h-3 w-20 rounded-b-full bg-navy-950" /></div>
    <header className="flex items-center gap-2 bg-navy-900 px-3 pb-4 text-white">
      <Image unoptimized src="/brand/simbolo-colorido.png" alt="" width={28} height={34} style={{ width: "auto" }} className="h-8 w-auto rounded-full bg-white p-1" />
      <div className="min-w-0 flex-1"><h3 className="text-sm font-bold break-words">{title}</h3>{subtitle && <p className="text-xs text-navy-100">{subtitle}</p>}</div>{action}
    </header>{children}
  </section>;
}
