"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCw, X } from "lucide-react";
import type { AiStatusResponse, Simulation, SimulationResponse } from "@dra/contracts";
import { PhoneFrame } from "@/components/app/phone-frame";
import { ChatBubble } from "@/components/app/chat-bubble";
import { ChatComposer } from "@/components/app/chat-composer";
import { Button } from "@/components/ui/button";
import { apiRequest, ApiError } from "@/lib/api";
import { displayTitle } from "./attendance-parts";

export function ContentTestPanel({ title, question, answer, dirty, onClose }: { title: string; question?: string; answer: string; dirty: boolean; onClose: () => void }) {
  const [available, setAvailable] = useState(false);
  const [conversation, setConversation] = useState<Simulation | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const pending = useRef<{ text: string; id: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<AiStatusResponse>("/ai/status", { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setAvailable(result.available); }).catch(() => {});
    return () => controller.abort();
  }, []);
  async function start(mode: "demo" | "openai") {
    if (dirty || busy) return;
    setBusy(true); setError("");
    try {
      const { simulation } = await apiRequest<SimulationResponse>("/simulations", { method: "POST", body: JSON.stringify({ mode, versionId: null }) });
      setConversation(simulation); setConflict(false); setText(""); pending.current = null;
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível iniciar o teste."); }
    finally { setBusy(false); }
  }
  async function send() {
    if (!conversation || busy || conflict || !text.trim()) return;
    setBusy(true); setError("");
    if (!pending.current || pending.current.text !== text) pending.current = { text, id: crypto.randomUUID() };
    try {
      const { simulation } = await apiRequest<SimulationResponse>(`/simulations/${conversation.id}/messages`, { method: "POST", body: JSON.stringify({ content: text, revision: conversation.revision, requestId: pending.current.id }) });
      setConversation(simulation); setText(""); pending.current = null;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setConflict(true);
      setError(error instanceof Error ? error.message : "Não foi possível testar a resposta.");
    } finally { setBusy(false); }
  }
  return <aside aria-label="Teste rápido" className="min-w-0 max-md:fixed max-md:inset-0 max-md:z-40 max-md:overflow-y-auto max-md:bg-ivory max-md:p-4">
    <header className="mb-3 flex items-center justify-between gap-2"><div><h2 className="text-sm font-extrabold">Teste rápido</h2><p className="text-xs text-ink-muted">{conversation ? conversation.mode === "openai" ? "IA real · usa créditos · nada é enviado" : "Demonstrativa · sem IA · nada é enviado" : "Prévia dos textos · sem IA"}</p></div><Button size="icon" variant="secondary" aria-label="Fechar teste" disabled={busy} onClick={onClose}><X /></Button></header>
    <PhoneFrame className="border-[10px] [&_header]:bg-white [&_header]:text-ink [&_header_p]:text-ink-muted" title="Clínica Dra. Luciana" subtitle={`testando: ${displayTitle(title) || "novo conteúdo"}`} action={<Button size="icon" variant="ghost" aria-label="Recomeçar teste" disabled={busy} onClick={() => { setConversation(null); setError(""); setText(""); setConflict(false); pending.current = null; }}><RotateCw /></Button>}>
      <div role="log" aria-label="Mensagens do teste rápido" aria-live="polite" className="flex min-h-[350px] flex-1 flex-col gap-1 overflow-y-auto p-3 md:max-h-[440px] md:min-h-[440px]">
        {conversation ? conversation.messages.length ? conversation.messages.map((item, index) => <ChatBubble key={index} role={item.role === "user" ? "patient" : "assistant"}>{item.content}</ChatBubble>) : <p className="text-sm text-ink-soft">Escreva uma pergunta fictícia para começar. Este teste usa uma cópia de todos os rascunhos salvos ao iniciar.</p> : <>{question && <ChatBubble role="patient">{question}</ChatBubble>}<ChatBubble role="assistant">{answer || "O texto do formulário aparecerá aqui."}</ChatBubble><p className="mt-3 text-xs text-ink-soft">Prévia estática do formulário. Para conversar, salve e inicie um teste abaixo.</p></>}
      </div>
      {conversation && <ChatComposer value={text} onValueChange={setText} onSend={() => void send()} busy={busy} disabled={conflict || conversation.messages.length >= 40} />}
    </PhoneFrame>
    {error && <p role="alert" className="mt-3 text-sm text-danger-700">{error}{conflict && " Recomece o teste para atualizar a conversa."}</p>}
    {dirty && <p className="mt-3 text-xs text-gold-700">Salve o conteúdo antes de iniciar outro teste. A conversa aberta preserva a cópia anterior.</p>}
    {!conversation && <div className="mt-3 grid gap-2"><Button variant="secondary" disabled={busy || dirty} onClick={() => void start("demo")}>Testar sem IA</Button><Button disabled={busy || dirty || !available} onClick={() => void start("openai")}>Iniciar teste com IA</Button>{!available && <p className="text-xs text-ink-muted">IA indisponível. A prévia e o teste demonstrativo continuam disponíveis.</p>}</div>}
  </aside>;
}
