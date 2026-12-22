import { isIP } from "node:net";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { fromNodeHeaders } from "better-auth/node";
import type { Environment } from "../../config/env.js";
import type { createDatabase } from "../../plugins/database.js";
import type { AppAuth } from "./auth.js";
import { AccessError, userSelect } from "../users/service.js";
import { registerResponseRoutes } from "../responses/routes.js";
import { registerAssistantRoutes } from "../assistant/routes.js";
import { registerContentRoutes } from "../content/routes.js";
import { registerSimulationRoutes } from "../simulation/routes.js";
import { createAiProvider, type AiProvider } from "../ai/provider.js";
import { registerWhatsappRoutes } from "../whatsapp/status.js";
import { registerHandoffRoutes } from "../handoffs/routes.js";
import { registerAutomationSettingsRoutes } from "../automation/runtime.js";
import { registerAiUsageRoutes } from "../ai/usage.js";
import { registerCalendarRoutes } from "../calendar/routes.js";
import { createGoogleCalendarProvider, type GoogleCalendarProvider } from "../calendar/google.js";

export type AuthServices = { auth: AppAuth; database: ReturnType<typeof createDatabase>; env: Environment; resetEmailEnabled: boolean; aiProvider?: AiProvider; calendarProvider?: GoogleCalendarProvider; whatsappTransport?: typeof fetch; openAiUsageTransport?: typeof fetch };

const exposedAuthRoutes = new Set(["sign-in/email", "sign-out", "get-session", "request-password-reset", "reset-password", "change-password"]);

export async function registerAuthRoutes(app: FastifyInstance, { auth, database, env, resetEmailEnabled, aiProvider, calendarProvider, whatsappTransport, openAiUsageTransport }: AuthServices) {
  app.addHook("onRequest", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
    // Todas as operações de navegador que alteram estado exigem a origem exata.
    if (request.headers.origin !== env.APP_ORIGIN) return reply.code(403).send({ message: "Origem não permitida." });
    if (!request.headers["content-type"]?.startsWith("application/json")) {
      return reply.code(415).send({ message: "Envie dados em JSON." });
    }
  });

  app.route({ method: ["GET", "POST"], url: "/api/v1/auth/*", handler: async (request, reply) => {
    const relative = request.url.split("?")[0].slice("/api/v1/auth/".length);
    // O link de recuperação emitido pelo Better Auth redireciona para a página com o token.
    const resetLink = request.method === "GET" && /^reset-password\/[A-Za-z0-9_-]+$/.test(relative);
    if (!exposedAuthRoutes.has(relative) && !resetLink) return reply.code(404).send({ message: "Rota não encontrada." });
    if (!resetEmailEnabled && (resetLink || relative === "reset-password" || relative === "request-password-reset")) {
      return reply.code(404).send({ message: "Rota não encontrada." });
    }
    const headers = fromNodeHeaders(request.headers);
    const proxyIP = request.headers["x-dra-proxy-client-ip"];
    const clientIP = env.AUTH_TRUST_PROXY && typeof proxyIP === "string" && isIP(proxyIP) ? proxyIP : request.ip;
    headers.set("x-dra-client-ip", clientIP);
    // URL canônica: não confiar no Host enviado pelo cliente.
    const response = await auth.handler(new Request(new URL(request.url, env.APP_ORIGIN), {
      method: request.method, headers,
      ...(request.method === "POST" ? { body: JSON.stringify(request.body ?? {}) } : {}),
    }));
    reply.code(response.status);
    response.headers.forEach((value, key) => { if (key !== "set-cookie") reply.header(key, value); });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) reply.header("set-cookie", cookies);
    return reply.send(response.body ? await response.text() : null);
  } });

  async function currentUser(request: FastifyRequest) {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session) throw new AccessError(401, "Faça login para continuar.");
    // Sempre consultar o usuário: revogação e mudanças de perfil têm efeito imediato.
    const [user, owner] = await Promise.all([
      database.user.findUnique({ where: { id: session.user.id }, select: userSelect }),
      database.panelOwner.findUnique({ where: { id: "clinic" } }),
    ]);
    if (!user || user.disabled) throw new AccessError(401, "Acesso indisponível.");
    if (owner?.userId !== user.id) throw new AccessError(401, "Acesso exclusivo da doutora.");
    return user;
  }

  app.get("/api/v1/me", async (request) => ({ user: await currentUser(request) }));
  await registerResponseRoutes(app, { database, currentUser });
  await registerAssistantRoutes(app, { database, currentUser });
  await registerContentRoutes(app, { database, currentUser });
  await registerWhatsappRoutes(app, { database, env, currentUser, transport: whatsappTransport });
  await registerHandoffRoutes(app, { database, currentUser });
  await registerAutomationSettingsRoutes(app, { database, env, currentUser });
  await registerAiUsageRoutes(app, { env, currentUser, transport: openAiUsageTransport });
  const google = calendarProvider ?? (env.GOOGLE_CALENDAR_CLIENT_ID && env.GOOGLE_CALENDAR_CLIENT_SECRET ? createGoogleCalendarProvider(env.GOOGLE_CALENDAR_CLIENT_ID, env.GOOGLE_CALENDAR_CLIENT_SECRET) : undefined);
  await registerSimulationRoutes(app, { database, currentUser, env, google, provider: aiProvider ?? createAiProvider(env) });
  await registerCalendarRoutes(app, { database, env, currentUser, provider: google });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AccessError) return reply.code(error.statusCode).send({ message: error.message });
    if (typeof error === "object" && error && "statusCode" in error && typeof error.statusCode === "number" && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ message: "Requisição inválida." });
    }
    return reply.code(500).send({ message: "Não foi possível concluir a operação." });
  });
}
