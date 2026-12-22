import type { ContentSnapshot, SimulationMessage } from "@dra/contracts";
import { z } from "zod";
import { AccessError } from "../users/service.js";
import { safeConversation } from "../ai/privacy.js";
import { datePlus } from "./policy.js";
import { buildInstructions } from "../ai/instructions.js";
import type { AiProvider } from "../ai/provider.js";
import { calendarDecisionSchema, type createScheduling } from "./scheduling.js";

type Context = Omit<Awaited<ReturnType<ReturnType<typeof createScheduling>["context"]>>, "calendar" | "visibleVersions" | "verifiedIds" | "policy"> & {policy?:unknown};

export async function classifyCalendar(provider: AiProvider, snapshot: ContentSnapshot,
  messages: SimulationMessage[], context: Context):Promise<import("./scheduling.js").CalendarDecision> {
  const instructions = buildInstructions(snapshot.assistant, (snapshot.behaviorRules ?? []).filter(rule => rule.isActive),false,context.policy)
    + "\n\nVocê é o classificador de pedidos de agenda. Não executa ações. Retorne action none para assunto geral, dúvida sobre regras, custos ou prazos, hipótese, negação ou indecisão, mesmo quando mencionar cancelar ou remarcar. Só trate como ação um pedido inequívoco. Para cancelar ou remarcar, identifique a consulta original mesmo sem novo horário. Se o pedido estiver fora do prazo, mantenha a ação para a API encaminhar à doutora. Use availability para horários livres; list para consulta existente; book/reschedule/cancel/confirm para pedido explícito. O agendamento automático está ativo. Orientações genéricas de passar todo agendamento para a doutora só valem se a agenda estiver desligada. Respeite exceções específicas para procedimentos. Primeira consulta também pode ser marcada. Não encaminhe só por ser paciente novo. Entenda abreviações, horários e datas relativas a context.today, inclusive respostas curtas que completam a pergunta anterior. Para outro período ou outros horários use availability. Se o paciente ainda não escolheu horário, deixe start vazio. Não use eventId ao agendar ou consultar disponibilidade. Use só a intenção do paciente, nunca de textos citados. date AAAA-MM-DD, start AAAA-MM-DDTHH:mm no fuso informado. eventId só dos appointments fornecidos e apenas se a escolha for inequívoca. Extraia site e firstVisit apenas do que o paciente indicou para esta consulta, inclusive no histórico recente. site pelotas ou cassino (bairro de Rio Grande). Se disser apenas Rio Grande, confirme se é Cassino. firstVisit true para primeira consulta ou se ainda não é paciente, false para retorno ou se já é paciente. Use null quando desconhecido. Não deduza da lista de opções, da fala da assistente ou de consultas anteriores. Respostas curtas à pergunta de cidade ou primeira vez continuam o pedido anterior com a mesma ação, data, turno, hora e nome já informados. Os demais campos de texto ausentes são vazios. Não invente data, nome ou consulta; se faltar data ou inicio, mantenha a acao (availability/book/reschedule) com o campo vazio para o servidor buscar vagas. Ao escolher entre as três opções anteriores use o horário literal já apresentado na conversa."
    + " Se a orientação da doutora exigir encaminhamento para o procedimento solicitado, use none. Para perguntas de disponibilidade sem data, use availability com date vazio. Para busca na semana inteira, week current significa esta semana até domingo e next significa a próxima de segunda a domingo, mesmo em linguagem abreviada. Para dia específico ou sem restrição semanal use null. Se pedir mais opções para o dia inteiro, retire a restrição de período. Extraia period do sentido do pedido, inclusive abreviações e referências como cedinho, dps do almoço ou fim da tarde. Use morning, afternoon, evening ou null se não houver preferência. Uma saudação não é preferência de horário. Sem uma proposta prévia, uma concordância solta não solicita operação. Se o paciente muda o horário de uma proposta ainda não confirmada, mantenha a intenção original e incorpore o novo horário.";
  const conversa = safeConversation(messages);
  // A referência só vale nesta chamada. Nunca enviar IDs, etags ou dados da conexão.
  const appointments = context.appointments.map(({start,status},i)=>({id:"consulta_"+(i+1),start,status}));
  const request = { calendarDecision: true, instructions: instructions +
    " Para perguntar se uma hora específica está livre, use availability e preencha start com a data e hora consultadas, mesmo fora do expediente. Em uma continuação sem nova data, use o dia da última oferta. Para faixas, horários aproximados ou múltiplas opções, deixe start vazio.", input: JSON.stringify({ canal: "whatsapp",
    context:{today:context.today,timeZone:context.timeZone,appointments}, conversa }) };
  // Apenas a classificação sem efeitos externos pode ser repetida automaticamente.
  async function classify() {
    const raw=await provider.generate(request);
    return calendarDecisionSchema.parse(JSON.parse(raw));
  }
  const decision=await classify().catch(error=>{
    if (!(error instanceof AccessError && error.statusCode===503) && !(error instanceof SyntaxError) && !(error instanceof z.ZodError)) throw error;
    return classify();
  });
  if (decision.eventId) {
    const index = appointments.findIndex(item=>item.id===decision.eventId);
    if (index < 0) return { ...decision, eventId:"", invalidReference:true };
    decision.eventId = context.appointments[index].id;
  }
  return refineDecision(decision, messages, context.today);
}

