import assert from "node:assert/strict";
import { test, beforeEach } from "node:test";
import { readEnvironment } from "../src/config/env.js";
import { readOpenAiUsage, resetOpenAiUsageCache } from "../src/modules/ai/usage.js";

const base = { NODE_ENV: "test", DATABASE_URL: "postgresql://x@localhost/x", BETTER_AUTH_SECRET: "x".repeat(32) };
const admin = { ...base, OPENAI_ADMIN_KEY: "sk-admin-ficticia" };
const now = new Date("2026-12-14T15:00:00Z");
beforeEach(() => resetOpenAiUsageCache());

test("Consumo OpenAI: sem chave de administrador não consulta nada", async () => {
  let called = false;
  const usage = await readOpenAiUsage(readEnvironment(base), (async () => { called = true; return new Response("{}"); }) as typeof fetch, now);
  assert.equal(usage.state, "unconfigured");
  assert.equal(usage.costUsd, null);
  assert.equal(called, false);
});

test("Consumo OpenAI: soma gasto e tokens do mês com paginação, sem dados pessoais", async () => {
  const requests: { url: URL; auth: string | null }[] = [];
  const transport = (async (url: URL, init: RequestInit) => {
    requests.push({ url, auth: new Headers(init.headers).get("authorization") });
    if (url.pathname.endsWith("/costs")) {
      return url.searchParams.get("page")
        ? Response.json({ data: [{ results: [{ amount: { value: 0.5, currency: "usd" }, user_email: "privado@exemplo.invalid" }] }], has_more: false })
        : Response.json({ data: [{ results: [{ amount: { value: 1.25, currency: "usd" }, project_name: "x" }] }, { results: [] }], has_more: true, next_page: "p2" });
    }
    return Response.json({ data: [{ results: [{ input_tokens: 1000, output_tokens: 200, num_model_requests: 3, api_key_id: "k" }] }, { results: [{ input_tokens: 500, output_tokens: 50, num_model_requests: 1 }] }], has_more: false });
  }) as unknown as typeof fetch;
  const usage = await readOpenAiUsage(readEnvironment(admin), transport, now);
  assert.deepEqual(usage, { state: "available", periodStart: "2026-12-01T00:00:00.000Z", costUsd: 1.75, inputTokens: 1500, outputTokens: 250, requests: 4, checkedAt: now.toISOString() });
  assert.ok(!JSON.stringify(usage).includes("privado"));
  assert.equal(requests.length, 3);
  for (const request of requests) {
    assert.equal(request.auth, "Bearer sk-admin-ficticia");
    assert.equal(request.url.origin, "https://api.openai.com");
    assert.equal(request.url.searchParams.get("start_time"), String(Date.UTC(2026, 11, 1) / 1000));
  }
});

test("Consumo OpenAI: falhas ficam indisponíveis, sem valores inventados", async () => {
  const env = readEnvironment(admin);
  for (const transport of [(async () => Response.json({ error: {} }, { status: 401 })) as typeof fetch, (async () => new Response("não é json")) as typeof fetch, (async () => { throw new Error("rede"); }) as typeof fetch]) {
    resetOpenAiUsageCache();
    const usage = await readOpenAiUsage(env, transport, now);
    assert.equal(usage.state, "unavailable");
    assert.equal(usage.costUsd, null);
    assert.equal(usage.inputTokens, null);
  }
});
