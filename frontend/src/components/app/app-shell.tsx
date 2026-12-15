import type { ReactNode } from "react";
import { BottomNav } from "./bottom-nav";
import { TopNav } from "./top-nav";
import { HandoffBanner } from "@/components/handoffs/handoff-banner";

export function AppShell({ children }: { children: ReactNode }) {
  return <div className="min-h-dvh bg-sand xl:p-5 [&:has([data-attendance-editor])_.app-bottom-nav]:hidden">
    <div className="app-frame mx-auto min-h-dvh w-full max-w-[1400px] bg-ivory md:rounded-frame md:shadow-frame xl:min-h-[calc(100dvh-40px)]">
      <a href="#panel-content" className="skip-link">Ir para o conteúdo</a>
      <TopNav />
      <main id="panel-content" tabIndex={-1} className="panel-content min-w-0 px-[18px] pt-4 pb-[calc(104px+env(safe-area-inset-bottom))] md:px-6 md:pt-0 md:pb-8 xl:px-7">
        <HandoffBanner />
        {children}
      </main>
      <BottomNav />
    </div>
  </div>;
}
