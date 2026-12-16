import type { ContentSnapshot, SimulationMessage } from "@dra/contracts";
import { z } from "zod";
import { AccessError } from "../users/service.js";
import type { AiProvider } from "./provider.js";
import { buildInstructions, DEFAULT_HANDOFF_MESSAGE, usageLabels } from "./instructions.js";

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (text: string) => normalize(text).split(/[^a-z0-9]+/).filter(Boolean);
// Palavras que aparecem em qualquer conversa e não indicam o assunto.
const common = new Set(words(`que qual quais como quando onde quem por para pra com sem dos das nos nas uma uns umas isso isto esse essa este esta
  voce voces senhora tem ter tenho temos ser sao sou esta estao estou foi era vai vou fazer faz pode posso podem poderia quero queria gostaria preciso
  meu minha meus minhas seu sua seus suas ele ela eles elas mais muito muita tambem nao sim bom boa dia tarde noite ola obrigado obrigada favor
  aqui ali agora entao mas porque sobre algum alguma ate pelo pela the`));
const topicWords = (text: string) => [...new Set(words(text).filter((word) => word.length > 2 && !common.has(word)))];
function sameWord(a: string, b: string) {
  if (a === b) return true;
  const shorter = Math.min(a.length, b.length);
  if (shorter < 4) return false;
  if (a.replace(/s$/, "") === b.replace(/s$/, "")) return true;
  // Flexões: consulta/consultar, valor/valores, atendem/atendimento.
  const prefix = Math.max(5, shorter - 2);
  return shorter >= 5 && a.slice(0, prefix) === b.slice(0, prefix);
}
// "Usar no atendimento": vale igual para o simulador e o WhatsApp. Versões antigas
// ainda separavam ativo e revisado; nelas, só os dois juntos contam.
export const inService = (item: { isActive: boolean; reviewStatus: string }) => item.isActive && item.reviewStatus === "reviewed";

const itemsInService = (snapshot: ContentSnapshot) => [
  ...snapshot.responses.filter(inService).map((item) => ({ id: item.id, title: item.title, category: item.category, kind: "response" as const, text: item.answer, questions: item.questionExamples, variations: item.variations })),
  ...snapshot.knowledge.filter(inService).map((item) => ({ id: item.id, title: item.title, category: item.category, kind: "knowledge" as const, text: item.content, questions: item.questionExamples ?? [], variations: [] as string[] })),
];

/** Assuntos em uso mais ligados à conversa, do mais ao menos parecido (até cinco). */
export function selectContent(snapshot: ContentSnapshot, messages: SimulationMessage[]) {
  const asked = messages.filter((item) => item.role === "user").slice(-3).map((item) => topicWords(item.content));
  const current = asked.at(-1) ?? [];
  // A pergunta atual pesa mais; as anteriores dão contexto a respostas como "sim".
  const terms = [...new Set(asked.flat())].map((word) => ({ word, weight: current.includes(word) ? 3 : 1 }));
  return itemsInService(snapshot).map((item) => {
    const strong = topicWords(`${item.title} ${item.questions.join(" ")}`), weak = topicWords(`${item.category} ${item.text}`);
    return { item, score: terms.reduce((sum, { word, weight }) =>
      sum + weight * (strong.some((other) => sameWord(word, other)) ? 3 : weak.some((other) => sameWord(word, other)) ? 1 : 0), 0) };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id)).slice(0, 5).map(({ item }) => item);
}

// A busca compara palavras, não significado ("Abre sábado?" não acha "Horário").
// Enquanto a lista for pequena, a IA recebe tudo o que está em uso, com os mais
// parecidos primeiro; acima disso, só os mais parecidos.
const FULL_LIST_LIMIT = 12_000;
export function contentForAi(snapshot: ContentSnapshot, messages: SimulationMessage[]) {
  const selected = selectContent(snapshot, messages), all = itemsInService(snapshot);
  if (all.reduce((sum, item) => sum + item.title.length + item.text.length + item.questions.join("").length + item.variations.join("").length, 0) > FULL_LIST_LIMIT) return selected;
  return [...selected, ...all.filter(({ id }) => !selected.some((item) => item.id === id))];
}

