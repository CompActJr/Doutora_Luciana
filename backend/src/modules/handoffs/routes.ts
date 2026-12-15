import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { createDatabase } from "../../plugins/database.js";
import { contentId, parseContent } from "../content/validation.js";
import { AccessError } from "../users/service.js";
import { normalizePhone } from "./service.js";
import { createHmac } from "node:crypto";
import { phoneKey } from "./service.js";

type Services = { database: ReturnType<typeof createDatabase>; currentUser: (request: FastifyRequest) => Promise<{ id: string }> };

// Aba "Conversas": pacientes que esperam a doutora e o número dela para avisos.
export async function registerHandoffRoutes(app: FastifyInstance, { database, currentUser }: Services) {
  app.get("/api/v1/handoffs", async (request) => {
    await currentUser(request);
    const [items, alert] = await Promise.all([
      database.whatsappHandoff.findMany({ orderBy: { createdAt: "asc" }, omit: { phoneKey: true } }),
      database.handoffAlert.findUnique({ where: { id: "clinic" } }),
    ]);
    return { items, alertPhone: alert?.phone ?? null };
  });
  // Devolver apaga o registro: nada do paciente continua guardado aqui.
  app.post("/api/v1/handoffs/:id/release", async (request) => {
    await currentUser(request);
    const { id } = parseContent(contentId, request.params);
    parseContent(z.strictObject({}), request.body);
    await database.$transaction(async tx=>{
      const handoff=await tx.whatsappHandoff.findUnique({where:{id}});
      const settings=await tx.automationSettings.findUnique({where:{id:"clinic"}});
      if(handoff&&settings){const key=createHmac("sha256",settings.identitySecret).update(phoneKey(handoff.phone)).digest("hex");await tx.automationSession.deleteMany({where:{key}});}
      await tx.whatsappHandoff.deleteMany({where:{id}});
    });
    return { success: true };
  });
  app.put("/api/v1/handoffs/alert", async (request) => {
    await currentUser(request);
    const { phone } = parseContent(z.strictObject({ phone: z.string().trim().max(30) }), request.body);
    if (!phone) { await database.handoffAlert.deleteMany(); return { alertPhone: null }; }
    const digits = normalizePhone(phone);
    if (!digits) throw new AccessError(400, "Informe o número com DDD.");
    await database.handoffAlert.upsert({ where: { id: "clinic" }, create: { phone: digits }, update: { phone: digits } });
    return { alertPhone: digits };
  });
}
