import assert from "node:assert/strict";
import { test } from "node:test";
import type { ContentSnapshot, SimulationMessage } from "@dra/contracts";
import { readEnvironment } from "../src/config/env.js";
import { buildInstructions } from "../src/modules/ai/instructions.js";
import { createAiProvider, type AiInput, type AiTool } from "../src/modules/ai/provider.js";
import { reviewReply } from "../src/modules/ai/review.js";
import { continueAfter, converse } from "../src/modules/automation/conversation.js";
import { NoticeExpired, type createScheduling } from "../src/modules/automation/scheduling.js";
import { AccessError } from "../src/modules/users/service.js";
import { aiReply } from "./fixtures/ai-reply.js";

const env = { ...readEnvironment({ NODE_ENV: "test", DATABASE_URL: "postgresql://x@localhost/x", BETTER_AUTH_SECRET: "x".repeat(32) }), OPENAI_API_KEY: "fixture", OPENAI_MODEL: "fixture-model" };
const message = (text: string) => ({ type: "message", content: [{ type: "output_text", text }] });
const call = (name: string, args: string, id = "c1") => ({ type: "function_call", id: "fc_" + id, call_id: id, name, arguments: args });
function transport(outputs: unknown[][]) {
  const bodies: Record<string, unknown>[] = [];
  return { bodies, fetch: (async (_url, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return Response.json({ status: "completed", output: outputs[Math.min(bodies.length, outputs.length) - 1] });
  }) as typeof fetch };
}
const tool = (run: AiTool["run"]): AiTool => ({ name: "buscar", description: "Busca", parameters: { type: "object", properties: {}, required: [], additionalProperties: false }, run });

test("provedor executa as ferramentas e devolve a saída inteira na ordem, sem armazenar na OpenAI", async () => {
  const http = transport([[{ type: "reasoning", encrypted_content: "x" }, call("buscar", '{"a":1}'), call("outra", "{}", "c2"), call("buscar", "{", "c3")], [message("pronto")]]);
  const received: unknown[] = [];
  const text = await createAiProvider(env, http.fetch)!.generate({ instructions: "i", input: "oi", reply: true, tools: [tool(async (args) => { received.push(args); return { ok: true }; })] });
  assert.equal(text, "pronto"); assert.deepEqual(received, [{ a: 1 }]);
  assert.equal(http.bodies[0].store, false); assert.equal(http.bodies[0].input, "oi");
  assert.deepEqual(http.bodies[0].tools, [{ type: "function", name: "buscar", description: "Busca", parameters: tool(async () => 0).parameters, strict: true }]);
  const items = http.bodies[1].input as { type?: string; role?: string; call_id?: string; output?: string }[];
  assert.deepEqual(items.map((item) => item.type ?? item.role), ["user", "reasoning", "function_call", "function_call", "function_call", "function_call_output", "function_call_output", "function_call_output"]);
  assert.equal(items[5].output, '{"ok":true}'); assert.match(items[6].output!, /inexistente/); assert.match(items[7].output!, /inválidos/);
});
test("provedor limita as rodadas de ferramentas e exige resposta no fim", async () => {
  let runs = 0;
  const http = transport([...Array.from({ length: 6 }, () => [call("buscar", "{}")]), [message("fim")]]);
  assert.equal(await createAiProvider(env, http.fetch)!.generate({ instructions: "", input: "", tools: [tool(async () => { runs++; return {}; })] }), "fim");
  assert.equal(runs, 6); assert.equal(http.bodies[5].tool_choice, undefined); assert.equal(http.bodies[6].tool_choice, "none");
  const stuck = transport([[call("buscar", "{}")]]);
  await assert.rejects(createAiProvider(env, stuck.fetch)!.generate({ instructions: "", input: "", tools: [tool(async () => ({}))] }), { statusCode: 503 });
  assert.equal(stuck.bodies.length, 7);
});
test("provedor pede uma única correção da resposta final", async () => {
  const http = transport([[message("ruim")], [message("ainda ruim")]]);
  assert.equal(await createAiProvider(env, http.fetch)!.generate({ instructions: "", input: "x", review: () => "Corrija." }), "ainda ruim");
  assert.equal(http.bodies.length, 2);
  assert.deepEqual((http.bodies[1].input as unknown[]).at(-1), { role: "user", content: "Corrija." });
});

