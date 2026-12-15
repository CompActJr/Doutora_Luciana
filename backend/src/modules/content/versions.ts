import { createHash } from "node:crypto";
import type { ContentSnapshot } from "@dra/contracts";
import type { Prisma } from "../../generated/prisma/client.js";
import { AccessError } from "../users/service.js";
import { behaviorRuleSelect } from "../assistant/behavior-rules.js";

export async function readSnapshot(database: Prisma.TransactionClient): Promise<ContentSnapshot> {
  const [items, assistant, behaviorRules] = await Promise.all([
    database.responseTemplate.findMany({ orderBy: { id: "asc" } }),
    database.assistantSettings.findUnique({ where: { id: "clinic" } }),
    database.assistantBehaviorRule.findMany({ select: behaviorRuleSelect, orderBy: { id: "asc" } }),
  ]);
  // Mantém o formato das versões já salvas: "Usar no atendimento" equivale a ativo + Revisado.
  const item = ({ kind: _kind, reviewStatus: _legacy, ...data }: (typeof items)[number]) => ({ ...data, reviewStatus: data.isActive ? "reviewed" as const : "draft" as const });
  const responses = items.filter(({ kind }) => kind !== "knowledge").map(item);
  const knowledge = items.filter(({ kind }) => kind === "knowledge").map(item).map(({ answer: content, variations: _variations, ...data }) => ({ ...data, content }));
  return JSON.parse(JSON.stringify({ schemaVersion: 1, responses, knowledge, assistant, behaviorRules })) as ContentSnapshot;
}
export function fingerprint(snapshot: ContentSnapshot) {
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)])) : value;
  return createHash("sha256").update(JSON.stringify(canonical(snapshot))).digest("hex");
}
export function publicationIssues(snapshot: ContentSnapshot): string[] {
  const issues: string[] = [];
  if (!snapshot.assistant) issues.push("Salve a configuração da assistente.");
  const active = [...snapshot.responses, ...snapshot.knowledge].filter((item) => item.isActive);
  if (!active.length) issues.push("Coloque pelo menos um assunto em uso.");
  const pending = active.filter((item) => item.reviewStatus !== "reviewed").length;
  if (pending) issues.push(`Revise os ${pending} conteúdos ativos antes de ativar uma versão interna.`);
  if (JSON.stringify(snapshot).length > 1_000_000) issues.push("O conjunto de conteúdo excede o limite de uma versão (1 milhão de caracteres).");
  return issues;
}
export function snapshotFromJson(value: unknown): ContentSnapshot {
  const snapshot = value as ContentSnapshot;
  if (!snapshot || snapshot.schemaVersion !== 1) throw new AccessError(409, "Formato de versão não suportado.");
  return snapshot;
}
export function concurrencyError(error: unknown): never {
  if (error && typeof error === "object" && "code" in error && ["P2034", "P2002"].includes(String(error.code))) {
    throw new AccessError(409, "O conteúdo ou a versão ativa mudou. Atualize a prévia e tente novamente.");
  }
  throw error;
}

// Salvar = conteúdo em uso (decisão do usuário em 14/12/2026). Toda gravação
// de conteúdo passa por aqui: na mesma transação, depois da escrita, a base
// salva vira uma nova versão imutável e o ponteiro ativo passa a apontá-la.
// Falha em qualquer etapa desfaz a gravação e a publicação juntas.
// A automação expõe só itens em uso (inService, em ai/engine).
type Database = { $transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>, options?: { timeout?: number }): Promise<T> };

export async function publishSavedContent(tx: Prisma.TransactionClient, actorId: string, note: string) {
  const snapshot = await readSnapshot(tx);
  const hash = fingerprint(snapshot);
  const release = await tx.contentRelease.findUnique({ where: { id: "clinic" }, include: { version: { select: { fingerprint: true } } } });
  if (release && release.version.fingerprint === hash) return release.versionId;
  if (JSON.stringify(snapshot).length > 1_000_000) throw new AccessError(409, "O conteúdo excede o limite de uma versão (1 milhão de caracteres).");
  const created = await tx.contentVersion.create({ data: { snapshot: JSON.parse(JSON.stringify(snapshot)), fingerprint: hash, note: note.slice(0, 500), actorId }, select: { id: true } });
  await tx.contentRelease.upsert({ where: { id: "clinic" }, create: { id: "clinic", versionId: created.id }, update: { versionId: created.id, revision: { increment: 1 } } });
  return created.id;
}

export function saveAndPublish<T>(database: Database, actorId: string, work: (tx: Prisma.TransactionClient) => Promise<T>, note: (result: T) => string) {
  return database.$transaction(async (tx) => {
    // Serializa gravações: a cópia publicada sempre inclui a gravação anterior já confirmada.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(4210551)`;
    const result = await work(tx);
    await publishSavedContent(tx, actorId, note(result));
    return result;
  }, { timeout: 15_000 });
}
