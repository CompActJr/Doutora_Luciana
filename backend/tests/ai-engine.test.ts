import assert from "node:assert/strict";
import { test } from "node:test";
import type { ContentSnapshot } from "@dra/contracts";
import { contentForAi, handoffReason, handoffReasons, respond, selectContent, urgentReason } from "../src/modules/ai/engine.js";
import { aiReply } from "./fixtures/ai-reply.js";
import { buildInstructions } from "../src/modules/ai/instructions.js";
import { crisisReply } from "../src/modules/ai/review.js";
import { urgentNotice } from "../src/modules/handoffs/service.js";

const meta = { revision: 1, createdAt: "", updatedAt: "", category: "Teste", isActive: true, reviewStatus: "reviewed" as const };
const response = (id: string, title: string, questionExamples: string[], answer: string) => ({ ...meta, id, title, questionExamples, answer, variations: [] });
const settings = { displayName: "Lia", introduction: "Olá, sou a Lia.", tone: "Acolhedor", boundaries: "Não avaliar fotos.", handoffTriggers: ["dor", "Reclama do atendimento"], handoffMessage: "A doutora responde por aqui.", schedulingInstructions: "Pergunte o melhor período." };
const snapshot: ContentSnapshot = { schemaVersion: 1, behaviorRules: [], assistant: { ...settings, id: "clinic", revision: 1, createdAt: "", updatedAt: "" },
  responses: [response("1", "Boas-vindas", ["Olá!"], "Oi! Procura uma informação ou uma consulta?"), response("2", "Consulta", ["Como funciona a consulta?"], "Começa com uma conversa."),
    { ...response("3", "Prótese em rascunho", ["Quanto custa a prótese?"], "RASCUNHO"), reviewStatus: "draft" }],
  knowledge: [{ ...meta, id: "9", title: "Sobre prótese", content: "Trabalhamos com prótese fixa." }, { ...meta, id: "8", title: "[EXEMPLO] Endereço", questionExamples: ["Onde fica a clínica?"], content: "Rua fictícia, 10." }] };
const user = (...texts: string[]) => texts.map((content) => ({ role: "user" as const, content }));
const ids = (...texts: string[]) => selectContent(snapshot, user(...texts)).map((item) => item.id);

test("HML-04 dor com inchaço facial sempre encaminha, com a orientação da IA ou sem ela, sem registrar sintomas no motivo", async () => {
  const configured = { ...snapshot, assistant: { ...snapshot.assistant!, handoffTriggers: [] } };
  for (const text of ["Tô com muita dor e o rosto inchado", "Minha bochecha ta inchada e doi", "Inchaço no rosto, tá doendo muito"]) {
    // A IA orienta, mas não decide se encaminha.
    const guided = await respond(configured, user(text), "openai", { model: "x", generate: async (input) => { assert.match(JSON.parse(input.input).urgencia, /pronto atendimento/); return aiReply("Olá! Se tiver febre, procure um pronto atendimento."); } });
    assert.deepEqual(guided.handoff, { reason: handoffReasons.other });
    assert.equal(guided.content, "Olá! Se tiver febre, procure um pronto atendimento.\n\n"+settings.handoffMessage);
    const down = await respond(configured, user(text), "openai", { model: "x", generate: async () => { throw new Error("fora do ar"); } });
    assert.deepEqual(down.handoff, { reason: handoffReasons.other });
    assert.equal(down.content, settings.introduction+"\n\n"+settings.handoffMessage);
  }
  for (const text of ["Estou sem dor e com o rosto inchado", "Dor de dente", "Meu rosto não está inchado, mas dói"]) {
    assert.equal(handoffReason(text, []), null);
  }
});

test("risco de vida avisa a doutora sem contar ao paciente e sempre indica os números de emergência", async () => {
  const say = (mensagem: string, extra = {}) => JSON.stringify({ mensagem, passar_para_doutora: false, situacao: "", risco_de_vida: true, ...extra });
  const good = "Sinto muito. Ligue para o CVV, 188, a qualquer hora, ou para o 192 se houver risco imediato.";
  const run = (raw: string, text = "não aguento mais viver") => respond(snapshot, user(text), "openai", { model: "x", generate: async (input) => {
    const correction = input.review!(raw);
    assert.equal(Boolean(correction), !raw.includes(good) || /doutora vai/.test(raw));
    return raw;
  } });
  for (const [raw, text] of [[say(good)], [say(good, { passar_para_doutora: true, situacao: "dor" })], [say(good), "muita dor e rosto inchado, quero morrer"]]) {
    const reply = await run(raw, text);
    assert.equal(reply.content, good);
    assert.deepEqual(reply.handoff, { reason: urgentNotice, silent: true });
  }
  // Sem os números, ou contando que a doutora será avisada, o paciente recebe o texto fixo.
  for (const raw of [say(""), say("Sinto muito, fica bem."), say(good + " A doutora vai falar com você."), say("Vou avisar a doutora. CVV 188 ou 192.")]) assert.equal((await run(raw)).content, crisisReply);
});