test("conferência barra horários inventados, ações não feitas e promessas sem aviso", () => {
  const known = '{"horarios":["14:00","15:30"],"inicio":"2026-12-28T09:00","expediente":["08:30 às 12:00"]}';
  const kind = (text: string, said = "") => reviewReply(text, { known, said })?.kind;
  for (const text of ["Tenho às 14h ou 15h30.", "Segunda, 28/12, às 9h.", "Atendemos das 8h30 às 12h.", "A consulta dura 1h30.", "Avise com 24h de antecedência.", "Avise com 12h de antecedência.", "São 90 minutos."]) assert.equal(kind(text), undefined, text);
  for (const text of ["Tenho às 16h.", "Pode ser 10:30?", "Às 17h30 está livre."]) assert.equal(kind(text), "clock", text);
  assert.equal(kind("Às 17h30 não consigo.", "tem as 17 e 30?"), undefined);
  assert.equal(kind("Às 15h não consigo.", "pode ser 3 da tarde?"), undefined);
  for (const text of ["Agendei sua consulta.", "Prontinho, consulta marcada!", "Consulta cancelada com sucesso."]) assert.equal(kind(text), "claim", text);
  for (const text of ["Não agendei nada ainda.", "Sua consulta está marcada para segunda.", "Quer que eu cancele?"]) assert.equal(kind(text), undefined, text);
  assert.equal(kind("Vou avisar a Dra. Luciana."), "promise");
  assert.equal(reviewReply("Já avisei a doutora.", { said: "", forwarded: true }), undefined);
  for (const text of ["Quer que eu deixe para a Dra. Luciana?", "Vou passar os horários da Dra. Luciana."]) assert.equal(kind(text), undefined, text);
  assert.equal(kind("Veja https://calendar.app.google/x"), "link");
});

const snapshot: ContentSnapshot = { schemaVersion: 1, responses: [], knowledge: [], behaviorRules: [], assistant: { id: "clinic", revision: 1, createdAt: "", updatedAt: "", displayName: "Lia", introduction: "Olá, sou a Lia.", tone: "Curto", boundaries: "Nada", handoffTriggers: ["Humano"], handoffMessage: "A doutora responde por aqui.", schedulingInstructions: "Pergunte o período." } };
type Scheduling = ReturnType<typeof createScheduling>;
const id = "google-id-privado";
const listed = { needsName: false, visibleVersions: [{ id, etag: "e1" }], today: "2026-12-22", timeZone: "America/Sao_Paulo", appointments: [{ id, start: "2026-12-28T13:00:00Z", site: "pelotas", status: "waiting" }] };
const scheduling = (parts: Partial<Record<keyof Scheduling, unknown>>) => ({ context: async () => listed, availability: async () => ({}), prepare: async () => ({ problem: {} }), commit: async () => { throw new Error("A conversa nunca grava"); }, ...parts }) as unknown as Scheduling;
const run = (input: AiInput, name: string, args: object) => input.tools!.find((item) => item.name === name)!.run(args) as Promise<Record<string, unknown>>;
const talk = (said: string | SimulationMessage[], parts: Parameters<typeof scheduling>[0], generate: (input: AiInput) => Promise<string>, errors: unknown[] = []) => converse({
  snapshot, messages: typeof said === "string" ? [{ role: "user", content: said }] : said, provider: { model: "fake", generate }, onError: (error) => errors.push(error),
  agenda: { scheduling: scheduling(parts), owner: "dono", operationId: "op" } });

