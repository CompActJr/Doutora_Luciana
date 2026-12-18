import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import type { createDatabase } from "../../src/plugins/database.js";

// Apenas bancos descartáveis dos runners. Não importar nas fontes da aplicação.
export async function createTestOwner(database: ReturnType<typeof createDatabase>, input: { name: string; email: string; password: string }) {
  const rows = await database.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  if (!/^dra_(auth_test_|browser_test_)/.test(rows[0]?.name ?? "")) throw new Error("Fixture exige banco isolado.");
  const id = randomUUID();
  const user = await database.user.create({ data: { id, name: input.name, email: input.email,
    accounts: { create: { id: randomUUID(), accountId: id, providerId: "credential", password: await hashPassword(input.password) } } } });
  await database.panelOwner.upsert({ where: { id: "clinic" }, create: { id: "clinic", userId: id }, update: { userId: id } });
  return user;
}
