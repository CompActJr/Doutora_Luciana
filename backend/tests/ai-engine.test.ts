import assert from "node:assert/strict";
import { test } from "node:test";
import type { ContentSnapshot } from "@dra/contracts";
import { contentForAi, handoffReason, handoffReasons, respond, selectContent } from "../src/modules/ai/engine.js";
import { aiReply } from "./fixtures/ai-reply.js";
import { buildInstructions } from "../src/modules/ai/instructions.js";

const meta = { revision: 1, createdAt: "", updatedAt: "", category: "Teste", isActive: true, reviewStatus: "reviewed" as const };
const response = (id: string, title: string, questionExamples: string[], answer: string) => ({ ...meta, id, title, questionExamples, answer, variations: [] });
const settings = { displayName: "Lia", introduction: "Olá, sou a Lia.", tone: "Acolhedor", boundaries: "Não avaliar fotos.", handoffTriggers: ["dor", "Reclama do atendimento"], handoffMessage: "A doutora responde por aqui.", schedulingInstructions: "Pergunte o melhor período." };
const snapshot: ContentSnapshot = { schemaVersion: 1, behaviorRules: [], assistant: { ...settings, id: "clinic", revision: 1, createdAt: "", updatedAt: "" },
  responses: [response("1", "Boas-vindas", ["Olá!"], "Oi! Procura uma informação ou uma consulta?"), response("2", "Consulta", ["Como funciona a consulta?"], "Começa com uma conversa."),
    { ...response("3", "Prótese em rascunho", ["Quanto custa a prótese?"], "RASCUNHO"), reviewStatus: "draft" }],
  knowledge: [{ ...meta, id: "9", title: "Sobre prótese", content: "Trabalhamos com prótese fixa." }, { ...meta, id: "8", title: "[EXEMPLO] Endereço", questionExamples: ["Onde fica a clínica?"], content: "Rua fictícia, 10." }] };
const user = (...texts: string[]) => texts.map((content) => ({ role: "user" as const, content }));
const ids = (...texts: string[]) => selectContent(snapshot, user(...texts)).map((item) => item.id);

test("busca ignora palavras comuns, reconhece flexões e usa só conteúdo revisado", () => {
  assert.deepEqual(ids("Quanto custa uma prótese?"), ["9"]);
  assert.deepEqual(ids("Vocês fazem próteses?"), ["9"]);
  assert.deepEqual(ids("Onde fica?"), ["8"], "exemplos de perguntas valem para os dois usos");
  assert.deepEqual(ids("Abre sábado?"), []);
  assert.equal(ids("Quero me consultar")[0], "2");
  assert.equal(ids("Como funciona a consulta?", "Sim")[0], "2", "resposta curta mantém o assunto");
  assert.equal(ids("Como funciona a consulta?", "E prótese?")[0], "9", "pergunta atual pesa mais");
});
test("encaminhamento direto reconhece pedidos por pessoa e palavras inteiras", () => {
  for (const text of ["Quero falar com alguém", "posso falar com a Dra?", "Prefiro conversar com uma pessoa", "quero falar com a equipe"]) assert.equal(handoffReason(text, settings.handoffTriggers), handoffReasons.person, text);
  assert.equal(handoffReason("Estou com dor", settings.handoffTriggers), "dor");
  for (const text of ["Queria falar com você sobre a doutora", "Moro em Salvador", "perdi meu computador", "Como funciona a consulta?"]) assert.equal(handoffReason(text, settings.handoffTriggers), null, text);
});
test("prompt reúne todos os campos, regras e limites fixos, sem equipe inexistente", async () => {
  const text = buildInstructions(settings, [{ text: "Não informar preços." }]);
  for (const part of [settings.displayName, settings.introduction, settings.tone, settings.boundaries, ...settings.handoffTriggers, settings.handoffMessage, settings.schedulingInstructions, "Não informar preços.", "Não diagnostique nem prescreva", "responder quase com estas palavras", "usar como informação"]) assert.ok(text.includes(part), part);
  const empty = buildInstructions({ ...settings, introduction: "", tone: " ", handoffTriggers: [] }, []);
  assert.ok(!empty.includes("# Tom de voz") && !empty.includes("# Regras definidas") && empty.includes("Não diagnostique nem prescreva"));
  let sent = "";
  await respond(snapshot, user("Como funciona a consulta?"), "openai", { model: "x", generate: async (input) => { sent = input.instructions; return aiReply("ok"); } });
  assert.equal(sent, buildInstructions(settings, []), "a prévia é idêntica ao texto enviado");
});
test("IA sinaliza o encaminhamento: paciente recebe o texto da doutora e o motivo só usa frases cadastradas", async () => {
  const ask = (raw: string) => respond(snapshot, user("Não gostei da última consulta"), "openai", { model: "x", generate: async (input) => { assert.equal(input.reply, true); return raw; } });
  const passed = await ask(aiReply("Vou avisar, sinto muito", "reclama do atendimento."));
  assert.equal(passed.content, settings.handoffMessage); assert.deepEqual(passed.handoff, { reason: "Reclama do atendimento" });
  assert.deepEqual((await ask(aiReply("x", "Paciente Fulano disse que sangrou"))).handoff, { reason: handoffReasons.other });
  assert.ok((await ask(aiReply(settings.handoffMessage))).handoff, "prometer a doutora sem marcar também encaminha");
  assert.equal((await ask(aiReply("Sinto muito."))).handoff, undefined);
  for (const invalid of ["texto solto", aiReply(" "), "{}"]) await assert.rejects(ask(invalid), (error: { statusCode?: number }) => error.statusCode === 503);
});
test("IA recebe a lista em uso inteira enquanto é pequena, com rótulos da tela e sem itens fora de uso", async () => {
  const all = (value: ContentSnapshot, text: string) => contentForAi(value, user(text)).map((item) => item.id);
  assert.deepEqual(all(snapshot, "Abre sábado?").sort(), ["1", "2", "8", "9"]);
  assert.equal(all(snapshot, "E prótese?")[0], "9");
  const big = { ...snapshot, knowledge: [...snapshot.knowledge, { ...meta, id: "7", title: "Texto longo", content: "x".repeat(12_000) }] };
  assert.deepEqual(all(big, "E prótese?"), ["9"]);
  let input = "";
  const answer = await respond(snapshot, user("Onde fica?"), "openai", { model: "x", generate: async (value) => { input = value.input; return aiReply("ok"); } });
  const sent = JSON.parse(input);
  assert.deepEqual(sent.assuntos[0], { assunto: "Endereço", como_o_paciente_pergunta: ["Onde fica a clínica?"], como_usar: "usar como informação", texto: "Rua fictícia, 10." });
  assert.equal(sent.conversa[0].content, "Onde fica?"); assert.ok(!input.includes("RASCUNHO"));
  assert.deepEqual(answer.sources?.map((item) => item.id), ["8"]);
});

test("saudação fica na primeira resposta e a continuação não repete a apresentação", async () => {
  const history = [...user("Oi"), {role:"assistant" as const, content:settings.introduction}, ...user("E a consulta?")];
  for (const greeting of [settings.introduction, "Oi!", "Olá!", "Bom dia,"]) {
    const result = await respond(snapshot, history, "openai", {model:"fake",generate:async input=>{
      assert.ok(!input.instructions.includes(settings.introduction));
      assert.match(input.instructions,/sem saudação/);
      return aiReply(greeting+" Começa com uma conversa.");
    }});
    assert.equal(result.content,"Começa com uma conversa.");
  }
});