test("IA recebe só referências temporárias, precisa listar antes de alterar e não alcança IDs diretos", async () => {
  const requests: { eventId: string; visibleVersions: unknown }[] = [];
  const pending = { action: "cancel" };
  const change = { tipo: "cancelar", inicio: null, depois_de_confirmar: null };
  const result = await talk("Quero cancelar", { prepare: async (request: never) => { requests.push(request); return { text: "Você confirma?", pending }; } }, async (input) => {
    assert.match(String((await run(input, "preparar_alteracao", { ...change, consulta: "consulta_1" })).erro), /ver_consultas/);
    const list = await run(input, "ver_consultas", { nome_completo: null });
    assert.deepEqual(list.consultas, [{ consulta: "consulta_1", inicio: "2026-12-28T10:00", dia_semana: "segunda-feira", cidade: "pelotas", situacao: "marcada" }]);
    for (const consulta of [id, "consulta_2", "consulta_0"]) assert.ok((await run(input, "preparar_alteracao", { ...change, consulta })).erro);
    assert.equal((await run(input, "preparar_alteracao", { ...change, consulta: "consulta_1" })).preparado, true);
    assert.ok(!JSON.stringify([input.input, input.instructions, list]).includes(id));
    return aiReply("");
  });
  assert.equal(requests.length, 1); assert.equal(requests[0].eventId, id); assert.deepEqual(requests[0].visibleVersions, listed.visibleVersions);
  assert.equal(result.answer.content, "Você confirma?"); assert.equal(result.pending, pending);
});
test("nome do agendamento precisa ter sido escrito pelo paciente", async () => {
  const names: string[] = [];
  await talk("sou a joao pedro, e minha mãe é Ana Lúcia Teste", { prepare: async ({ name }: { name: string }) => { names.push(name); return { problem: {} }; } }, async (input) => {
    const book = (nome: string) => run(input, "preparar_agendamento", { nome, cidade: "pelotas", primeira_consulta: false, inicio: "2026-12-28T10:00", depois_de_confirmar: null });
    for (const nome of ["", "Maria", "Ana Silva", "https://x.invalid", "Ana 123"]) assert.equal((await book(nome)).falta, "nome", nome);
    await book("João Pedro"); await book("Ana Lucia Teste");
    return aiReply("Certo.");
  });
  assert.deepEqual(names, ["João Pedro", "Ana Lucia Teste"]);
});
test("o que falta fica anotado só para a IA, sem dados sensíveis, e volta depois da gravação", async () => {
  const notes: (string | undefined)[] = [];
  const pending = { action: "book", start: "2026-12-28T13:00:00Z", name: "Ana Teste", site: "pelotas" } as never;
  const result = await talk("Ana Teste", { prepare: async (request: { followUp?: string }) => { notes.push(request.followUp); return { text: "Confirma?", pending }; } }, async (input) => {
    await run(input, "preparar_agendamento", { nome: "Ana Teste", cidade: "pelotas", primeira_consulta: false, inicio: "2026-12-28T10:00", depois_de_confirmar: "marcar o marido no Cassino, tel 53999998888" });
    return aiReply("");
  });
  assert.deepEqual(notes, ["marcar o marido no Cassino, tel [número omitido]"]); assert.equal(result.answer.content, "Confirma?");
});
test("depois de gravar, a assistente continua na mesma resposta e nenhuma falha esconde o resultado", async () => {
  const pending = (followUp?: string) => ({ action: "book", start: "2026-12-28T13:00:00Z", name: "Ana Teste", site: "pelotas", followUp }) as never;
  const go = (done: { followUp?: string; more?: boolean }, generate: (input: AiInput) => Promise<string>) => continueAfter({ snapshot, messages: [{ role: "assistant", content: "Você confirma?" }, { role: "user", content: "sim, e o Paulo?" }],
    provider: { model: "fake", generate }, agenda: { scheduling: scheduling({ prepare: async () => ({ text: "Confirma o Paulo?", pending: "próxima" }) }), owner: "dono", operationId: "op" } }, { pending: pending(done.followUp), text: "Consulta agendada.", more: done.more });
  let calls = 0;
  assert.equal((await go({}, async () => { calls++; return aiReply("x"); })).answer.content, "Consulta agendada."); assert.equal(calls, 0, "sem nada pendente não há nova chamada");
  const next = await go({ followUp: "marcar o Paulo" }, async (input) => {
    const { estado } = JSON.parse(input.input); assert.equal(estado.acabou_de_gravar.ainda_falta, "marcar o Paulo"); assert.equal(estado.proposta_anterior, undefined);
    await run(input, "preparar_agendamento", { nome: "Paulo", cidade: "pelotas", primeira_consulta: false, inicio: "2026-12-28T11:00", depois_de_confirmar: null });
    return aiReply("Agora o Paulo.");
  });
  assert.equal(next.answer.content, "Consulta agendada.\n\nAgora o Paulo.\n\nConfirma o Paulo?"); assert.equal(next.pending, "próxima");
  assert.equal((await go({ more: true }, async () => aiReply(""))).answer.content, "Consulta agendada.");
  const passed = await go({ more: true }, async () => aiReply("", ""));
  assert.match(passed.answer.content, /^Consulta agendada\.\n\nA doutora responde/); assert.ok(passed.answer.handoff);
  assert.match((await go({ more: true }, async () => { throw new Error("fora do ar"); })).answer.content, /^Consulta agendada\.\n\nSobre o restante/);
});
test("prazo vencido encaminha à doutora mesmo que a IA responda outra coisa", async () => {
  const result = await talk("Quero cancelar", { prepare: async () => { throw new NoticeExpired(24); } }, async (input) => {
    await run(input, "ver_consultas", { nome_completo: null });
    await run(input, "preparar_alteracao", { tipo: "cancelar", consulta: "consulta_1", inicio: null, depois_de_confirmar: null });
    return aiReply("Tudo certo!");
  });
  assert.match(result.answer.content, /menos de 24h/); assert.ok(result.answer.handoff); assert.equal(result.pending, undefined);
});
test("falhas da agenda viram orientação sem detalhes internos e a conversa segue", async () => {
  const errors: unknown[] = [];
  for (const error of [new AccessError(503, "interno"), new AccessError(409, "A agenda precisa ser conectada no painel."), new Error("segredo")]) {
    const result = await talk("Tem horário?", { availability: async () => { throw error; } }, async (input) => {
      const output = await run(input, "buscar_horarios", { cidade: "pelotas", primeira_consulta: false, de: null, ate: null, turno: null, consulta: null });
      assert.equal(output.agenda_indisponivel, true); assert.doesNotMatch(JSON.stringify(output), /interno|painel|segredo/);
      return aiReply("Não consegui consultar agora.");
    }, errors);
    assert.equal(result.answer.content, "Não consegui consultar agora.");
  }
  assert.equal(errors.length, 3);
});
test("resposta que insiste em horário inventado ou ação não feita não chega ao paciente", async () => {
  assert.match((await talk("Tem horário?", {}, async () => aiReply("Tenho amanhã às 16h."))).answer.content, /conferir a agenda/);
  assert.match((await talk("Marca pra mim", {}, async () => aiReply("Agendei sua consulta!"))).answer.content, /não fiz nenhuma alteração/);
  assert.ok((await talk("Tenho uma dúvida", {}, async () => aiReply("Vou avisar a Dra. Luciana."))).answer.handoff, "promessa sem marcação encaminha de verdade");
});
test("instruções da agenda só existem com o agendamento ligado e tratam cada pessoa separadamente", async () => {
  const on = buildInstructions(snapshot.assistant, [], false, undefined, true), off = buildInstructions(snapshot.assistant, []);
  assert.match(on, /# Como usar a agenda/); assert.doesNotMatch(off, /# Como usar a agenda/); assert.match(off, /Nunca proponha horários/);
  for (const text of [on, off]) assert.match(text, /pessoas diferentes não são contradição/);
  await talk("Oi", {}, async (input) => {
    assert.equal(input.instructions, on, "a prévia do painel é idêntica ao texto enviado");
    const { estado } = JSON.parse(input.input);
    assert.equal(estado.calendario.length, 15); assert.match(estado.calendario[0], /^\d{4}-\d{2}-\d{2} \p{L}+/u);
    return aiReply("Oi!");
  });
  const without = await converse({ snapshot, messages: [{ role: "user", content: "Oi" }], provider: { model: "fake", generate: async (input) => { assert.equal(input.tools, undefined); assert.equal(input.instructions, off); return aiReply("Oi!"); } } });
  assert.equal(without.answer.content, "Oi!");
});
