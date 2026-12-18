import type { ContentSnapshot } from "@dra/contracts";

export const bookingUrl = /(?:calendar\.app\.google|calendar\.google\.com|goo\.gl\/calendar)\b/i;

export function withoutBookingLinks(snapshot: ContentSnapshot): ContentSnapshot {
  // Conversas e versões antigas podem incluir a página pública da clínica.
  return { ...snapshot,
    responses: snapshot.responses.filter(item => !bookingUrl.test(JSON.stringify(item))),
    knowledge: snapshot.knowledge.filter(item => !bookingUrl.test(JSON.stringify(item))) };
}
