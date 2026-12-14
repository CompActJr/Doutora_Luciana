import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { AutomationContentResponse } from "@dra/contracts";
import type { AuthServices } from "../auth/routes.js";
import { snapshotFromJson } from "../content/versions.js";

const digest = (value: string) => createHash("sha256").update(value).digest();

export async function registerAutomationRoutes(app: FastifyInstance, { database, env }: Pick<AuthServices, "database" | "env">) {
  const expected = env.N8N_SERVICE_TOKEN ? digest(env.N8N_SERVICE_TOKEN) : undefined;
  app.addHook("onRequest", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    // Credencial de serviço; nunca aceitar sessão da doutora como alternativa.
    if (!expected) return reply.code(503).send({ message: "Integração n8n indisponível." });
    const match = /^Bearer ([A-Za-z0-9_-]{32,256})$/i.exec(request.headers.authorization ?? "");
    if (!match || !timingSafeEqual(digest(match[1]), expected)) {
      return reply.header("WWW-Authenticate", "Bearer").code(401).send({ message: "Credencial de serviço inválida." });
    }
    // Esta rota não é utilizada pelo navegador e não habilita CORS.
    if (request.headers.origin) return reply.code(403).send({ message: "Acesso exclusivo de serviço." });
  });
  app.get("/content", async (request, reply) => {
    if (Object.keys(request.query as object).length) return reply.code(400).send({ message: "Esta consulta não aceita parâmetros." });
    // Lê o ponteiro e sua versão imutável, sem consultar os rascunhos.
    const release = await database.contentRelease.findUnique({ where: { id: "clinic" }, include: { version: true } });
    if (!release) return reply.code(409).send({ message: "Nenhuma versão ativa no painel." });
    const snapshot = snapshotFromJson(release.version.snapshot);
    if (!snapshot.assistant) return reply.code(409).send({ message: "A versão ativa não possui configuração da assistente." });
    const { displayName, introduction, tone, boundaries, handoffTriggers, handoffMessage, schedulingInstructions } = snapshot.assistant;
    const result: AutomationContentResponse = {
      version: { id: release.version.id, number: release.version.number, fingerprint: release.version.fingerprint, createdAt: release.version.createdAt.toISOString() },
      content: {
        schemaVersion: 1,
        responses: snapshot.responses.filter((item) => item.isActive && item.reviewStatus === "reviewed").map(({ id, title, category, questionExamples, answer, variations }) => ({ id, title, category, questionExamples, answer, variations })),
        knowledge: snapshot.knowledge.filter((item) => item.isActive && item.reviewStatus === "reviewed").map(({ id, title, category, content }) => ({ id, title, category, content })),
        assistant: { displayName, introduction, tone, boundaries, handoffTriggers, handoffMessage, schedulingInstructions },
        behaviorRules: (snapshot.behaviorRules ?? []).filter(rule => rule.isActive).map(({ id, text, revision }) => ({ id, text, revision })),
      },
    };
    // Somente metadados; nunca registrar conteúdo ou cabeçalhos de autenticação.
    request.log.info({ event: "automation.content.read", versionId: result.version.id, requestId: request.id }, "Consulta n8n à versão ativa");
    return result;
  });
}
