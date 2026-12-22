import type { ContentSnapshot, SimulationMessage } from "@dra/contracts";
import { safeConversation } from "./privacy.js";
import { calendarGreeting } from "../automation/scheduling.js";
import { z } from "zod";
import { AccessError } from "../users/service.js";
import type { AiProvider, AiTool } from "./provider.js";
import { crisisProblem, crisisReply, reviewReply } from "./review.js";
import { urgentNotice } from "../handoffs/service.js";
import { buildInstructions, DEFAULT_HANDOFF_MESSAGE, usageLabels } from "./instructions.js";

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (text: string) => normalize(text).split(/[^a-z0-9]+/).filter(Boolean);
// Palavras que aparecem em qualquer conversa e não indicam o assunto.
const common = new Set(words(`que qual quais como quando onde quem por para pra com sem dos das nos nas uma uns umas isso isto esse essa este esta
  voce voces senhora tem ter tenho temos ser sao sou esta estao estou foi era vai vou fazer faz pode posso podem poderia quero queria gostaria preciso
  meu minha meus minhas seu sua seus suas ele ela eles elas mais muito muita tambem nao sim bom boa dia tarde noite ola obrigado obrigada favor
  aqui ali agora entao mas porque sobre algum alguma ate pelo pela the vcs fazem`));
const topicWords = (text: string) => [...new Set(words(text).filter((word) => word.length > 2 && !common.has(word)))];
function sameWord(a: string, b: string) {
  if (a === b) return true;
  const shorter = Math.min(a.length, b.length);
  if (shorter < 4) return false;
  if (a.replace(/s$/, "") === b.replace(/s$/, "")) return true;
  // Uma troca de vogal em termo longo, como clariamento/clareamento.
  if (shorter >= 8 && a.length === b.length && a.slice(0, 3) === b.slice(0, 3)) {
    let i = 3;
    while (i < shorter && a[i] === b[i]) i++;
    if (/[aeiou]/.test(a[i]) && /[aeiou]/.test(b[i]) && a.slice(i + 1) === b.slice(i + 1)) return true;
  }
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
  const asked = messages.filter((item) => item.role === "user").slice(-3).map((item) =>
    topicWords(item.content.replace(/\b(?:qto|quanto)\s+fica\b/gi, "quanto custa").replace(/\bqto\b/gi, "quanto")));
  const current = asked.at(-1) ?? [];
  // A pergunta atual pesa mais; as anteriores dão contexto a respostas como "sim".
  const terms = [...new Set(asked.flat())].map((word) => ({
    word, weight: current.includes(word) && !/^(quanto|custa|preco|valor)$/.test(word) ? 3 : 1,
  }));
  const ranked = itemsInService(snapshot).map((item) => {
    const strong = topicWords(`${item.title} ${item.questions.join(" ")}`), weak = topicWords(`${item.category} ${item.text}`);
    const matches = terms.filter(({ word }) => strong.some((other) => sameWord(word, other)));
    const score = terms.reduce((sum, term) =>
      sum + term.weight * (matches.includes(term) ? 3 : weak.some((other) => sameWord(term.word, other)) ? 1 : 0), 0);
    return { item, score, matches: matches.filter(({ word }) => current.includes(word)) };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));

  // Antes de repetir um assunto, cubra termos da pergunta atual ainda sem fonte.
  // Empates e vagas restantes seguem a relevância geral, incluindo o histórico.
  const uncovered = new Set(current);
  const selected = [];
  while (ranked.length && selected.length < 5) {
    let best = 0, gain = 0;
    for (const [index, candidate] of ranked.entries()) {
      const extra = candidate.matches.reduce((sum, { word, weight }) => sum + (uncovered.has(word) ? weight : 0), 0);
      if (extra > gain) { best = index; gain = extra; }
    }
    const [next] = ranked.splice(best, 1);
    for (const { word } of next.matches) uncovered.delete(word);
    selected.push(next.item);
  }
  return selected;
}

