import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { ContentSnapshot } from "@dra/contracts";
import { createApp } from "../../src/app.js";
import { readEnvironment } from "../../src/config/env.js";
import type { AiInput } from "../../src/modules/ai/provider.js";
import { createAuth } from "../../src/modules/auth/auth.js";
import { isAllowedNumber, mediaReplies } from "../../src/modules/automation/routes.js";
import { fingerprint } from "../../src/modules/content/versions.js";
import { AccessError } from "../../src/modules/users/service.js";
import { createDatabase } from "../../src/plugins/database.js";
import { asksForDoctor } from "../fixtures/agenda-model.js";
import { aiReply } from "../fixtures/ai-reply.js";
import { createTestOwner } from "../fixtures/owner.js";

test("lista de números: fecha por padrão e aceita variação do 9º dígito", () => {
  assert.equal(isAllowedNumber(undefined, "5511987654321"), false);
  assert.equal(isAllowedNumber("5511987654321", "5511987654321"), true);
  assert.equal(isAllowedNumber("551187654321", "5511987654321"), true);
  assert.equal(isAllowedNumber("5511987654321, 5521912345678", "552112345678"), true);
  assert.equal(isAllowedNumber("5511987654321", "5511987654320"), false);
  assert.throws(() => readEnvironment({ NODE_ENV: "test", DATABASE_URL: "postgresql://x@localhost/x", BETTER_AUTH_SECRET: "x".repeat(32), WHATSAPP_TEST_ALLOWED_NUMBERS: "+55 11 98765-4321" }));
});

