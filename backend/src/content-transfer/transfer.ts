// Rodar no host com pnpm run content:transfer. Só grava com --apply e
// CONTENT_TARGET_DATABASE_URL separado, no banco já migrado com titular.
import { randomUUID } from "node:crypto";
import { behaviorRuleHash } from "../modules/assistant/behavior-rules.js";
import { createDatabase } from "../plugins/database.js";
import { fingerprint, publicationIssues, saveAndPublish, snapshotFromJson } from "../modules/content/versions.js";
import { inService } from "../modules/ai/engine.js";
import type { ContentSnapshot } from "@dra/contracts";

type Database = ReturnType<typeof createDatabase>;

export function activeContent(snapshot: ContentSnapshot) {
  if (!snapshot.assistant || publicationIssues(snapshot).length) throw new Error("invalid");
  const { displayName, introduction, tone, boundaries, handoffTriggers, handoffMessage, schedulingInstructions } = snapshot.assistant;
  const assistant = { displayName, introduction, tone, boundaries, handoffTriggers, handoffMessage, schedulingInstructions };
  const items = [
    ...snapshot.responses.filter(inService).map(({ title, category, questionExamples, answer, variations }) =>
      ({ title, category, questionExamples, answer, variations, kind: "response" })),
    ...snapshot.knowledge.filter(inService).map(({ title, category, questionExamples, content }) =>
      ({ title, category, questionExamples: questionExamples ?? [], answer: content, variations: [], kind: "knowledge" })),
  ];
  const rules = (snapshot.behaviorRules ?? []).filter(r => r.isActive).map(r => r.text);
  if (!items.length || /\[EXEMPLO|exemplo para revis/i.test(JSON.stringify({ assistant, items, rules }))) throw new Error("examples");
  return { assistant, items, rules };
}

export async function transfer(source: Database, target?: Database) {
  const release = await source.contentRelease.findUniqueOrThrow({ where: { id: "clinic" }, include: { version: true } });
  return transferVersion(release.version, target);
}

export async function transferVersion(version: { snapshot: unknown; fingerprint: string }, target?: Database) {
  const snapshot = snapshotFromJson(version.snapshot);
  if (fingerprint(snapshot) !== version.fingerprint) throw new Error("snapshot");
  const { assistant, items, rules } = activeContent(snapshot);
  if (target) {
    const { userId } = await target.panelOwner.findUniqueOrThrow({ where: { id: "clinic", user: { disabled: false } } });
    await saveAndPublish(target, userId, async tx => {
      if (await tx.contentVersion.count() || await tx.responseTemplate.count() || await tx.assistantSettings.count() ||
          await tx.assistantBehaviorRule.count() || await tx.simulation.count() || await tx.user.count() !== 1) throw new Error("not empty");
      await tx.assistantSettings.create({ data: { id: "clinic", ...assistant } });
      await tx.responseTemplate.createMany({ data: items.map(item => ({ ...item, isActive: true, reviewStatus: "reviewed" })) });
      for (const text of rules) {
        await tx.assistantBehaviorRule.create({ data: {
          text, createdBy: userId, origin: "manual", requestId: randomUUID(), requestHash: behaviorRuleHash({ text }),
        } });
      }
    }, () => "Transferência inicial do conteúdo em uso");
  }
  return { assuntos: items.length, regras: rules.length, gravado: Boolean(target) };
}
