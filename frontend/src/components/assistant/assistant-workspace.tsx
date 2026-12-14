"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { AssistantSettings, AssistantSettingsInput, AssistantSettingsResponse } from "@dra/contracts";
import { ApiError, apiRequest } from "@/lib/api";
import { confirmDiscard, useUnsavedChanges } from "@/lib/unsaved-changes";
import { Icon } from "@/components/ui/icon";
import { BehaviorRules } from "./behavior-rules";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AttendanceHeading, fieldLabel } from "@/components/content/attendance-parts";
import { PhoneFrame } from "@/components/app/phone-frame";
import { ChatBubble } from "@/components/app/chat-bubble";
import { Segmented } from "@/components/app/segmented";

type Form = Omit<AssistantSettingsInput, "handoffTriggers"> & { triggers: string };
const emptyForm: Form = { displayName: "", introduction: "", tone: "", boundaries: "", triggers: "", handoffMessage: "", schedulingInstructions: "" };
const toForm = (settings: AssistantSettings): Form => ({ displayName: settings.displayName, introduction: settings.introduction, tone: settings.tone,
  boundaries: settings.boundaries, triggers: settings.handoffTriggers.join("\n"), handoffMessage: settings.handoffMessage, schedulingInstructions: settings.schedulingInstructions });
const message = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir a operação.";
const styles = [{ title: "Acolhedor", hint: "Gentil, próximo, tranquilizador" }, { title: "Profissional", hint: "Cordial e mais formal" }, { title: "Objetivo", hint: "Direto, poucas palavras" }, { title: "Descontraído", hint: "Leve, pode usar emojis" }];
function parseTone(tone: string) {
  const match = /^Estilo: (Acolhedor|Profissional|Objetivo|Descontraído)?\nTamanho das mensagens: (Curtas|Médias|Detalhadas)?\n\n([\s\S]*)$/.exec(tone);
  return match ? { style: match[1] ?? "", length: match[2] ?? "", notes: match[3] } : { style: styles.find(item => item.title.toLowerCase() === tone.toLowerCase())?.title ?? "", length: "", notes: tone };
}

