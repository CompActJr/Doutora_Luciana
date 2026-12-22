import { z } from "zod";
import type { SimulationMessage } from "@dra/contracts";
import type { AgendaAccess } from "../ai/engine.js";
import type { AiTool } from "../ai/provider.js";
import { bookingUrl } from "../ai/booking-links.js";
import { redact } from "../ai/privacy.js";
import { AccessError } from "../users/service.js";
import { datePlus, localDate } from "./policy.js";
import { NoticeExpired, type createScheduling, type PendingBooking } from "./scheduling.js";

type Scheduling = ReturnType<typeof createScheduling>;
type Listed = Awaited<ReturnType<Scheduling["context"]>>;
/** Alteração que o paciente aceitou e o sistema acabou de gravar nesta mesma resposta. */
export type RecordedChange = { pending: PendingBooking };
export type PreviousProposal = { pending: PendingBooking; answer: "decline" | "change" | "unclear" | "other" | "expired" };

const object = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const optional = (type: string, description: string, values?: string[]) => ({ type: [type, "null"], description, ...(values ? { enum: [...values, null] } : {}) });
const city = optional("string", "Cidade indicada para esta consulta. Cassino é um bairro de Rio Grande. null se a pessoa ainda não disse.", ["pelotas", "cassino"]);
const firstVisit = optional("boolean", "true se for a primeira consulta desta pessoa com a Dra. Luciana, false se ela já é paciente. null se ainda não disse: não deduza.");
const followUp = optional("string", "Anotação interna do que ainda falta resolver na conversa além desta alteração, com os dados já informados, como ‘marcar o marido João Lima, primeira consulta, Cassino, quarta de manhã’ ou ‘responder se aceita convênio’. Você a recebe de volta depois da confirmação para continuar. null se não falta nada.");

const search = z.object({ cidade: z.enum(["pelotas", "cassino"]).nullable(), primeira_consulta: z.boolean().nullable(), de: z.string().nullable(), ate: z.string().nullable(), turno: z.enum(["manha", "tarde", "noite"]).nullable(), consulta: z.string().nullable() });
const mine = z.object({ nome_completo: z.string().max(120).nullable() });
const book = z.object({ nome: z.string().max(80), cidade: z.enum(["pelotas", "cassino"]).nullable(), primeira_consulta: z.boolean().nullable(), inicio: z.string(), depois_de_confirmar: z.string().nullable() });
const change = z.object({ tipo: z.enum(["remarcar", "cancelar", "confirmar_presenca"]), consulta: z.string(), inicio: z.string().nullable(), depois_de_confirmar: z.string().nullable() });

const words = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
const unavailable = { agenda_indisponivel: true, orientacao: "Diga que não conseguiu consultar a agenda agora e ofereça deixar o pedido para a Dra. Luciana." };

/**
 * Ferramentas de agenda para uma única resposta. A IA escolhe o que consultar e o
 * que propor; identidade, vínculo, disponibilidade e gravação são do servidor.
 */
