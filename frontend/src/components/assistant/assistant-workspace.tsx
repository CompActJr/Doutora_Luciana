"use client";

import { useFeedback } from "@/components/ui/feedback";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AssistantSettings, AssistantSettingsInput, AssistantSettingsResponse } from "@dra/contracts";
import { ApiError, apiRequest } from "@/lib/api";
import { confirmDiscard, useUnsavedChanges } from "@/lib/unsaved-changes";
import { Icon } from "@/components/ui/icon";
import { BehaviorRules } from "./behavior-rules";
import { PromptPreview } from "./prompt-preview";
import { looksLikeExample, recommended } from "./recommended";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AttendanceHeading, fieldLabel } from "@/components/content/attendance-parts";
import { Segmented } from "@/components/app/segmented";

type Form = Omit<AssistantSettingsInput, "handoffTriggers"> & { triggers: string };
const emptyForm: Form = { displayName: "", introduction: "", tone: "", boundaries: "", triggers: "", handoffMessage: "", schedulingInstructions: "" };
const toForm = (settings: AssistantSettings): Form => ({ displayName: settings.displayName, introduction: settings.introduction, tone: settings.tone,
  boundaries: settings.boundaries, triggers: settings.handoffTriggers.join("\n"), handoffMessage: settings.handoffMessage, schedulingInstructions: settings.schedulingInstructions });
const toInput = ({ triggers, ...content }: Form): AssistantSettingsInput => ({ ...content, handoffTriggers: triggers.split("\n").map((text) => text.trim()).filter(Boolean) });
const recommendedForm: Form = toForm(recommended as AssistantSettings);
const message = (error: unknown) => error instanceof Error ? error.message : "Não foi possível concluir a operação.";
const styles = [{ title: "Acolhedor", hint: "Gentil, próximo, tranquilizador" }, { title: "Profissional", hint: "Cordial e mais formal" }, { title: "Objetivo", hint: "Direto, poucas palavras" }, { title: "Descontraído", hint: "Leve, pode usar emojis" }];
function parseTone(tone: string) {
  // A API remove espaços e quebras finais quando a doutora deixa as notas vazias.
  const match = /^Estilo: (Acolhedor|Profissional|Objetivo|Descontraído)?\nTamanho das mensagens: ?(Curtas|Médias|Detalhadas)?(?:\n\n([\s\S]*))?$/.exec(tone);
  return match ? { style: match[1] ?? "", length: match[2] ?? "", notes: match[3] ?? "" } : { style: styles.find(item => item.title.toLowerCase() === tone.toLowerCase())?.title ?? "", length: "", notes: tone };
}

const lastStep = 3;
let cachedAssistantSettings: { loaded: boolean; settings: AssistantSettings | null } = { loaded: false, settings: null };
export function clearCachedAssistantSettings() { cachedAssistantSettings = { loaded: false, settings: null }; }

