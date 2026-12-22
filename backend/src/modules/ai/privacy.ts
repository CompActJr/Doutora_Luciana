// O servidor não decide o assunto por palavras: a mensagem inteira chega à IA. Só os
// dados que ela não precisa ver são trocados por uma marca, na chamada e na memória.
const domain = "(?:com|net|org|br|xyz|invalid|io|link|click|zip|exe|app|gl|me|info|site|online)";
const hidden: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[e-mail omitido]"],
  [/(?:https?\s?:\s?\/\/|www\.)\S+/gi, "[link omitido]"],
  [new RegExp(`(?<![\\w.])[\\w-]+(?:\\.[\\w-]+)*\\.${domain}\\/\\S+`, "gi"), "[link omitido]"],
  [/(?<!\d)\d{3}[. ]?\d{3}[. ]?\d{3}[- ]?\d{2}(?!\d)|\d{9,}/g, "[número omitido]"],
];
/** Oculta documentos, números longos, e-mails e links. O sentido da mensagem é preservado. */
export function redact(text: string) {
  // Caracteres invisíveis poderiam partir um número ou link. O ZWJ fica, pois forma emojis.
  return hidden.reduce((value, [pattern, mark]) => value.replace(pattern, mark), text.replace(/[\u00AD\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, ""));
}

/** Mensagens recentes levadas à IA e guardadas na sessão. Famílias e vários pedidos precisam de contexto. */
export const MEMORY_MESSAGES = 24;

export function safeConversation(messages: readonly { role: string; content: string }[]) {
  return messages.slice(-MEMORY_MESSAGES).map(({ role, content }) => ({ role, content: role === "user" ? redact(content) : content }));
}
