import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import type { AssistantSettingsInput } from "@dra/contracts";
import { createApp } from "../../src/app.js";
import { createAuth } from "../../src/modules/auth/auth.js";
import { readEnvironment } from "../../src/config/env.js";
import { createDatabase } from "../../src/plugins/database.js";
import { createTestOwner } from "../fixtures/owner.js";

const databaseURL = process.env.TEST_DATABASE_URL;
if (!databaseURL) throw new Error("Execute pnpm run test:integration na raiz para usar um banco temporário.");

test("assistente com PostgreSQL e sessões reais", async (t) => {
  assert.match(new URL(databaseURL).pathname, /^\/dra_auth_test_[a-z0-9_]+$/);
  const database = createDatabase(databaseURL);
  const env = readEnvironment({ DATABASE_URL: databaseURL, NODE_ENV: "test", BETTER_AUTH_SECRET: randomBytes(32).toString("hex") });
  const services = { auth: createAuth(database, env), database, env, resetEmailEnabled: false };
  const makeApp = () => createApp({ logger: false, checkDatabase: async () => {}, authServices: services });
  const app = makeApp();
  t.after(async () => { await app.close(); await database.$disconnect(); });
  const password = "Senha-ficticia-de-conhecimento-2026!";
  const admin = await createTestOwner(database, { name: "Admin conhecimento", email: "knowledge-admin@example.invalid", password });
  async function login(email: string, ip: string) {
    const result = await app.inject({ method: "POST", url: "/api/v1/auth/sign-in/email", payload: { email, password }, headers: { origin: env.APP_ORIGIN }, remoteAddress: ip });
    assert.equal(result.statusCode, 200);
    const raw = result.headers["set-cookie"];
    return (Array.isArray(raw) ? raw : raw ? [raw] : []).map((cookie) => cookie.split(";")[0]).join("; ");
  }
  const adminCookie = await login(admin.email, "198.51.100.180");
  const secondCookie = await login(admin.email, "198.51.100.181");
  const request = (method: "GET" | "POST" | "PATCH" | "PUT", path: string, payload?: object, cookie = secondCookie, origin = env.APP_ORIGIN) =>
    app.inject({ method, url: `/api/v1${path}`, headers: { origin, cookie }, ...(payload ? { payload } : {}) });
  const settings: AssistantSettingsInput = { displayName: "Assistente de teste", introduction: "Apresentação fictícia.", tone: "Claro e acolhedor.", boundaries: "Encaminhar dúvidas específicas à equipe.", handoffTriggers: ["Solicitação de atendimento humano"], handoffMessage: "A equipe poderá ajudar.", schedulingInstructions: "Encaminhar à equipe sem prometer horários." };

  await t.test("rotas exigem sessão; mutações rejeitam origem hostil e corpo sem JSON", async () => {
    for (const [method, path, body] of [
      ["GET", "/assistant-settings", undefined], ["PUT", "/assistant-settings", { ...settings, revision: 0 }],
    ] as const) assert.equal((await request(method, path, body, "")).statusCode, 401);
    assert.equal((await request("PUT", "/assistant-settings", { ...settings, revision: 0 }, secondCookie, "https://hostil.invalid")).statusCode, 403);
    for (const [method, path] of [["PUT", "/assistant-settings"]] as const) {
      assert.equal((await app.inject({ method, url: `/api/v1${path}`, payload: "{}", headers: { origin: env.APP_ORIGIN, cookie: secondCookie, "content-type": "text/plain" } })).statusCode, 415);
    }
  });
  await t.test("consultar assistente vazia não cria dados; criação concorrente mantém configuração única", async () => {
    assert.equal((await request("GET", "/assistant-settings")).json().settings, null);
    assert.equal(await database.assistantSettings.count(), 0);
    const results = await Promise.all([secondCookie, adminCookie].map((cookie) => request("PUT", "/assistant-settings", { ...settings, revision: 0 }, cookie)));
    assert.deepEqual(results.map((result) => result.statusCode).sort(), [200, 409]);
    assert.equal(await database.assistantSettings.count(), 1);
    assert.equal((await request("GET", "/assistant-settings")).json().settings.id, "clinic");
  });
  await t.test("prévia monta o prompt do formulário aberto, sem gravar, e exige sessão", async () => {
    const before = await database.assistantSettings.findUniqueOrThrow({ where: { id: "clinic" } });
    const versions = await database.contentVersion.count();
    const result = await request("POST", "/assistant-settings/preview", { ...settings, boundaries: "LIMITE_NAO_SALVO", tone: "" });
    assert.equal(result.statusCode, 200); assert.match(result.json().instructions, /LIMITE_NAO_SALVO/); assert.match(result.json().instructions, /Não diagnostique nem prescreva/);
    assert.deepEqual(await database.assistantSettings.findUniqueOrThrow({ where: { id: "clinic" } }), before);
    assert.equal(await database.contentVersion.count(), versions);
    assert.equal((await request("POST", "/assistant-settings/preview", settings, "")).statusCode, 401);
    assert.equal((await request("POST", "/assistant-settings/preview", { ...settings, revision: 1 })).statusCode, 400);
  });
  await t.test("assistente valida todos os limites e não aceita ID ou publicação enviados pelo navegador", async () => {
    for (const invalid of [{ ...settings, displayName: "" }, { ...settings, displayName: "x".repeat(81) }, { ...settings, introduction: " " },
      { ...settings, tone: "x".repeat(2001) }, { ...settings, boundaries: "x".repeat(4001) }, { ...settings, handoffTriggers: [] },
      { ...settings, handoffTriggers: Array(21).fill("Teste") }, { ...settings, handoffTriggers: ["x".repeat(301)] },
      { ...settings, handoffMessage: "x".repeat(3001) }, { ...settings, schedulingInstructions: "" }, { ...settings, id: "outra" }, { ...settings, published: true }]) {
      assert.equal((await request("PUT", "/assistant-settings", { ...invalid, revision: 1 })).statusCode, 400);
    }
    assert.equal((await request("PUT", "/assistant-settings", { ...settings, revision: -1 })).statusCode, 400);
    assert.equal((await request("PUT", "/assistant-settings", { ...settings, revision: 1.5 })).statusCode, 400);
  });
  await t.test("assistente rejeita revisão antiga e persiste após reabrir aplicação", async () => {
    const results = await Promise.all(["Tom da equipe", "Tom da administradora"].map((tone, index) =>
      request("PUT", "/assistant-settings", { ...settings, tone, revision: 1 }, index ? adminCookie : secondCookie)));
    assert.deepEqual(results.map((result) => result.statusCode).sort(), [200, 409]);
    const current = (await request("GET", "/assistant-settings")).json().settings;
    assert.equal(current.revision, 2); assert.equal((await request("PUT", "/assistant-settings", { ...settings, revision: 1 })).statusCode, 409);
    const recreated = makeApp();
    try {
      const result = await recreated.inject({ url: "/api/v1/assistant-settings", headers: { cookie: secondCookie } });
      assert.equal(result.statusCode, 200); assert.deepEqual(result.json().settings, current);
    } finally { await recreated.close(); }
  });
  await t.test("não publica nem chama IA; revogar sessões encerra o acesso", async () => {
    for (const cookie of [adminCookie, secondCookie]) {
      assert.equal((await request("POST", "/assistant-settings/publish", {}, cookie)).statusCode, 404);
    }
    await database.session.deleteMany({ where: { userId: admin.id } });
    assert.equal((await request("GET", "/assistant-settings")).statusCode, 401);
    assert.equal((await request("PUT", "/assistant-settings", { ...settings, revision: 2 })).statusCode, 401);
    assert.equal((await request("GET", "/assistant-settings", undefined, adminCookie)).statusCode, 401);
  });
});
