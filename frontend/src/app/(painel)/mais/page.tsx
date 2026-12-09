import Link from "next/link";
import { requireUser } from "@/lib/session";
import { Icon } from "@/components/ui/icon";
import { LogoutButton } from "@/components/auth/logout-button";
import { accountInitials } from "@/components/app/navigation-items";

export default async function MorePage() {
  const user = await requireUser();
  return <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
    <h1 className="text-3xl font-bold tracking-tight text-navy-900">Mais</h1>
    <nav className="rounded-card bg-white px-5 shadow-card" aria-label="Mais opções">
      <Link href="/configuracoes/integracoes" className="flex min-h-16 items-center gap-3 text-sm font-bold text-navy-900">
        <Icon name="plug" className="size-5" />Integrações<Icon name="chevron" className="ml-auto size-4" />
      </Link>
      <Link href="#conta" className="flex min-h-16 items-center gap-3 border-t border-line text-sm font-bold text-navy-900">
        <Icon name="assistant" className="size-5" />Conta<Icon name="chevron" className="ml-auto size-4" />
      </Link>
    </nav>
    <section id="conta" aria-labelledby="account-title" className="scroll-mt-6 rounded-card bg-white p-5 shadow-card">
      <h2 id="account-title" className="mb-4 text-sm font-bold text-navy-900">Sua conta</h2>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-navy-900 text-sm font-extrabold text-gold-500">{accountInitials(user.name)}</span>
        <div className="min-w-0 text-sm"><p className="font-bold break-words text-ink">{user.name}</p><p className="mt-1 break-words text-ink-soft">{user.email}</p></div>
      </div>
    </section>
    <div className="more-logout"><LogoutButton showLabel /></div>
  </div>;
}