// A busca compara palavras, não significado ("Abre sábado?" não acha "Horário").
// A IA recebe tudo o que está em uso, com os mais parecidos primeiro. Só uma base
// muito maior que a atual (cerca de 13 mil caracteres) volta a ser filtrada.
const FULL_LIST_LIMIT = 60_000;
export function contentForAi(snapshot: ContentSnapshot, messages: SimulationMessage[], selected = selectContent(snapshot, messages)) {
  const all = itemsInService(snapshot);
  if (all.reduce((sum, item) => sum + item.title.length + item.text.length + item.questions.join("").length + item.variations.join("").length, 0) > FULL_LIST_LIMIT) return selected;
  return [...selected, ...all.filter(({ id }) => !selected.some((item) => item.id === id))];
}

const asksForPerson = /\batendimento humano\b|\b(?:falar|conversar) (?:diretamente )?com (?:a |o |um |uma |algum |alguma )?(?:alguem|pessoa|humano|atendente|equipe|doutora|dra|luciana|dentista)\b/;
function reportsPainAndSwelling(text: string) {
  const pain = /\b(?:dor|doendo|doi)\b/.test(text);
  const swelling = /\b(?:rosto|face|bochecha|cara|mandibula) (?:esta |ta |ficou |muito |bem |todo |toda )*inch(?:ad[ao]|ou)\b|\b(?:inchaco|inchad[ao]) (?:no|na) (?:rosto|face|bochecha|cara|mandibula)\b/.test(text);
  return pain && swelling && !/\b(?:sem|nao (?:tenho|sinto|estou com|to com)) (?:mais )?dor\b|\bnao (?:esta |ta )?inchad[ao]\b/.test(text);
}
function complainsAboutService(text: string) {
  return /\batendimento (?:foi |e |esta |ta )?(?:muito |bem )?(?:horrivel|pessimo|ruim|terrivel|lamentavel|absurdo)\b/.test(text)
    || /\b(?<!nao foi )(?<!nao e )(?:horrivel|pessimo|ruim|terrivel|mau) (?:o |esse |este )?atendimento\b/.test(text)
    || /\b(?:nao gostei|quero reclamar|tenho uma reclamacao) (?:do|sobre o) atendimento\b/.test(text)
    || /\b(?:estou|to|fiquei) (?:muito )?insatisfeit[oa] com o atendimento\b|\bfui (?:muito )?mal atendid[oa]\b/.test(text);
}

/** No primeiro contato, o encaminhamento também se apresenta. */
function handoffText(settings: { introduction: string; handoffMessage: string }, history: readonly {role:string}[]) {
  const intro = calendarGreeting(settings.introduction,history);
  return (intro && !settings.handoffMessage.startsWith(intro.trim()) ? intro : "") + settings.handoffMessage;
}
export const handoffReasons = { person: "Pediu para falar com você", other: "A assistente achou melhor você responder" } as const;
/** Dor com inchaço no rosto sempre vai para a doutora, mesmo que a IA não marque ou esteja fora do ar. */
export const urgentReason = (text: string) => reportsPainAndSwelling(words(text).join(" ")) ? handoffReasons.other : null;
/** Expressões cadastradas pela doutora que aparecem na mensagem. Quem julga o sentido é a IA. */
function citedTriggers(text: string, triggers: string[]) {
  const current = words(text).join(" ");
  return triggers.filter((item) => { const phrase = words(item).join(" "); return Boolean(phrase) && ` ${current} `.includes(` ${phrase} `); });
}
/** Aproximação por palavras, usada só na demonstração sem IA. */
export function handoffReason(text: string, triggers: string[]) {
  const current = words(text).join(" ");
  const trigger = citedTriggers(text, triggers)[0];
  if (trigger) return trigger.trim();
  if (asksForPerson.test(current)) return handoffReasons.person;
  return reportsPainAndSwelling(current) || complainsAboutService(current) ? handoffReasons.other : null;
}