test("WhatsApp de teste: só números liberados, só conteúdo Revisado da versão ativa", async (t) => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url, "Execute o runner de integração da raiz.");
  assert.match(new URL(url).pathname, /^\/dra_auth_test_[a-z0-9_]+$/);
  const database = createDatabase(url);
  const token = randomBytes(32).toString("hex");
  const allowed = "5511987654321";
  const env = readEnvironment({ NODE_ENV: "test", DATABASE_URL: url, BETTER_AUTH_SECRET: randomBytes(32).toString("hex"), N8N_SERVICE_TOKEN: token, WHATSAPP_TEST_ALLOWED_NUMBERS: allowed });
  const calls: AiInput[] = [];
  let failure: Error | undefined;
  let next = aiReply("Resposta fictícia para WhatsApp.");
  let during: (() => Promise<unknown>) | undefined;
  const provider = { model: "whatsapp-fixture", async generate(input: AiInput) { calls.push(input); if (failure) throw failure; const raw = asksForDoctor(input) ? aiReply("", "") : next; await during?.(); return raw; } };
  const services = { database, env, auth: createAuth(database, env), resetEmailEnabled: false, aiProvider: provider };
  const app = createApp({ logger: false, checkDatabase: async () => {}, authServices: services });
  const closed = createApp({ logger: false, checkDatabase: async () => {}, authServices: { ...services, env: { ...env, WHATSAPP_TEST_ALLOWED_NUMBERS: undefined } } });
  const previous = await database.contentRelease.findUnique({ where: { id: "clinic" } });
  await database.contentRelease.deleteMany();
  t.after(async () => {
    await app.close(); await closed.close();
    await database.whatsappHandoff.deleteMany(); await database.handoffAlert.deleteMany();
    if (previous) await database.contentRelease.upsert({ where: { id: "clinic" }, create: previous, update: { versionId: previous.versionId, revision: previous.revision } });
    else await database.contentRelease.deleteMany();
    await database.$disconnect();
  });
  const credentials = { email: "whatsapp-owner@example.invalid", password: randomBytes(24).toString("hex") };
  const owner = await createTestOwner(database, { name: "Doutora fictícia WhatsApp", ...credentials });
  const headers = { authorization: `Bearer ${token}` };
  const send = (payload: object, target = app) => target.inject({ method: "POST", url: "/api/v1/automation/whatsapp/reply", headers, payload });
  const message = { from: allowed, messageId: "MSG-1", text: "Qual o horário de atendimento?" };

  await t.test("exige token de serviço e corpo válido", async () => {
    assert.equal((await app.inject({ method: "POST", url: "/api/v1/automation/whatsapp/reply", payload: message })).statusCode, 401);
    assert.equal((await app.inject({ url: "/api/v1/whatsapp/status" })).statusCode, 401, "estado do WhatsApp exige sessão da doutora");
    assert.equal((await app.inject({ url: "/api/v1/whatsapp/status", headers })).statusCode, 401, "token do n8n não abre rotas do painel");
    for (const payload of [{ ...message, from: "+55 11 9" }, { ...message, text: "" }, { ...message, extra: true }]) assert.equal((await send(payload)).statusCode, 400);
  });

  await t.test("número fora da lista ou lista vazia: ignora sem chamar a IA", async () => {
    for (const [payload, target] of [[{ ...message, from: "5511900000000" }, app], [message, closed]] as const) {
      const response = await send(payload, target);
      assert.equal(response.statusCode, 200); assert.deepEqual(response.json(), { action: "ignore" });
    }
    assert.equal(calls.length, 0);
  });

  await t.test("áudio e imagem: resposta fixa pedindo texto, sem IA; número fora da lista segue ignorado", async () => {
    const audio = await send({ from: allowed, messageId: "AUD-1", media: "audio" });
    assert.equal(audio.statusCode, 200);
    assert.deepEqual(audio.json(), { action: "reply", text: mediaReplies.audio, versionId: null });
    assert.match(mediaReplies.audio, /não consigo escutar áudios/i);
    assert.match((await send({ from: allowed, messageId: "IMG-1", media: "image" })).json().text, /não consigo ver imagens/i);
    assert.deepEqual((await send({ from: "5511900000000", messageId: "AUD-2", media: "audio" })).json(), { action: "ignore" });
    assert.equal((await send({ from: allowed, messageId: "X", media: "gif" })).statusCode, 400);
    assert.equal(calls.length, 0);
  });

  await t.test("sem versão ativa: 409", async () => {
    assert.equal((await send(message)).statusCode, 409);
    assert.equal(calls.length, 0);
  });

  await t.test("responde com a versão ativa, excluindo rascunhos e inativos", async () => {
    const now = new Date().toISOString();
    const metadata = { revision: 1, createdAt: now, updatedAt: now };
    const response = (answer: string, isActive: boolean, reviewStatus: "reviewed" | "draft") => ({ ...metadata, id: randomUUID(), title: "Horário de atendimento", category: "Teste", questionExamples: ["Qual o horário?"], answer, variations: [], isActive, reviewStatus });
    const snapshot: ContentSnapshot = {
      schemaVersion: 1,
      responses: [response("HORARIO_REVISADO", true, "reviewed"), response("HORARIO_RASCUNHO", true, "draft"), response("HORARIO_INATIVO", false, "reviewed")],
      knowledge: [],
      assistant: { ...metadata, id: "clinic", displayName: "Assistente fictícia", introduction: "Olá", tone: "Cordial", boundaries: "Não inventar", handoffTriggers: ["Humano", "Quer marcar consulta e já informou nome, motivo e melhor período"], handoffMessage: "Fale com a doutora", schedulingInstructions: "Encaminhar" },
    };
    const version = await database.contentVersion.create({ data: { actorId: owner.id, fingerprint: fingerprint(snapshot), note: "Teste WhatsApp", snapshot: JSON.parse(JSON.stringify(snapshot)) } });
    await database.contentRelease.create({ data: { id: "clinic", versionId: version.id } });
    const result = await send({ ...message, from: "551187654321", history: [{ role: "user", content: "Oi" }, { role: "assistant", content: "Olá!" }] });
    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.json(), { action: "reply", text: "Resposta fictícia para WhatsApp.", versionId: version.id });
    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.match(call.instructions, /WhatsApp/);
    assert.ok(call.input.includes("HORARIO_REVISADO"));
    assert.ok(!call.input.includes("HORARIO_RASCUNHO") && !call.input.includes("HORARIO_INATIVO"));
    assert.ok(call.input.includes("Olá!"), "histórico enviado pelo n8n chega à IA");
  });

  await t.test("pedido por uma pessoa encaminha; falha da IA vira 503 sem detalhes", async () => {
    const handoff = await send({ ...message, text: "Quero falar com um humano" });
    assert.deepEqual(handoff.json(), { action: "reply", text: "Olá\n\nFale com a doutora", versionId: handoff.json().versionId, handoff: true }, "sem número cadastrado não há aviso por WhatsApp");
    assert.equal(calls.length, 2);
    await database.whatsappHandoff.deleteMany();
    failure = new AccessError(503, "Não foi possível obter uma resposta da IA.");
    const failed = await send(message);
    assert.equal(failed.statusCode, 503); assert.ok(!failed.body.includes(token));
    assert.equal(await database.whatsappHandoff.count(), 0);
    failure = undefined;
  });

  await t.test("encaminhar pausa só aquele paciente, avisa a doutora e retoma por inatividade", async () => {
    const origin = env.APP_ORIGIN;
    // Origem fictícia por suíte para não acumular logins de outras suítes no mesmo IP.
    const login = await app.inject({ remoteAddress: "192.0.2.72", method: "POST", url: "/api/v1/auth/sign-in/email", headers: { origin, "content-type": "application/json" }, payload: credentials });
    assert.equal(login.statusCode, 200);
    const cookie = [login.headers["set-cookie"]].flat().map((value) => String(value).split(";")[0]).join("; ");
    const panel = async (method: "GET" | "POST" | "PUT", path: string, payload?: object) => app.inject({ method, url: `/api/v1/handoffs${path}`, headers: { cookie, ...(payload ? { origin, "content-type": "application/json" } : {}) }, payload });
    assert.equal((await app.inject({ url: "/api/v1/handoffs" })).statusCode, 401);
    assert.equal((await app.inject({ url: "/api/v1/handoffs", headers })).statusCode, 401, "token do n8n não abre a lista");
    assert.equal((await panel("PUT", "/alert", { phone: "98765" })).statusCode, 400);
    assert.deepEqual((await panel("PUT", "/alert", { phone: "(21) 91234-5678" })).json(), { alertPhone: "5521912345678" });

    assert.equal((await panel("GET","")).json().resumeMinutes,1440);
    for (const body of [{minutes:0},{minutes:1.5},{minutes:43201},{hours:2}]) assert.equal((await panel("PUT","/resume",body)).statusCode,400);
    assert.equal((await app.inject({method:"PUT",url:"/api/v1/handoffs/resume",headers:{origin},payload:{minutes:5}})).statusCode,401);
    const trigger="Quer marcar consulta e já informou nome, motivo e melhor período";
    for(let i=0;i<3;i++){
      next=aiReply("",trigger);
      const booking=(await send({...message,messageId:"booking-"+i,text:"Sou Ana fictícia, quero marcar uma limpeza à tarde."})).json();
      assert.ok(booking.handoff&&booking.alert); assert.match(booking.alert.text,/Assunto: Agendamento/); assert.doesNotMatch(booking.alert.text,/limpeza/i);
      assert.equal(booking.text,"Olá\n\nFale com a doutora");
      assert.ok(calls.at(-1)?.instructions.includes(trigger));
      assert.equal((await database.whatsappHandoff.findFirstOrThrow()).reason,trigger);
      await database.whatsappHandoff.deleteMany();
    }
    next = aiReply("", "humano");
    const before = calls.length;
    const passed = (await send({ ...message, name: "Ana\n\u202Efictícia", text: "Quero reclamar" })).json();
    assert.equal(passed.text, "Olá\n\nFale com a doutora"); assert.equal(passed.handoff, true);
    assert.equal(passed.alert.number, "5521912345678");
    assert.match(passed.alert.text, /Ana fictícia \(final 4321\)/);
    assert.ok(!passed.alert.text.includes(allowed) && !passed.alert.text.includes("Humano"), "aviso sem número completo nem motivo");
    assert.deepEqual((await panel("GET","")).json(),{resumeMinutes:1440,pauseEnabled:true,alertPhone:"5521912345678"});
    assert.doesNotMatch(passed.alert.text,/conversas|devolver/i);
    let items = await database.whatsappHandoff.findMany();
    assert.equal(items.length, 1); assert.equal(items[0].reason, "Humano"); assert.equal(items[0].alertSentAt, null);
    assert.equal(passed.alert.id, items[0].id);
    const stored = JSON.stringify(await database.whatsappHandoff.findMany());
    assert.ok(!stored.includes("reclamar"), "texto do paciente não é guardado");

    const confirm = `/api/v1/automation/whatsapp/alerts/${items[0].id}/sent`;
    assert.equal((await app.inject({ method: "POST", url: confirm, payload: {} })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: confirm, headers, payload: {} })).statusCode, 200);

    // Pausada: nem texto, nem áudio, nem o mesmo número sem o 9º dígito recebem resposta.
    for (const payload of [message, { from: allowed, messageId: "AUD-P", media: "audio" }, { ...message, from: "551187654321" }]) assert.deepEqual((await send(payload)).json(), { action: "ignore" });
    assert.equal(calls.length, before + 1, "IA não é chamada durante a pausa");
    items = await database.whatsappHandoff.findMany();
    assert.ok(items[0].alertSentAt && items[0].lastMessageAt);

    // Sem repetição durante a mesma pausa.
    await database.whatsappHandoff.updateMany({ data: { alertRequestedAt: new Date(Date.now() - 13 * 3_600_000) } });
    const reminder = (await send(message)).json();
    assert.equal(reminder.action, "ignore"); assert.equal(reminder.alert,undefined);
    assert.deepEqual((await send(message)).json(), { action: "ignore" });

    next = aiReply("Voltei a responder.");
    assert.equal((await panel("POST", "/"+items[0].id+"/release", {})).statusCode,404);
    await database.whatsappHandoff.updateMany({data:{resumeAt:new Date(Date.now()-1)}});
    assert.equal((await send(message)).json().text, "Voltei a responder.");

    const opened = (await send({...message,text:"Quero falar com um humano"})).json();
    assert.ok(opened.handoff);
    const id = opened.alert.id;
    await database.whatsappHandoff.update({where:{id},data:{createdAt:new Date(Date.now()-3*3600000)}});
    assert.equal((await panel("PUT","/resume",{minutes:120})).json().resumeMinutes,120);
    assert.equal(await database.whatsappHandoff.count({where:{resumeAt:{gt:new Date()}}}),0);
    assert.equal((await panel("PUT","/resume",{minutes:2190})).json().resumeMinutes,2190);
    assert.equal((await send(message)).json().text,"Voltei a responder.");
    const reopened = (await send({...message,text:"Quero falar com um humano"})).json();
    assert.notEqual(reopened.alert.id,id);
    const active = await database.whatsappHandoff.findFirstOrThrow();
    assert.equal(+active.resumeAt - +active.createdAt,2190*60000);
    await database.whatsappHandoff.deleteMany();
    await panel("PUT","/resume",{minutes:1440});

    // Pausa desligada: o encaminhamento avisa a doutora e a assistente segue respondendo.
    await database.whatsappHandoff.create({ data: { phone: allowed, phoneKey: "551187654321", reason: "Humano" } });
    assert.equal((await panel("PUT","/pause",{enabled:"no"})).statusCode,400);
    assert.equal((await app.inject({method:"PUT",url:"/api/v1/handoffs/pause",headers:{origin},payload:{enabled:false}})).statusCode,401);
    assert.deepEqual((await panel("PUT","/pause",{enabled:false})).json(),{pauseEnabled:false});
    assert.equal((await panel("GET","")).json().pauseEnabled,false);
    assert.equal(await database.whatsappHandoff.count({where:{resumeAt:{gt:new Date()}}}),0,"desligar libera as pausas em curso");
    const free = (await send({...message,text:"Quero falar com um humano"})).json();
    assert.ok(free.handoff && free.alert); assert.match(free.alert.text,/continua respondendo/);
    assert.equal((await send(message)).json().text,"Voltei a responder.","sem pausa depois de encaminhar");
    const again = (await send({...message,text:"Quero falar com um humano"})).json();
    assert.match(again.text,/Já encaminhei/); assert.equal(again.alert,undefined);
    assert.deepEqual((await panel("PUT","/pause",{enabled:true})).json(),{pauseEnabled:true});
    assert.equal((await send(message)).json().text,"Voltei a responder.","religar não silencia quem foi encaminhado sem pausa");
    await database.whatsappHandoff.deleteMany();

    // Resposta que já estava sendo escrita quando a conversa passou não sai.
    during = async () => { during = undefined; await database.whatsappHandoff.create({ data: { phone: allowed, phoneKey: "551187654321", reason: "Humano" } }); };
    assert.deepEqual((await send(message)).json(), { action: "ignore" });
    await database.whatsappHandoff.deleteMany();
    // Duas mensagens simultâneas que encaminham: uma resposta e um aviso.
    const both = await Promise.all([1, 2].map((n) => send({ ...message, messageId: `S-${n}`, text: "Quero falar com um humano" })));
    assert.deepEqual(both.map((item) => item.json().action).sort(), ["ignore", "reply"]);
    assert.equal(both.filter((item) => item.json().alert).length, 1);
    assert.deepEqual((await panel("PUT", "/alert", { phone: "" })).json(), { alertPhone: null });
  });
});
