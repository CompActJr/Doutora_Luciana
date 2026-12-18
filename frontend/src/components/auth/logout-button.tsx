"use client";

import { useFeedback } from "@/components/ui/feedback";

import { useState } from "react";
import { apiRequest } from "@/lib/api";
import { Icon } from "@/components/ui/icon";

export function LogoutButton({ showLabel = false }: { showLabel?: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useFeedback("error");
  return <>
    <button className="icon-button" data-panel-exit disabled={pending} aria-label={pending ? "Saindo…" : "Sair"} title="Sair" onClick={async () => {
      setPending(true); setError("");
      try {
        await apiRequest("/auth/sign-out", { method: "POST", body: "{}" });
        // Saída intencionalmente fora do roteador do Next: um carregamento novo
        // descarta o cache do roteador e o estado React da sessão encerrada, e
        // `replace` retira a página protegida do histórico. Com `router.push`,
        // voltar no navegador reaproveitaria o conteúdo da sessão antiga.
        window.location.replace("/login");
      } catch { setPending(false); setError("Não foi possível sair. Tente novamente."); }
    }}><Icon name="logout" className="size-[18px]" />{showLabel && <span>Sair</span>}</button>
    {error && <p role="alert" className="account-error">{error}</p>}
  </>;
}