export function agendaTurn(options: {
  scheduling: Scheduling; owner: string; operationId: string; messages: SimulationMessage[]; timeZone: string;
  previous?: PreviousProposal; recorded?: RecordedChange; forwarded?: boolean; onError?: (error: unknown) => void; now?: Date;
}) {
  const { scheduling, owner, operationId, messages, timeZone, previous, recorded, forwarded } = options;
  const said = messages.filter((item) => item.role === "user").map((item) => redact(item.content)).join("\n");
  const seen: string[] = [];
  const turn: { proposal?: { text: string; pending: PendingBooking }; expired?: NoticeExpired } = {};
  let listed: Listed | undefined;

  // Referência temporária: a IA nunca recebe IDs, etags ou dados da conexão.
  const reference = (value: string) => {
    const appointment = listed?.appointments[Number(/^consulta_([1-9]\d*)$/.exec(value)?.[1]) - 1];
    return appointment && listed ? { eventId: appointment.id, visibleVersions: listed.visibleVersions, verifiedIds: listed.verifiedIds } : undefined;
  };
  const unknownReference = { erro: "Consulta desconhecida. Chame ver_consultas e use uma das referências devolvidas." };
  const localTime = (instant: string) => new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" }).format(new Date(instant)).replace(" ", "T");
  const weekday = (date: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long" }).format(new Date(date + "T12:00Z"));

  function tool<T>(name: string, description: string, parameters: Record<string, unknown>, schema: z.ZodType<T>, run: (args: T) => Promise<unknown>): AiTool {
    return { name, description, parameters, async run(raw) {
      const parsed = schema.safeParse(raw);
      let result: unknown;
      if (!parsed.success) result = { erro: "Argumentos inválidos. Corrija e chame de novo." };
      else try { result = await run(parsed.data); }
      catch (error) {
        if (error instanceof NoticeExpired) {
          turn.expired = error;
          result = { recusado: "Fora do prazo para cancelar ou remarcar.", orientacao: "O sistema vai encaminhar este pedido à doutora e avisar o paciente. Encerre a resposta." };
        } else if (error instanceof AccessError && error.statusCode === 409 && !/painel|desligado|expediente/i.test(error.message)) {
          result = { recusado: error.message };
        } else { options.onError?.(error); result = unavailable; }
      }
      seen.push(JSON.stringify(result));
      return result;
    } };
  }
  async function propose(request: Parameters<Scheduling["prepare"]>[0], after: string | null) {
    if (turn.proposal) return { recusado: "Já existe uma confirmação nesta resposta. É uma por vez: retome este pedido depois que a pessoa responder." };
    // A anotação volta só para a IA. Nunca é enviada ao paciente.
    const result = await scheduling.prepare({ ...request, followUp: redact(after?.trim() ?? "").slice(0, 300) || undefined }, owner, operationId);
    if (!result.pending) return result.problem;
    turn.proposal = result;
    return { preparado: true, pergunta_que_o_sistema_enviara: result.text, orientacao: "Nada foi gravado. Não repita a pergunta nem os dados dela em mensagem." };
  }

  const tools = [
    tool("buscar_horarios", "Consulta os horários realmente livres para uma pessoa em uma cidade. Devolve os dias com vagas ou, se não houver, o motivo e as próximas opções. Chame uma vez para cada pessoa ou cidade diferente.", object({
      cidade: city, primeira_consulta: firstVisit,
      de: optional("string", "Primeiro dia procurado, AAAA-MM-DD. null para começar hoje."),
      ate: optional("string", "Último dia procurado, AAAA-MM-DD, igual a 'de' para um único dia. Para uma semana, de segunda a domingo. null sem limite, quando 'de' também for null."),
      turno: optional("string", "Só se a pessoa tiver preferência de período.", ["manha", "tarde", "noite"]),
      consulta: optional("string", "Referência de ver_consultas quando for para remarcar: mantém cidade e duração. Senão, null."),
    }), search, async (args) => {
      const target = args.consulta ? reference(args.consulta) : undefined;
      if (args.consulta && !target) return unknownReference;
      return scheduling.availability({ ...target, site: args.cidade, firstVisit: args.primeira_consulta, from: args.de ?? undefined, until: args.ate ?? undefined,
        period: args.turno ? ({ manha: "morning", tarde: "afternoon", noite: "evening" } as const)[args.turno] : null }, owner);
    }),
    tool("ver_consultas", "Lista as próximas consultas vinculadas a esta conversa. Necessária antes de remarcar, cancelar ou confirmar presença.", object({
      nome_completo: optional("string", "Nome de quem é a consulta, exatamente como a pessoa escreveu nesta conversa, inclusive quando ela fala da consulta de outra pessoa. null se ela não informou."),
    }), mine, async ({ nome_completo }) => {
      listed = await scheduling.context(owner, { name: nome_completo, said });
      if (listed.needsName) return { falta: "nome_completo", orientacao: "Há mais de uma pessoa neste WhatsApp. Peça o nome completo usado no agendamento, sem sugerir nomes nem horários." };
      if (listed.otherName) return { recusado: "A consulta ligada a este WhatsApp não é da pessoa citada.", orientacao: "Consultas de outra pessoa não podem ser informadas nem alteradas por aqui. Não use a consulta de quem escreve no lugar. Se for a própria pessoa e o nome puder estar diferente no agendamento, pergunte como ele foi informado." };
      if (!listed.appointments.length) return { consultas: [], ...(listed.cancelled?.length ? { canceladas: listed.cancelled.map((item) => ({ paciente: item.patient, inicio: localTime(item.start), cidade: item.site })) } : {}), orientacao: "Nenhuma consulta futura vinculada a esta conversa. Se ela foi cancelada aqui e a pessoa quer voltar atrás, consulte os horários e prepare um novo agendamento com os dados que já tem, sem perguntar cidade ou horário de novo. Se foi marcada por outro canal, a doutora precisa conferir: ofereça deixar o pedido para ela." };
      return { consultas: listed.appointments.map((item, index) => { const start = localTime(item.start); return { consulta: "consulta_" + (index + 1), ...(item.patient ? { paciente: item.patient } : {}), inicio: start, dia_semana: weekday(start.slice(0, 10)),
        ...(item.site === "cassino" || item.site === "pelotas" ? { cidade: item.site } : {}), situacao: item.status === "confirmed" ? "presença confirmada" : "marcada" }; }) };
    }),
    tool("preparar_agendamento", "Prepara uma nova consulta em um horário livre já escolhido pela pessoa. Não grava: o sistema pergunta ao paciente e só grava se ele aceitar.", object({
      nome: { type: "string", description: "Nome e sobrenome de quem será atendido, como a pessoa escreveu nesta conversa. Se só houver o primeiro nome, peça o sobrenome uma vez antes. Vazio se ainda não informou." },
      cidade: city, primeira_consulta: firstVisit,
      inicio: { type: "string", description: "Data e hora escolhidas, AAAA-MM-DDTHH:mm, no fuso da clínica." }, depois_de_confirmar: followUp,
    }), book, async (args) => {
      // O nome vai para a agenda da doutora: precisa ter sido escrito pelo paciente.
      const written = new Set(words(said)), name = args.nome.trim();
      if (!words(name).length || bookingUrl.test(name) || /[<>@/\\]|\d/.test(name) || !words(name).every((word) => written.has(word)))
        return { falta: "nome", orientacao: "Peça o nome completo de quem será atendido e use exatamente o que a pessoa escrever." };
      return propose({ action: "book", site: args.cidade, firstVisit: args.primeira_consulta, start: args.inicio, eventId: "", name }, args.depois_de_confirmar);
    }),
    tool("preparar_alteracao", "Prepara a remarcação, o cancelamento ou a confirmação de presença de uma consulta já marcada, somente a pedido claro da pessoa. Não grava: o sistema pergunta ao paciente e só grava se ele aceitar.", object({
      tipo: { type: "string", enum: ["remarcar", "cancelar", "confirmar_presenca"] },
      consulta: { type: "string", description: "Referência devolvida por ver_consultas nesta resposta." },
      inicio: optional("string", "Novo dia e hora ao remarcar, AAAA-MM-DDTHH:mm. null nos demais casos ou se a pessoa ainda não escolheu."), depois_de_confirmar: followUp,
    }), change, async (args) => {
      const target = reference(args.consulta);
      if (!target) return unknownReference;
      return propose({ ...target, action: ({ remarcar: "reschedule", cancelar: "cancel", confirmar_presenca: "confirm" } as const)[args.tipo], start: args.inicio ?? "", name: "" }, args.depois_de_confirmar);
    }),
  ];

  const operation = (pending: PendingBooking) => ({ operacao: { book: "agendar", reschedule: "remarcar", cancel: "cancelar", confirm: "confirmar presença" }[pending.action], inicio: localTime(pending.start),
    ...(pending.name ? { nome: pending.name } : {}), ...(pending.site ? { cidade: pending.site } : {}), ...(pending.firstVisit === undefined ? {} : { primeira_consulta: pending.firstVisit }) });
  const now = options.now ?? new Date();
  const today = localDate(now, timeZone);
  const proposal = previous?.pending;
  const state = {
    agora: localTime(now.toISOString()), fuso: timeZone,
    calendario: Array.from({ length: 15 }, (_, index) => { const date = datePlus(today, index); return date + " " + weekday(date); }),
    ...(proposal ? { proposta_anterior: {
      ...operation(proposal),
      situacao: { decline: "a pessoa recusou", change: "a pessoa quer mudar algo ou impôs uma condição", unclear: "a resposta não deixou claro se aceita", other: "a pessoa mudou de assunto", expired: "o prazo para confirmar acabou" }[previous.answer] + "; nada foi gravado",
      ...(previous.answer === "unclear" || previous.answer === "change" ? { orientacao: "Se a pessoa ainda parece querer, com ou sem mudança, prepare agora com a ferramenta para ela poder confirmar. Não peça confirmação com suas palavras: o aceite só vale para a pergunta do sistema." } : {}),
      ...(proposal.followUp ? { ainda_falta: proposal.followUp } : {}),
    } } : {}),
    ...(recorded ? { acabou_de_gravar: { ...operation(recorded.pending),
      orientacao: "O paciente aceitou, o sistema gravou e já informa isso antes da sua mensagem. Não repita, não comente e não peça confirmação disso. Escreva só a continuação: responda ao resto da última mensagem e siga com o que falta, consultando e preparando o próximo pedido se já houver dados. Deixe mensagem vazia se não faltar nada.",
      ...(recorded.pending.followUp ? { ainda_falta: recorded.pending.followUp } : {}) } } : {}),
    ...(forwarded ? { ja_encaminhado: true, orientacao: "O pedido desta pessoa já foi encaminhado à Dra. Luciana, que responde assim que puder. Não encaminhe o mesmo pedido de novo, mas continue ajudando em todo o resto, inclusive consultando e preparando horários que não dependam dela. Não repita que ela vai responder a cada mensagem nem devolva o que a pessoa disse sem acrescentar algo útil." } : {}),
  };
  const access: AgendaAccess = { tools, state, facts: () => seen.join("\n"), proposed: () => Boolean(turn.proposal), recorded: Boolean(recorded) };
  return { access, turn };
}
