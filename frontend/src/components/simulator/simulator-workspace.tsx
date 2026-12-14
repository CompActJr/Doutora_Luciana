"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, MoreHorizontal, Plus, RotateCw } from "lucide-react";
import { useMobile } from "@/lib/use-mobile";
import { AppCard } from "@/components/app/app-card";
import { Segmented } from "@/components/app/segmented";
import { ChatBubble } from "@/components/app/chat-bubble";
import { ChatComposer } from "@/components/app/chat-composer";
import { Button } from "@/components/ui/button";
import type { AiStatusResponse, ContentVersionsResponse, Simulation, SimulationResponse, SimulationsResponse } from "@dra/contracts";
import { apiRequest, ApiError } from "@/lib/api";
import { confirmDiscard, useUnsavedChanges } from "@/lib/unsaved-changes";
import { Icon } from "@/components/ui/icon";

import { BehaviorAdjustment } from "./behavior-adjustment";

const fetchSimulatorData = () => Promise.all([apiRequest<AiStatusResponse>("/ai/status"), apiRequest<ContentVersionsResponse>("/content/versions"), apiRequest<SimulationsResponse>("/simulations")]);

export function SimulatorWorkspace({ embedded = false }: { embedded?: boolean }) {
  const mobile = useMobile();
  const mobilePage = mobile && !embedded;
  const [adjusting, setAdjusting] = useState<number | null>(null);
  const [chatMode, setChatMode] = useState<"chat" | "adjust">("chat");
  const [adjustmentDirty, setAdjustmentDirty] = useState(false);
  const [status, setStatus] = useState<AiStatusResponse | null>(null);
  const [versions, setVersions] = useState<ContentVersionsResponse | null>(null);
  const [list, setList] = useState<Simulation[]>([]);
  const [conversation, setConversation] = useState<Simulation | null>(null);
  const [mode, setMode] = useState<"demo" | "openai">("demo");
  const [version, setVersion] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const pending = useRef<{ text: string; id: string } | null>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);
  useUnsavedChanges(Boolean(text.trim()) || busy && Boolean(conversation), () => setText(""));
  const applyData = useCallback(([status, versions, simulations]: Awaited<ReturnType<typeof fetchSimulatorData>>) => {
    setStatus(status); setVersions(versions); setList(simulations.items);
  }, []);
  const load = useCallback(async () => applyData(await fetchSimulatorData()), [applyData]);
  useEffect(() => { let alive = true; fetchSimulatorData().then(data => { if (alive) applyData(data); }).catch((e: Error) => { if (alive) setError(e.message); }).finally(() => { if (alive) setBusy(false); }); return () => { alive = false; }; }, [applyData]);
  async function create() {
    if (!confirmDiscard(Boolean(text.trim()) || adjustmentDirty)) return;
    setBusy(true); setError("");
    try { const result = await apiRequest<SimulationResponse>("/simulations", { method: "POST", body: JSON.stringify({ mode, versionId: version || null }) }); setConversation(result.simulation); setAdjusting(null); setShowControls(false); setText(""); setConflict(false); pending.current = null; await load(); messageField.current?.focus(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível criar a conversa."); }
    finally { setBusy(false); }
  }
  async function open(id: string) {
    if (!confirmDiscard(Boolean(text.trim()) || adjustmentDirty)) return;
    setBusy(true); setError("");
    try { setConversation((await apiRequest<SimulationResponse>(`/simulations/${id}`)).simulation); setAdjusting(null); setShowControls(false); setText(""); setConflict(false); pending.current = null; }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível abrir."); }
    finally { setBusy(false); }
  }
  async function send(event?: FormEvent) {
    event?.preventDefault(); if (!conversation || !text.trim() || busy || conflict) return;
    setBusy(true); setError("");
    if (!pending.current || pending.current.text !== text) pending.current = { text, id: crypto.randomUUID() };
    try {
      const result = await apiRequest<SimulationResponse>(`/simulations/${conversation.id}/messages`, { method: "POST", body: JSON.stringify({ content: text, revision: conversation.revision, requestId: pending.current.id }) });
      setConversation(result.simulation); setText(""); pending.current = null; await load();
    } catch (e) { if (e instanceof ApiError && e.status === 409) setConflict(true); setError(e instanceof Error ? e.message : "Não foi possível responder."); }
    finally { setBusy(false); window.setTimeout(() => messageField.current?.focus(), 0); }
  }
  async function remove(id: string) {
    if (!confirmDiscard(Boolean(text.trim()) || adjustmentDirty) || !window.confirm("Excluir esta conversa de teste?")) return;
    setBusy(true); setError("");
    try { await apiRequest(`/simulations/${id}`, { method: "DELETE", body: "{}" }); if (conversation?.id === id) { setConversation(null); setShowControls(true); setText(""); } await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível excluir."); }
    finally { setBusy(false); }
  }
  async function moreVersions() {
    if (!versions) return;
    setBusy(true); setError("");
    try { const next = await apiRequest<ContentVersionsResponse>(`/content/versions?page=${versions.page + 1}`); setVersions({ ...next, items: [...versions.items, ...next.items] }); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar versões."); }
    finally { setBusy(false); }
  }
  if (embedded || mobile) return <AppCard className={mobilePage ? "-mx-[18px] -mt-4 flex h-[calc(100dvh-104px)] flex-col gap-0 overflow-hidden rounded-none bg-chat p-0 shadow-none [&>header]:shrink-0 [&>section]:max-h-[40dvh] [&>section]:shrink-0 [&>section]:overflow-y-auto" : "block overflow-hidden p-0"} aria-busy={busy}>
    {mobile && !embedded ? <header className="bg-navy-900 px-3 pt-3 pb-3 text-white">
      <div className="mb-3 flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" className="shrink-0 text-white hover:bg-white/10 hover:text-white focus-visible:outline-white!"><Link href="/dashboard" aria-label="Voltar ao início"><ArrowLeft /></Link></Button>
        <Image src="/brand/simbolo-colorido.png" width={38} height={38} alt="" className="size-[38px] shrink-0 rounded-full bg-white p-2 object-contain" />
        <div className="min-w-0 flex-1"><h1 className="text-sm font-extrabold text-white">Clínica Dra. Luciana</h1><p className="text-[10px] text-white/80">{(conversation?.mode ?? mode) === "openai" ? "Simulação · usa créditos da IA" : "Simulação · demonstrativa, sem IA"}</p></div>
        <Button variant="ghost" size="icon" className="shrink-0 text-white hover:bg-white/10 hover:text-white focus-visible:outline-white!" aria-label="Nova conversa" disabled={busy || !status} onClick={() => void create()}><RotateCw /></Button>
      </div>
      <Segmented dark className="w-full" label="Modo do simulador" value={chatMode} onValueChange={value => { if (confirmDiscard(adjustmentDirty)) { setChatMode(value); setAdjusting(null); } }} options={[{ value: "chat", label: "Conversar" }, { value: "adjust", label: "Ajustar respostas" }]} />
      <Button variant="ghost" className="mt-1 w-full text-xs text-white hover:bg-white/10 hover:text-white focus-visible:outline-white!" aria-label="Opções e histórico do simulador" aria-expanded={showControls} aria-controls="embedded-simulator-options" onClick={() => setShowControls(value => !value)}><MoreHorizontal />Opções e histórico</Button>
    </header> : <header className="flex flex-wrap items-center justify-between gap-3 p-5">
      <div className="flex items-center gap-3"><Image src="/brand/simbolo-colorido.png" width={32} height={38} alt="" className="h-9 w-8 object-contain" /><div><h2 className="text-base font-bold">Simulador de conversa</h2><p className="mt-1 text-xs text-ink-soft">{(conversation?.mode ?? mode) === "openai" ? "Converse como um paciente. Usa créditos da IA." : "Demonstração sem IA. Não consome créditos."}</p></div></div>
      <div className="flex items-center gap-2"><Segmented label="Modo do simulador" value={chatMode} onValueChange={value => { if (confirmDiscard(adjustmentDirty)) { setChatMode(value); setAdjusting(null); } }} options={[{ value: "chat", label: "Conversar" }, { value: "adjust", label: "Ajustar respostas" }]} /><Button variant="secondary" size="icon" aria-label="Nova conversa" disabled={busy || !status} onClick={() => void create()}><Plus /></Button><Button variant="ghost" size="icon" aria-label="Opções e histórico do simulador" aria-expanded={showControls} aria-controls="embedded-simulator-options" onClick={() => setShowControls(value => !value)}><MoreHorizontal /></Button></div>
    </header>}
    {showControls && <section id="embedded-simulator-options" aria-label="Opções do simulador" className="grid gap-4 border-t border-line p-5">
      <label className="grid gap-2 text-sm font-bold">Tipo de simulação<select className="field" value={mode} disabled={busy} onChange={e => setMode(e.target.value as "demo" | "openai")}><option value="demo">Demonstrativa · sem IA</option><option value="openai" disabled={!status?.available}>IA real · OpenAI</option></select></label>
      <label className="grid gap-2 text-sm font-bold">Conteúdo para testar<select className="field" value={version} disabled={busy} onChange={e => setVersion(e.target.value)}><option value="">Rascunhos atuais</option>{versions?.items.map(item => <option key={item.id} value={item.id}>Versão {item.number}</option>)}</select></label>
      {versions && versions.items.length < versions.total && <Button variant="ghost" disabled={busy} onClick={() => void moreVersions()}>Carregar versões anteriores</Button>}
      <p className="text-xs text-ink-soft">A escolha vale ao iniciar outra conversa. A demonstração busca textos cadastrados e não interpreta regras. Use dados fictícios; nada é enviado ao WhatsApp.</p>
      <Button disabled={busy || !status} onClick={() => void create()}>Iniciar conversa</Button>
      <details><summary className="cursor-pointer text-sm font-bold">Seus testes ({list.length})</summary><ul className="mt-3 grid max-h-48 gap-2 overflow-auto">{list.map(item => <li key={item.id} className="flex items-center justify-between gap-2 rounded-field bg-ivory p-2"><button className="min-h-11 min-w-0 text-left text-sm break-words" disabled={busy} onClick={() => void open(item.id)}>{item.messages.find(message => message.role === "user")?.content.slice(0, 60) || "Conversa sem mensagens"}<span className="block text-xs text-ink-soft">{item.mode === "demo" ? "Sem IA" : "IA real"}</span></button><Button variant="ghost" size="sm" disabled={busy} onClick={() => void remove(item.id)}>Excluir teste</Button></li>)}</ul></details>
    </section>}
    {error && <div role="alert" className="px-5 pb-4 text-sm text-danger-700"><p>{error}</p><Button variant="ghost" disabled={busy} onClick={() => { setBusy(true); load().then(() => setError("")).catch((e: Error) => setError(e.message)).finally(() => setBusy(false)); }}>Atualizar dados</Button>{conflict && conversation && <Button variant="secondary" disabled={busy} onClick={() => void open(conversation.id)}>Reabrir conversa atual</Button>}</div>}
    <div className={mobilePage ? "flex min-h-0 min-w-0 flex-1 flex-col" : adjusting !== null && conversation ? "grid min-w-0 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px]" : "min-w-0"}>
      <div className={mobilePage ? "flex min-h-0 min-w-0 flex-1 flex-col bg-chat" : adjusting !== null ? "col-start-1 row-start-1 flex min-h-[650px] min-w-0 flex-col bg-chat" : "flex min-w-0 flex-col bg-chat"}>
        {chatMode === "adjust" && <p className="bg-gold-50 px-5 py-3 text-xs font-semibold text-gold-700">Modo ajuste: toque em uma resposta da assistente para corrigi-la.</p>}
        <div role="log" aria-label="Mensagens da simulação" aria-live="polite" className={mobilePage ? "min-h-0 flex-1 space-y-3 overflow-auto p-4" : "min-h-[420px] flex-1 space-y-3 overflow-auto p-4 xl:min-h-[500px]"}>
          {conversation ? <><p className="text-center text-[10px] text-ink-soft">{conversation.versionId ? "Versão salva" : "Cópia dos rascunhos ao iniciar"} · Somente teste</p>{conversation.messages.length ? conversation.messages.map((message, index) => <div key={index}><ChatBubble role={message.role === "user" ? "patient" : "assistant"} selected={adjusting === index} onSelect={message.role === "assistant" && chatMode === "adjust" && !busy ? () => { if (confirmDiscard(adjustmentDirty)) setAdjusting(index); } : undefined}>{message.content}</ChatBubble>{Boolean(message.sources?.length) && <details className="mt-1 text-[10px] text-ink-soft"><summary>Conteúdos fornecidos como contexto</summary>{message.sources?.map(source => <p key={source.id}>{source.title}</p>)}</details>}</div>) : <p className="py-12 text-center text-sm text-ink-soft">Escreva uma pergunta fictícia para começar.</p>}</> : <div className="flex min-h-[360px] flex-col items-center justify-center gap-4 text-center"><p className="max-w-sm text-sm text-ink-soft">Inicie uma conversa de teste com o conteúdo salvo no painel.</p><Button disabled={busy || !status} onClick={() => void create()}>Iniciar conversa</Button><Button variant="ghost" onClick={() => setShowControls(true)}>Escolher modo e conteúdo</Button></div>}
        </div>
        <div className={adjusting !== null ? "max-xl:hidden" : undefined}><ChatComposer value={text} onValueChange={setText} onSend={() => void send()} busy={busy} disabled={!conversation || conflict || conversation.messages.length >= 40} /></div>
        {conversation && <p className={adjusting !== null ? "hidden bg-ivory px-4 pb-2 text-[10px] text-ink-soft xl:block" : "bg-ivory px-4 pb-2 text-[10px] text-ink-soft"}>{conversation.messages.length / 2}/20 perguntas · {text.length}/2000 caracteres</p>}
      </div>
      {adjusting !== null && conversation && <BehaviorAdjustment compact key={`${conversation.id}:${adjusting}`} conversation={conversation} messageIndex={adjusting} dirty={adjustmentDirty} available={Boolean(status?.available)} onClose={() => setAdjusting(null)} onApplied={() => setVersion("")} onDirtyChange={setAdjustmentDirty} />}
    </div>
  </AppCard>;
  return <div className={`simulator-page ${embedded ? "simulator-embedded" : ""}`} data-controls={showControls}>
    <div className="page-heading"><div>{embedded ? <h2>Simulador de conversa</h2> : <h1>Simulador</h1>}</div><button className="button-secondary simulator-menu-toggle" onClick={() => setShowControls((value) => !value)} aria-expanded={showControls} aria-controls="simulator-controls">Conversas</button></div>
    <div className="draft-banner"><p><strong>Somente testes.</strong> O atendimento real do WhatsApp ainda não está integrado. Não há envio ao WhatsApp, acesso à agenda ou ações sobre pacientes. Use dados fictícios. O conteúdo fica fixo ao criar cada conversa.</p></div>
    {error && <div className="feedback feedback-error" role="alert"><p>{error}</p><button className="text-action" disabled={busy} onClick={() => { setBusy(true); load().then(() => setError("")).catch((e: Error) => setError(e.message)).finally(() => setBusy(false)); }}>Atualizar dados</button>{conflict && conversation && <button className="button-secondary" disabled={busy} onClick={() => void open(conversation.id)}>Reabrir conversa atual</button>}</div>}
    <div className="simulator-grid" aria-busy={busy}>
      <aside className="content-card simulator-controls" id="simulator-controls"><h2>Nova conversa</h2><div className="content-form"><label>Conteúdo para testar<select className="field" value={version} onChange={(e) => setVersion(e.target.value)} disabled={busy}><option value="">Rascunhos atuais (inclui conteúdo em revisão)</option>{versions?.items.map((item) => <option value={item.id} key={item.id}>Versão {item.number}{versions.activeVersionId === item.id ? " · Ativa internamente" : ""}</option>)}</select></label>{versions && versions.items.length < versions.total && <button className="text-action" disabled={busy} onClick={() => void moreVersions()}>Carregar versões anteriores</button>}
      <label>Tipo de simulação<select className="field" value={mode} onChange={(e) => setMode(e.target.value as "demo" | "openai")} disabled={busy}><option value="demo">Demonstrativa · sem IA</option><option value="openai" disabled={!status?.available}>IA real · OpenAI{!status?.available ? " (não configurada)" : ""}</option></select></label><p className="field-help">{mode === "demo" ? "A demonstração busca um texto cadastrado. Não interpreta a conversa como uma IA." : "Envia regras, conteúdos relevantes e as últimas mensagens à OpenAI. Consome a API configurada pela clínica."}</p><button className="button" disabled={busy || !status} onClick={() => void create()}>Iniciar conversa</button></div>
      <h2 className="mt-7">Seus testes</h2><p className="field-help">Somente você vê estas conversas. Até 50 testes; exclua os que não precisar.</p><ul className="simulation-list">{list.map((item) => <li key={item.id}><button className="model-item" disabled={busy} aria-current={conversation?.id === item.id ? "true" : undefined} onClick={() => void open(item.id)}><strong>{item.messages.find((message) => message.role === "user")?.content.slice(0, 60) || "Conversa sem mensagens"}</strong><span className="field-help">{item.mode === "demo" ? "Demonstrativa" : "IA real"} · {item.versionId ? "Versão salva" : "Cópia dos rascunhos"} · {new Date(item.createdAt).toLocaleDateString("pt-BR")}</span></button><button className="text-action" disabled={busy} onClick={() => void remove(item.id)}>Excluir teste</button></li>)}</ul>{!list.length && <p className="field-help">Nenhuma conversa de teste.</p>}
      <Link className="text-action mt-4" href="/configuracoes/integracoes">Ver conexão da IA</Link></aside>
      <section className="content-card simulator-chat"><div className="simulator-chat-heading"><span className="chat-brand"><Image src="/images/logos/dra_luciana_logo_icon_cl.png" alt="" width="22" height="26" /></span><h2>{embedded ? "Dra. Luciana · Assistente" : "Conversa de teste"}</h2>{conversation && <span className={`badge ${conversation.mode === "demo" ? "" : "badge-warning"}`}>{conversation.mode === "demo" ? "Demonstrativa · sem IA" : "IA real · OpenAI"}</span>}</div>{conversation ? <>
        <p className="simulation-context">{conversation.versionId ? "Versão salva" : "Cópia dos rascunhos ao iniciar"} · Teste, nada é enviado ao WhatsApp</p>
        <div className="simulation-messages" role="log" aria-label="Mensagens da simulação" aria-live="polite">{conversation.messages.length ? conversation.messages.map((message, i) => <div key={i} className={`message ${message.role === "user" ? "message-question" : "message-answer"}`}><strong>{message.role === "user" ? "Você" : conversation.mode === "demo" ? "Demonstração" : "Assistente · IA"}</strong><p>{message.content}</p>{message.role === "assistant" && <button type="button" className="message-adjust-button" disabled={busy} onClick={() => { if (confirmDiscard(adjustmentDirty)) setAdjusting(i); }} aria-label={`Ajustar resposta ${Math.floor(i / 2) + 1}`}>Ajustar resposta <Icon name="sparkle" /></button>}{Boolean(message.sources?.length) && <details><summary>Conteúdos fornecidos como contexto</summary><ul className="plain-list">{message.sources?.map((source) => <li key={source.id}>{source.kind === "response" ? "Resposta" : "Conhecimento"}: {source.title}</li>)}</ul></details>}</div>) : <p className="field-help">Escreva uma pergunta fictícia para começar.</p>}</div>
        <form className="content-form simulation-composer" onSubmit={send}><label><span className="sr-only">Mensagem de teste</span><textarea ref={messageField} className="field" required maxLength={2000} rows={2} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} placeholder="Escreva como se fosse um paciente" /></label><button className="button" aria-label={busy ? "Processando…" : "Testar resposta"} disabled={busy || conflict || !text.trim() || conversation.messages.length >= 40}><Icon name="arrow" className="size-5" /></button><p className="field-help">{conversation.messages.length / 2}/20 perguntas · {text.length}/2000 caracteres · {busy ? "Processando…" : "Somente teste"}</p></form>
      </> : <div className="simulation-empty"><Icon name="whatsapp" /><p>Escolha o conteúdo e inicie uma conversa. Primeiro salve a configuração da assistente, se ainda não estiver cadastrada.</p>{embedded && <><button className="button" disabled={busy || !status} onClick={() => void create()}>{mode === "demo" ? "Iniciar conversa" : "Iniciar conversa com IA"}</button><button className="text-action" onClick={() => setShowControls(true)}>Escolher modo, conteúdo ou abrir histórico</button><small>{mode === "demo" ? "Demonstrativa, sem IA. Escolha IA real nas opções para consumir a API." : "IA real: as mensagens consomem a API OpenAI configurada."}</small></>}</div>}</section>
    </div>
    {adjusting !== null && conversation && <BehaviorAdjustment key={`${conversation.id}:${adjusting}`} conversation={conversation} messageIndex={adjusting} dirty={adjustmentDirty} available={Boolean(status?.available)} onClose={() => setAdjusting(null)} onApplied={() => setVersion("")} onDirtyChange={setAdjustmentDirty} />}
  </div>;
}
