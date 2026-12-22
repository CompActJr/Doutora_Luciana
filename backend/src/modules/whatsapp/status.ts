import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { WhatsappPairingResponse, WhatsappStatusResponse } from "@dra/contracts";
import type { Environment } from "../../config/env.js";
import { AccessError } from "../users/service.js";
import { testNumbers } from "../automation/policy.js";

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

const pairing = z.object({
  instance: z.object({ state: z.string().optional() }).passthrough().optional(),
  base64: z.string().max(200_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).nullish(),
}).passthrough();

async function evolution(env: Environment, method: "GET" | "DELETE", action: "connect" | "logout", transport: typeof fetch) {
  return transport(new URL(`/instance/${action}/${encodeURIComponent(env.EVOLUTION_INSTANCE)}`, env.EVOLUTION_API_URL),
    { method, headers: { apikey: env.EVOLUTION_API_KEY! }, signal: AbortSignal.timeout(15_000), redirect: "error" });
}

/** Inicia a conexão ou devolve o QR Code em curso. Repetir a chamada não desfaz uma conexão aberta. */
export async function pairWhatsapp(env: Environment, transport: typeof fetch = fetch): Promise<WhatsappPairingResponse> {
  const { provider, state } = await readWhatsappStatus(env, transport);
  if (!provider) throw new AccessError(503, "A conexão do WhatsApp não está disponível neste ambiente.");
  if (state === "connected") return { state: "connected", qrCode: null };
  try {
    const response = await evolution(env, "GET", "connect", transport);
    if (!response.ok) throw new Error("evolution");
    const result = pairing.parse(await response.json());
    if (result.instance?.state === "open") return { state: "connected", qrCode: null };
    return { state: "waiting", qrCode: result.base64 ?? null };
  } catch {
    // Nunca repassar corpo, URL, código ou chave da Evolution.
    throw new AccessError(503, "Não foi possível gerar o QR Code.");
  }
}

/** Encerra a sessão deste aparelho. A instância e o webhook são preservados para a próxima leitura. */
export async function disconnectWhatsapp(env: Environment, transport: typeof fetch = fetch) {
  if (!env.EVOLUTION_API_URL || !env.EVOLUTION_API_KEY) throw new AccessError(503, "A conexão do WhatsApp não está disponível neste ambiente.");
  // A Evolution recusa encerrar o que já está fechado: o estado final decide.
  await evolution(env, "DELETE", "logout", transport).catch(() => undefined);
  const { state } = await readWhatsappStatus(env, transport);
  if (state === "connected" || state === "unavailable") throw new AccessError(503, "Não foi possível desconectar o WhatsApp.");
}

export async function registerWhatsappRoutes(app: FastifyInstance, { database, env, currentUser, transport }: { database: import("../auth/routes.js").AuthServices["database"]; env: Environment; currentUser: (request: FastifyRequest) => Promise<unknown>; transport?: typeof fetch }) {
  app.get("/api/v1/whatsapp/status", async (request, reply) => {
    await currentUser(request);
    reply.header("Cache-Control", "no-store");
    const [status,settings]=await Promise.all([readWhatsappStatus(env,transport),database.automationSettings.findUnique({where:{id:"clinic"},select:{enabled:true,policy:true}})]);
    const mode=!settings?.enabled?"off":(settings.policy as {audience?:string})?.audience==="all"?"all":"test";
    const safety=await database.whatsappSafety.findUnique({where:{id:"clinic"},select:{until:true}});
    return {...status,testMode:testNumbers(settings?.policy,env.WHATSAPP_TEST_ALLOWED_NUMBERS).length>0,mode:settings?.enabled && safety?.until ? "paused" : mode};
  });
  app.post("/api/v1/whatsapp/connect", async (request, reply) => {
    await currentUser(request);
    reply.header("Cache-Control", "no-store");
    return pairWhatsapp(env, transport);
  });
  app.post("/api/v1/whatsapp/disconnect", async (request) => {
    await currentUser(request);
    await disconnectWhatsapp(env, transport);
    request.log.info({ event: "whatsapp.disconnected" }, "WhatsApp desconectado pelo painel");
    return { success: true };
  });
}
