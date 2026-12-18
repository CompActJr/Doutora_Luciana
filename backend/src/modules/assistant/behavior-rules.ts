import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { SimulationMessage } from "@dra/contracts";
import type { createDatabase } from "../../plugins/database.js";
import { AccessError } from "../users/service.js";
import { saveAndPublish } from "../content/versions.js";
import { contentId, contentRevision, parseContent } from "../content/validation.js";

export const behaviorRuleSelect = {
  id: true, text: true, isActive: true, revision: true, origin: true,
  sourceSimulationId: true, sourceMessageIndex: true, createdAt: true, updatedAt: true,
} as const;
const text = z.string().trim().min(3).max(1000);
const createSchema = z.strictObject({ text, requestId: z.uuid(), source: z.strictObject({ simulationId: z.uuid(), messageIndex: z.number().int().min(0).max(2_147_483_647) }).optional() });
const updateSchema = z.strictObject({ revision: contentRevision, text: text.optional(), isActive: z.boolean().optional() }).refine(input => input.text !== undefined || input.isActive !== undefined);
type Services = { database: ReturnType<typeof createDatabase>; currentUser: (request: FastifyRequest) => Promise<{ id: string }> };

export function behaviorRuleHash(input: Pick<z.infer<typeof createSchema>, "text" | "source">) {
  return createHash("sha256").update(JSON.stringify({ text: input.text, source: input.source ?? null })).digest("hex");
}

export async function registerBehaviorRuleRoutes(app: FastifyInstance, { database, currentUser }: Services) {
  app.get("/api/v1/assistant-rules", async request => {
    await currentUser(request);
    return { items: await database.assistantBehaviorRule.findMany({ select: behaviorRuleSelect, orderBy: [{ createdAt: "desc" }, { id: "asc" }] }) };
  });
  app.post("/api/v1/assistant-rules", async (request, reply) => {
    const user = await currentUser(request);
    const input = parseContent(createSchema, request.body);
    const requestHash = behaviorRuleHash(input);
    const result = await saveAndPublish(database, user.id, async tx => {
      // Serializa limites e repetição, inclusive entre abas; não altera a titularidade.
      await tx.$queryRaw`SELECT "id" FROM "panelOwner" WHERE "id" = 'clinic' FOR UPDATE`;
      const prior = await tx.assistantBehaviorRule.findUnique({ where: { requestId: input.requestId } });
      if (prior) {
        if (prior.createdBy !== user.id || prior.requestHash !== requestHash) throw new AccessError(409, "Identificador já utilizado para outra regra.");
        return { created: false, rule: await tx.assistantBehaviorRule.findUniqueOrThrow({ where: { id: prior.id }, select: behaviorRuleSelect }) };
      }
      if (input.source) {
        const simulation = await tx.simulation.findFirst({ where: { id: input.source.simulationId, userId: user.id } });
        if (!simulation) throw new AccessError(404, "Conversa não encontrada.");
        if ((simulation.messages as SimulationMessage[])[input.source.messageIndex]?.role !== "assistant") throw new AccessError(400, "Selecione uma resposta da assistente.");
      }
      if (await tx.assistantBehaviorRule.count() >= 100) throw new AccessError(409, "Limite de 100 regras. Edite uma regra existente.");
      if (await tx.assistantBehaviorRule.count({ where: { isActive: true } }) >= 30) throw new AccessError(409, "Limite de 30 regras habilitadas. Desative uma antes de adicionar outra.");
      const rule = await tx.assistantBehaviorRule.create({ data: {
        text: input.text, requestId: input.requestId, requestHash, createdBy: user.id,
        origin: input.source ? "simulator" : "manual", sourceSimulationId: input.source?.simulationId, sourceMessageIndex: input.source?.messageIndex,
      }, select: behaviorRuleSelect });
      return { created: true, rule };
    }, () => "Regra de comportamento salva");
    return reply.code(result.created ? 201 : 200).send({ rule: result.rule });
  });
  app.patch("/api/v1/assistant-rules/:id", async request => {
    const actor = await currentUser(request);
    const { id } = parseContent(contentId, request.params);
    const { revision, ...data } = parseContent(updateSchema, request.body);
    const rule = await saveAndPublish(database, actor.id, async tx => {
      await tx.$queryRaw`SELECT "id" FROM "panelOwner" WHERE "id" = 'clinic' FOR UPDATE`;
      const current = await tx.assistantBehaviorRule.findUnique({ where: { id } });
      if (!current) throw new AccessError(404, "Regra não encontrada.");
      if (current.revision !== revision) throw new AccessError(409, "A regra mudou. Reabra a versão atual antes de salvar.");
      if (data.isActive && !current.isActive && await tx.assistantBehaviorRule.count({ where: { isActive: true } }) >= 30) throw new AccessError(409, "Limite de 30 regras habilitadas.");
      return tx.assistantBehaviorRule.update({ where: { id }, data: { ...data, revision: { increment: 1 } }, select: behaviorRuleSelect });
    }, () => "Regra de comportamento salva");
    return { rule };
  });
}
