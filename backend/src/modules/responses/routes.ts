import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Prisma, ResponseTemplate } from "../../generated/prisma/client.js";
import type { createDatabase } from "../../plugins/database.js";
import { AccessError } from "../users/service.js";
import { saveAndPublish } from "../content/versions.js";

const contentSchema = z.strictObject({
  title: z.string().trim().min(3).max(120),
  category: z.string().trim().min(1).max(80),
  kind: z.enum(["response", "knowledge"]),
  questionExamples: z.array(z.string().trim().min(1).max(500)).max(20),
  answer: z.string().trim().min(1).max(12_000),
  variations: z.array(z.string().trim().min(1).max(6000)).max(10),
  isActive: z.boolean(),
});
const revisionSchema = z.strictObject({ revision: z.number().int().min(1).max(2_147_483_646) });
const updateSchema = contentSchema.partial().extend({
  revision: revisionSchema.shape.revision,
}).refine((input) => Object.keys(input).some((key) => key !== "revision"));
const querySchema = z.strictObject({
  search: z.string().trim().max(200).default(""),
  category: z.string().trim().max(80).optional(),
  state: z.enum(["active", "inactive", "all"]).default("active"),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
const idSchema = z.strictObject({ id: z.uuid() });
// reviewStatus é legado e não sai da API.
const publicItem = ({ reviewStatus: _legacy, ...item }: ResponseTemplate) => item;
const summarySelect = {
  id: true, title: true, category: true, kind: true, isActive: true,
  revision: true, updatedAt: true,
} as const;

type Services = {
  database: ReturnType<typeof createDatabase>;
  currentUser: (request: FastifyRequest) => Promise<{ id: string }>;
};

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AccessError(400, "Revise os campos e os limites do assunto.");
  return result.data;
}

// Registrar dentro do escopo protegido: herda origem/JSON, no-store e erros seguros.
// Salvar publica o conteúdo na versão em uso (saveAndPublish); nada é enviado ao WhatsApp.
export async function registerResponseRoutes(app: FastifyInstance, { database, currentUser }: Services) {
  app.get("/api/v1/responses", async (request) => {
    await currentUser(request);
    const query = parse(querySchema, request.query);
    const where: Prisma.ResponseTemplateWhereInput = {
      ...(query.state !== "all" ? { isActive: query.state === "active" } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.search ? { OR: ["title", "answer", "category"].map((field) => ({
        [field]: { contains: query.search, mode: "insensitive" },
      })) } : {}),
    };
    const pageSize = 20;
    const [items, total, categories] = await database.$transaction([
      database.responseTemplate.findMany({ where, select: summarySelect,
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }], skip: (query.page - 1) * pageSize, take: pageSize }),
      database.responseTemplate.count({ where }),
      database.responseTemplate.findMany({ select: { category: true }, distinct: ["category"], orderBy: { category: "asc" } }),
    ]);
    return { items, total, page: query.page, pageSize, categories: categories.map((item) => item.category) };
  });

  app.get("/api/v1/responses/:id", async (request) => {
    await currentUser(request);
    const { id } = parse(idSchema, request.params);
    const response = await database.responseTemplate.findUnique({ where: { id } });
    if (!response) throw new AccessError(404, "Assunto não encontrado.");
    return { response: publicItem(response) };
  });

  app.post("/api/v1/responses", async (request, reply) => {
    const actor = await currentUser(request);
    const input = parse(contentSchema, request.body);
    const response = await saveAndPublish(database, actor.id, (tx) => tx.responseTemplate.create({ data: input }), (item) => `Assunto criado: ${item.title}`);
    return reply.code(201).send({ response: publicItem(response) });
  });

  app.patch("/api/v1/responses/:id", async (request) => {
    const actor = await currentUser(request);
    const { id } = parse(idSchema, request.params);
    const { revision, ...data } = parse(updateSchema, request.body);
    const response = await saveAndPublish(database, actor.id, async (transaction) => {
      const result = await transaction.responseTemplate.updateMany({ where: { id, revision }, data: { ...data, revision: { increment: 1 } } });
      if (!result.count) {
        const exists = await transaction.responseTemplate.findUnique({ where: { id }, select: { id: true } });
        throw new AccessError(exists ? 409 : 404, exists
          ? "Este assunto foi alterado em outra aba ou aparelho. Reabra a versão atual antes de salvar."
          : "Assunto não encontrado.");
      }
      return transaction.responseTemplate.findUniqueOrThrow({ where: { id } });
    }, (item) => `Assunto salvo: ${item.title}`);
    return { response: publicItem(response) };
  });

  app.post("/api/v1/responses/:id/duplicate", async (request, reply) => {
    const actor = await currentUser(request);
    const { id } = parse(idSchema, request.params);
    const { revision } = parse(revisionSchema, request.body);
    const response = await saveAndPublish(database, actor.id, async (tx) => {
      const source = await tx.responseTemplate.findUnique({ where: { id } });
      if (!source) throw new AccessError(404, "Assunto não encontrado.");
      if (source.revision !== revision) throw new AccessError(409, "Reabra a versão atual antes de duplicar.");
      return tx.responseTemplate.create({ data: {
        title: `${source.title.slice(0, 112)} (cópia)`, category: source.category, kind: source.kind,
        questionExamples: source.questionExamples, answer: source.answer, variations: source.variations,
        // A cópia nasce fora do atendimento, para não repetir o original.
        isActive: false,
      } });
    }, (item) => `Assunto duplicado: ${item.title}`);
    return reply.code(201).send({ response: publicItem(response) });
  });
}
