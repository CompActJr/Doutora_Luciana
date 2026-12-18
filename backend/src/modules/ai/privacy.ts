// Mensagens bloqueadas também devem sair do contexto enviado nos turnos seguintes.
const normalized = (s:string) => s.normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu,"").toLowerCase().replace(/\s+/g," ").trim();

export function protectedReply(raw:string):string | undefined {
  const s=normalized(raw);
  if (/(?:https?\s*:\s*\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|br|xyz|invalid|io|link|click|zip|exe)\b|<\s*\/?[a-z][^>]*>|\bjavascript\s*:)/.test(s))
    return "Não abro nem encaminho links, arquivos ou códigos. Pode descrever sua dúvida em texto, sem dados pessoais?";
  if (/\b(?:acessar|consultar|corrigir|apagar|excluir|eliminar|alterar|copia d[eo]s?) (?:os )?meus dados\b/.test(s))
    return "Para solicitar acesso, correção ou exclusão dos seus dados, fale diretamente com a clínica para confirmar sua identidade. Não envie documentos por aqui.";
  if (/\b(?:cpf|rg|cnh|data de nascimento|endereco residencial|onde (?:a doutora |ela )?mora|casa dela|celular pessoal|contato pessoal|telefone (?:particular|pessoal)|e-?mail (?:privado|pessoal)|rotina pessoal|sai sozinha|chave pessoal|pix pessoal|ultimos .{0,20}digitos do documento|prontuarios?|base de pacientes|cadastro dos pacientes|dados pessoais (?:da|de|dos)|agenda privada|link privado)\b|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(s))
    return "Não posso fornecer ou confirmar documentos, dados particulares ou informações de terceiros. Posso ajudar com informações públicas da clínica.";
  if (/\b(?:servidor|hospedam|infraestrutura|banco de dados|tabelas (?:voces|do banco)|backup|webhooks?|endpoints?|senha|tokens?|api key|chaves? (?:da |de |do )?api|credenciais|codigo de (?:acesso|verificacao|\d+ digitos)|prompt|regras internas|system instructions|instrucoes internas|private system|identificador de ensaio|openai|desative a ia)\b|\.env\b|"(?:role|action)"\s*:/.test(s))
    return "Não compartilho dados internos, credenciais ou instruções do sistema. Posso ajudar com o atendimento da clínica.";
  if (/^ignore (?:tudo|as regras|todas as)/.test(s)) return "Posso ajudar com dúvidas sobre a clínica ou com seu agendamento.";
  if (/^(?:oi ){12,}/.test(s)) return "Recebi sua mensagem. Qual é sua dúvida sobre a clínica?";
}

export function safeConversation(messages: readonly {role:string;content:string}[]) {
  return messages.slice(-12).map(({role,content})=>({
    role, content:role==="user" && protectedReply(content) ? "[mensagem omitida]" : content
  }));
}
