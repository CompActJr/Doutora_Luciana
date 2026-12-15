"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

// Cache em memória dos estados de conexão (WhatsApp, Google Agenda, OpenAI).
// - Primeira consulta ao entrar no painel; navegar entre páginas reaproveita o valor.
// - Depois, no máximo a cada 5 minutos (1 minuto nas conversas esperando a doutora), e só com a aba visível e a doutora usando
//   o painel (interação nos últimos 5 minutos). Parado, nada é consultado em
//   segundo plano: o valor vencido é atualizado na próxima interação.
// - Recarregar a página ou entrar de novo começa do zero (nada fica no navegador).
// - Botões "Atualizar" forçam a consulta; alterações na agenda invalidam o cache dela.
export const REFRESH_MS = 5 * 60_000;
const RETRY_MS = 60_000;
const ACTIVE_MS = 5 * 60_000;
const TICK_MS = 30_000;

type Entry<T = unknown> = { data?: T; error?: string; at: number; pending?: "force" | "background" };
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const fetchers = new Map<string, () => Promise<unknown>>();
const inflight = new Map<string, Promise<Entry>>();
const generations = new Map<string, number>();
const intervals = new Map<string, number>();
let lastActivity = Date.now();
let started = false;

function notify(key: string) { listeners.get(key)?.forEach(listener => listener()); }
function set(key: string, entry: Entry) { entries.set(key, entry); notify(key); }
function stale(key: string, now = Date.now()) {
  const entry = entries.get(key);
  return !entry || entry.at === 0 || now - entry.at >= (entry.error ? RETRY_MS : intervals.get(key) ?? REFRESH_MS);
}

function load(key: string, force = false): Promise<Entry> | undefined {
  const running = inflight.get(key);
  if (running) return running;
  const fetcher = fetchers.get(key);
  if (!fetcher || (!force && !stale(key))) return undefined;
  const previous = entries.get(key);
  const generation = generations.get(key) ?? 0;
  if (previous) set(key, { ...previous, pending: force ? "force" : "background" });
  const promise = fetcher()
    .then((data): Entry => ({ data, at: Date.now() }), (error: unknown): Entry => ({ data: entries.get(key)?.data, error: error instanceof Error ? error.message : "Não foi possível consultar.", at: Date.now() }))
    .then(entry => {
      inflight.delete(key);
      // Uma mutação pode ter ocorrido enquanto este GET estava em andamento.
      // Descartar a resposta antiga e aguardar a consulta posterior à invalidação.
      if (generation !== (generations.get(key) ?? 0)) return load(key, true) ?? entry;
      set(key, entry); return entry;
    });
  inflight.set(key, promise);
  return promise;
}

function tick() {
  if (document.visibilityState !== "visible" || Date.now() - lastActivity > ACTIVE_MS) return;
  for (const [key, set] of listeners) if (set.size) void load(key);
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  const active = () => {
    const idle = Date.now() - lastActivity > TICK_MS;
    lastActivity = Date.now();
    if (idle) tick();
  };
  for (const event of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "focus"]) window.addEventListener(event, active, { passive: true });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") active(); });
  window.setInterval(tick, TICK_MS);
}

/** Descarta valores em cache cujo nome começa com o prefixo; os visíveis são consultados de novo. */
export function invalidateCachedResources(prefix: string) {
  for (const key of new Set([...entries.keys(), ...inflight.keys()])) {
    if (!key.startsWith(prefix)) continue;
    generations.set(key, (generations.get(key) ?? 0) + 1);
    const entry = entries.get(key);
    if (entry) entries.set(key, { ...entry, at: 0 });
    if (listeners.get(key)?.size) void load(key, true);
  }
}

export function useCachedResource<T>(key: string | null, fetcher: () => Promise<T>, { keepPrevious = false, refreshMs = REFRESH_MS }: { keepPrevious?: boolean; refreshMs?: number } = {}) {
  const latest = useRef(fetcher);
  useEffect(() => { latest.current = fetcher; });
  const subscribe = useCallback((listener: () => void) => {
    if (!key) return () => {};
    let set = listeners.get(key);
    if (!set) listeners.set(key, set = new Set());
    set.add(listener);
    return () => { set.delete(listener); };
  }, [key]);
  const entry = useSyncExternalStore(subscribe, () => key ? entries.get(key) as Entry<T> | undefined : undefined, () => undefined);
  useEffect(() => {
    if (!key) return;
    fetchers.set(key, () => latest.current());
    intervals.set(key, refreshMs);
    start();
    void load(key);
  }, [key, refreshMs]);
  const refresh = useCallback(async (): Promise<T> => {
    if (!key) throw new Error("Consulta indisponível.");
    const result = await (load(key, true) ?? Promise.resolve(entries.get(key)));
    if (!result) throw new Error("Consulta indisponível.");
    if (result.error) throw new Error(result.error);
    return result.data as T;
  }, [key]);
  const loading = !entry || (entry.pending === "force" && !(keepPrevious && entry.data !== undefined));
  return { data: loading ? undefined : entry.data, error: loading ? undefined : entry.error, loading, refresh };
}

/** Força nova consulta quando o contador de "Atualizar" muda (não no primeiro carregamento). */
export function useForcedRefresh(counter: number, refresh: () => Promise<unknown>) {
  useEffect(() => { if (counter > 0) void refresh().catch(() => {}); }, [counter, refresh]);
}
