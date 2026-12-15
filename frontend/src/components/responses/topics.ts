import type { ContentKind } from "@dra/contracts";

// Mesmos rótulos enviados à IA (backend/src/modules/ai/instructions.ts).
export const usages: { value: ContentKind; title: string; help: string }[] = [
  { value: "knowledge", title: "Usar como informação", help: "Ela responde com as próprias palavras, a partir deste texto." },
  { value: "response", title: "Responder quase com estas palavras", help: "Ela mantém o seu texto e muda só o necessário." },
];

type Topic = { title: string; kind: ContentKind; questions: string[]; hint: string; found: RegExp };
// Assuntos que quase todo paciente pergunta. Só abrem o formulário com o título e
// exemplos de perguntas: o texto é sempre da doutora, nada é cadastrado sozinho.
export const topics: Topic[] = [
  { title: "Endereço", kind: "knowledge", questions: ["Onde fica a clínica?", "Qual o endereço?", "Tem estacionamento?"], hint: "Rua, número, bairro, cidade, ponto de referência e estacionamento.", found: /endereco|localizacao/ },
  { title: "Horário de atendimento", kind: "knowledge", questions: ["Qual o horário de atendimento?", "Que horas abre?", "Atende aos sábados?"], hint: "Dias e horários em que você atende, e quando não atende.", found: /horario/ },
  { title: "Serviços e tratamentos", kind: "knowledge", questions: ["Quais tratamentos vocês fazem?", "Vocês fazem limpeza?"], hint: "O que você faz e também o que não faz.", found: /servico|tratamento/ },
  { title: "Valores", kind: "response", questions: ["Quanto custa a consulta?", "Qual o valor do tratamento?"], hint: "O que ela deve dizer quando perguntarem preço. Se não quiser informar valores, escreva como ela explica isso.", found: /valor|preco/ },
  { title: "Formas de pagamento", kind: "knowledge", questions: ["Quais as formas de pagamento?", "Aceita cartão?", "Parcela?"], hint: "Pix, dinheiro, cartão e em quantas vezes.", found: /pagamento/ },
  { title: "Convênios", kind: "knowledge", questions: ["Aceita convênio?", "Atende plano odontológico?"], hint: "Quais convênios aceita ou se atende só particular, e se emite recibo para reembolso.", found: /convenio|plano/ },
  { title: "Primeira consulta", kind: "response", questions: ["Como funciona a primeira consulta?", "Quanto tempo dura a avaliação?"], hint: "O que acontece na primeira consulta, quanto dura e o que levar.", found: /primeira consulta|avaliacao/ },
];
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const missingTopics = (titles: string[]) => topics.filter(({ found }) => !titles.some(title => found.test(plain(title))));
