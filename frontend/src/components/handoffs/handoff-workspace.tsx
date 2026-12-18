"use client";

import { useFeedback } from "@/components/ui/feedback";

import { useState, type FormEvent } from "react";
import { AppCard } from "@/components/app/app-card";
import { Field } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api";
import { formatPhone, reloadHandoffs, useHandoffs } from "@/lib/handoffs";

const problem = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente.";

export function HandoffSettings() {
  const { data, error, loading, refresh } = useHandoffs();
  const [notice, setNotice] = useFeedback("success");

  return <section>
    <p role="status" className="mb-4 text-sm text-success-700 empty:hidden">{notice}</p>
    {loading && !data && <p role="status">Carregando configurações de aviso…</p>}
    {error && <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm text-danger-700"><p>{error}</p><Button variant="secondary" onClick={() => void refresh().catch(() => {})}>Tentar novamente</Button></div>}
    <div className="mt-5">
      {data && <div className="grid gap-5">
        <PauseToggle enabled={data.pauseEnabled} onSaved={text => { setNotice(text); reloadHandoffs(); }} />
        {data.pauseEnabled && <ResumeHours key={data.resumeHours} saved={data.resumeHours} onSaved={() => { setNotice("Prazo de retomada atualizado."); reloadHandoffs(); }} />}
        <AlertPhone key={data.alertPhone ?? ""} saved={data.alertPhone} onSaved={text => { setNotice(text); reloadHandoffs(); }} />
      </div>}
    </div>
  </section>;
}

function PauseToggle({ enabled, onSaved }: { enabled: boolean; onSaved: (notice: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useFeedback("error");
  async function toggle() {
    setBusy(true); setError("");
    try {
      const { pauseEnabled } = await apiRequest<{ pauseEnabled: boolean }>("/handoffs/pause", { method: "PUT", body: JSON.stringify({ enabled: !enabled }) });
      onSaved(pauseEnabled ? "A assistente volta a parar de responder após encaminhar." : "A assistente continua respondendo após encaminhar.");
    } catch (cause) { setError(problem(cause)); }
    finally { setBusy(false); }
  }
  return <AppCard className="block">
    <section className="grid gap-4" aria-label="Pausa após encaminhar">
      <div><h2 className="text-lg font-bold text-navy-900">Pausa após encaminhar</h2>
        <p className="mt-1 text-sm text-ink-soft">{enabled
          ? "Ligada: ao encaminhar um paciente para você, a assistente para de responder só essa conversa até a retomada automática."
          : "Desligada: ao encaminhar, você recebe o aviso, mas a assistente continua respondendo o paciente normalmente."}</p>
        <p className="mt-1 text-sm text-ink-soft">Quando você responder pelo celular, a assistente aguardará 10 minutos após sua última mensagem, mesmo com esta opção desligada.</p>
      </div>
      <p role="alert" className="text-sm text-danger-700 empty:hidden">{error}</p>
      <Button className="justify-self-start" type="button" variant={enabled ? "secondary" : "default"} disabled={busy} onClick={() => void toggle()}>
        {busy ? "Salvando…" : enabled ? "Desligar pausa" : "Ligar pausa"}
      </Button>
    </section>
  </AppCard>;
}

function ResumeHours({ saved, onSaved }: { saved: number; onSaved: () => void }) {
  const [hours, setHours] = useState(String(saved));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useFeedback("error");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest("/handoffs/resume", { method: "PUT", body: JSON.stringify({ hours: Number(hours) }) });
      onSaved();
    } catch (cause) { setError(problem(cause)); }
    finally { setBusy(false); }
  }
  return <AppCard className="block">
    <form onSubmit={submit} className="grid gap-4" aria-label="Retomada automática">
      <div><h2 className="text-lg font-bold text-navy-900">Retomada automática</h2>
        <p className="mt-1 text-sm text-ink-soft">Cada mensagem sua ou do paciente reinicia o prazo. Quando ele termina, a assistente volta a responder na próxima mensagem do paciente.</p>
      </div>
      <Field label="Horas sem mensagens" description="De 1 a 720 horas. O novo prazo também vale para as conversas pausadas agora." error={error || undefined}>
        {props => <Input {...props} type="number" inputMode="numeric" required min={1} max={720} step={1} disabled={busy} value={hours} onChange={event => setHours(event.target.value)} />}
      </Field>
      <Button className="justify-self-start" type="submit" disabled={busy || saved === Number(hours)}>{busy ? "Salvando…" : "Salvar prazo"}</Button>
    </form>
  </AppCard>;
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
  return <AppCard className="block">
    <form onSubmit={submit} className="grid gap-4" aria-label="Aviso no seu WhatsApp">
      <div><h2 className="text-lg font-bold text-navy-900">Aviso no seu WhatsApp</h2><p className="mt-1 text-sm text-ink-soft">Para receber encaminhamentos e avisos de suspensão, informe o seu número pessoal, diferente do que atende os pacientes.</p></div>
      <Field label="Seu número com DDD" error={error || undefined} description="O aviso de encaminhamento leva o nome, o final do número e um assunto geral, sem detalhes clínicos.">
        {props => <Input {...props} type="tel" inputMode="tel" autoComplete="off" maxLength={30} placeholder="(11) 98765-4321" value={phone} onChange={event => setPhone(event.target.value)} />}
      </Field>
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy || (saved !== null && phone === formatPhone(saved))}>{busy ? "Salvando…" : "Salvar número"}</Button>{saved && <Button type="button" variant="ghost" disabled={busy} onClick={() => void save("")}>Parar avisos no WhatsApp</Button>}</div>
    </form>
  </AppCard>;
}