const replySchema = z.object({ mensagem: z.string().trim().max(6000), passar_para_doutora: z.boolean(), situacao: z.string(), risco_de_vida: z.boolean().default(false)});
function readReply(raw: string, allowEmpty = false) {
  try {
    const reply = replySchema.parse(JSON.parse(raw));
    if (!reply.mensagem && !reply.passar_para_doutora && !reply.risco_de_vida && !allowEmpty) throw new Error("empty");
    return reply;
  } catch { throw new AccessError(503, "A IA devolveu uma resposta inválida. Tente novamente."); }
}
const samePhrase = (a: string, b: string) => words(a).join(" ") === words(b).join(" ");

// A IA recebe os mesmos nomes que a doutora vê na tela.
const toPrompt = ({ title, kind, questions, text, variations }: ReturnType<typeof selectContent>[number]) => ({
  assunto: title.replace(/^\s*\[EXEMPLO\]\s*/i, ""), ...(questions.length ? { como_o_paciente_pergunta: questions } : {}),
  como_usar: usageLabels[kind], texto: text, ...(variations.length ? { outras_formas_de_dizer: variations } : {}),
});

/** Agenda disponível para esta resposta. Sem ela, a assistente apenas conversa. */
export type AgendaAccess = {
  tools: AiTool[]; state: Record<string, unknown>;
  /** Dados vistos pela IA nesta resposta, para conferir os horários citados. */
  facts: () => string;
  /** Há uma pergunta de confirmação pronta, que o sistema acrescenta ao fim. */
  proposed: () => boolean;
  /** O sistema acabou de gravar o que o paciente aceitou e já informa isso antes desta mensagem. */
  recorded?: boolean;
};

