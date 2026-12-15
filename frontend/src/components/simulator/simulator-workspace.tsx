"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, MoreHorizontal, Plus, RotateCw, Trash2 } from "lucide-react";
import { InfoHint } from "@/components/app/info-hint";
import { useMobile } from "@/lib/use-mobile";
import { AppCard } from "@/components/app/app-card";
import { ChatBubble } from "@/components/app/chat-bubble";
import { ChatComposer } from "@/components/app/chat-composer";
import { HandoffNote } from "@/components/simulator/handoff-note";
import { Button } from "@/components/ui/button";
import type { Simulation, SimulationResponse, SimulationsResponse } from "@dra/contracts";
import { apiRequest, ApiError } from "@/lib/api";
import { useAiStatus } from "@/lib/openai-usage";
import { cn } from "@/lib/utils";
import { confirmDiscard, useUnsavedChanges } from "@/lib/unsaved-changes";
import { BehaviorAdjustment } from "./behavior-adjustment";
import { WhatsappIphoneSimulator } from "./whatsapp-iphone-simulator";

const BOT_ADJUST_HINT = "Clique em cima de qualquer mensagem do Bot para alterar o comportamento";
const fetchSimulations = () => apiRequest<SimulationsResponse>("/simulations");
let cachedSimulations: Simulation[] | null = null;

function TestList({ className, items, selectedId, busy, onOpen, onRemove }: { className?: string; items: Simulation[]; selectedId?: string; busy: boolean; onOpen: (id: string) => void; onRemove: (id: string) => void }) {
  return <ul className={cn("grid gap-2 overflow-auto", className)}>{items.map(item => <li key={item.id} className={cn("flex items-center justify-between gap-2 rounded-field bg-ivory p-2", selectedId === item.id && "ring-2 ring-navy-900 ring-inset")}><button type="button" className="min-h-11 min-w-0 flex-1 cursor-pointer px-1 text-left text-sm break-words" aria-current={selectedId === item.id ? "true" : undefined} disabled={busy} onClick={() => onOpen(item.id)}>{item.messages.find(message => message.role === "user")?.content.slice(0, 60) || "Conversa sem mensagens"}<span className="block text-xs text-ink-soft">{new Date(item.createdAt).toLocaleDateString("pt-BR")}</span></button><Button variant="ghost" size="icon" className="text-ink-soft hover:bg-white hover:text-danger-700" aria-label="Excluir teste" title="Excluir teste" disabled={busy} onClick={() => onRemove(item.id)}><Trash2 /></Button></li>)}</ul>;
}