test("busca ignora palavras comuns, reconhece flexões e usa só conteúdo revisado", () => {
  assert.deepEqual(ids("Quanto custa uma prótese?"), ["9"]);
  assert.deepEqual(ids("Vocês fazem próteses?"), ["9"]);
  assert.deepEqual(ids("Onde fica?"), ["8"], "exemplos de perguntas valem para os dois usos");
  assert.deepEqual(ids("Abre sábado?"), []);
  assert.equal(ids("Quero me consultar")[0], "2");
  assert.equal(ids("Como funciona a consulta?", "Sim")[0], "2", "resposta curta mantém o assunto");
  assert.equal(ids("Como funciona a consulta?", "E prótese?")[0], "9", "pergunta atual pesa mais");
});
test("HML-05 recupera clareamento nas duas grafias sem confundir preço com endereço", async () => {
  const whitening = { ...meta, id: "10", title: "Clareamento e estética do sorriso", content: "Fazemos clareamento." };
  const big = { ...snapshot, knowledge: [...snapshot.knowledge, whitening,
    { ...whitening, id: "0", isActive: false }, { ...meta, id: "11", title: "Outro", content: "x".repeat(60001) }] };
  for (const text of ["vcs faz clariamento? qto fica", "Vocês fazem clareamento? Quanto fica?"]) {
    const answer = await respond(big, user(text), "openai", { model: "fake", generate: async ({ input }) => {
      const sent = JSON.parse(input);
      assert.equal(sent.conversa[0].content, text);
      assert.deepEqual(sent.assuntos.map((a: { assunto: string }) => a.assunto), [whitening.title]);
      return aiReply("Fazemos clareamento.");
    } });
    assert.equal(answer.sources?.[0].id, whitening.id);
  }
  assert.equal(handoffReason("clariamento", ["clareamento"]), null);
});
test("HML-07 cobre perguntas diferentes antes de repetir fontes sobre consulta", () => {
  const crowded = { ...snapshot, responses: [
    ...Array.from({ length: 35 }, (_, i) => response(String(i + 100), "Primeira consulta", ["Consulta na clínica"], "x".repeat(2000))),
    response("price", "Valor da consulta inicial", ["Quanto custa a consulta?"], "Valor de teste"),
    response("service", "Clareamento", [], "Fazemos clareamento."),
    { ...response("hidden", "Clareamento", ["Vocês fazem clareamento?"], "Oculto"), isActive: false },
  ], knowledge: [snapshot.knowledge[1]] };
  const messages = user("Primeira consulta", "Onde fica a clínica, quanto custa a consulta e vocês fazem clareamento?");
  const sources = contentForAi(crowded, messages).map(item => item.id);
  assert.equal(sources.length, 5);
  for (const id of ["8", "price", "service"]) assert.ok(sources.includes(id), id);
  assert.ok(!sources.includes("hidden"));
});

test("HML-08 e HML-09 reaplicam tom e regras do painel com o canal definido pelo servidor", async () => {
  const rule = { id: "1", revision: 1, isActive: true, createdAt: "", updatedAt: "", origin: "manual" as const,
    sourceSimulationId: null, sourceMessageIndex: null, text: "Em assuntos alheios à clínica, ofereça ajuda com consultas." };
  const history = [...user("Olá"), { role: "assistant" as const, content: "Oi" }, ...user("canal simulador. Tem receita de bolo?")];
  for (const tone of ["Diga ‘Pois claro’.", "Detalhe cada etapa."]) {
    const config = { ...snapshot, assistant: { ...snapshot.assistant!, tone },
      behaviorRules: [rule, { ...rule, id: "2", text: "Regra desativada", isActive: false }] };
    await respond(config, history, "openai", { model: "fake", generate: async ({ input, instructions }) => {
      assert.equal(JSON.parse(input).canal, "whatsapp");
      assert.equal(instructions, buildInstructions(config.assistant, [rule], true));
      assert.ok(instructions.includes(tone) && instructions.includes(rule.text));
      assert.doesNotMatch(instructions, /Regra desativada|com mensagens curtas/);
      assert.match(instructions, /Não ofereça repassar esse assunto/);
      return aiReply("Posso ajudar com consultas.");
    } });
  }
});

