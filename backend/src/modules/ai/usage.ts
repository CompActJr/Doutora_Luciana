import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { OpenAiUsageResponse } from "@dra/contracts";
import type { Environment } from "../../config/env.js";

// Gasto e uso do mês consultados direto na OpenAI (APIs de organização, exigem
// chave de administrador). Não soma nada localmente. A OpenAI não oferece API
// pública de saldo restante: o painel mostra só o que ela informa.
const page = z.object({
  data: z.array(z.object({ results: z.array(z.record(z.string(), z.unknown())).default([]) })).default([]),
  has_more: z.boolean().optional(),
  next_page: z.string().nullish()
});
const MAX_PAGES = 5;
// Gasto não precisa ser instantâneo: no máximo uma consulta à OpenAI a cada 5 minutos.
const CACHE_MS = 5 * 60_000;
let cache: { key: string; at: number; value: OpenAiUsageResponse } | null = null;

export function resetOpenAiUsageCache() { cache = null; }

const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : Number.isFinite(Number(value)) ? Number(value) : 0;

async function readAll(path: string, start: number, key: string, transport: typeof fetch) {
  const results: Record<string, unknown>[] = [];
  let cursor: string | null | undefined;
  for (let index = 0; index < MAX_PAGES; index++) {
    const url = new URL(`https://api.openai.com/v1/organization/${path}`);
    url.searchParams.set("start_time", String(start));
    url.searchParams.set("bucket_width", "1d");
    url.searchParams.set("limit", "31");
    if (cursor) url.searchParams.set("page", cursor);
    const response = await transport(url, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000), redirect: "error" });
    if (!response.ok) throw new Error("openai-usage");
    const body = page.parse(await response.json());
    for (const bucket of body.data) results.push(...bucket.results);
    if (!body.has_more || !body.next_page) return results;
    cursor = body.next_page;
  }
  return results;
}

export async function readOpenAiUsage(env: Environment, transport: typeof fetch = fetch, now = new Date()): Promise<OpenAiUsageResponse> {
  const empty = { periodStart: null, costUsd: null, inputTokens: null, outputTokens: null, requests: null, checkedAt: null };
  if (!env.OPENAI_ADMIN_KEY) return { state: "unconfigured", ...empty };
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const cacheKey = periodStart.toISOString();
  if (cache && cache.key === cacheKey && now.getTime() - cache.at < CACHE_MS) return cache.value;
  try {
    const start = Math.floor(periodStart.getTime() / 1000);
    const [costs, usage] = await Promise.all([readAll("costs", start, env.OPENAI_ADMIN_KEY, transport), readAll("usage/completions", start, env.OPENAI_ADMIN_KEY, transport)]);
    let costUsd = 0;
    for (const item of costs) {
      const amount = item.amount as { value?: unknown; currency?: unknown } | undefined;
      if (amount && String(amount.currency ?? "usd").toLowerCase() === "usd") costUsd += number(amount.value);
    }
    // Somente totais: nunca repassar e-mails, projetos ou IDs de chaves que a OpenAI devolve.
    const value: OpenAiUsageResponse = {
      state: "available",
      periodStart: cacheKey,
      costUsd: Math.round(costUsd * 10_000) / 10_000,
      inputTokens: usage.reduce((sum, item) => sum + number(item.input_tokens), 0),
      outputTokens: usage.reduce((sum, item) => sum + number(item.output_tokens), 0),
      requests: usage.reduce((sum, item) => sum + number(item.num_model_requests), 0),
      checkedAt: now.toISOString()
    };
    cache = { key: cacheKey, at: now.getTime(), value };
    return value;
  } catch {
    return { state: "unavailable", ...empty };
  }
}

export async function registerAiUsageRoutes(app: FastifyInstance, { env, currentUser, transport }: { env: Environment; currentUser: (request: FastifyRequest) => Promise<unknown>; transport?: typeof fetch }) {
  app.get("/api/v1/ai/usage", async (request, reply) => {
    await currentUser(request);
    reply.header("Cache-Control", "no-store");
    return readOpenAiUsage(env, transport);
  });
}
