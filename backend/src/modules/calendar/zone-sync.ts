import type { CalendarConnection, Prisma } from "../../generated/prisma/client.js";
import type { createDatabase } from "../../plugins/database.js";
import { AccessError } from "../users/service.js";
import type { GoogleCalendarProvider } from "./google.js";

export const lockCalendar = (tx: Prisma.TransactionClient) => tx.$queryRaw`SELECT pg_advisory_xact_lock(773946201)::text`;

// Confirmar a nova revisão antes da operação para que um conflito não desfaça a sincronização.
export async function syncCalendarZone(database: ReturnType<typeof createDatabase>, google: GoogleCalendarProvider,
  token: string, connection: CalendarConnection & { calendarId: string }) {
  const { calendarId, generation, revision } = connection;
  const remote = await google.calendar(token, calendarId);
  if (remote.id !== calendarId) throw new AccessError(409, "Confira a agenda selecionada.");
  if (remote.timeZone === connection.timeZone) return connection;
  return database.$transaction(async tx => {
    await lockCalendar(tx);
    await tx.calendarConnection.updateMany({
      where: { id: "clinic", generation, revision, calendarId, needsReconnect: false },
      data: { timeZone: remote.timeZone, revision: { increment: 1 } },
    });
    const current = await tx.calendarConnection.findUnique({ where: { id: "clinic" } });
    if (!current || current.needsReconnect || current.generation !== generation ||
        current.calendarId !== calendarId || current.timeZone !== remote.timeZone) {
      throw new AccessError(409, "A agenda mudou. Atualize antes de continuar.");
    }
    return { ...current, calendarId };
  });
}
