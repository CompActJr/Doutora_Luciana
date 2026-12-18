import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { AutomationContentResponse } from "@dra/contracts";
import { createApp } from "../../src/app.js";
import { readEnvironment } from "../../src/config/env.js";
import { createAuth } from "../../src/modules/auth/auth.js";
import { createDatabase } from "../../src/plugins/database.js";
import { createTestOwner } from "../fixtures/owner.js";

// Decisão de 14/12/2026: salvar = conteúdo em uso. Cada gravação publica, na
// mesma transação, uma nova versão imutável lida por GET /automation/content.
test("salvar publica: automação lê o item salvo, falhas não publicam", async (t) => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url, "Execute o runner de integração da raiz.");
  assert.match(new URL(url).pathname, /^\/dra_auth_test_[a-z0-9_]+$/);
  const database = createDatabase(url);
  const token = randomBytes(32).toString("hex");
  const env = readEnvironment({ NODE_ENV: "test", DATABASE_URL: url, BETTER_AUTH_SECRET: randomBytes(32).toString("hex"), N8N_SERVICE_TOKEN: token });
  const app = createApp({ logger: false, checkDatabase: async () => {}, authServices: { database, env, auth: createAuth(database, env), resetEmailEnabled: false } });
  const previous = await database.contentRelease.findUnique({ where: { id: "clinic" } });
  t.after(async () => {
    await app.close();
    if (previous) await database.contentRelease.upsert({ where: { id: "clinic" }, create: previous, update: { versionId: previous.versionId, revision: previous.revision } });
    else await database.contentRelease.deleteMany();
    await database.$disconnect();
  });
  const password = randomBytes(24).toString("hex");
  const owner = await createTestOwner(database, { name: "Doutora fictícia publicação", email: "publish-owner@example.invalid", password });
  // Origem fictícia por suíte para não acumular logins de outras suítes no mesmo IP.
  const login = await app.inject({ remoteAddress: "192.0.2.71", method: "POST", url: "/api/v1/auth/sign-in/email", payload: { email: owner.email, password }, headers: { origin: env.APP_ORIGIN } });
  assert.equal(login.statusCode, 200);
  const raw = login.headers["set-cookie"];
  const cookie = (Array.isArray(raw) ? raw : [raw!]).map((value) => value.split(";")[0]).join("; ");
  const req = (method: "GET" | "POST" | "PATCH" | "PUT", path: string, payload?: unknown) => app.inject({ method, url: `/api/v1${path}`, payload: payload as object, headers: { cookie, origin: env.APP_ORIGIN } });
  const read = () => app.inject({ url: "/api/v1/automation/content", headers: { authorization: `Bearer ${token}` } });
  const automation = async () => { const result = await read(); assert.equal(result.statusCode, 200, result.body); return result.json<AutomationContentResponse>(); };
  const versions = () => database.contentVersion.count();
  const settings = { displayName: "Assistente fictícia", introduction: "Olá, teste.", tone: "Cordial", boundaries: "Sem diagnóstico.", handoffTriggers: ["humano"], handoffMessage: "Fale com a doutora fictícia.", schedulingInstructions: "Sem prometer horários." };
  const answer = { title: "Publicação fictícia", category: "Publicação", questionExamples: ["Pergunta fictícia?"], answer: "Primeira versão salva.", variations: [], kind: "response", isActive: true };
  let responseId = "";
  let revision = 0;

  await t.test("salvar a Assistente e um assunto em uso publica ambos", async () => {
    const current = await database.assistantSettings.findUnique({ where: { id: "clinic" } });
    assert.equal((await req("PUT", "/assistant-settings", { ...settings, revision: current?.revision ?? 0 })).statusCode, 200);
    const created = await req("POST", "/responses", answer);
    assert.equal(created.statusCode, 201);
    ({ id: responseId, revision } = created.json().response);
    const content = await automation();
    assert.equal(content.content.assistant.displayName, "Assistente fictícia");
    assert.equal(content.content.responses.find((item) => item.id === responseId)?.answer, "Primeira versão salva.");
    assert.equal((await database.contentRelease.findUniqueOrThrow({ where: { id: "clinic" } })).versionId, content.version.id);
  });

  await t.test("editar troca o texto em uso; a versão anterior continua imutável", async () => {
    const before = await automation();
    const saved = await req("PATCH", `/responses/${responseId}`, { revision, answer: "Texto editado já em uso." });
    assert.equal(saved.statusCode, 200); revision = saved.json().response.revision;
    const after = await automation();
    assert.notEqual(after.version.id, before.version.id);
    assert.equal(after.content.responses.find((item) => item.id === responseId)?.answer, "Texto editado já em uso.");
    const old = await database.contentVersion.findUniqueOrThrow({ where: { id: before.version.id } });
    assert.match(JSON.stringify(old.snapshot), /Primeira versão salva\./);
  });

  await t.test("assunto fora de uso não chega à automação", async () => {
    const pending = await req("POST", "/responses", { ...answer, title: "Pendente fictícia", answer: "PENDENTE_NAO_EXPOSTO", isActive: false });
    assert.equal(pending.statusCode, 201);
    assert.ok(!JSON.stringify((await automation()).content).includes("PENDENTE_NAO_EXPOSTO"));
    const off = await req("PATCH", `/responses/${responseId}`, { revision, isActive: false });
    assert.equal(off.statusCode, 200); revision = off.json().response.revision;
    assert.ok(!(await automation()).content.responses.some((item) => item.id === responseId));
    const on = await req("PATCH", `/responses/${responseId}`, { revision, isActive: true });
    assert.equal(on.statusCode, 200); revision = on.json().response.revision;
    assert.ok((await automation()).content.responses.some((item) => item.id === responseId));
  });

  await t.test("informação e regras também passam a valer ao salvar", async () => {
    // Outros arquivos de teste deixam regras habilitadas no mesmo banco; libera o limite de 30.
    await database.assistantBehaviorRule.updateMany({ data: { isActive: false } });
    const entry = await req("POST", "/responses", { ...answer, title: "Informação publicada fictícia", kind: "knowledge", answer: "CONHECIMENTO_EM_USO" });
    assert.equal(entry.statusCode, 201);
    const rule = await req("POST", "/assistant-rules", { text: "REGRA_EM_USO fictícia", requestId: randomUUID() });
    assert.equal(rule.statusCode, 201);
    const current = (await automation()).content, content = JSON.stringify(current);
    assert.deepEqual(current.knowledge.find((item) => item.content === "CONHECIMENTO_EM_USO")?.questionExamples, answer.questionExamples); assert.match(content, /REGRA_EM_USO/);
  });

  await t.test("conflito, campo inválido e sessão ausente não publicam nem alteram o item", async () => {
    const before = await versions();
    const active = (await automation()).version.id;
    assert.equal((await req("PATCH", `/responses/${responseId}`, { revision: revision - 1, answer: "Conflito" })).statusCode, 409);
    assert.equal((await req("POST", "/responses", { ...answer, title: "x" })).statusCode, 400);
    const anonymous = await app.inject({ method: "POST", url: "/api/v1/responses", payload: answer, headers: { origin: env.APP_ORIGIN } });
    assert.equal(anonymous.statusCode, 401);
    const service = await app.inject({ method: "POST", url: "/api/v1/responses", payload: answer, headers: { authorization: `Bearer ${token}`, origin: env.APP_ORIGIN } });
    assert.equal(service.statusCode, 401);
    assert.equal(await versions(), before);
    assert.equal((await automation()).version.id, active);
    assert.equal((await database.responseTemplate.findUniqueOrThrow({ where: { id: responseId } })).answer, "Texto editado já em uso.");
  });

  await t.test("gravações simultâneas entram todas na versão em uso", async () => {
    const titles = Array.from({ length: 4 }, (_, index) => `Simultânea fictícia ${index}`);
    const results = await Promise.all(titles.map((title) => req("POST", "/responses", { ...answer, title, answer: `${title} em uso` })));
    assert.deepEqual(results.map((item) => item.statusCode), [201, 201, 201, 201]);
    const published = (await automation()).content.responses.map((item) => item.title);
    for (const title of titles) assert.ok(published.includes(title), title);
  });

  await t.test("repetir uma gravação sem mudança não cria versão nova", async () => {
    const rule = { text: "Regra idempotente fictícia", requestId: randomUUID() };
    assert.equal((await req("POST", "/assistant-rules", rule)).statusCode, 201);
    const before = await versions();
    assert.equal((await req("POST", "/assistant-rules", rule)).statusCode, 200);
    assert.equal(await versions(), before);
  });
});
