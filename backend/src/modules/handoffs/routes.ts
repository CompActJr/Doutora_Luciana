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
    const [items, settings, alert] = await Promise.all([
      database.whatsappHandoff.findMany({ where: { resumeAt: { gt: new Date() } }, orderBy: { createdAt: "asc" }, omit: { phoneKey: true } }),
      database.handoffSettings.findUnique({ where: { id: "clinic" } }),
      database.handoffAlert.findUnique({ where: { id: "clinic" } }),
    ]);
    return { items, alertPhone: alert?.phone ?? null, resumeHours: settings?.hours ?? 24 };
  });
  app.put("/api/v1/handoffs/resume", async (request) => {
    await currentUser(request);
    const { hours } = parseContent(z.strictObject({ hours: z.number().int().min(1).max(720) }), request.body);
    await database.$transaction(async tx => {
      await tx.handoffSettings.update({ where: { id: "clinic" }, data: { hours } });
      // Recalcular a partir da última interação sem reabrir pausas já encerradas.
      await tx.$executeRaw`UPDATE "whatsapp_handoff"
        SET "resumeAt" = COALESCE("lastMessageAt", "createdAt") + ${hours} * INTERVAL '1 hour'
        WHERE "resumeAt" > CURRENT_TIMESTAMP`;
    });
    return { resumeHours: hours };
  });
  // Devolver apaga o registro: nada do paciente continua guardado aqui.
  app.post("/api/v1/handoffs/:id/release", async (request) => {
    await currentUser(request);
    const { id } = parseContent(contentId, request.params);
    parseContent(z.strictObject({}), request.body);
    await database.$transaction(async tx=>{
      const handoff=await tx.whatsappHandoff.findUnique({where:{id,resumeAt:{gt:new Date()}}});
      if (!handoff) return;
      const settings=await tx.automationSettings.findUnique({where:{id:"clinic"}});
      if(settings){const key=createHmac("sha256",settings.identitySecret).update(phoneKey(handoff.phone)).digest("hex");await tx.automationSession.deleteMany({where:{key}});}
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