export async function respond(snapshot: ContentSnapshot, messages: SimulationMessage[], mode: "demo" | "openai", provider?: AiProvider, policy?: unknown, agenda?: AgendaAccess): Promise<SimulationMessage> {
  const selected = selectContent(snapshot, messages);
  const settings = snapshot.assistant;
  const handoffMessage = settings?.handoffMessage ?? DEFAULT_HANDOFF_MESSAGE;
  const sources = selected.map(({ id, title, kind }) => ({ id, title, kind }));
  const triggers = settings?.handoffTriggers ?? [];
  // Ao passar a conversa, o paciente recebe sempre a mensagem escrita pela doutora.
  // A IA pode responder antes às outras perguntas da mesma mensagem.
  const handoff = (reason: string, before = ""): SimulationMessage => ({ role: "assistant", content: [before, settings ? handoffText(settings, before ? [{ role: "assistant" }] : messages) : handoffMessage].filter(Boolean).join("\n\n"), sources: [], handoff: { reason } });
  const last = messages.at(-1)?.content ?? "";
  const urgent = urgentReason(last);
  const direct = mode === "demo" ? handoffReason(last, triggers) : null;
  if (direct) return handoff(direct);
  if (mode === "demo") return selected[0] ? { role: "assistant", content: selected[0].text, sources } : handoff(handoffReasons.other);
  if (!provider) throw new Error("Provider required");
  const continuing = messages.some(m => m.role === "assistant");
  // Configuração e regras vêm da titular, nunca da mensagem do paciente.
  const rules = (snapshot.behaviorRules ?? []).filter((rule) => rule.isActive);
  const instructions = buildInstructions(settings, rules, continuing, policy, Boolean(agenda));
  const conversa = safeConversation(messages);
  const assuntos = contentForAi(snapshot, messages, selected).map(toPrompt);
  const cited = citedTriggers(last, triggers);
  const input = JSON.stringify({ canal: "whatsapp", ...(agenda ? { estado: agenda.state } : {}), ...(urgent ? { urgencia: "Dor com inchaço no rosto. Esta conversa vai para a doutora agora. Em mensagem, acolha em uma frase e oriente a procurar um pronto atendimento se houver febre, falta de ar, dificuldade para engolir ou abrir a boca, ou se piorar. Não ofereça horários nem dê diagnóstico ou remédio." } : {}), ...(cited.length ? { gatilhos_citados: { expressoes: cited, orientacao: "Confira o sentido na última mensagem. Uma hora do dia, como '1h30 da tarde', ou a duração da primeira consulta não são motivo para passar a conversa." } } : {}), assuntos, conversa });
  // O texto que a doutora escreve para o paciente pode ser repetido; o restante das instruções, não.
  const internal = [buildInstructions(null, [], continuing, policy, Boolean(agenda)).replaceAll(DEFAULT_HANDOFF_MESSAGE, ""), settings?.tone, settings?.boundaries, settings?.schedulingInstructions].join("\n\n");
  const content = JSON.stringify([assuntos, settings, rules]);
  const check = (reply: z.infer<typeof replySchema>) => reviewReply(reply.mensagem, {
    known: agenda && [instructions, input, agenda.facts()].join("\n"),
    said: conversa.filter((m) => m.role === "user").map((m) => m.content).join("\n"),
    forwarded: agenda?.state.ja_encaminhado === true, content, internal,
  });
  // Resposta vazia só faz sentido quando o sistema já tem algo a dizer.
  const mayBeEmpty = () => Boolean(agenda?.proposed() || agenda?.recorded);
  const raw = await provider.generate({ reply: true, instructions, input,
    ...(agenda && !urgent ? { tools: agenda.tools } : {}),
    review: (text) => {
      try {
        const reply = readReply(text, mayBeEmpty());
        if (reply.risco_de_vida) return crisisProblem(reply.mensagem) ?? check(reply)?.correction;
        if (reply.passar_para_doutora && agenda?.proposed()) return "Você preparou uma alteração e também marcou passar_para_doutora. Marcar descarta a proposta. Se a pessoa só escolheu ou pediu o horário, devolva passar_para_doutora falso. Mantenha verdadeiro apenas se o pedido precisar mesmo da doutora.";
        return check(reply)?.correction;
      }
      catch { return "A resposta veio vazia ou fora do formato. Responda ao paciente no formato pedido."; }
    },
  }).catch((error) => { if (urgent) return null; throw error; });
  if (raw === null) return handoff(urgent!);
  const reply = readReply(raw, mayBeEmpty());
  const { mensagem, passar_para_doutora, situacao } = reply;
  const problem = check(reply);
  // Vale acima de qualquer outro encaminhamento: a doutora é avisada, e o paciente recebe só os números de emergência.
  if (reply.risco_de_vida) return { role: "assistant", content: problem || crisisProblem(mensagem) ? crisisReply : mensagem, sources: [], handoff: { reason: urgentNotice, silent: true } };
  // Dizer ao paciente que a doutora vai responder também conta: nunca prometer sem avisá-la.
  // O motivo só usa frases cadastradas, para não guardar o que o paciente escreveu.
  if (urgent || passar_para_doutora || problem?.kind === "promise" || samePhrase(mensagem, handoffMessage)) return handoff(triggers.find((item) => samePhrase(item, situacao))?.trim() ?? handoffReasons.other,
    (urgent || passar_para_doutora) && !problem && !samePhrase(mensagem, handoffMessage) ? mensagem : "");
  // Mesmo corrigida, a resposta afirma algo que o sistema não confirma: não enviar.
  let answer = problem ? (mayBeEmpty() ? "" : problem.fallback) : mensagem;
  if (continuing) {
    const intro = settings?.introduction.trim();
    if (intro && answer.startsWith(intro)) answer = answer.slice(intro.length).trim();
    answer = answer.replace(/^(?:olá|oi|bom dia|boa tarde|boa noite)[!,.\s]+/iu, "").trim();
    if (!answer && !mayBeEmpty()) answer = "Como posso ajudar?";
  }
  return { role: "assistant", content: answer, sources };
}