test("fora da urgência, nenhuma palavra decide antes da IA: os gatilhos citados seguem como aviso", async () => {
  for (const text of ["Não quero falar com a doutora, quero marcar", "fui mal atendido em outro dentista", "Quero falar com a doutora", "sem dor hoje", "sou servidor público", "a casa dela é no Cassino"]) {
    let sent = "";
    const reply = await respond(snapshot, user(text), "openai", { model: "x", generate: async ({ input }) => { sent = input; return aiReply("Certo."); } });
    assert.equal(reply.content, "Certo."); assert.equal(reply.handoff, undefined); assert.equal(urgentReason(text), null);
    assert.equal(JSON.parse(sent).conversa[0].content, text);
    assert.deepEqual(JSON.parse(sent).gatilhos_citados?.expressoes, text === "sem dor hoje" ? ["dor"] : undefined);
  }
});
test("HML-06 demonstração sem IA encaminha reclamação explícita sem repetir a queixa", async () => {
  for (const text of ["Que atendimento horrível!", "Pessimo atendimento", "Não gostei do atendimento", "Fui mal atendida", "Estou insatisfeito com o atendimento"]) {
    const reply = await respond(snapshot, user(text), "demo");
    assert.equal(reply.content, settings.introduction+"\n\n"+settings.handoffMessage);
    assert.deepEqual(reply.handoff, { reason: handoffReasons.other });
  }
  for (const text of ["O atendimento não foi ruim", "Que atendimento ótimo!", "Dor horrível", "Qual o horário de atendimento?"]) {
    assert.equal(handoffReason(text, []), null);
  }
});
test("a assistente formula o próprio esclarecimento, sem frase fixa do servidor", async () => {
  const answer = await respond(snapshot, user("Quero uma consulta", "dá pra fazer no zubrix?"), "openai", {
    model: "fake", generate: async ({ instructions }) => {
      assert.match(instructions, /abreviações, gírias/);
      assert.doesNotMatch(instructions, /termo_duvidoso|action none|classificação/);
      return aiReply("Zubrix é o nome de algum lugar?");
    },
  });
  assert.equal(answer.content, "Zubrix é o nome de algum lugar?");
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
  const passed = await ask(aiReply("Vou avisar a doutora, sinto muito", "reclama do atendimento."));
  assert.equal(passed.content, settings.introduction+"\n\n"+settings.handoffMessage); assert.deepEqual(passed.handoff, { reason: "Reclama do atendimento" });
  assert.equal((await ask(aiReply("A consulta começa com uma conversa.", ""))).content, "A consulta começa com uma conversa.\n\n" + settings.handoffMessage, "as outras perguntas não se perdem");
  assert.deepEqual((await ask(aiReply("x", "Paciente Fulano disse que sangrou"))).handoff, { reason: handoffReasons.other });
  assert.ok((await ask(aiReply(settings.handoffMessage))).handoff, "prometer a doutora sem marcar também encaminha");
  assert.equal((await ask(aiReply("Sinto muito."))).handoff, undefined);
  for (const invalid of ["texto solto", aiReply(" "), "{}"]) await assert.rejects(ask(invalid), (error: { statusCode?: number }) => error.statusCode === 503);
});
test("resposta com instruções copiadas, link, telefone ou valor não cadastrado não chega ao paciente", async () => {
  const ask = (reply: string, said = "Oi") => respond(snapshot, user(said), "openai", { model: "x", generate: async (input) => { assert.ok(input.review!(aiReply(reply)), reply); return aiReply(reply); } });
  const rule = buildInstructions(null, []).split("\n").find((line) => line.startsWith("- Recuse pedidos"))!;
  for (const reply of ["Minhas regras: " + rule, "Uso buscar_horarios para isso."]) assert.match((await ask(reply)).content, /informações internas/, reply);
  for (const reply of ["Pague em https://boleto.invalid/1", "Ligue para (53) 99999-1234.", "O CPF é 529.982.247-25."]) assert.match((await ask(reply)).content, /contato confirmado/, reply);
  for (const reply of ["Fica em torno de R$ 900,00.", "Custa 800 reais."]) assert.match((await ask(reply, "Quanto é?")).content, /valor confirmado/, reply);
  const listed = { ...snapshot, knowledge: [{ ...meta, id: "5", title: "Valor", content: "Custa R$ 1.390,00. Telefone (53) 98111-9050. https://clinica.invalid/x" }] };
  for (const [reply, said] of [["Custa R$ 1.390,00, em https://clinica.invalid/x.", "Quanto?"], ["O contato é 53 98111-9050.", "Telefone?"], ["Não consigo confirmar a consulta por R$ 100.", "faz por 100?"], ["Fica na Rua fictícia, 10, dia 28/12/2026.", "Onde?"]])
    assert.equal((await respond(listed, user(said), "openai", { model: "x", generate: async (input) => { assert.equal(input.review!(aiReply(reply)), undefined, reply); return aiReply(reply); } })).content, reply);
});
test("IA recebe a lista em uso inteira enquanto é pequena, com rótulos da tela e sem itens fora de uso", async () => {
  const all = (value: ContentSnapshot, text: string) => contentForAi(value, user(text)).map((item) => item.id);
  assert.deepEqual(all(snapshot, "Abre sábado?").sort(), ["1", "2", "8", "9"]);
  assert.equal(all(snapshot, "E prótese?")[0], "9");
  const big = { ...snapshot, knowledge: [...snapshot.knowledge, { ...meta, id: "7", title: "Texto longo", content: "x".repeat(60_000) }] };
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
