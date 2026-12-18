import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { WhatsappStatusResponse } from "@dra/contracts";
import type { Environment } from "../../config/env.js";

// Estado real da conexão WhatsApp. Hoje via Evolution (provisório, 14/12/2026);
// a API oficial da Meta poderá responder o mesmo contrato depois.
const instanceList = z.array(z.object({ name: z.string(), connectionStatus: z.string().optional(), ownerJid: z.string().nullish() }).passthrough());

export async function readWhatsappStatus(env: Environment, transport: typeof fetch = fetch): Promise<WhatsappStatusResponse> {
  const testMode = Boolean(env.WHATSAPP_TEST_ALLOWED_NUMBERS);
  if (!env.EVOLUTION_API_URL || !env.EVOLUTION_API_KEY) return { provider: null, state: "unavailable", numberEnding: null, testMode };
  try {
    const url = new URL("/instance/fetchInstances", env.EVOLUTION_API_URL);
    url.searchParams.set("instanceName", env.EVOLUTION_INSTANCE);
    const response = await transport(url, { headers: { apikey: env.EVOLUTION_API_KEY }, signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!response.ok) throw new Error("evolution");
    const instance = instanceList.parse(await response.json()).find((item) => item.name === env.EVOLUTION_INSTANCE);
    if (!instance) return { provider: "evolution", state: "disconnected", numberEnding: null, testMode };
    const state = instance.connectionStatus === "open" ? "connected" : instance.connectionStatus === "connecting" ? "connecting" : "disconnected";
    const digits = (instance.ownerJid ?? "").split("@")[0].replace(/\D/g, "");
    // Só o final do número: o painel não precisa do número completo.
    return { provider: "evolution", state, numberEnding: state === "connected" && digits.length >= 8 ? digits.slice(-4) : null, testMode };
  } catch {
    // Nunca repassar corpo, URL ou chave da Evolution.
    return { provider: "evolution", state: "unavailable", numberEnding: null, testMode };
  }
}

export async function registerWhatsappRoutes(app: FastifyInstance, { database, env, currentUser, transport }: { database: import("../auth/routes.js").AuthServices["database"]; env: Environment; currentUser: (request: FastifyRequest) => Promise<unknown>; transport?: typeof fetch }) {
  app.get("/api/v1/whatsapp/status", async (request, reply) => {
    await currentUser(request);
    reply.header("Cache-Control", "no-store");
    const [status,settings]=await Promise.all([readWhatsappStatus(env,transport),database.automationSettings.findUnique({where:{id:"clinic"},select:{enabled:true,policy:true}})]);
    const mode=!settings?.enabled?"off":(settings.policy as {audience?:string})?.audience==="all"?"all":"test";
    const safety=await database.whatsappSafety.findUnique({where:{id:"clinic"},select:{until:true}});
    return {...status,mode:settings?.enabled && safety?.until ? "paused" : mode};
  });
}