export function AssistantWorkspace() {
  const [saved, setSaved] = useState<AssistantSettings | null>(() => cachedAssistantSettings.settings);
  const [form, setForm] = useState<Form>(() => cachedAssistantSettings.settings ? toForm(cachedAssistantSettings.settings) : emptyForm);
  const [loaded, setLoaded] = useState(() => cachedAssistantSettings.loaded);
  const [busy, setBusy] = useState(() => !cachedAssistantSettings.loaded);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useFeedback("error");
  const [notice, setNotice] = useFeedback("success");
  const [reload, setReload] = useState(0);
  const [step, setStep] = useState(0);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved ? toForm(saved) : emptyForm);
  const dirtyRef = useRef(dirty);
  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);
  useUnsavedChanges(dirty, () => setForm(saved ? toForm(saved) : emptyForm));

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<AssistantSettingsResponse>("/assistant-settings", { signal: controller.signal }).then(({ settings }) => {
      if (!controller.signal.aborted) {
        cachedAssistantSettings = { loaded: true, settings };
        setSaved(settings);
        if (reload > 0 || !dirtyRef.current) setForm(settings ? toForm(settings) : emptyForm);
        setLoaded(true); setConflict(false);
      }
    }).catch((error) => { if (!controller.signal.aborted) setError(message(error)); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [reload, setError]);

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
    try {
      const { settings } = await apiRequest<AssistantSettingsResponse>("/assistant-settings", { method: "PUT", body: JSON.stringify({ ...toInput(form), revision: saved?.revision ?? 0 }) });
      if (!settings) throw new Error("Não foi possível confirmar o salvamento.");
      cachedAssistantSettings = { loaded: true, settings };
      setSaved(settings); setForm(toForm(settings)); setConflict(false); setNotice("Configuração salva e em uso. O WhatsApp ainda não está ligado.");
      setStep(value => Math.min(lastStep, value + 1));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) { setConflict(true); setError("Outra pessoa salvou a configuração. Seu texto foi preservado. Copie o que deseja manter e reabra a versão atual."); }
      else setError(message(error));
    } finally { setBusy(false); }
  }

  // Preenche só o formulário; nada é salvo até a doutora clicar em Salvar.
  function suggest(keys: (keyof Form)[]) {
    if (keys.some(key => form[key].trim() && form[key] !== recommendedForm[key]) && !window.confirm(keys.length > 1 ? "Substituir os textos de todas as etapas pelo modelo recomendado? Nada é salvo até você clicar em Salvar." : "Substituir este texto pelo recomendado? Nada é salvo até você clicar em Salvar.")) return;
    setForm(previous => ({ ...previous, ...Object.fromEntries(keys.map(key => [key, recommendedForm[key]])) })); setNotice(""); setError("");
  }
  const suggestButton = (key: keyof Form, label: string) => form[key] !== recommendedForm[key] && <button type="button" aria-label={`Usar texto recomendado em ${label}`} className="min-h-11 justify-self-start text-sm font-bold text-navy-900 underline underline-offset-4 md:min-h-8" onClick={() => suggest([key])}>Usar texto recomendado</button>;
  function textField(key: Exclude<keyof Form, "displayName">, label: string, help: string, maxLength: number, rows = 4) {
    return <div className="grid gap-1"><label><span id={`${key}-label`}>{label}</span><textarea className="field" required rows={rows} maxLength={maxLength} value={form[key]} onChange={(event) => update(key, event.target.value)} aria-labelledby={`${key}-label`} aria-describedby={`${key}-help`} /><span className="field-help" id={`${key}-help`}>{help}</span></label>{suggestButton(key, label)}</div>;
  }

  const steps = [
    { title: "Apresentação e tom", short: "Quem ela é e como fala", hint: "Como a assistente se apresenta e conversa com o paciente.", complete: Boolean(form.displayName.trim() && form.introduction.trim() && form.tone.trim()) },
    { title: "Limites e regras", short: "O que pode e não pode", hint: "Valem em qualquer conversa. Escreva uma orientação por linha, como se explicasse a uma pessoa nova no atendimento.", complete: Boolean(form.boundaries.trim()) },
    { title: "Agendamento e doutora", short: "Quando chamar você", hint: "O que fazer quando o paciente quer marcar consulta ou precisa falar com você.", complete: Boolean(form.schedulingInstructions.trim() && form.triggers.trim() && form.handoffMessage.trim()) },
    { title: "Conferir", short: "O que a IA recebe", hint: "Este é o texto completo que a IA lê antes de cada resposta, montado com o que você preencheu.", complete: false },
  ];
  const hasExamples = Object.values(form).some(looksLikeExample);
  const tone = parseTone(form.tone);
  const toneOverhead = tone.style || tone.length ? `Estilo: ${tone.style}\nTamanho das mensagens: ${tone.length}\n\n`.length : 0;
  function changeTone(value: Partial<typeof tone>) {
    const next = { ...tone, ...value };
    const text = next.style || next.length ? `Estilo: ${next.style}\nTamanho das mensagens: ${next.length}\n\n${next.notes}` : next.notes;
    if (text.length > 2000) { setError("O tom de voz deve ter até 2000 caracteres, incluindo estilo e tamanho. Reduza as orientações antes de mudar o estilo."); return; }
    update("tone", text);
  }
  return <div data-testid="assistant">
    <AttendanceHeading kind="assistant" />
    <nav aria-label="Etapas da assistente" className="mb-6 flex gap-1 overflow-x-auto rounded-card bg-white p-1.5 md:grid md:grid-cols-4">{steps.map((item, index) => <button key={item.title} type="button" aria-current={step === index ? "step" : undefined} onClick={() => setStep(index)} className="flex min-h-14 shrink-0 items-center gap-3 rounded-[18px] p-3 text-left aria-[current=step]:bg-navy-900 aria-[current=step]:text-white"><span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${step === index ? "bg-gold-500 text-navy-900" : item.complete ? "bg-success-50 text-success-700" : "bg-stone-100 text-ink-soft"}`}>{step !== index && item.complete ? <Icon name="check" className="size-4" /> : index + 1}</span><span><strong className="block text-xs xl:text-sm">{item.title}</strong><span className={`hidden text-xs lg:block ${step === index ? "text-navy-100" : "text-ink-muted"}`}>{item.short}</span></span></button>)}</nav>
    {loaded && (hasExamples || !saved) && <div className="mb-5 flex flex-wrap items-center gap-3 rounded-card bg-gold-50 px-4 py-3 text-sm text-gold-700"><p className="min-w-[200px] flex-1">{hasExamples ? <><strong>Há textos de exemplo aqui.</strong> Eles podem chegar ao paciente. Troque pelo modelo recomendado e ajuste com as suas palavras.</> : <><strong>Comece pelo modelo recomendado</strong> e ajuste com as suas palavras.</>}</p><Button variant="secondary" disabled={busy} onClick={() => suggest(Object.keys(recommendedForm) as (keyof Form)[])}>Preencher com o modelo recomendado</Button></div>}
    {error && <div className="feedback feedback-error" role="alert"><p>{error}</p><Button variant="secondary" disabled={busy} onClick={reopen}>{conflict ? "Reabrir versão atual" : "Tentar carregar novamente"}</Button></div>}
    {notice && <p className="mb-4 text-sm text-success-700" role="status">{notice}</p>}
    {busy && !loaded && <p role="status" className="mb-5 text-sm text-ink-soft">Carregando configuração…</p>}
    <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_348px]">
      <div className="min-w-0 overflow-hidden rounded-card bg-white shadow-card">
        <form id="assistant-form" onSubmit={save} noValidate aria-busy={busy}>
          <fieldset disabled={busy || !loaded} className="min-w-0">
            {steps.map((item, index) => <section key={item.title} data-step={index} hidden={step !== index} className="min-w-0 p-5 md:p-7"><h2 className="text-2xl font-extrabold text-ink">{item.title}</h2><p className="mt-1 mb-6 text-sm text-ink-soft">{item.hint}</p><div className="grid min-w-0 gap-6 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-2 [&_label]:text-sm [&_label]:font-bold [&_textarea]:font-normal [&_input]:font-normal">
          {index === 0 && <>
          <label>Nome da assistente<input className="field" required maxLength={80} value={form.displayName} onChange={(event) => update("displayName", event.target.value)} placeholder="Como a assistente deve se identificar" /></label>
          {textField("introduction", "Apresentação", "Enviada só na primeira resposta da conversa. Até 2000 caracteres.", 2000)}
            <fieldset><legend className="mb-2 text-sm font-bold">Estilo</legend><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{styles.map(item => <label key={item.title} className={`cursor-pointer rounded-field border p-3 ${tone.style === item.title ? "border-navy-900 bg-navy-50 ring-1 ring-navy-900" : "border-line-strong bg-ivory-soft"}`}><input type="radio" name="tone-style" value={item.title} checked={tone.style === item.title} onChange={() => changeTone({ style: item.title })} className="mx-auto mb-2 block accent-navy-900" /><strong className="block text-sm">{item.title}</strong><span className="mt-1 block text-xs font-normal text-ink-soft">{item.hint}</span></label>)}</div></fieldset>
            <div><p className="mb-2 text-sm font-bold">Tamanho das mensagens</p><Segmented label="Tamanho das mensagens" value={tone.length} onValueChange={value => changeTone({ length: value })} options={[{ value: "Curtas", label: "Curtas" }, { value: "Médias", label: "Médias" }, { value: "Detalhadas", label: "Detalhadas" }]} /></div>
            <label className={fieldLabel}>Como ela deve falar<textarea aria-label="Tom de voz" className="field" rows={4} required maxLength={Math.max(0, 2000 - toneOverhead)} value={tone.notes} onChange={event => changeTone({ notes: event.target.value })} /><span className="text-xs font-normal text-ink-soft">{form.tone.length} de 2000 caracteres, incluindo estilo e tamanho.</span></label>
            <p className="text-sm text-ink-soft">Diga quando usar cada expressão. Por exemplo, “Ao informar o endereço, comece com ‘Claro!’”. A assistente segue as mesmas orientações no simulador e no WhatsApp. Depois de salvar, teste na próxima mensagem da conversa aberta.</p>
            {suggestButton("tone", "Tom de voz")}
          </>}
          {index === 1 && textField("boundaries", "O que ela não deve fazer", "Use uma orientação por linha. Para mudar como ela redireciona a conversa, escreva algo como “Se o assunto fugir da clínica, ofereça ajuda com consultas, sem fazer perguntas”. O sistema sempre proíbe diagnosticar, prescrever e inventar informações. Até 4000 caracteres.", 4000, 7)}
          {index === 2 && <>
          {textField("schedulingInstructions", "Quando o paciente quiser marcar consulta", "Defina o que perguntar quando o agendamento automático estiver desligado ou faltar um horário. Até 2000 caracteres.", 2000)}
          {textField("triggers", "Passar a conversa para você quando o paciente", "Exemplo de situação — Quer marcar consulta e já informou nome, motivo e melhor período. Uma situação por linha, até 20. A IA entende a situação mesmo com outras palavras. Uma palavra sozinha, como “urgência”, sempre passa a conversa.", 6020, 6)}
          {textField("handoffMessage", "O que ela diz ao passar a conversa", "O paciente recebe este texto, a assistente pausa essa conversa e avisa o WhatsApp configurado em Integrações. A retomada é automática após inatividade. Até 3000 caracteres.", 3000)}
          </>}
          {index === 3 && step === 3 && loaded && <PromptPreview input={toInput(form)} dirty={dirty} />}

            </div></section>)}
          </fieldset>
        </form>
        <div hidden={step !== 1} className="px-5 pb-5 md:px-7"><BehaviorRules compact /></div>
        <footer className="assistant-save-actions flex flex-wrap items-center gap-3 border-t border-line bg-white p-4 md:px-7"><Button variant="secondary" disabled={step === 0 || busy} onClick={() => setStep(value => value - 1)}>Voltar</Button><Button variant="ghost" disabled={busy || !dirty} onClick={() => { if (confirmDiscard(dirty)) { setForm(saved ? toForm(saved) : emptyForm); setNotice(""); } }}>Descartar</Button><p className="ml-auto text-xs text-ink-soft">{dirty ? "Alterações não salvas" : saved ? "Salvo no painel" : "Configuração inicial"}</p><Button type="submit" form="assistant-form" disabled={busy || !loaded || conflict} onClick={event => { if (!dirty && saved) { event.preventDefault(); setStep(value => Math.min(lastStep, value + 1)); } }}>{busy ? "Aguarde…" : step < lastStep ? "Salvar e continuar" : "Salvar"}</Button></footer>
      </div>
      <aside className="hidden min-w-0 md:block">
        <div className="wa-iphone-chassis is-compact" data-testid="whatsapp-iphone-assistant-preview">
          <div className="wa-antenna" style={{ top: 64, left: 0 }} aria-hidden="true" />
          <div className="wa-antenna" style={{ top: 64, right: 0 }} aria-hidden="true" />
          <div className="wa-antenna" style={{ bottom: 64, left: 0 }} aria-hidden="true" />
          <div className="wa-antenna" style={{ bottom: 64, right: 0 }} aria-hidden="true" />
          <div className="wa-hw-btn" style={{ left: -3, top: 108, height: 24 }} aria-hidden="true" />
          <div className="wa-hw-btn" style={{ left: -3, top: 148, height: 42 }} aria-hidden="true" />
          <div className="wa-hw-btn" style={{ left: -3, top: 202, height: 42 }} aria-hidden="true" />
          <div className="wa-hw-btn" style={{ right: -3, top: 168, height: 68 }} aria-hidden="true" />

          <div className="wa-iphone-bezel">
            <div className="wa-iphone-screen">
              <div className="wa-dynamic-island" aria-hidden="true">
                <div className="wa-island-camera" />
              </div>

              <div className="wa-top-chrome">
                <div className="wa-status-bar">
                  <span className="wa-status-clock">14:30</span>
                  <div className="wa-status-spacer" aria-hidden="true" />
                  <div className="wa-status-icons" aria-hidden="true">
                    <svg width="15" height="10" viewBox="0 0 16 11" fill="currentColor">
                      <rect x="0.5" y="7" width="2.6" height="4" rx="0.8" />
                      <rect x="4.5" y="5" width="2.6" height="6" rx="0.8" />
                      <rect x="8.5" y="2.8" width="2.6" height="8.2" rx="0.8" />
                      <rect x="12.5" y="0.5" width="2.6" height="10.5" rx="0.8" />
                    </svg>
                    <svg width="14" height="10" viewBox="0 0 16 12" fill="currentColor">
                      <path d="M8 9.2a1.35 1.35 0 1 0 0 2.7 1.35 1.35 0 0 0 0-2.7zm-3.1-2.1a4.5 4.5 0 0 1 6.2 0 .75.75 0 0 0 1.06-1.06 6 6 0 0 0-8.32 0 .75.75 0 0 0 1.06 1.06zm-2.6-2.6a8.2 8.2 0 0 1 11.4 0 .75.75 0 0 0 1.06-1.06 9.7 9.7 0 0 0-13.52 0A.75.75 0 0 0 2.3 4.5z" />
                    </svg>
                    <div className="wa-battery">
                      <div className="wa-battery-body"><div className="wa-battery-fill" /></div>
                      <div className="wa-battery-tip" />
                    </div>
                  </div>
                </div>

                <div className="wa-header">
                  <div className="wa-header-left">
                    <div className="wa-back" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M15 18l-6-6 6-6" />
                      </svg>
                    </div>
                    <div className="wa-avatar">
                      <Image src="/brand/simbolo-colorido.png" width={24} height={24} alt="" className="size-6 object-contain" />
                    </div>
                    <div className="wa-contact">
                      <div className="wa-contact-row">
                        <span className="wa-contact-name">{form.displayName || "Clínica Dra. Luciana"}</span>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="#008069" className="shrink-0" aria-hidden="true">
                          <path d="M12 2l2.4 2.1 3.2-.3.9 3.1 2.8 1.6-.9 3.1.9 3.1-2.8 1.6-.9 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.9-3.1-2.8-1.6.9-3.1-.9-3.1 2.8-1.6.9-3.1 3.2.3L12 2zm-1.2 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
                        </svg>
                      </div>
                      <p className="wa-contact-status">Prévia dos textos</p>
                    </div>
                  </div>
                  <div className="wa-header-actions" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="6" width="14" height="12" rx="2.5" />
                      <path d="M16 10.2l5-3v9.6l-5-3" />
                    </svg>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" />
                    </svg>
                  </div>
                </div>
              </div>

              <div className="wa-chat-body">
                <div className="wa-center-pill">
                  <span className="wa-date-pill">Apresentação</span>
                </div>

                <div className="wa-messages">
                  <div className="wa-msg-row assistant first">
                    <div className="wa-msg-bubble">
                      <svg className="wa-tail-left" width="9" height="13" viewBox="0 0 9 13" fill="#ffffff" aria-hidden="true">
                        <path d="M9 0H0l7.2 11.4c.6.9 1.8.5 1.8-.6V0z" />
                      </svg>
                      <span className="whitespace-pre-wrap break-words">{form.introduction || "A apresentação aparecerá aqui."}</span>
                      <span className="wa-msg-meta"><span>14:30</span></span>
                    </div>
                  </div>
                </div>

                <div className="wa-center-pill my-2">
                  <span className="wa-date-pill tracking-wide uppercase">Ao passar para a doutora</span>
                </div>

                <div className="wa-messages">
                  <div className="wa-msg-row assistant first">
                    <div className="wa-msg-bubble">
                      <svg className="wa-tail-left" width="9" height="13" viewBox="0 0 9 13" fill="#ffffff" aria-hidden="true">
                        <path d="M9 0H0l7.2 11.4c.6.9 1.8.5 1.8-.6V0z" />
                      </svg>
                      <span className="whitespace-pre-wrap break-words">{form.handoffMessage || "A mensagem de encaminhamento aparecerá aqui."}</span>
                      <span className="wa-msg-meta"><span>14:31</span></span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="wa-composer-bar" aria-hidden="true">
                <div className="wa-form">
                  <span className="wa-plus-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </span>
                  <div className="wa-input-wrap">
                    <span className="wa-input text-xs text-[#4f5d69]">Mensagem</span>
                  </div>
                  <div className="wa-idle-actions">
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                      <circle cx="12" cy="13" r="4" />
                    </svg>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="2" width="6" height="12" rx="3" />
                      <path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8" />
                    </svg>
                  </div>
                </div>
                <div className="wa-home-indicator" />
              </div>
            </div>
          </div>
        </div>
        <Button asChild variant="secondary" className="mt-3 w-full"><Link href="/simulador">Testar no simulador</Link></Button>
        <p className="mt-3 text-xs text-ink-soft">Prévia estática: mostra os textos digitados, não uma resposta gerada no tom escolhido. Para avaliar o tom, salve e inicie um teste com IA no simulador.</p>
      </aside>
    </div>
  </div>;
}
