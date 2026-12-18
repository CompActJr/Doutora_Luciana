import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { SimulationAdjustmentResponse, SimulationResponse } from "@dra/contracts";
import { createApp } from "../../src/app.js";
import { createAuth } from "../../src/modules/auth/auth.js";
import { readEnvironment } from "../../src/config/env.js";
import { createDatabase } from "../../src/plugins/database.js";
import { createTestOwner } from "../fixtures/owner.js";

const databaseURL = process.env.TEST_DATABASE_URL;
if (!databaseURL) throw new Error("Execute pnpm run test:integration na raiz.");
test("dashboard: ajustes privados, revisão e preservação de versões", async (t) => {
  assert.match(new URL(databaseURL).pathname, /^\/dra_auth_test_[a-z0-9_]+$/);
  const db = createDatabase(databaseURL);
  const env = readEnvironment({ DATABASE_URL: databaseURL, NODE_ENV: "test", BETTER_AUTH_SECRET: randomBytes(32).toString("hex") });
  let calls = 0, fail = false;
  let delay: Promise<void> | undefined, entered: (() => void) | undefined;
  const provider = { model: "fixture-dashboard", async generate(input: { adjustment?: boolean }) { calls++; assert.equal(input.adjustment, true); entered?.(); if (delay) await delay; return fail ? "invalid" : JSON.stringify({ text: "Resposta ajustada fictícia, sem diagnóstico ou prescrição." }); } };
  const services = { auth: createAuth(db, env), database: db, env, resetEmailEnabled: false, aiProvider: provider };
  const app = createApp({ logger: false, checkDatabase: async () => {}, authServices: services });
  const noAi = createApp({ logger: false, checkDatabase: async () => {}, authServices: { ...services, aiProvider: undefined } });
  const password = randomBytes(24).toString("hex");
  const owner = await createTestOwner(db, { name: "Titular dashboard", email: "dashboard@example.invalid", password });
  const login = await app.inject({ method: "POST", url: "/api/v1/auth/sign-in/email", payload: { email: owner.email, password }, headers: { origin: env.APP_ORIGIN }, remoteAddress: "198.51.100.201" });
  assert.equal(login.statusCode, 200);
  const cookies = login.headers["set-cookie"], cookie = (Array.isArray(cookies) ? cookies : [cookies!]).map((value) => value.split(";")[0]).join("; ");
  const req = (method: "GET" | "POST", path: string, payload?: object, server = app) => server.inject({ method, url: `/api/v1${path}`, headers: { origin: env.APP_ORIGIN, cookie }, ...(payload ? { payload } : {}) });
  const response = await db.responseTemplate.create({ data: { title: "Consulta dashboard fictícia", category: "Fixture", answer: "Texto original do dashboard.", questionExamples: ["consulta dashboard"], variations: ["Variação antiga"] } });
  const originalAssistant = await db.assistantSettings.findUnique({ where: { id: "clinic" } });
  await db.assistantSettings.upsert({ where: { id: "clinic" }, create: { id: "clinic", displayName: "Fixture", introduction: "Olá", tone: "Cordial", boundaries: "Sem diagnóstico ou prescrição.", handoffTriggers: ["humano"], handoffMessage: "Encaminhar.", schedulingInstructions: "Sem agenda automática." }, update: {} });
  t.after(async () => {
    await db.simulationAdjustment.deleteMany({ where: { userId: owner.id } }); await db.simulation.deleteMany({ where: { userId: owner.id } });
    await db.responseTemplate.delete({ where: { id: response.id } });
    if (originalAssistant) await db.assistantSettings.update({ where: { id: "clinic" }, data: originalAssistant }); else await db.assistantSettings.delete({ where: { id: "clinic" } });
    await app.close(); await noAi.close(); await db.$disconnect();
  });
  const created = await req("POST", "/simulations", { mode: "demo", versionId: null });
  assert.equal(created.statusCode, 201);
  let sim = created.json<SimulationResponse>().simulation;
  for (let i = 0; i < 21; i++) {
    const sent = await req("POST", `/simulations/${sim.id}/messages`, { content: "consulta dashboard", revision: sim.revision, requestId: randomUUID() });
    assert.equal(sent.statusCode, 200); sim = sent.json<SimulationResponse>().simulation;
  }
  const input = () => ({ requestId: randomUUID(), messageIndex: 41, instruction: "Seja mais acolhedora sem mudar os fatos.", target: "response", responseId: response.id });
  const activeBefore = await db.contentRelease.findUnique({ where: { id: "clinic" } });
  const snapshotBefore = (await db.simulation.findUniqueOrThrow({ where: { id: sim.id } })).snapshot;
  await t.test("recusa anônimos, token serviço, origem hostil e mensagem/fonte inválidas", async () => {
    const path = `/api/v1/simulations/${sim.id}/adjustments`;
    for (const headers of [{}, { authorization: `Bearer ${randomBytes(32).toString("hex")}` }]) assert.equal((await app.inject({ method: "GET", url: path, headers })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: path, headers: { cookie, origin: "https://hostil.invalid" }, payload: input() })).statusCode, 403);
    assert.equal((await req("POST", path.slice(7), { ...input(), messageIndex: 0 })).statusCode, 400);
    assert.equal((await req("POST", path.slice(7), { ...input(), responseId: randomUUID() })).statusCode, 400);
    assert.equal((await req("POST", `/simulations/${sim.id}/adjustments`, input(), noAi)).statusCode, 503);
    assert.equal(calls, 0);
  });
  await t.test("gera proposta e contexto privado sem alterar rascunho; repetição não cobra outra geração", async () => {
    const body = input(), path = `/simulations/${sim.id}/adjustments`;
    const result = await req("POST", path, body); assert.equal(result.statusCode, 201);
    const item = result.json<SimulationAdjustmentResponse>().adjustment;
    assert.equal(item.status, "ready"); assert.equal("context" in item, false); assert.equal("userId" in item, false);
    assert.equal((await db.responseTemplate.findUniqueOrThrow({ where: { id: response.id } })).answer, response.answer);
    const stored = await db.simulationAdjustment.findUniqueOrThrow({ where: { id: item.id } }); assert.match(JSON.stringify(stored.context), /Texto original/);
    const before = calls; assert.equal((await req("POST", path, body)).statusCode, 200); assert.equal(calls, before);
    assert.equal((await req("POST", path, { ...body, instruction: "Outro pedido" })).statusCode, 409);
    const applied = await req("POST", `/simulation-adjustments/${item.id}/apply`, { text: "Texto final revisado pela doutora.", confirmDraft: true }); assert.equal(applied.statusCode, 200);
    const updated = await db.responseTemplate.findUniqueOrThrow({ where: { id: response.id } }); assert.equal(updated.answer, "Texto final revisado pela doutora."); assert.equal(updated.isActive, true); assert.deepEqual(updated.variations, []);
    assert.equal((await req("POST", `/simulation-adjustments/${item.id}/apply`, { text: updated.answer, confirmDraft: true })).statusCode, 200);
    assert.equal((await db.responseTemplate.findUniqueOrThrow({ where: { id: response.id } })).revision, updated.revision);
  });
  await t.test("conflito preserva texto mais recente e proposta; comportamento pode ser ajustado", async () => {
    const result = await req("POST", `/simulations/${sim.id}/adjustments`, input()); assert.equal(result.statusCode, 201);
    const item = result.json<SimulationAdjustmentResponse>().adjustment;
    await db.responseTemplate.update({ where: { id: response.id }, data: { answer: "Edição concorrente", revision: { increment: 1 } } });
    assert.equal((await req("POST", `/simulation-adjustments/${item.id}/apply`, { text: "Não deve sobrescrever", confirmDraft: true })).statusCode, 409);
    assert.equal((await db.responseTemplate.findUniqueOrThrow({ where: { id: response.id } })).answer, "Edição concorrente");
    assert.equal((await db.simulationAdjustment.findUniqueOrThrow({ where: { id: item.id } })).status, "ready");
    const behavior = await req("POST", `/simulations/${sim.id}/adjustments`, { ...input(), target: "assistant", responseId: null }); assert.equal(behavior.statusCode, 201);
    const id = behavior.json<SimulationAdjustmentResponse>().adjustment.id;
    assert.equal((await req("POST", `/simulation-adjustments/${id}/apply`, { text: "x".repeat(4001), confirmDraft: true })).statusCode, 400);
    assert.equal((await req("POST", `/simulation-adjustments/${id}/apply`, { text: "Seja objetiva. Sem diagnóstico ou prescrição.", confirmDraft: true })).statusCode, 200);
    assert.match((await db.assistantSettings.findUniqueOrThrow({ where: { id: "clinic" } })).boundaries, /Seja objetiva/);
  });
  await t.test("pedidos simultâneos não duplicam IA e aplicação concorrente incrementa revisão uma vez", async () => {
    let release!: () => void;
    delay = new Promise<void>((resolve) => { release = resolve; });
    const started = new Promise<void>((resolve) => { entered = resolve; });
    const body = input(), before = calls;
    const first = req("POST", `/simulations/${sim.id}/adjustments`, body).then((result) => result);
    await started;
    assert.equal((await req("POST", `/simulations/${sim.id}/adjustments`, body)).statusCode, 409);
    release(); delay = undefined; entered = undefined;
    const result = await first; assert.equal(result.statusCode, 201); assert.equal(calls, before + 1);
    const item = result.json<SimulationAdjustmentResponse>().adjustment;
    const previous = await db.responseTemplate.findUniqueOrThrow({ where: { id: response.id } });
    const applies = await Promise.all([1, 2].map(() => req("POST", `/simulation-adjustments/${item.id}/apply`, { text: "Aplicação única fictícia.", confirmDraft: true })));
    assert.deepEqual(applies.map((r) => r.statusCode), [200, 200]);
    assert.equal((await db.responseTemplate.findUniqueOrThrow({ where: { id: response.id } })).revision, previous.revision + 1);
  });
  await t.test("falha de IA preserva rascunhos e mantém registro; versão e conversa não mudam", async () => {
    fail = true; const before = await db.responseTemplate.findUniqueOrThrow({ where: { id: response.id } }); const body = input();
    // Ajustes aplicados antes já publicaram (salvar = em uso); a falha de IA não pode publicar nada.
    const releaseBefore = await db.contentRelease.findUnique({ where: { id: "clinic" } });
    assert.equal((await req("POST", `/simulations/${sim.id}/adjustments`, body)).statusCode, 503);
    assert.equal((await db.simulationAdjustment.findUniqueOrThrow({ where: { requestId: body.requestId } })).status, "failed");
    assert.deepEqual(await db.responseTemplate.findUniqueOrThrow({ where: { id: response.id } }), before);
    assert.deepEqual((await db.simulation.findUniqueOrThrow({ where: { id: sim.id } })).snapshot, snapshotBefore);
    assert.deepEqual(await db.contentRelease.findUnique({ where: { id: "clinic" } }), releaseBefore);
    assert.equal((await req("GET", `/simulations/${sim.id}/adjustments`)).statusCode, 200);
  });
  await t.test("titularidade revogada e outra conta não abrem os ajustes privados", async () => {
    const other = await createTestOwner(db, { name: "Outra titular fictícia", email: "dashboard-other@example.invalid", password });
    assert.equal((await req("GET", `/simulations/${sim.id}/adjustments`)).statusCode, 401);
    const nextLogin = await app.inject({ method: "POST", url: "/api/v1/auth/sign-in/email", headers: { origin: env.APP_ORIGIN }, payload: { email: other.email, password }, remoteAddress: "198.51.100.202" });
    assert.equal(nextLogin.statusCode, 200);
    const raw = nextLogin.headers["set-cookie"], nextCookie = (Array.isArray(raw) ? raw : [raw!]).map((c) => c.split(";")[0]).join("; ");
    assert.equal((await app.inject({ method: "GET", url: `/api/v1/simulations/${sim.id}/adjustments`, headers: { cookie: nextCookie } })).statusCode, 404);
    const item = await db.simulationAdjustment.findFirstOrThrow({ where: { userId: owner.id } });
    assert.equal((await app.inject({ method: "POST", url: `/api/v1/simulation-adjustments/${item.id}/apply`, headers: { cookie: nextCookie, origin: env.APP_ORIGIN }, payload: { text: "Não autorizado", confirmDraft: true } })).statusCode, 404);
  });
});
