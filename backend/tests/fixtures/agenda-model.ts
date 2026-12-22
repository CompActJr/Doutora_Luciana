import type { AiInput } from "../../src/modules/ai/provider.js";

/** Escolha que a IA fictícia fará nesta resposta. */
export type AgendaChoice = { action: string; date?: string; start: string; name: string; site?: string | null; firstVisit?: boolean | null; reference?: string; eventId?: string };

/** Encaminhar é decisão da IA; as fictícias reconhecem só os pedidos usados nos testes. */
export const asksForDoctor = (input: AiInput) => Boolean(input.reply) && /falar com (?:a doutora|um humano)|atendimento horrível/i.test((JSON.parse(input.input) as { conversa: { content: string }[] }).conversa.at(-1)?.content ?? "");

/** Imita a IA: chama as ferramentas reais do servidor e devolve o resultado como mensagem. */
export async function agendaModel(input: AiInput, choice: AgendaChoice) {
  const reply = (mensagem: string) => JSON.stringify({ mensagem: mensagem.replace(/(agenda|ver)_(indisponivel|consultas)/g, "$1 $2"), passar_para_doutora: false, situacao: "" }); // Nomes internos seriam barrados na revisão.
  const call = (name: string, args: object) => input.tools!.find((tool) => tool.name === name)!.run(args);
  const settled = (result: unknown) => reply((result as { preparado?: boolean }).preparado ? "" : JSON.stringify(result));
  if (asksForDoctor(input)) return JSON.stringify({ mensagem: "", passar_para_doutora: true, situacao: "" });
  if (!input.tools || choice.action === "none") return reply("Resposta fictícia");
  if (choice.action === "availability") return reply(JSON.stringify(await call("buscar_horarios", { cidade: choice.site ?? null, primeira_consulta: choice.firstVisit ?? null, de: choice.date || null, ate: choice.date || null, turno: null, consulta: null })));
  if (choice.action === "book") return settled(await call("preparar_agendamento", { nome: choice.name, cidade: choice.site ?? null, primeira_consulta: choice.firstVisit ?? null, inicio: choice.start, depois_de_confirmar: null }));
  const list = await call("ver_consultas", { nome_completo: choice.name || null });
  if (choice.action === "list" || !(list as { consultas?: unknown[] }).consultas?.length && !choice.reference) return reply(JSON.stringify(list));
  return settled(await call("preparar_alteracao", { tipo: { reschedule: "remarcar", cancel: "cancelar", confirm: "confirmar_presenca" }[choice.action], consulta: choice.reference ?? "consulta_1", inicio: choice.action === "reschedule" ? choice.start || null : null, depois_de_confirmar: null }));
}
