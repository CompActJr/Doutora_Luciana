"use client";

import type { ReactNode } from "react";
import { useLinkStatus } from "next/link";

export function NavLinkContent({ children }: { children: ReactNode }) {
  const { pending } = useLinkStatus();
  return <span data-link-pending={pending ? "" : undefined} className="contents">{children}</span>;
}
