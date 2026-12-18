/** Resposta no formato que a IA devolve ao atendimento (schema "reply"). */
export const aiReply = (mensagem: string, handoff?: string) => JSON.stringify({ mensagem, passar_para_doutora: handoff !== undefined, situacao: handoff ?? "" });
