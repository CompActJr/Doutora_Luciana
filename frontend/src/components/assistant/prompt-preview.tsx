"use client";

import { useFeedback } from "@/components/ui/feedback";

import { useEffect, useState } from "react";
import type { AssistantPromptPreviewResponse, AssistantSettingsInput } from "@dra/contracts";
import { apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";

// Mostra o texto montado pelo servidor, o mesmo enviado à IA. Não chama a IA.
export function PromptPreview({ input, dirty }: { input: AssistantSettingsInput; dirty: boolean }) {
  const [text, setText] = useState("");
  const [error, setError] = useFeedback("error");
  const [attempt, setAttempt] = useState(0);
  const payload = JSON.stringify(input);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<AssistantPromptPreviewResponse>("/assistant-settings/preview", { method: "POST", body: payload, signal: controller.signal })
      .then(({ instructions }) => { if (!controller.signal.aborted) { setText(instructions); setError(""); } })
      .catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Não foi possível montar o texto."); });
    return () => controller.abort();
  }, [payload, attempt, setError]);
  if (error) return <div role="alert" className="text-sm text-danger-700"><p>{error}</p><Button className="mt-3" variant="secondary" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</Button></div>;
  if (!text) return <p role="status" className="text-sm text-ink-soft">Montando o texto…</p>;
  return <div className="grid gap-4">
    <p className="rounded-field bg-navy-50 p-3 text-sm text-ink">{dirty ? "Inclui alterações que você ainda não salvou. Salve para que passem a valer." : "É isto que está salvo."} Para mudar algum trecho, volte à etapa correspondente.</p>
    <dl aria-label="Texto completo que a IA recebe" className="grid gap-3">{text.split(/^# /m).filter(Boolean).map(section => { const end = section.indexOf("\n"); return <div key={section.slice(0, end)} className="rounded-field border border-line bg-ivory-soft p-4"><dt className="text-sm font-extrabold text-navy-900">{section.slice(0, end)}</dt><dd className="mt-1 text-sm whitespace-pre-wrap break-words text-ink">{section.slice(end + 1).trim()}</dd></div>; })}</dl>
    <p className="text-sm text-ink-soft">Além deste texto, a cada mensagem a IA recebe a conversa recente e os assuntos em uso de “O que ela sabe”. Se forem muitos, vão só os mais parecidos com a pergunta.</p>
  </div>;
}
