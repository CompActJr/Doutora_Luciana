import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { AutomationContentResponse, ContentSnapshot } from "@dra/contracts";
import { createApp } from "../../src/app.js";
import { readEnvironment } from "../../src/config/env.js";
import { createAuth } from "../../src/modules/auth/auth.js";
import { createDatabase } from "../../src/plugins/database.js";
import { fingerprint } from "../../src/modules/content/versions.js";
import { createTestOwner } from "../fixtures/owner.js";

test("n8n: credencial exclusiva, versão ativa e isolamento dos rascunhos", async (t) => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url, "Execute o runner de integração da raiz.");
  assert.match(new URL(url).pathname, /^\/dra_auth_test_[a-z0-9_]+$/);
  const database = createDatabase(url);
  const token = randomBytes(32).toString("hex");
  const env = readEnvironment({ NODE_ENV: "test", DATABASE_URL: url, BETTER_AUTH_SECRET: randomBytes(32).toString("hex"), N8N_SERVICE_TOKEN: token });
  const services = { database, env, auth: createAuth(database, env), resetEmailEnabled: false };
  const app = createApp({ logger: false, checkDatabase: async () => {}, authServices: services });
  const offline = createApp({ logger: false, checkDatabase: async () => {}, authServices: { ...services, env: { ...env, N8N_SERVICE_TOKEN: undefined } } });
  const previous = await database.contentRelease.findUnique({ where: { id: "clinic" } });
  await database.contentRelease.deleteMany();
  t.after(async () => {
    await app.close(); await offline.close();
    if (previous) await database.contentRelease.upsert({ where: { id: "clinic" }, create: previous, update: { versionId: previous.versionId, revision: previous.revision } });
    else await database.contentRelease.deleteMany();
    await database.$disconnect();
  });
  const password = randomBytes(24).toString("hex");
  const owner = await createTestOwner(database, { name: "Doutora fictícia n8n", email: "n8n-owner@example.invalid", password });
  const headers = { authorization: `Bearer ${token}` };
  const read = () => app.inject({ url: "/api/v1/automation/content", headers });
  const now = new Date().toISOString();
  const metadata = { revision: 1, createdAt: now, updatedAt: now };
  const snapshot: ContentSnapshot = {
    schemaVersion: 1,
    responses: [true, false].map((isActive) => ({ ...metadata, id: randomUUID(), title: "Exemplo fictício", category: "Teste", questionExamples: ["Pergunta fictícia"], answer: isActive ? "Resposta da versão" : "INATIVO_NAO_EXPOS", variations: [], isActive, reviewStatus: isActive ? "reviewed" : "draft" })),
    knowledge: [{ ...metadata, id: randomUUID(), title: "Conhecimento fictício", category: "Teste", content: "Informação aprovada na versão", isActive: true, reviewStatus: "reviewed" }],
    assistant: { ...metadata, id: "clinic", displayName: "Assistente fictícia", introduction: "Apresentação fictícia", tone: "Cordial", boundaries: "Não inventar", handoffTriggers: ["Humano"], handoffMessage: "Fale com a doutora", schedulingInstructions: "Encaminhar à doutora" },
  };
  const createVersion = (data: ContentSnapshot) => database.contentVersion.create({ data: { actorId: owner.id, fingerprint: fingerprint(data), note: "Teste isolado n8n", snapshot: JSON.parse(JSON.stringify(data)) } });

  await t.test("nega token ausente/incorreto, sessão isolada e token na URL", async () => {
    for (const authorization of [undefined, "Bearer incorreto", `Basic ${token}`, `Bearer ${"a".repeat(64)}`, `Bearer ${token} extra`]) {
      const response = await app.inject({ url: "/api/v1/automation/content", headers: authorization ? { authorization } : {} });
      assert.equal(response.statusCode, 401); assert.equal(response.headers["cache-control"], "no-store");
      assert.ok(!response.body.includes(token));
    }
    const login = await app.inject({ method: "POST", url: "/api/v1/auth/sign-in/email", payload: { email: owner.email, password }, headers: { origin: env.APP_ORIGIN } });
    assert.equal(login.statusCode, 200);
    const raw = login.headers["set-cookie"];
    const cookie = (Array.isArray(raw) ? raw : [raw!]).map((value) => value.split(";")[0]).join("; ");
    assert.equal((await app.inject({ url: "/api/v1/automation/content", headers: { cookie } })).statusCode, 401);
    assert.equal((await app.inject({ url: `/api/v1/automation/content?token=${token}` })).statusCode, 401);
    assert.equal((await offline.inject({ url: "/api/v1/automation/content", headers })).statusCode, 503);
    assert.equal((await read()).statusCode, 409);
  });
  await t.test("retorna somente versão ativa com projeção mínima e metadados rastreáveis", async () => {
    const version = await createVersion(snapshot);
    await database.contentRelease.create({ data: { id: "clinic", versionId: version.id } });
    const response = await read(); assert.equal(response.statusCode, 200);
    const result = response.json<AutomationContentResponse>();
    assert.equal(result.version.id, version.id); assert.equal(result.version.fingerprint, version.fingerprint);
    assert.equal(result.content.responses.length, 1); assert.equal(result.content.knowledge.length, 1);
    assert.equal(result.content.responses[0].answer, "Resposta da versão");
    assert.equal(response.headers["cache-control"], "no-store");
    assert.ok(!/INATIVO_NAO_EXPOS|actorId|reviewStatus|revision|restoredFrom|email/.test(response.body));
    assert.ok(!response.body.includes(token));
    assert.equal(response.headers["access-control-allow-origin"], undefined);
  });
  await t.test("rascunhos e versões não ativas não alteram a consulta; trocar/restaurar ponteiro funciona", async () => {
    const first = (await read()).json<AutomationContentResponse>();
    const draft = await database.responseTemplate.create({ data: { title: "Rascunho privado n8n", category: "Teste", answer: "RASCUNHO_NAO_EXPOS" } });
    const changed = structuredClone(snapshot); changed.responses[0].answer = "Nova versão fictícia";
    const next = await createVersion(changed);
    assert.deepEqual((await read()).json(), first);
    await database.contentRelease.update({ where: { id: "clinic" }, data: { versionId: next.id, revision: { increment: 1 } } });
    assert.equal((await read()).json<AutomationContentResponse>().content.responses[0].answer, "Nova versão fictícia");
    await database.contentRelease.update({ where: { id: "clinic" }, data: { versionId: first.version.id } });
    assert.deepEqual((await read()).json(), first);
    await database.responseTemplate.delete({ where: { id: draft.id } });
  });
  await t.test("não aceita seleção de rascunhos, uso por navegador ou acesso às rotas da doutora", async () => {
    for (const query of ["draft=true", "versionId=arbitrario", "token=qualquer"]) assert.equal((await app.inject({ url: `/api/v1/automation/content?${query}`, headers })).statusCode, 400);
    assert.equal((await app.inject({ url: "/api/v1/automation/content", headers: { ...headers, origin: env.APP_ORIGIN } })).statusCode, 403);
    for (const path of ["/me", "/responses", "/assistant-settings", "/content/draft", "/content/versions", "/calendar/status", "/simulations", "/openapi.json"]) {
      assert.equal((await app.inject({ url: `/api/v1${path}`, headers })).statusCode, 401, path);
    }
    assert.equal((await app.inject({ method: "POST", url: "/api/v1/content/versions", payload: {}, headers: { ...headers, origin: env.APP_ORIGIN } })).statusCode, 401);
  });
  await t.test("trocar ou remover token revoga o acesso sem alterar as contas", async () => {
    const updated = randomBytes(32).toString("hex");
    const rotated = createApp({ logger: false, checkDatabase: async () => {}, authServices: { ...services, env: { ...env, N8N_SERVICE_TOKEN: updated } } });
    try {
      assert.equal((await rotated.inject({ url: "/api/v1/automation/content", headers })).statusCode, 401);
      assert.equal((await rotated.inject({ url: "/api/v1/automation/content", headers: { authorization: `Bearer ${updated}` } })).statusCode, 200);
    } finally { await rotated.close(); }
    assert.equal((await offline.inject({ url: "/api/v1/automation/content", headers })).statusCode, 503);
    assert.ok(await database.user.findUnique({ where: { id: owner.id } }));
  });
  await t.test("n8n real consulta fixture isolada e restaura conexão de desenvolvimento", { skip: process.env.TEST_N8N_LOCAL !== "true" }, async () => {
    const { readFile } = await import("node:fs/promises");
    // Auxiliar operacional JS fora do workspace TypeScript.
    // @ts-expect-error módulo mjs operacional não fornece declarações TypeScript
    const { n8nLocalAsync, n8nMetadata } = await import("../../../scripts/lib/n8n-local.mjs");
    const { parseEnv } = await import("node:util");
    const local = parseEnv(await readFile(new URL("../../../.env", import.meta.url), "utf8"));
    assert.ok(/^[A-Za-z0-9_-]{32,256}$/.test(local.N8N_SERVICE_TOKEN ?? ""), "Configure um token local válido antes do ensaio.");
    const original = JSON.parse(await readFile(new URL("../../../n8n/workflows/consultar-conteudo-ativo.json", import.meta.url), "utf8"));
    const before = n8nMetadata();
    assert.equal(before.workflow?.name, original.name, "Prepare com pnpm run n8n:setup:local antes do ensaio.");
    await app.listen({ host: "0.0.0.0", port: 3102 });
    const fixture = structuredClone(original);
    fixture.nodes[1].parameters.url = "http://host.docker.internal:3102/api/v1/automation/content";
    try {
      const result = await n8nLocalAsync({ workflow: fixture, token, execute: true });
      assert.equal(result.status, 200); assert.equal(result.ready, true);
      assert.equal(result.versionId, (await read()).json<AutomationContentResponse>().version.id);
      assert.equal(result.responseCount, 1); assert.equal(result.knowledgeCount, 1);
    } finally {
      await n8nLocalAsync({ workflow: original, token: local.N8N_SERVICE_TOKEN });
      const after = n8nMetadata();
      assert.equal(after.workflow.nodes[1].parameters.url, original.nodes[1].parameters.url);
      assert.equal(after.workflow.active, false); assert.equal(after.activeWorkflows, before.activeWorkflows);
      assert.equal(after.referenceDigest, before.referenceDigest);
      assert.equal(after.probePayloads, 0, "Nenhum payload CLI do ensaio deve ficar salvo no n8n.");
    }
  });
});
