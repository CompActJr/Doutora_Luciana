import assert from "node:assert/strict";
import { test } from "node:test";
import { readEnvironment } from "../src/config/env.js";
import { disconnectWhatsapp, pairWhatsapp, readWhatsappStatus } from "../src/modules/whatsapp/status.js";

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

function evolutionFixture(state: string, qr: unknown = { base64: "data:image/png;base64,QUJD", code: "segredo-do-pareamento" }) {
  const calls: string[] = [];
  const control = { state, logoutStatus: 200 };
  const transport = (async (url: URL, init: RequestInit) => {
    calls.push(`${init.method ?? "GET"} ${url.pathname}`);
    if (url.pathname.startsWith("/instance/connect/")) return Response.json(qr);
    if (url.pathname.startsWith("/instance/logout/")) {
      if (control.logoutStatus === 200) control.state = "close";
      return Response.json({}, { status: control.logoutStatus });
    }
    return Response.json([{ name: "dra-teste", connectionStatus: control.state }]);
  }) as unknown as typeof fetch;
  return { calls, control, transport };
}

test("WhatsApp: QR Code sem repassar o código bruto; conexão aberta não é tocada", async () => {
  const env = readEnvironment(evolution);
  assert.deepEqual(await pairWhatsapp(env, evolutionFixture("close").transport), { state: "waiting", qrCode: "data:image/png;base64,QUJD" });
  assert.deepEqual(await pairWhatsapp(env, evolutionFixture("connecting", { count: 0 }).transport), { state: "waiting", qrCode: null });
  assert.deepEqual(await pairWhatsapp(env, evolutionFixture("close", { instance: { state: "open" } }).transport), { state: "connected", qrCode: null });
  const open = evolutionFixture("open");
  assert.deepEqual(await pairWhatsapp(env, open.transport), { state: "connected", qrCode: null });
  assert.deepEqual(open.calls, ["GET /instance/fetchInstances"]);
  await assert.rejects(pairWhatsapp(env, evolutionFixture("close", { base64: "https://exemplo.invalid/qr" }).transport), { statusCode: 503 });
  await assert.rejects(pairWhatsapp(readEnvironment(base), open.transport), { statusCode: 503 });
});

test("WhatsApp: desconectar confere o estado final", async () => {
  const env = readEnvironment(evolution);
  const open = evolutionFixture("open");
  await disconnectWhatsapp(env, open.transport);
  assert.ok(open.calls.includes("DELETE /instance/logout/dra-teste"));
  const refused = evolutionFixture("open"); refused.control.logoutStatus = 500;
  await assert.rejects(disconnectWhatsapp(env, refused.transport), { statusCode: 503 });
  const already = evolutionFixture("close"); already.control.logoutStatus = 400;
  await disconnectWhatsapp(env, already.transport);
  await assert.rejects(disconnectWhatsapp(readEnvironment(base), open.transport), { statusCode: 503 });
});
