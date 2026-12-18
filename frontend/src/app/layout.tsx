import { FeedbackProvider } from "@/components/ui/feedback";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { manrope } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dra. Luciana — Painel",
  description: "Painel de gestão da assistente da clínica.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="pt-BR" className={manrope.variable}><body><FeedbackProvider>{children}</FeedbackProvider></body></html>;
}
