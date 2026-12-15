"use client";

import { useState, type FormEvent } from "react";
import type { Handoff } from "@dra/contracts";
import { AppCard } from "@/components/app/app-card";
import { Field } from "@/components/app/field";
import { whatsappHref } from "@/components/app/whatsapp-link";
import { AttendanceHeading } from "@/components/content/attendance-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api";
import { formatMoment, formatPhone, patientName, reloadHandoffs, useHandoffs } from "@/lib/handoffs";

const problem = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente.";

export function HandoffWorkspace() {
  const { data, error, loading, refresh } = useHandoffs();
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  async function release(item: Handoff) {
    setBusy(item.id); setNotice(""); setFailure("");
    try {
      await apiRequest(`/handoffs/${item.id}/release`, { method: "POST", body: "{}" });
      setNotice(`A assistente voltou a responder ${patientName(item)}.`);
      reloadHandoffs();
    } catch (cause) { setFailure(problem(cause)); }
    finally { setBusy(""); }
  }
  return <section>
    <AttendanceHeading kind="conversations" />
    <p role="status" className="mb-4 text-sm text-success-700 empty:hidden">{notice}</p>
    {(failure || error) && <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm text-danger-700"><p>{failure || error}</p>{!failure && <Button variant="secondary" onClick={() => void refresh().catch(() => {})}>Tentar novamente</Button>}</div>}
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section aria-label="Esperando você" className="grid min-w-0 gap-3">
        {data ? data.items.length ? <>
          <p className="text-sm text-ink-soft">A assistente parou de responder {data.items.length === 1 ? "este paciente" : "estes pacientes"}. Responda pelo WhatsApp e, quando terminar, devolva a conversa para ela.</p>
          <ul className="grid gap-3">{data.items.map(item => <li key={item.id}><HandoffCard item={item} hasAlert={Boolean(data.alertPhone)} busy={Boolean(busy)} releasing={busy === item.id} onRelease={() => void release(item)} /></li>)}</ul>
        </> : <AppCard className="block">
          <h2 className="text-lg font-bold text-navy-900">Nenhuma conversa esperando você</h2>
          <p className="mt-2 text-sm text-ink-soft">Quando a assistente passar um paciente para você, ele aparece aqui e ela para de responder só essa conversa. As outras continuam normalmente.</p>
        </AppCard> : loading && <p role="status" className="text-sm text-ink-soft">Carregando conversas…</p>}
      </section>
      {data && <AlertPhone key={data.alertPhone ?? ""} saved={data.alertPhone} onSaved={text => { setNotice(text); setFailure(""); reloadHandoffs(); }} />}
    </div>
  </section>;
}

function HandoffCard({ item, hasAlert, busy, releasing, onRelease }: { item: Handoff; hasAlert: boolean; busy: boolean; releasing: boolean; onRelease: () => void }) {
  const href = whatsappHref(item.phone);
  return <AppCard className="block">
    <h2 className="text-lg font-bold break-words text-navy-900">{patientName(item)}</h2>
    {item.name && <p className="text-sm text-ink-soft">{formatPhone(item.phone)}</p>}
    <p className="mt-3 text-sm break-words text-ink"><strong>Motivo:</strong> {item.reason}</p>
    <p className="mt-1 text-sm text-ink-soft">Esperando desde {formatMoment(item.createdAt)}.{item.lastMessageAt && ` Escreveu de novo ${formatMoment(item.lastMessageAt)}.`}</p>
    {hasAlert && item.alertRequestedAt && <p className="mt-1 text-xs text-ink-soft">{item.alertSentAt ? `Aviso enviado ao seu WhatsApp ${formatMoment(item.alertSentAt)}.` : "O envio do aviso ao seu WhatsApp ainda não foi confirmado."}</p>}
    <div className="mt-4 flex flex-wrap gap-2">
      {href && <Button asChild><a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Abrir a conversa com ${patientName(item)} no WhatsApp`}>Abrir no WhatsApp</a></Button>}
      <Button variant="secondary" disabled={busy} aria-label={`Devolver ${patientName(item)} para a assistente`} onClick={onRelease}>{releasing ? "Devolvendo…" : "Devolver para a assistente"}</Button>
    </div>
  </AppCard>;
}

function AlertPhone({ saved, onSaved }: { saved: string | null; onSaved: (notice: string) => void }) {
  const [phone, setPhone] = useState(saved ? formatPhone(saved) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(value: string) {
    setBusy(true); setError("");
    try {
      const { alertPhone } = await apiRequest<{ alertPhone: string | null }>("/handoffs/alert", { method: "PUT", body: JSON.stringify({ phone: value }) });
      onSaved(alertPhone ? `Os avisos vão para ${formatPhone(alertPhone)}.` : "Você não recebe mais avisos no WhatsApp. Eles continuam no painel.");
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
      <div><h2 className="text-lg font-bold text-navy-900">Aviso no seu WhatsApp</h2><p className="mt-1 text-sm text-ink-soft">O painel sempre avisa. Se quiser receber também uma mensagem, informe o seu número pessoal, diferente do que atende os pacientes.</p></div>
      <Field label="Seu número com DDD" error={error || undefined} description="Confira com atenção: o aviso leva o nome e o final do número do paciente.">
        {props => <Input {...props} type="tel" inputMode="tel" autoComplete="off" maxLength={30} placeholder="(11) 98765-4321" value={phone} onChange={event => setPhone(event.target.value)} />}
      </Field>
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy || (saved !== null && phone === formatPhone(saved))}>{busy ? "Salvando…" : "Salvar número"}</Button>{saved && <Button type="button" variant="ghost" disabled={busy} onClick={() => void save("")}>Parar avisos no WhatsApp</Button>}</div>
    </form>
  </AppCard>;
}
