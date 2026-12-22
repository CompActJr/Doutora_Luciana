import { lockSafety, optedOut, recordStop, stopRequest, suspended } from "./safety.js";
import { patientKey } from "./scheduling.js";
import { testNumbers } from "./policy.js";
import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { AutomationContentResponse, WhatsappReplyResponse } from "@dra/contracts";
import type { AuthServices } from "../auth/routes.js";
import { z } from "zod";
import { snapshotFromJson } from "../content/versions.js";
import { inService, respond } from "../ai/engine.js";
import { createAiProvider } from "../ai/provider.js";
import { AccessError } from "../users/service.js";
import { alertDoctor, alreadyForwarded, isPaused, openHandoff, phoneKey, touchPaused } from "../handoffs/service.js";
import { contentId } from "../content/validation.js";
import { createAutomationRuntime, registerRuntimeRoutes } from "./runtime.js";

const digest = (value: string) => createHash("sha256").update(value).digest();

export function isAllowedNumber(list: string | undefined, from: string) {
  if (!list) return false;
  return list.split(",").map((item) => item.trim()).some((item) => phoneKey(item) === phoneKey(from));
}

const whatsappInput = z.object({
  from: z.string().regex(/^\d{10,15}$/),
  messageId: z.string().min(1).max(200),
  // Nome que o paciente usa no WhatsApp; só identifica a conversa para a doutora.
  name: z.string().max(200).transform((value) => value.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 60).trim()).optional(),
  text: z.string().trim().max(4000).default(""),
  media: z.enum(["audio", "image", "video", "document", "sticker"]).optional(),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(6000) })).max(12).default([]),
}).strict().refine((input) => input.media || input.text.length > 0);

// Decisão de 14/12/2026: por enquanto a IA não interpreta mídia; responde pedindo texto.
export const mediaReplies = {
  audio: "Não consigo escutar áudios. Por favor, envie sua mensagem por texto.",
  image: "Não consigo ver imagens. Por favor, escreva por texto o que você precisa.",
  sticker: "Não consigo ver figurinhas. Por favor, escreva por texto o que você precisa.",
  video: "Não consigo assistir vídeos. Por favor, escreva por texto o que você precisa.",
  document: "Não consigo abrir arquivos. Por favor, escreva por texto o que você precisa.",
} as const;

export async function registerAutomationRoutes(app: FastifyInstance, services: AuthServices) {
  const {database,env,aiProvider}=services;
  const provider = aiProvider ?? createAiProvider(env);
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
        responses: snapshot.responses.filter(inService).map(({ id, title, category, questionExamples, answer, variations }) => ({ id, title, category, questionExamples, answer, variations })),
        knowledge: snapshot.knowledge.filter(inService).map(({ id, title, category, questionExamples = [], content }) => ({ id, title, category, questionExamples, content })),
        assistant: { displayName, introduction, tone, boundaries, handoffTriggers, handoffMessage, schedulingInstructions },
        behaviorRules: (snapshot.behaviorRules ?? []).filter(rule => rule.isActive).map(({ id, text, revision }) => ({ id, text, revision })),
      },
    };
    // Somente metadados; nunca registrar conteúdo ou cabeçalhos de autenticação.
    request.log.info({ event: "automation.content.read", versionId: result.version.id, requestId: request.id }, "Consulta n8n à versão ativa");
    return result;
  });

  // Teste provisório via Evolution (decisão de 14/12/2026). Fecha por padrão:
  // sem lista de números, ninguém recebe resposta. Não registra texto nem telefone.
  app.post("/whatsapp/reply", async (request, reply): Promise<WhatsappReplyResponse | typeof reply> => {
    const parsed = whatsappInput.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ message: "Mensagem inválida." });
    const input = parsed.data;
    const settings=await database.automationSettings.findUnique({where:{id:"clinic"}});
    if (!isAllowedNumber(testNumbers(settings?.policy, env.WHATSAPP_TEST_ALLOWED_NUMBERS).join(","), input.from)) return { action: "ignore" as const };
    const key=patientKey(settings?.identitySecret??env.BETTER_AUTH_SECRET,phoneKey(input.from));
    const stop=stopRequest(input.text);
    if(stop)await database.$transaction(async tx=>{await lockSafety(tx);await recordStop(tx,key,stop);});
    if(stop||await optedOut(database,key)||await suspended(database))return {action:"ignore"};
    if(settings && !createAutomationRuntime(services).allowed(settings,input.from))return {action:"ignore"};
    // A doutora assumiu: nenhuma resposta automática, nem para áudio ou imagem.
    const paused = await touchPaused(database, input.from, env.APP_ORIGIN);
    if (paused) return { action: "ignore", ...paused };
    // Mídia: resposta fixa, sem IA e sem depender da versão ativa.
    if (input.media) return { action: "reply" as const, text: mediaReplies[input.media], versionId: null };
    if (!provider) return reply.code(503).send({ message: "Configure a conexão OpenAI no servidor." });
    const release = await database.contentRelease.findUnique({ where: { id: "clinic" }, include: { version: true } });
    if (!release) return reply.code(409).send({ message: "Nenhuma versão ativa no painel." });
    const full = snapshotFromJson(release.version.snapshot);
    if (!full.assistant) return reply.code(409).send({ message: "A versão ativa não possui configuração da assistente." });
    // Mesma projeção da leitura n8n: só itens em uso.
    const snapshot = { ...full,
      responses: full.responses.filter(inService),
      knowledge: full.knowledge.filter(inService) };
    const messages = [...input.history.map(({ role, content }) => ({ role, content })), { role: "user" as const, content: input.text }];
    try {
      const answer = await respond(snapshot, messages, "openai", provider, (await database.automationSettings.findUnique({where:{id:"clinic"}}))?.policy);
      if(await optedOut(database,key)||await suspended(database))return {action:"ignore"};
      if (answer.handoff && !answer.handoff.silent) {
        const opened = await openHandoff(database, { from: input.from, name: input.name, reason: answer.handoff.reason, text:input.text }, env.APP_ORIGIN);
        if (opened?.repeated) return {action:"reply",text:alreadyForwarded,versionId:release.version.id};
        if (!opened) return { action: "ignore" };
        request.log.info({ event: "automation.whatsapp.handoff", versionId: release.version.id, requestId: request.id }, "Conversa passada para a doutora");
        return { action: "reply", text: answer.content, versionId: release.version.id, handoff: true, ...opened };
      }
      // Outra mensagem pode ter passado a conversa enquanto a IA escrevia esta.
      if (await isPaused(database, input.from)) return { action: "ignore" };
      const alert = answer.handoff && await alertDoctor(database, input);
      request.log.info({ event: "automation.whatsapp.reply", versionId: release.version.id, requestId: request.id }, "Resposta WhatsApp de teste");
      return { action: "reply", text: answer.content, versionId: release.version.id, ...(alert ? { alert } : {}) };
    } catch (error) {
      if (error instanceof AccessError) return reply.code(error.statusCode).send({ message: error.message });
      throw error;
    }
  });

  // O n8n confirma o aviso de encaminhamento ou de suspensão pelo identificador.
  app.post("/whatsapp/alerts/:id/sent", async (request, reply) => {
    const parsed = contentId.safeParse(request.params);
    if (!parsed.success) return reply.code(400).send({ message: "Aviso inválido." });
    await database.whatsappSafety.updateMany({where:{notice:parsed.data.id},data:{notice:null,claimedAt:null}});
    await database.whatsappHandoff.updateMany({ where: { id: parsed.data.id }, data: { alertSentAt: new Date() } });
    return { success: true };
  });
  await registerRuntimeRoutes(app, services);
}
