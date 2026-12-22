"use client";

import { useFeedback } from "@/components/ui/feedback";

import { useState, type FormEvent } from "react";
import { BellRing } from "lucide-react";
import { SettingsCard } from "@/components/app/settings-card";
import { SwitchRow } from "@/components/app/switch-row";
import { Field } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api";
import { formatPhone, maskPhone, reloadHandoffs, useHandoffs } from "@/lib/handoffs";

const problem = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente.";

export function HandoffSettings() {
  const { data, error, loading, refresh } = useHandoffs();
  const [notice, setNotice] = useFeedback("success");
  const saved = (text: string) => { setNotice(text); reloadHandoffs(); };

  return <SettingsCard icon={BellRing} title="Avisos para você" description="Quando a assistente não deve responder sozinha (dúvida clínica, reclamação ou pedido para falar com você), ela passa a conversa para você e te avisa no WhatsApp.">
    {loading && !data && <p role="status" className="text-sm">Carregando configurações de aviso…</p>}
    {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger-700"><p>{error}</p><Button variant="secondary" onClick={() => void refresh().catch(() => {})}>Tentar novamente</Button></div>}
    {data && <>
      <AlertPhone key={data.alertPhone ?? ""} saved={data.alertPhone} onSaved={saved} />
      <PauseToggle enabled={data.pauseEnabled} onSaved={saved} />
      {data.pauseEnabled && <div className="ml-1 border-l-2 border-navy-100 pl-4"><ResumeMinutes key={data.resumeMinutes} saved={data.resumeMinutes} onSaved={() => saved("Prazo de retomada atualizado.")} /></div>}
    </>}
    <p role="status" className="text-sm text-success-700 empty:hidden">{notice}</p>
  </SettingsCard>;
}

function PauseToggle({ enabled, onSaved }: { enabled: boolean; onSaved: (notice: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useFeedback("error");
  async function toggle() {
    setBusy(true); setError("");
    try {
      const { pauseEnabled } = await apiRequest<{ pauseEnabled: boolean }>("/handoffs/pause", { method: "PUT", body: JSON.stringify({ enabled: !enabled }) });
      onSaved(pauseEnabled ? "A assistente vai parar de responder quem for passado para você." : "A assistente vai continuar respondendo quem for passado para você.");
    } catch (cause) { setError(problem(cause)); }
    finally { setBusy(false); }
  }
  return <div className="grid gap-2">
    <SwitchRow label="Silenciar a assistente ao passar para você" checked={enabled} disabled={busy} onChange={() => void toggle()}
      description={enabled ? "Ela para de responder esse paciente (só ele) para você assumir a conversa." : "Você recebe o aviso, mas ela continua respondendo o paciente."}
      hint="Vale só para o paciente passado para você; os outros continuam sendo atendidos. Se você responder pelo celular, ela espera 10 minutos após sua última mensagem, mesmo com esta opção desligada." />
    <p role="alert" className="text-sm text-danger-700 empty:hidden">{error}</p>
  </div>;
}

/** 90 → " (1 h 30 min)"; vazio abaixo de 1 hora. */
function duration(total: number) {
  if (!Number.isInteger(total) || total < 60) return "";
  const days = Math.floor(total / 1440), hours = Math.floor(total % 1440 / 60), rest = total % 60;
  return ` (${[days && `${days} ${days === 1 ? "dia" : "dias"}`, hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(" ")})`;
}

function ResumeMinutes({ saved, onSaved }: { saved: number; onSaved: () => void }) {
  const [minutes, setMinutes] = useState(String(saved));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useFeedback("error");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest("/handoffs/resume", { method: "PUT", body: JSON.stringify({ minutes: Number(minutes) }) });
      onSaved();
    } catch (cause) { setError(problem(cause)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} aria-label="Retomada automática">
    <Field label="Voltar a responder após (minutos)" error={error || undefined} description={`Se a conversa ficar esse tempo sem mensagens, a assistente volta a atender o paciente.${duration(Number(minutes))}`}
      hint="De 1 minuto a 30 dias (43.200 minutos). Exemplos: 60 = 1 hora, 1440 = 1 dia. Cada mensagem sua ou do paciente reinicia a contagem. O novo prazo também vale para as conversas silenciadas agora.">
      {props => <div className="flex gap-2"><Input {...props} type="number" inputMode="numeric" required min={1} max={43200} step={1} disabled={busy} value={minutes} onChange={event => setMinutes(event.target.value)} />
        <Button className="min-h-12" type="submit" disabled={busy || saved === Number(minutes)}>{busy ? "Salvando…" : "Salvar"}</Button></div>}
    </Field>
  </form>;
}

function AlertPhone({ saved, onSaved }: { saved: string | null; onSaved: (notice: string) => void }) {
  const [phone, setPhone] = useState(saved ? formatPhone(saved) : "");
  const [error, setError] = useFeedback("error");
  const [busy, setBusy] = useState(false);
  async function save(value: string) {
    setBusy(true); setError("");
    try {
      const { alertPhone } = await apiRequest<{ alertPhone: string | null }>("/handoffs/alert", { method: "PUT", body: JSON.stringify({ phone: value }) });
      onSaved(alertPhone ? `Os avisos vão para ${formatPhone(alertPhone)}.` : "Você não recebe mais avisos no WhatsApp.");
    } catch (cause) { setError(problem(cause)); setBusy(false); return; }
    setBusy(false);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) { setError("Informe o DDD e o número, por exemplo (11) 98765-4321."); return; }
    void save(phone);
  }
  return <form onSubmit={submit} className="grid gap-2" aria-label="Aviso no seu WhatsApp">
    <Field label="Seu número pessoal" error={error || undefined} description="Precisa ser diferente do número que atende os pacientes."
      hint="Recebe os avisos de encaminhamento e de suspensão. A mensagem leva o nome, o final do número e um assunto geral, sem detalhes clínicos. A assistente não responde este número.">
      {props => <div className="flex gap-2"><Input {...props} type="tel" inputMode="tel" autoComplete="off" placeholder="(11) 98765-4321" value={phone} onChange={event => setPhone(maskPhone(event.target.value))} />
        <Button className="min-h-12" type="submit" disabled={busy || (saved !== null && phone === formatPhone(saved))}>{busy ? "Salvando…" : "Salvar número"}</Button></div>}
    </Field>
    {saved && <Button className="justify-self-start" variant="ghost" size="sm" disabled={busy} onClick={() => void save("")}>Parar avisos no WhatsApp</Button>}
  </form>;
}