export function AssistantWorkspace() {
  const [saved, setSaved] = useState<AssistantSettings | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(true);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [step, setStep] = useState(0);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved ? toForm(saved) : emptyForm);
  useUnsavedChanges(dirty, () => setForm(saved ? toForm(saved) : emptyForm));

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<AssistantSettingsResponse>("/assistant-settings", { signal: controller.signal }).then(({ settings }) => {
      if (!controller.signal.aborted) { setSaved(settings); setForm(settings ? toForm(settings) : emptyForm); setLoaded(true); setConflict(false); }
    }).catch((error) => { if (!controller.signal.aborted) setError(message(error)); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [reload]);

  function update<K extends keyof Form>(key: K, value: Form[K]) { setForm((previous) => ({ ...previous, [key]: value })); setNotice(""); }
  function reopen() {
    if (!confirmDiscard(dirty)) return;
    setNotice(""); setBusy(true); setError(""); setReload((value) => value + 1);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = event.currentTarget.querySelector<HTMLInputElement | HTMLTextAreaElement>("input:invalid, textarea:invalid");
    if (invalid) {
      setStep(Number(invalid.closest<HTMLElement>("[data-step]")?.dataset.step ?? 0));
      window.setTimeout(() => { invalid.focus(); invalid.reportValidity(); }, 0); return;
    }
    setBusy(true); setError(""); setNotice("");
    const { triggers, ...content } = form;
    try {
      const { settings } = await apiRequest<AssistantSettingsResponse>("/assistant-settings", { method: "PUT", body: JSON.stringify({ ...content,
        handoffTriggers: triggers.split("\n").map((text) => text.trim()).filter(Boolean), revision: saved?.revision ?? 0 }) });
      if (!settings) throw new Error("Não foi possível confirmar o salvamento.");
      setSaved(settings); setForm(toForm(settings)); setConflict(false); setNotice("Configuração salva como rascunho. O atendimento no WhatsApp não foi alterado.");
      setStep(value => Math.min(4, value + 1));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) { setConflict(true); setError("Outra pessoa salvou a configuração. Seu texto foi preservado. Copie o que deseja manter e reabra a versão atual."); }
      else setError(message(error));
    } finally { setBusy(false); }
  }

  function textField(key: Exclude<keyof Form, "displayName" | "triggers">, label: string, help: string, maxLength: number, rows = 3) {
    return <label><span id={`${key}-label`}>{label}</span><textarea className="field" required rows={rows} maxLength={maxLength} value={form[key]} onChange={(event) => update(key, event.target.value)} aria-labelledby={`${key}-label`} aria-describedby={`${key}-help`} /><span className="field-help" id={`${key}-help`}>{help}</span></label>;
  }

  const steps = [
    { title: "Identidade", hint: "Como a assistente se apresenta.", complete: Boolean(form.displayName.trim() && form.introduction.trim()) },
    { title: "Tom de voz", hint: "Escolha o estilo da conversa.", complete: Boolean(form.tone.trim()) },
    { title: "Limites", hint: "O que a assistente pode e não pode fazer.", complete: Boolean(form.boundaries.trim()) },
    { title: "Encaminhamento à equipe", hint: "Quando o atendimento precisa de uma pessoa.", complete: Boolean(form.triggers.trim() && form.handoffMessage.trim()) },
    { title: "Agendamento", hint: "Oriente o encaminhamento para marcar consultas.", complete: Boolean(form.schedulingInstructions.trim()) },
  ];
  const tone = parseTone(form.tone);
  const toneOverhead = tone.style || tone.length ? `Estilo: ${tone.style}\nTamanho das mensagens: ${tone.length}\n\n`.length : 0;
  function changeTone(value: Partial<typeof tone>) {
    const next = { ...tone, ...value };
    const text = next.style || next.length ? `Estilo: ${next.style}\nTamanho das mensagens: ${next.length}\n\n${next.notes}` : next.notes;
    if (text.length > 2000) { setError("O tom de voz deve ter até 2000 caracteres, incluindo estilo e tamanho. Reduza as orientações antes de mudar o estilo."); return; }
    update("tone", text);
  }
  return <div data-testid="assistant">
    <AttendanceHeading assistant />
    <nav aria-label="Etapas da assistente" className="mb-6 flex gap-1 overflow-x-auto rounded-card bg-white p-1.5 md:grid md:grid-cols-5">{steps.map((item, index) => <button key={item.title} type="button" aria-current={step === index ? "step" : undefined} onClick={() => setStep(index)} className="flex min-h-14 shrink-0 items-center gap-3 rounded-[18px] p-3 text-left aria-[current=step]:bg-navy-900 aria-[current=step]:text-white"><span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${step === index ? "bg-gold-500 text-navy-900" : item.complete ? "bg-success-50 text-success-700" : "bg-stone-100 text-ink-soft"}`}>{step !== index && item.complete ? <Icon name="check" className="size-4" /> : index + 1}</span><span><strong className="block text-xs xl:text-sm">{index === 3 ? "Encaminhamento" : item.title}</strong><span className={`hidden text-xs lg:block ${step === index ? "text-navy-100" : "text-ink-muted"}`}>{["Nome e apresentação", "Estilo da conversa", "O que não falar", "Quando chamar a equipe", "Regras de horário"][index]}</span></span></button>)}</nav>
    {error && <div className="feedback feedback-error" role="alert"><p>{error}</p><Button variant="secondary" disabled={busy} onClick={reopen}>{conflict ? "Reabrir versão atual" : "Tentar carregar novamente"}</Button></div>}
    {notice && <p className="mb-4 text-sm text-success-700" role="status">{notice}</p>}
    {busy && !loaded && <p role="status" className="mb-5 text-sm text-ink-muted">Carregando configuração…</p>}
    <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 overflow-hidden rounded-card bg-white shadow-card">
        <form id="assistant-form" onSubmit={save} noValidate aria-busy={busy}>
          <fieldset disabled={busy || !loaded} className="min-w-0">
            {steps.map((item, index) => <section key={item.title} data-step={index} hidden={step !== index} className="min-w-0 p-5 md:p-7"><h2 className="text-2xl font-extrabold text-ink">{item.title}</h2><p className="mt-1 mb-6 text-sm text-ink-soft">{item.hint}</p><div className="grid min-w-0 gap-6 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-2 [&_label]:text-sm [&_label]:font-bold [&_textarea]:font-normal [&_input]:font-normal">
          {index === 0 && <>
          <label>Nome da assistente<input className="field" required maxLength={80} value={form.displayName} onChange={(event) => update("displayName", event.target.value)} placeholder="Como a assistente deve se identificar" /></label>
          {textField("introduction", "Apresentação", "Como se apresentar no início da conversa. Até 2000 caracteres.", 2000)}
          </>}
          {index === 1 && <>
            <fieldset><legend className="mb-2 text-sm font-bold">Estilo</legend><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{styles.map(item => <label key={item.title} className={`cursor-pointer rounded-field border p-3 ${tone.style === item.title ? "border-navy-900 bg-navy-50 ring-1 ring-navy-900" : "border-line-strong bg-ivory-soft"}`}><input type="radio" name="tone-style" value={item.title} checked={tone.style === item.title} onChange={() => changeTone({ style: item.title })} className="mx-auto mb-2 block accent-navy-900" /><strong className="block text-sm">{item.title}</strong><span className="mt-1 block text-xs font-normal text-ink-muted">{item.hint}</span></label>)}</div></fieldset>
            <div><p className="mb-2 text-sm font-bold">Tamanho das mensagens</p><Segmented label="Tamanho das mensagens" value={tone.length} onValueChange={value => changeTone({ length: value })} options={[{ value: "Curtas", label: "Curtas" }, { value: "Médias", label: "Médias" }, { value: "Detalhadas", label: "Detalhadas" }]} /></div>
            <label className={fieldLabel}>Orientações com suas palavras<textarea aria-label="Tom de voz" className="field" rows={4} required maxLength={Math.max(0, 2000 - toneOverhead)} value={tone.notes} onChange={event => changeTone({ notes: event.target.value })} /><span className="text-xs font-normal text-ink-muted">{form.tone.length} de 2000 caracteres, incluindo estilo e tamanho.</span></label>
          </>}
          {index === 2 && textField("boundaries", "Limites e cuidados", "Defina o que deve ser encaminhado para avaliação profissional e o que a assistente não deve prometer. Até 4000 caracteres.", 4000, 5)}
          {index === 3 && <>
          <label><span id="triggers-label">Situações de encaminhamento</span><textarea className="field" rows={5} required maxLength={6020} value={form.triggers} onChange={(event) => update("triggers", event.target.value)} aria-labelledby="triggers-label" aria-describedby="triggers-help" /><span className="field-help" id="triggers-help">Uma situação por linha. De 1 a 20 situações, com até 300 caracteres cada.</span></label>
          {textField("handoffMessage", "Mensagem de encaminhamento", "Texto para acolher a pessoa e explicar que a equipe continuará o atendimento. Até 3000 caracteres.", 3000)}
          </>}
          {index === 4 && textField("schedulingInstructions", "Orientações de agendamento", "Use um link aprovado ou encaminhamento à equipe. A IA não consulta os horários da agenda neste incremento. Até 2000 caracteres.", 2000)}

            </div></section>)}
          </fieldset>
        </form>
        <div className="px-5 pb-5 md:px-7"><BehaviorRules compact /></div>
        <footer className="assistant-save-actions flex flex-wrap items-center gap-3 border-t border-line bg-white p-4 md:px-7"><Button variant="secondary" disabled={step === 0 || busy} onClick={() => setStep(value => value - 1)}>Voltar</Button><Button variant="ghost" disabled={busy || !dirty} onClick={() => { if (confirmDiscard(dirty)) { setForm(saved ? toForm(saved) : emptyForm); setNotice(""); } }}>Descartar</Button><p className="ml-auto text-xs text-ink-soft">{dirty ? "Alterações não salvas" : saved ? "Salvo no painel" : "Configuração inicial"}</p><Button type="submit" form="assistant-form" disabled={busy || !loaded || conflict} onClick={event => { if (!dirty && saved) { event.preventDefault(); setStep(value => Math.min(4, value + 1)); } }}>{busy ? "Aguarde…" : step < 4 ? "Salvar e continuar" : "Salvar"}</Button></footer>
      </div>
      <aside className="hidden min-w-0 md:block"><PhoneFrame className="border-[10px] [&_header]:bg-white [&_header]:text-ink [&_header_p]:text-ink-muted" title={form.displayName || "Clínica Dra. Luciana"} subtitle="Prévia dos textos · sem IA"><div className="min-h-[390px] p-3"><ChatBubble role="assistant">{form.introduction || "A apresentação aparecerá aqui."}</ChatBubble><p className="my-4 text-center text-[10px] font-extrabold tracking-wide text-ink-muted">AO ENCAMINHAR PARA A EQUIPE</p><ChatBubble role="assistant">{form.handoffMessage || "A mensagem de encaminhamento aparecerá aqui."}</ChatBubble></div></PhoneFrame><Button asChild variant="secondary" className="mt-3 w-full"><Link href="/simulador">Testar no simulador</Link></Button><p className="mt-3 text-xs text-ink-muted">A prévia mostra seus textos. Para avaliar o tom com IA, salve e inicie um novo teste com rascunhos.</p></aside>
    </div>
  </div>;
}
