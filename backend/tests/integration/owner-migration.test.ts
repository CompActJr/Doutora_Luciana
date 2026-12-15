import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import pg from "pg";

test("migração preserva titular, credenciais, conteúdo e sessão da doutora", async () => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url, "Use o runner de integração da raiz.");
  assert.match(new URL(url).pathname, /^\/dra_auth_test_[a-z0-9_]+$/);
  const client = new pg.Client({ connectionString: url });
  const schema = `owner_test_${randomUUID().replaceAll("-", "")}`;
  const migration = await readFile(new URL("../../prisma/migrations/20261123000100_single_owner/migration.sql", import.meta.url), "utf8");
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query(`
      CREATE TYPE "Role" AS ENUM ('admin', 'editor');
      CREATE TABLE "user" (id text PRIMARY KEY, role "Role", disabled boolean, "createdAt" timestamp);
      CREATE TABLE "session" (id text, "userId" text);
      CREATE TABLE "account" ("userId" text, password text);
      CREATE TABLE "content" (body text);
      INSERT INTO "user" VALUES ('doctor', 'admin', false, '2026-01-01'), ('legacy', 'editor', false, '2026-01-02');
      INSERT INTO "session" VALUES ('doctor-session', 'doctor'), ('legacy-session', 'legacy');
      INSERT INTO "account" VALUES ('doctor', 'preserved-hash'), ('legacy', 'legacy-hash');
      INSERT INTO "content" VALUES ('preserved-content');
    `);
    await client.query(migration);
    assert.deepEqual((await client.query('SELECT * FROM "panelOwner"')).rows, [{ id: "clinic", userId: "doctor" }]);
    assert.deepEqual((await client.query('SELECT * FROM "session"')).rows, [{ id: "doctor-session", userId: "doctor" }]);
    assert.equal((await client.query('SELECT COUNT(*)::int AS n FROM "user"')).rows[0].n, 2);
    assert.equal((await client.query('SELECT password FROM "account" WHERE "userId" = $1', ["doctor"])).rows[0].password, "preserved-hash");
    assert.equal((await client.query('SELECT body FROM "content"')).rows[0].body, "preserved-content");
    await assert.rejects(client.query('INSERT INTO "panelOwner" VALUES ($1, $2)', ["other", "legacy"]));
    await assert.rejects(client.query('DELETE FROM "user" WHERE id = $1', ["doctor"]));
    await client.query('ALTER TABLE "user" ADD COLUMN role text');
    await client.query('DROP TABLE "panelOwner"');
    await client.query('CREATE TYPE "Role" AS ENUM (\'admin\', \'editor\')');
    await client.query("UPDATE \"user\" SET role = 'editor'");
    await assert.rejects(client.query(migration), /Conta administrativa original/);
    await client.query("ROLLBACK");
    assert.equal((await client.query('SELECT COUNT(*)::int AS n FROM "user"')).rows[0].n, 2);
  } finally {
    await client.query("ROLLBACK");
    await client.query('SET search_path TO public');
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
});
