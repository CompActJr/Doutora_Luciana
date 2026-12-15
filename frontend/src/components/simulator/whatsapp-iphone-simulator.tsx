"use client";

import { useEffect, useRef, type RefObject } from "react";
import Image from "next/image";
import type { Simulation } from "@dra/contracts";
import { HandoffNote } from "@/components/simulator/handoff-note";
import { Button } from "@/components/ui/button";

type WhatsappIphoneSimulatorProps = {
  conversation: Simulation | null;
  aiAvailable: boolean;
  statusLoaded: boolean;
  busy: boolean;
  conflict: boolean;
  text: string;
  adjusting: number | null;
  onTextChange: (value: string) => void;
  onSend: () => void;
  onCreate: () => void;
  onOpenControls?: () => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  onSelectMessage: (index: number) => void;
};

function formatShortTime(iso?: string) {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return "14:30";
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function WhatsappIphoneSimulator({
  conversation,
  aiAvailable,
  statusLoaded,
  busy,
  conflict,
  text,
  adjusting,
  onTextChange,
  onSend,
  onCreate,
  onOpenControls,
  inputRef,
  onSelectMessage,
}: WhatsappIphoneSimulatorProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const composing = useRef(false);

  const messageCount = conversation?.messages.length ?? 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messageCount, busy]);

  const inputDisabled = !conversation || conflict || busy || messageCount >= 40;
  const hasText = text.trim().length > 0;
  const clockLabel = formatShortTime(conversation?.updatedAt);

  return (
    <div className="wa-iphone-stage">
      <div className="wa-iphone-chassis" data-testid="whatsapp-iphone-mockup">
        <div className="wa-antenna" style={{ top: 72, left: 0 }} aria-hidden="true" />
        <div className="wa-antenna" style={{ top: 72, right: 0 }} aria-hidden="true" />
        <div className="wa-antenna" style={{ bottom: 72, left: 0 }} aria-hidden="true" />
        <div className="wa-antenna" style={{ bottom: 72, right: 0 }} aria-hidden="true" />

        <div className="wa-hw-btn" style={{ left: -3, top: 120, height: 26 }} aria-hidden="true" />
        <div className="wa-hw-btn" style={{ left: -3, top: 164, height: 48 }} aria-hidden="true" />
        <div className="wa-hw-btn" style={{ left: -3, top: 224, height: 48 }} aria-hidden="true" />
        <div className="wa-hw-btn" style={{ right: -3, top: 186, height: 76 }} aria-hidden="true" />

        <div className="wa-iphone-bezel">
          <div className="wa-iphone-screen">
            <div className="wa-dynamic-island" aria-hidden="true">
              <div className="wa-island-camera" />
            </div>

            {/* Barra de status iOS + Cabeçalho WhatsApp */}
            <div className="wa-top-chrome">
              <div className="wa-status-bar">
                <span className="wa-status-clock" suppressHydrationWarning>{clockLabel}</span>
                <div className="wa-status-spacer" aria-hidden="true" />
                <div className="wa-status-icons" aria-hidden="true">
                  <svg width="16" height="11" viewBox="0 0 16 11" fill="currentColor">
                    <rect x="0.5" y="7" width="2.6" height="4" rx="0.8" />
                    <rect x="4.5" y="5" width="2.6" height="6" rx="0.8" />
                    <rect x="8.5" y="2.8" width="2.6" height="8.2" rx="0.8" />
                    <rect x="12.5" y="0.5" width="2.6" height="10.5" rx="0.8" />
                  </svg>
                  <svg width="15" height="11" viewBox="0 0 16 12" fill="currentColor">
                    <path d="M8 9.2a1.35 1.35 0 1 0 0 2.7 1.35 1.35 0 0 0 0-2.7zm-3.1-2.1a4.5 4.5 0 0 1 6.2 0 .75.75 0 0 0 1.06-1.06 6 6 0 0 0-8.32 0 .75.75 0 0 0 1.06 1.06zm-2.6-2.6a8.2 8.2 0 0 1 11.4 0 .75.75 0 0 0 1.06-1.06 9.7 9.7 0 0 0-13.52 0A.75.75 0 0 0 2.3 4.5z" />
                  </svg>
                  <div className="wa-battery">
                    <div className="wa-battery-body">
                      <div className="wa-battery-fill" />
                    </div>
                    <div className="wa-battery-tip" />
                  </div>
                </div>
              </div>

              <div className="wa-header">
                <div className="wa-header-left">
                  <div className="wa-back" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M15 18l-6-6 6-6" />
                    </svg>
                    <span className="wa-back-count">3</span>
                  </div>

                  <div className="wa-avatar">
                    <Image src="/brand/simbolo-colorido.png" width={26} height={26} alt="" className="size-[26px] object-contain" />
                  </div>

                  <div className="wa-contact">
                    <div className="wa-contact-row">
                      <span className="wa-contact-name">Clínica Dra. Luciana</span>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="#008069" className="shrink-0" aria-hidden="true">
                        <path d="M12 2l2.4 2.1 3.2-.3.9 3.1 2.8 1.6-.9 3.1.9 3.1-2.8 1.6-.9 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.9-3.1-2.8-1.6.9-3.1-.9-3.1 2.8-1.6.9-3.1 3.2.3L12 2zm-1.2 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z" />
                      </svg>
                    </div>
                    <p className={busy && conversation ? "wa-contact-status is-typing" : "wa-contact-status"}>
                      {busy && conversation ? "digitando..." : "online"}
                    </p>
                  </div>
                </div>

                <div className="wa-header-actions" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="6" width="14" height="12" rx="2.5" />
                    <path d="M16 10.2l5-3v9.6l-5-3" />
                  </svg>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Área da conversa */}
            <div ref={scrollRef} role="log" aria-label="Mensagens da simulação" aria-live="polite" className="wa-chat-body">
              <div className="wa-center-pill">
                <span className="wa-date-pill">
                  {conversation ? (conversation.versionId ? "Versão salva · Somente teste" : "Hoje · Somente teste") : "Hoje"}
                </span>
              </div>

              <div className="wa-center-pill">
                <p className="wa-notice-pill">
                  Simulação com IA da clínica. Use dados fictícios; nada é enviado ao WhatsApp.
                </p>
              </div>

              {conversation ? (
                conversation.messages.length ? (
                  <div className="wa-messages">
                    {conversation.messages.map((message, index) => {
                      const prev = conversation.messages[index - 1];
                      const isFirst = !prev || prev.role !== message.role;
                      const isPatient = message.role === "user";
                      const isSelected = adjusting === index;
                      const msgTime = formatShortTime(conversation.updatedAt);

                      return (
                        <div key={index} className="wa-msg-block">
                          <div className={`wa-msg-row ${isPatient ? "patient" : "assistant"}${isFirst ? " first" : ""}`}>
                            {isPatient ? (
                              <div className="wa-msg-bubble">
                                {isFirst && (
                                  <svg className="wa-tail-right" width="9" height="13" viewBox="0 0 9 13" fill="#d9fdd3" aria-hidden="true">
                                    <path d="M0 0h9L1.8 11.4C1.2 12.3 0 11.9 0 10.8V0z" />
                                  </svg>
                                )}
                                <span className="whitespace-pre-wrap break-words">{message.content}</span>
                                <span className="wa-msg-meta">
                                  <span>{msgTime}</span>
                                  <svg width="15" height="10" viewBox="0 0 18 11" fill="none" aria-hidden="true">
                                    <path d="M1.5 5.8L4.8 9L11.5 2" stroke="#0077b6" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
                                    <path d="M6.2 5.8L9.5 9L16.2 2" stroke="#0077b6" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
                                  </svg>
                                </span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                aria-label="Selecionar resposta para ajuste"
                                aria-pressed={isSelected}
                                onClick={() => onSelectMessage(index)}
                                className={`wa-msg-bubble wa-msg-bubble-btn${isSelected ? " is-selected" : ""}`}
                              >
                                {isFirst && (
                                  <svg className="wa-tail-left" width="9" height="13" viewBox="0 0 9 13" fill="#ffffff" aria-hidden="true">
                                    <path d="M9 0H0l7.2 11.4c.6.9 1.8.5 1.8-.6V0z" />
                                  </svg>
                                )}
                                <span className="whitespace-pre-wrap break-words">{message.content}</span>
                                <span className="wa-msg-meta">
                                  <span>{msgTime}</span>
                                </span>
                              </button>
                            )}
                          </div>

                          <HandoffNote message={message} />
                          {Boolean(message.sources?.length) && (
                            <details className="wa-sources">
                              <summary>Conteúdos fornecidos como contexto</summary>
                              {message.sources?.map((source) => (
                                <p key={source.id}>{source.title}</p>
                              ))}
                            </details>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="wa-empty-in-chat">
                    <p>Escreva uma pergunta fictícia abaixo para começar.</p>
                  </div>
                )
              ) : (
                <div className="wa-empty-card">
                  <p>
                    {statusLoaded && !aiAvailable
                      ? "Configure a conexão com a OpenAI em Integrações para testar o atendimento."
                      : "Inicie uma conversa de teste com a IA usando o conteúdo salvo no painel."}
                  </p>
                  <Button disabled={busy || !aiAvailable} onClick={onCreate}>
                    Iniciar conversa
                  </Button>
                  {onOpenControls && <Button variant="ghost" size="sm" onClick={onOpenControls}>
                    Opções e histórico
                  </Button>}
                </div>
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

            {/* Barra inferior de composição WhatsApp iOS */}
            <div className="wa-composer-bar">
              <form
                className="wa-form"
                aria-label="Enviar mensagem de teste"
                aria-busy={busy}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!inputDisabled && hasText && !composing.current) onSend();
                }}
              >
                <span className="wa-plus-icon" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>

                <div className="wa-input-wrap">
                  <input
                    ref={inputRef}
                    type="text"
                    aria-label="Mensagem de teste"
                    className="wa-input"
                    value={text}
                    maxLength={2000}
                    disabled={inputDisabled}
                    onChange={(event) => onTextChange(event.target.value)}
                    onCompositionStart={() => {
                      composing.current = true;
                    }}
                    onCompositionEnd={() => {
                      composing.current = false;
                    }}
                    placeholder={conversation ? "Mensagem" : "Inicie uma conversa para digitar"}
                  />
                </div>

                {!hasText && (
                  <div className="wa-idle-actions" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                      <circle cx="12" cy="13" r="4" />
                    </svg>
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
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

              {conversation && (
                <p className="wa-composer-meta">
                  {conversation.messages.length / 2}/20 perguntas · {text.length}/2000 caracteres
                </p>
              )}

              <div className="wa-home-indicator" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
