import assert from "node:assert/strict";
import { test } from "node:test";
import { readEnvironment } from "../src/config/env.js";
import { readWhatsappStatus } from "../src/modules/whatsapp/status.js";

const base = { NODE_ENV: "test", DATABASE_URL: "postgresql://x@localhost/x", BETTER_AUTH_SECRET: "x".repeat(32) };
const evolution = { ...base, EVOLUTION_API_URL: "http://evolution.invalid:8080", EVOLUTION_API_KEY: "chave-ficticia", WHATSAPP_TEST_ALLOWED_NUMBERS: "5511987654321" };
const reply = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test("WhatsApp: sem Evolution configurada fica indisponível sem consultar nada", async () => {
  let called = false;
  const status = await readWhatsappStatus(readEnvironment(base), (async () => { called = true; return new Response("[]"); }) as typeof fetch);
  assert.deepEqual(status, { provider: null, state: "unavailable", numberEnding: null, testMode: false });
  assert.equal(called, false);
});

test("WhatsApp: conectado mostra só o final do número; usa a chave e a instância", async () => {
  let request: { url: string; key: string | null } | undefined;
  const transport = (async (url: URL, init: RequestInit) => { request = { url: String(url), key: new Headers(init.headers).get("apikey") }; return new Response(JSON.stringify([{ name: "dra-teste", connectionStatus: "open", ownerJid: "5511912345678@s.whatsapp.net" }])); }) as unknown as typeof fetch;
  const status = await readWhatsappStatus(readEnvironment(evolution), transport);
  assert.deepEqual(status, { provider: "evolution", state: "connected", numberEnding: "5678", testMode: true });
  assert.equal(request?.url, "http://evolution.invalid:8080/instance/fetchInstances?instanceName=dra-teste");
  assert.equal(request?.key, "chave-ficticia");
});

test("WhatsApp: fechado, conectando, instância ausente e falha", async () => {
  const env = readEnvironment(evolution);
  assert.equal((await readWhatsappStatus(env, reply([{ name: "dra-teste", connectionStatus: "close", ownerJid: "5511912345678@s.whatsapp.net" }]))).state, "disconnected");
  assert.equal((await readWhatsappStatus(env, reply([{ name: "dra-teste", connectionStatus: "close", ownerJid: "5511912345678@s.whatsapp.net" }]))).numberEnding, null);
  assert.equal((await readWhatsappStatus(env, reply([{ name: "dra-teste", connectionStatus: "connecting" }]))).state, "connecting");
  assert.equal((await readWhatsappStatus(env, reply([{ name: "outra", connectionStatus: "open" }]))).state, "disconnected");
  for (const transport of [reply({}, 401), reply("não é lista"), (async () => { throw new Error("rede"); }) as typeof fetch]) {
    assert.deepEqual(await readWhatsappStatus(env, transport), { provider: "evolution", state: "unavailable", numberEnding: null, testMode: true });
  }
});