export function SimulatorWorkspace({ embedded = false, adjustmentSlot = null }: { embedded?: boolean; adjustmentSlot?: HTMLElement | null }) {
  const mobile = useMobile();
  const mobilePage = mobile && !embedded;
  const desktopPage = !mobile && !embedded;
  const [adjusting, setAdjusting] = useState<number | null>(null);
  const [docked, setDocked] = useState(false);
  const [pageSlot, setPageSlot] = useState<HTMLDivElement | null>(null);
  const [adjustmentDirty, setAdjustmentDirty] = useState(false);
  const aiStatus = useAiStatus();
  const status = aiStatus.status ?? null;
  const [list, setList] = useState<Simulation[]>(() => cachedSimulations ?? []);
  const [conversation, setConversation] = useState<Simulation | null>(null);
  const [text, setText] = useState("");
  const [simulationsLoading, setSimulationsLoading] = useState(() => cachedSimulations === null);
  const [acting, setActing] = useState(false);
  const busy = acting || simulationsLoading || aiStatus.loading;
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const pending = useRef<{ text: string; id: string } | null>(null);
  const messageField = useRef<HTMLInputElement>(null);
  const aiAvailable = Boolean(status?.available);
  useUnsavedChanges(Boolean(text.trim()) || acting && Boolean(conversation), () => setText(""));
  const applySimulations = useCallback((simulations: SimulationsResponse) => {
    cachedSimulations = simulations.items;
    setList(simulations.items);
  }, []);
  const load = useCallback(async () => applySimulations(await fetchSimulations()), [applySimulations]);
  useEffect(() => {
    let alive = true;
    fetchSimulations().then(data => { if (alive) applySimulations(data); }).catch((e: Error) => { if (alive) setError(e.message); }).finally(() => { if (alive) setSimulationsLoading(false); });
    return () => { alive = false; };
  }, [applySimulations]);

  async function create() {
    if (!aiAvailable || !confirmDiscard(Boolean(text.trim()) || adjustmentDirty)) return;
    setActing(true); setError("");
    try {
      const result = await apiRequest<SimulationResponse>("/simulations", { method: "POST", body: JSON.stringify({ mode: "openai", versionId: null }) });
      setConversation(result.simulation); setAdjusting(null); setShowControls(false); setText(""); setConflict(false); pending.current = null;
      await load(); messageField.current?.focus();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível criar a conversa."); }
    finally { setActing(false); }
  }

  async function open(id: string) {
    if (!confirmDiscard(Boolean(text.trim()) || adjustmentDirty)) return;
    setActing(true); setError("");
    try {
      setConversation((await apiRequest<SimulationResponse>(`/simulations/${id}`)).simulation);
      setAdjusting(null); setShowControls(false); setText(""); setConflict(false); pending.current = null;
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível abrir."); }
    finally { setActing(false); }
  }

  async function send() {
    if (!conversation || !text.trim() || busy || conflict) return;
    setActing(true); setError("");
    if (!pending.current || pending.current.text !== text) pending.current = { text, id: crypto.randomUUID() };
    try {
      const result = await apiRequest<SimulationResponse>(`/simulations/${conversation.id}/messages`, { method: "POST", body: JSON.stringify({ content: text, revision: conversation.revision, requestId: pending.current.id }) });
      setConversation(result.simulation); setText(""); pending.current = null; await load();
    } catch (e) { if (e instanceof ApiError && e.status === 409) setConflict(true); setError(e instanceof Error ? e.message : "Não foi possível responder."); }
    finally { setActing(false); window.setTimeout(() => messageField.current?.focus(), 0); }
  }

  async function remove(id: string) {
    if (!confirmDiscard(Boolean(text.trim()) || adjustmentDirty) || !window.confirm("Excluir esta conversa de teste?")) return;
    setActing(true); setError("");
    try {
      await apiRequest(`/simulations/${id}`, { method: "DELETE", body: "{}" });
      if (conversation?.id === id) { setConversation(null); setAdjusting(null); setShowControls(true); setText(""); }
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível excluir."); }
    finally { setActing(false); }
  }

  function selectMessage(index: number) {
    if (busy) return;
    if (!confirmDiscard(adjustmentDirty)) return;
    // Decidido ao abrir: redimensionar a janela não remonta o painel nem perde o texto.
    if (adjusting === null) setDocked(window.matchMedia("(min-width: 80rem)").matches);
    setAdjusting(index);
  }

  const dockedSlot = docked ? adjustmentSlot ?? pageSlot : null;
  const embeddedAdjustment = adjusting !== null && conversation && <BehaviorAdjustment compact stacked docked={Boolean(dockedSlot)} key={`${conversation.id}:${adjusting}`} conversation={conversation} messageIndex={adjusting} dirty={adjustmentDirty} available={aiAvailable} onClose={() => setAdjusting(null)} onApplied={() => {}} onDirtyChange={setAdjustmentDirty} />;

  const card = <AppCard className={mobilePage ? "-mx-[18px] -mt-4 flex h-[calc(100dvh-104px)] flex-col gap-0 overflow-hidden rounded-none bg-chat p-0 shadow-none [&>header]:shrink-0 [&>section]:max-h-[40dvh] [&>section]:shrink-0 [&>section]:overflow-y-auto" : "block overflow-hidden p-0"} aria-busy={busy}>
    {mobile && !embedded ? <header className="bg-navy-900 px-3 pt-3 pb-3 text-white">
      <div className="mb-2 flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" className="shrink-0 text-white hover:bg-white/10 hover:text-white focus-visible:outline-white!"><Link href="/dashboard" aria-label="Voltar ao início"><ArrowLeft /></Link></Button>
        <Image src="/brand/simbolo-colorido.png" width={38} height={38} alt="" className="size-[38px] shrink-0 rounded-full bg-white p-2 object-contain" />
        <div className="min-w-0 flex-1"><h1 className="text-sm font-extrabold text-white">Clínica Dra. Luciana</h1><p className="text-[10px] text-white/80">{status && !aiAvailable ? "Simulação · IA não configurada" : "Simulação · usa créditos da IA"}</p></div>
        <Button variant="ghost" size="icon" className="shrink-0 text-white hover:bg-white/10 hover:text-white focus-visible:outline-white!" aria-label="Nova conversa" disabled={busy || !aiAvailable} onClick={() => void create()}><RotateCw /></Button>
      </div>
      <Button variant="ghost" className="w-full text-xs text-white hover:bg-white/10 hover:text-white focus-visible:outline-white!" aria-label="Opções e histórico do simulador" aria-expanded={showControls} aria-controls="embedded-simulator-options" onClick={() => setShowControls(value => !value)}><MoreHorizontal />Opções e histórico</Button>
    </header> : <header className="flex items-center justify-between gap-3 p-5">
      <div className="flex min-w-0 items-center gap-2"><Image src="/brand/simbolo-colorido.png" width={32} height={38} alt="" className="h-9 w-8 shrink-0 object-contain" /><h2 className="text-base font-bold">{desktopPage ? "Conversa de teste" : "Simulador"}</h2><InfoHint label="Sobre o simulador">{status && !aiAvailable ? "Configure a IA nas integrações para iniciar." : "Converse como um paciente. Usa créditos da IA."}</InfoHint></div>
      <div className="flex shrink-0 items-center gap-2"><Button variant="secondary" size="icon" aria-label="Nova conversa" disabled={busy || !aiAvailable} onClick={() => void create()}><Plus /></Button>{!desktopPage && <Button variant="ghost" size="icon" aria-label="Opções e histórico do simulador" aria-expanded={showControls} aria-controls="embedded-simulator-options" onClick={() => setShowControls(value => !value)}><MoreHorizontal /></Button>}</div>
    </header>}
    <p className="border-t border-line bg-gold-50 px-5 py-2.5 text-xs font-semibold text-gold-700">{BOT_ADJUST_HINT}</p>
    {showControls && !desktopPage && <section id="embedded-simulator-options" aria-label="Opções do simulador" className="grid gap-4 border-t border-line bg-white p-5">
      <p className="text-xs text-ink-soft">As conversas usam o conteúdo salvo atual e a IA configurada. Use dados fictícios; nada é enviado ao WhatsApp.</p>
      <Button disabled={busy || !aiAvailable} onClick={() => void create()}>Iniciar conversa</Button>
      <details><summary className="cursor-pointer text-sm font-bold">Seus testes ({list.length})</summary><TestList className="mt-3 max-h-48" items={list} selectedId={conversation?.id} busy={busy} onOpen={id => void open(id)} onRemove={id => void remove(id)} />{!list.length && <p className="mt-2 text-xs text-ink-soft">Nenhuma conversa de teste.</p>}</details>
    </section>}
    {(error || aiStatus.error) && <div role="alert" className="border-t border-line bg-white px-5 py-3 text-sm text-danger-700"><p>{error || aiStatus.error}</p><Button variant="ghost" disabled={busy} onClick={() => { setActing(true); Promise.all([aiStatus.refresh(), load()]).then(() => setError("")).catch((e: Error) => setError(e.message)).finally(() => setActing(false)); }}>Atualizar dados</Button>{conflict && conversation && <Button variant="secondary" disabled={busy} onClick={() => void open(conversation.id)}>Reabrir conversa atual</Button>}</div>}
    {mobile && !embedded ? <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-chat">
        <div role="log" aria-label="Mensagens da simulação" aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-auto p-4">
          {conversation ? <><p className="text-center text-[10px] text-ink-soft">{conversation.versionId ? "Versão salva" : "Cópia do conteúdo ao iniciar"} · Somente teste</p>{conversation.messages.length ? conversation.messages.map((message, index) => <div key={index}><ChatBubble role={message.role === "user" ? "patient" : "assistant"} selected={adjusting === index} onSelect={message.role === "assistant" && !busy ? () => selectMessage(index) : undefined}>{message.content}</ChatBubble><HandoffNote message={message} />{Boolean(message.sources?.length) && <details className="mt-1 text-[10px] text-ink-soft"><summary>Conteúdos fornecidos como contexto</summary>{message.sources?.map(source => <p key={source.id}>{source.title}</p>)}</details>}</div>) : <p className="py-12 text-center text-sm text-ink-soft">Escreva uma pergunta fictícia para começar.</p>}</> : <div className="flex min-h-[360px] flex-col items-center justify-center gap-4 text-center"><p className="max-w-sm text-sm text-ink-soft">{status && !aiAvailable ? "Configure a conexão com a OpenAI em Integrações para iniciar." : "Inicie uma conversa de teste com a IA usando o conteúdo salvo no painel."}</p><Button disabled={busy || !aiAvailable} onClick={() => void create()}>Iniciar conversa</Button><Button variant="ghost" onClick={() => setShowControls(true)}>Opções e histórico</Button></div>}
        </div>
        <ChatComposer value={text} onValueChange={setText} onSend={() => void send()} busy={busy} disabled={!conversation || conflict || conversation.messages.length >= 40} />
        {conversation && <p className="bg-ivory px-4 pb-2 text-[10px] text-ink-soft">{conversation.messages.length / 2}/20 perguntas · {text.length}/2000 caracteres</p>}
      </div>
      {adjusting !== null && conversation && <BehaviorAdjustment compact key={`${conversation.id}:${adjusting}`} conversation={conversation} messageIndex={adjusting} dirty={adjustmentDirty} available={aiAvailable} onClose={() => setAdjusting(null)} onApplied={() => {}} onDirtyChange={setAdjustmentDirty} />}
    </div> : <div className="min-w-0">
      <div className="min-w-0">
        <WhatsappIphoneSimulator
          conversation={conversation}
          aiAvailable={aiAvailable}
          statusLoaded={Boolean(status)}
          busy={busy}
          conflict={conflict}
          text={text}
          adjusting={adjusting}
          onTextChange={setText}
          onSend={() => void send()}
          onCreate={() => void create()}
          onOpenControls={desktopPage ? undefined : () => setShowControls(true)}
          inputRef={messageField}
          onSelectMessage={selectMessage}
        />
      </div>
      {embeddedAdjustment && dockedSlot ? createPortal(embeddedAdjustment, dockedSlot) : embeddedAdjustment}
    </div>}
  </AppCard>;

  if (!desktopPage) return card;

  return <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_380px] xl:grid-rows-[auto_1fr] xl:gap-x-6" data-testid="simulator-page">
    <header><h1 className="text-[28px] font-bold tracking-tight text-navy-900 md:text-4xl">Simulador</h1><p className="mt-2 text-sm text-ink-soft">Teste a assistente como se fosse um paciente. Use dados fictícios; nada é enviado ao WhatsApp.</p></header>
    <section className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1" aria-label="Simulador de atendimento">{card}</section>
    {/* Mesmo padrão do Início: ao ajustar, o painel ocupa a outra metade desta linha. */}
    <div className="min-w-0 xl:col-start-1 xl:flex xl:items-start xl:gap-5">
      <section className="min-w-0 xl:flex-1" aria-label="Seus testes"><AppCard className="block p-4 md:p-5">
        <h2 className="text-lg font-bold">Seus testes</h2>
        <p className="mt-1 mb-4 text-xs text-ink-soft">Somente você vê estas conversas. Até 50 testes; exclua os que não precisar.</p>
        {list.length ? <TestList className="max-h-[520px]" items={list} selectedId={conversation?.id} busy={busy} onOpen={id => void open(id)} onRemove={id => void remove(id)} /> : <p className="py-4 text-sm text-ink-soft">{busy ? "Consultando testes…" : "Nenhuma conversa de teste."}</p>}
        <Link href="/configuracoes/integracoes" className="mt-4 inline-flex min-h-11 items-center text-xs font-bold text-gold-700 md:min-h-0">Ver conexão da IA</Link>
      </AppCard></section>
      <div ref={setPageSlot} className="mt-5 min-w-0 empty:hidden xl:mt-0 xl:flex-1" data-testid="adjustment-slot" />
    </div>
  </div>;
}