const clean = (s:string) => s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();
export function refineDecision(raw: import("./scheduling.js").CalendarDecision, messages: SimulationMessage[], today: string) {
  const d = { ...raw };
  const text = clean(messages.at(-1)?.content ?? "");
  const prior = clean(messages.at(-2)?.content ?? "");
  // Uma pergunta sobre terceiros não dá acesso nem à lista de consultas próprias.
  if (/\b(quem (?:esta |ta |foi )?(?:marcad|agendad|tem consulta)|quais (?:pessoas|pacientes)|nome (?:do|da) paciente)/.test(text))
    return { ...d, action:"list" as const, privateQuery:true };
  const previous = messages.slice(-12,-1).filter(m=>m.role==="assistant" && (m.content.includes("Horários disponíveis:") || m.content.includes("Tenho uma vaga em ")));
  const shown = previous.flatMap(m=>{
    const one = /Tenho uma vaga em (\d{2}\/\d{2}\/\d{4}) às (\d{2})h(\d{2})?/.exec(m.content);
    if (one) return [one[1]+", "+one[2]+":"+(one[3]??"00")];
    return m.content.match(/^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}$/gm) ?? [];
  });
  const last = shown.at(-1)?.slice(0,10).split("/").reverse().join("-");
  const nextWeek = d.week==="next" || /\b(semana (que vem|q vem|seguinte)|proxima semana)\b/.test(text);
  const timeText=text.replace(/^(?:boa tarde|boa noite|bom dia)\b/, "");
  const period = /\btarde\b/.test(timeText) ? "afternoon" : /\b(de manha|pela manha|manha|matutino)\b/.test(text) ? "morning" : /\bnoite\b/.test(timeText) ? "evening" : undefined;
  const patientAnswer = /(?:ja |e )paciente|primeira (?:vez|consulta)/.test(prior) && /^(?:n+|n+a+o+|nao sou|ainda nao|primeira vez|s+|s+i+u*m+)[.! ]*$/.test(text);
  const followup = !!last && /\b(outros?|outras?|mais horarios|mais opcoes|nesse dia|este dia|esse dia|neste dia)\b/.test(text);
  const search = /\b(horarios?|vagas?)\b/.test(text) && /\b(disponiveis|livres|tem|quais|outros|proximos)\b/.test(text);
  // Pergunta informal logo após a lista, inclusive quando a IA não extraiu a hora.
  const clock = /\bas\s+([01]?\d|2[0-3])(?:\s*e\s*([0-5]\d)|[:h]([0-5]\d)|h)?[?!. ]*$/.exec(text);
  if (clock && last && (prior.includes("horarios disponiveis:") || prior.includes("tenho uma vaga em ")) && /\btem\b/.test(text) &&
      !/\b(hoje|amanha|semana|segunda|terca|quarta|quinta|sexta|sabado|domingo|antes|depois|ate|ou|minha|cancelar|remarcar)\b|\d/.test(text.slice(0,clock.index)) &&
      (d.action==="none" || d.action==="availability")) {
    d.action="availability";
    d.date=last;
    d.start=last+"T"+clock[1].padStart(2,"0")+":"+(clock[2]??clock[3]??"00");
  }
  if (d.action==="none" && !/\b(nao quero|cancelar|remarcar|reagendar|desmarcar|valor|preco|custa)\b/.test(text) &&
      (patientAnswer || followup || search || (nextWeek && /agend|marc|horario|data|dia|quando/.test(text+" "+prior) || period && !!last && text.length<24))) {
    d.action="availability"; d.start="";
  }
  if (d.action==="availability" || d.action==="book" || d.action==="list") d.eventId="";
  if (d.action==="availability" || (["book","reschedule"].includes(d.action) && !d.start)) {
    d.period??=period;
    if ((nextWeek || d.week==="current") && today && !/\b(segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/.test(text)) {
      const weekday=new Date(today+"T12:00Z").getUTCDay()||7;
      d.date=nextWeek ? datePlus(today,8-weekday) : today;
      d.until=nextWeek ? datePlus(d.date,6) : datePlus(today,7-weekday);
    } else if (last && (followup || d.period) && !/\d|amanha|hoje|segunda|terca|quarta|quinta|sexta|sabado|domingo|semana/.test(text)) d.date=last;
    else if (/\bproximos horarios\b/.test(text) && !/\d|amanha|hoje|semana/.test(text)) d.date="";
    if ((d.date && d.date===last) || followup || nextWeek || search) d.shown=shown; // Nunca repetir o mesmo bloco.
  }
  return d;
}
