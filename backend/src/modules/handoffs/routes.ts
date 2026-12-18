import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { createDatabase } from "../../plugins/database.js";
import { parseContent } from "../content/validation.js";
import { AccessError } from "../users/service.js";
import { manual, normalizePhone } from "./service.js";

type Services = { database: ReturnType<typeof createDatabase>; currentUser: (request: FastifyRequest) => Promise<{ id: string }> };

export async function registerHandoffRoutes(app: FastifyInstance, { database, currentUser }: Services) {
  app.get("/api/v1/handoffs", async (request) => {
    await currentUser(request);
    const [settings, alert] = await Promise.all([
      database.handoffSettings.findUnique({ where: { id: "clinic" } }),
      database.handoffAlert.findUnique({ where: { id: "clinic" } }),
    ]);
    return { alertPhone: alert?.phone ?? null, resumeHours: settings?.hours ?? 24, pauseEnabled: settings?.pauseEnabled ?? true };
  });
  app.put("/api/v1/handoffs/resume", async (request) => {
    await currentUser(request);
    const { hours } = parseContent(z.strictObject({ hours: z.number().int().min(1).max(720) }), request.body);
    await database.$transaction(async tx => {
      await tx.handoffSettings.update({ where: { id: "clinic" }, data: { hours } });
      // Recalcular a partir da última interação sem reabrir pausas já encerradas.
      await tx.$executeRaw`UPDATE "whatsapp_handoff"
        SET "resumeAt" = COALESCE("lastMessageAt", "createdAt") + ${hours} * INTERVAL '1 hour'
        WHERE "reason" <> ${manual} AND "resumeAt" > CURRENT_TIMESTAMP`;
    });
    return { resumeHours: hours };
  });
  app.put("/api/v1/handoffs/pause", async (request) => {
    await currentUser(request);
    const { enabled } = parseContent(z.strictObject({ enabled: z.boolean() }), request.body);
    await database.$transaction(async tx => {
      await tx.handoffSettings.upsert({ where: { id: "clinic" }, create: { pauseEnabled: enabled }, update: { pauseEnabled: enabled } });
      // Ao trocar, encerra as pausas em curso: desligar libera agora; religar não silencia
      // conversas encaminhadas enquanto a pausa estava desligada.
      await tx.$executeRaw`UPDATE "whatsapp_handoff" SET "resumeAt" = CURRENT_TIMESTAMP WHERE "reason" <> ${manual} AND "resumeAt" > CURRENT_TIMESTAMP`;
    });
    return { pauseEnabled: enabled };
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