const asksForPerson = /\batendimento humano\b|\b(?:falar|conversar) (?:diretamente )?com (?:a |o |um |uma |algum |alguma )?(?:alguem|pessoa|humano|atendente|equipe|doutora|dra|luciana|dentista)\b/;
// Motivos que a doutora lê em "Conversas".
export const handoffReasons = { person: "Pediu para falar com você", other: "A assistente achou melhor você responder" } as const;
/** Motivo para passar a conversa sem consultar a IA, ou null. */
export function handoffReason(text: string, triggers: string[]) {
  const current = words(text).join(" ");
  // Palavras ou frases curtas cadastradas disparam direto; situações descritas
  // por extenso são interpretadas pela IA, que as recebe nas instruções.
  const trigger = triggers.find((item) => { const phrase = words(item).join(" "); return Boolean(phrase) && ` ${current} `.includes(` ${phrase} `); });
  return trigger?.trim() ?? (asksForPerson.test(current) ? handoffReasons.person : null);
}

const replySchema = z.object({ mensagem: z.string().trim().max(6000), passar_para_doutora: z.boolean(), situacao: z.string() });
function readReply(raw: string) {
  try {
    const reply = replySchema.parse(JSON.parse(raw));
    if (!reply.mensagem && !reply.passar_para_doutora) throw new Error("empty");
    return reply;
  } catch { throw new AccessError(503, "A IA devolveu uma resposta inválida. Tente novamente."); }
}
const samePhrase = (a: string, b: string) => words(a).join(" ") === words(b).join(" ");

// A IA recebe os mesmos nomes que a doutora vê na tela.
const toPrompt = ({ title, kind, questions, text, variations }: ReturnType<typeof selectContent>[number]) => ({
  assunto: title.replace(/^\s*\[EXEMPLO\]\s*/i, ""), ...(questions.length ? { como_o_paciente_pergunta: questions } : {}),
  como_usar: usageLabels[kind], texto: text, ...(variations.length ? { outras_formas_de_dizer: variations } : {}),
});

export async function respond(snapshot: ContentSnapshot, messages: SimulationMessage[], mode: "demo" | "openai", provider?: AiProvider): Promise<SimulationMessage> {
  const selected = selectContent(snapshot, messages);
  const settings = snapshot.assistant;
  const handoffMessage = settings?.handoffMessage ?? DEFAULT_HANDOFF_MESSAGE;
  const sources = selected.map(({ id, title, kind }) => ({ id, title, kind }));
  const triggers = settings?.handoffTriggers ?? [];
  // Ao passar a conversa, o paciente recebe sempre a mensagem escrita pela doutora.
  const handoff = (reason: string): SimulationMessage => ({ role: "assistant", content: handoffMessage, sources: [], handoff: { reason } });
  const direct = handoffReason(messages.at(-1)?.content ?? "", triggers);
  if (direct) return handoff(direct);
  if (mode === "demo") return selected[0] ? { role: "assistant", content: selected[0].text, sources } : handoff(handoffReasons.other);
  if (!provider) throw new Error("Provider required");
  const continuing = messages.some(m => m.role === "assistant");
  const raw = await provider.generate({ reply: true,
    // Configuração e regras vêm da titular, nunca da mensagem do paciente.
    instructions: buildInstructions(settings, (snapshot.behaviorRules ?? []).filter((rule) => rule.isActive), continuing),
    input: JSON.stringify({ assuntos: contentForAi(snapshot, messages).map(toPrompt), conversa: messages.slice(-12).map(({ role, content }) => ({ role, content })) }),
  });
  const { mensagem, passar_para_doutora, situacao } = readReply(raw);
  // Dizer ao paciente que a doutora vai responder também conta: nunca prometer sem avisá-la.
  // O motivo só usa frases cadastradas, para não guardar o que o paciente escreveu.
  if (passar_para_doutora || samePhrase(mensagem, handoffMessage)) return handoff(triggers.find((item) => samePhrase(item, situacao))?.trim() ?? handoffReasons.other);
  let content = mensagem;
  if (continuing) {
    const intro = settings?.introduction.trim();
    if (intro && content.startsWith(intro)) content = content.slice(intro.length).trim();
    content = content.replace(/^(?:olá|oi|bom dia|boa tarde|boa noite)[!,.\s]+/iu, "").trim();
    if (!content) content = "Como posso ajudar?";
  }
  return { role: "assistant", content, sources };
}
