"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { RotateCw, X } from "lucide-react";
import type { AiStatusResponse, Simulation, SimulationResponse } from "@dra/contracts";
import { HandoffNote } from "@/components/simulator/handoff-note";
import { Button } from "@/components/ui/button";
import { apiRequest, ApiError } from "@/lib/api";
import { displayTitle } from "./attendance-parts";

function formatShortTime(iso?: string) {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return "14:30";
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function ContentTestPanel({ title, question, answer, dirty, inUse, onClose }: { title: string; question?: string; answer: string; dirty: boolean; inUse: boolean; onClose: () => void }) {
  const [available, setAvailable] = useState(false);
  const [conversation, setConversation] = useState<Simulation | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const pending = useRef<{ text: string; id: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const composing = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<AiStatusResponse>("/ai/status", { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setAvailable(result.available); }).catch(() => {});
    return () => controller.abort();
  }, []);

  const messageCount = conversation?.messages.length ?? 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messageCount, busy]);

  async function start() {
    if (dirty || busy || !available) return;
    setBusy(true); setError("");
    try {
      const { simulation } = await apiRequest<SimulationResponse>("/simulations", { method: "POST", body: JSON.stringify({ mode: "openai", versionId: null }) });
      setConversation(simulation); setConflict(false); setText(""); pending.current = null;
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível iniciar o teste."); }
    finally { setBusy(false); }
  }

  async function send() {
    if (!conversation || busy || conflict || !text.trim()) return;
    setBusy(true); setError("");
    if (!pending.current || pending.current.text !== text) pending.current = { text, id: crypto.randomUUID() };
    try {
      const { simulation } = await apiRequest<SimulationResponse>(`/simulations/${conversation.id}/messages`, { method: "POST", body: JSON.stringify({ content: text, revision: conversation.revision, requestId: pending.current.id }) });
      setConversation(simulation); setText(""); pending.current = null;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(true);
      setError(e instanceof Error ? e.message : "Não foi possível testar a resposta.");
    } finally { setBusy(false); }
  }

  const hasText = text.trim().length > 0;
  const inputDisabled = !conversation || conflict || busy || messageCount >= 40;
  const clockLabel = formatShortTime(conversation?.updatedAt);
  const subtitle = busy && conversation ? "digitando..." : conversation ? "online · cópia do conteúdo salvo" : `prévia: ${displayTitle(title) || "novo conteúdo"}`;

  return <aside aria-label="Teste rápido" className="min-w-0 max-md:fixed max-md:inset-0 max-md:z-40 max-md:overflow-y-auto max-md:bg-ivory max-md:p-4">
    <header className="mb-3 flex items-center justify-between gap-2">
      <div>
        <h2 className="text-sm font-extrabold">Teste rápido</h2>
        <p className="text-xs text-ink-soft">{conversation ? "IA real · usa créditos · nada é enviado" : "Prévia dos textos do formulário"}</p>
      </div>
      <Button size="icon" variant="secondary" aria-label="Fechar teste" disabled={busy} onClick={onClose}><X /></Button>
    </header>

    <div className="wa-iphone-chassis is-compact" data-testid="whatsapp-iphone-quick-test">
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
              <span className="wa-status-clock">{clockLabel}</span>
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
                <div className="wa-avatar">
                  <Image src="/brand/simbolo-colorido.png" width={24} height={24} alt="" className="size-6 object-contain" />
                </div>
                <div className="wa-contact">
                  <div className="wa-contact-row">
                    <span className="wa-contact-name">Clínica Dra. Luciana</span>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="#008069" className="shrink-0" aria-hidden="true">
                      <path d="M12 2l2.4 2.1 3.2-.3.9 3.1 2.8 1.6-.9 3.1.9 3.1-2.8 1.6-.9 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.9-3.1-2.8-1.6.9-3.1-.9-3.1 2.8-1.6.9-3.1 3.2.3L12 2zm-1.2 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
                    </svg>
                  </div>
                  <p className={busy && conversation ? "wa-contact-status is-typing" : "wa-contact-status"}>{subtitle}</p>
                </div>
              </div>

              <Button
                size="icon"
                variant="ghost"
                aria-label="Recomeçar teste"
                className="shrink-0 text-[#005bb5] hover:bg-black/5 hover:text-[#005bb5]"
                disabled={busy}
                onClick={() => { setConversation(null); setError(""); setText(""); setConflict(false); pending.current = null; }}
              >
                <RotateCw className="size-4" />
              </Button>
            </div>
          </div>

          <div ref={scrollRef} role="log" aria-label="Mensagens do teste rápido" aria-live="polite" className="wa-chat-body">
            <div className="wa-center-pill">
              <span className="wa-date-pill">{conversation ? "Hoje · Somente teste" : "Prévia"}</span>
            </div>

            {conversation ? (
              conversation.messages.length ? (
                <div className="wa-messages">
                  {conversation.messages.map((item, index) => {
                    const prev = conversation.messages[index - 1];
                    const isFirst = !prev || prev.role !== item.role;
                    const isPatient = item.role === "user";
                    const msgTime = formatShortTime(conversation.updatedAt);

                    return (
                      <div key={index} className="wa-msg-block"><div className={`wa-msg-row ${isPatient ? "patient" : "assistant"}${isFirst ? " first" : ""}`}>
                        <div className="wa-msg-bubble">
                          {isFirst && (isPatient ? (
                            <svg className="wa-tail-right" width="9" height="13" viewBox="0 0 9 13" fill="#d9fdd3" aria-hidden="true">
                              <path d="M0 0h9L1.8 11.4C1.2 12.3 0 11.9 0 10.8V0z" />
                            </svg>
                          ) : (
                            <svg className="wa-tail-left" width="9" height="13" viewBox="0 0 9 13" fill="#ffffff" aria-hidden="true">
                              <path d="M9 0H0l7.2 11.4c.6.9 1.8.5 1.8-.6V0z" />
                            </svg>
                          ))}
                          <span className="whitespace-pre-wrap break-words">{item.content}</span>
                          <span className="wa-msg-meta">
                            <span>{msgTime}</span>
                            {isPatient && (
                              <svg width="15" height="10" viewBox="0 0 18 11" fill="none" aria-hidden="true">
                                <path d="M1.5 5.8L4.8 9L11.5 2" stroke="#0077b6" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
                                <path d="M6.2 5.8L9.5 9L16.2 2" stroke="#0077b6" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            )}
                          </span>
                        </div>
                      </div><HandoffNote message={item} /></div>
                    );
                  })}
                </div>
              ) : (
                <div className="wa-center-pill">
                  <p className="wa-notice-pill">
                    Escreva uma pergunta fictícia abaixo para começar. Este teste usa uma cópia de todo o conteúdo salvo no momento em que foi iniciado.
                  </p>
                </div>
              )
            ) : (
              <>
                <div className="wa-messages">
                  {question && (
                    <div className="wa-msg-row patient first">
                      <div className="wa-msg-bubble">
                        <svg className="wa-tail-right" width="9" height="13" viewBox="0 0 9 13" fill="#d9fdd3" aria-hidden="true">
                          <path d="M0 0h9L1.8 11.4C1.2 12.3 0 11.9 0 10.8V0z" />
                        </svg>
                        <span className="whitespace-pre-wrap break-words">{question}</span>
                        <span className="wa-msg-meta">
                          <span>{clockLabel}</span>
                          <svg width="15" height="10" viewBox="0 0 18 11" fill="none" aria-hidden="true">
                            <path d="M1.5 5.8L4.8 9L11.5 2" stroke="#0077b6" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
                            <path d="M6.2 5.8L9.5 9L16.2 2" stroke="#0077b6" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </div>
                    </div>
                  )}
                  <div className="wa-msg-row assistant first">
                    <div className="wa-msg-bubble">
                      <svg className="wa-tail-left" width="9" height="13" viewBox="0 0 9 13" fill="#ffffff" aria-hidden="true">
                        <path d="M9 0H0l7.2 11.4c.6.9 1.8.5 1.8-.6V0z" />
                      </svg>
                      <span className="whitespace-pre-wrap break-words">{answer || "O texto do formulário aparecerá aqui."}</span>
                      <span className="wa-msg-meta"><span>{clockLabel}</span></span>
                    </div>
                  </div>
                </div>
                <div className="wa-center-pill mt-2">
                  <p className="wa-notice-pill">
                    Prévia estática do formulário. Para conversar com a IA, salve e inicie o teste abaixo.
                  </p>
                </div>
              </>
            )}

            {busy && conversation && (
              <div className="wa-typing" aria-label="Assistente digitando">
                <div className="wa-typing-bubble">
                  <span className="wa-typing-dot" />
                  <span className="wa-typing-dot" />
                  <span className="wa-typing-dot" />
                </div>
              </div>
            )}
          </div>

          <div className="wa-composer-bar">
            {conversation ? (
              <form
                className="wa-form"
                aria-label="Enviar mensagem de teste"
                aria-busy={busy}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!inputDisabled && hasText && !composing.current) void send();
                }}
              >
                <span className="wa-plus-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>

                <div className="wa-input-wrap">
                  <input
                    type="text"
                    aria-label="Mensagem de teste"
                    className="wa-input"
                    value={text}
                    maxLength={2000}
                    disabled={inputDisabled}
                    onChange={(event) => setText(event.target.value)}
                    onCompositionStart={() => { composing.current = true; }}
                    onCompositionEnd={() => { composing.current = false; }}
                    placeholder="Mensagem"
                  />
                </div>

                {!hasText && (
                  <div className="wa-idle-actions" aria-hidden="true">
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                      <circle cx="12" cy="13" r="4" />
                    </svg>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="2" width="6" height="12" rx="3" />
                      <path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8" />
                    </svg>
                  </div>
                )}

                <button
                  type="submit"
                  aria-label={busy ? "Enviando mensagem" : "Enviar mensagem"}
                  disabled={inputDisabled || !hasText}
                  className={hasText ? "wa-send-btn is-visible" : "wa-send-btn"}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                  </svg>
                </button>
              </form>
            ) : (
              <div className="wa-form" aria-hidden="true">
                <span className="wa-plus-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
                <div className="wa-input-wrap">
                  <span className="wa-input text-xs text-[#4f5d69]">Inicie o teste com IA abaixo</span>
                </div>
              </div>
            )}

            <div className="wa-home-indicator" aria-hidden="true" />
          </div>
        </div>
      </div>
    </div>

    {error && <p role="alert" className="mt-3 text-sm text-danger-700">{error}{conflict && " Recomece o teste para atualizar a conversa."}</p>}
    {!dirty && !inUse && <p className="mt-3 text-xs text-gold-700">Este assunto está fora do atendimento, então o teste não vai usá-lo. Ligue “Usar no atendimento” e salve.</p>}
    {dirty && <p className="mt-3 text-xs text-gold-700">Salve o conteúdo antes de iniciar outro teste. A conversa aberta preserva a cópia anterior.</p>}
    {!conversation && <div className="mt-3 grid gap-2">
      <Button disabled={busy || dirty || !available} onClick={() => void start()}>Iniciar teste com IA</Button>
      <p className="text-xs text-ink-soft">O teste conversa com uma cópia de todo o conteúdo salvo, não só com este item. Alterações não salvas do formulário não entram na conversa.</p>
      {!available && <p className="text-xs text-ink-soft">IA indisponível no momento. A prévia estática continua disponível.</p>}
    </div>}
  </aside>;
}
