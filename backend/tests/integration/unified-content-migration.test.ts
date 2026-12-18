import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import pg from "pg";

test("unificação copia Conhecimento, preserva a origem e só mantém em uso o que já era usado", async () => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url, "Use o runner de integração da raiz.");
  assert.match(new URL(url).pathname, /^\/dra_auth_test_[a-z0-9_]+$/);
  const read = (name: string) => readFile(new URL(`../../prisma/migrations/${name}/migration.sql`, import.meta.url), "utf8");
  const client = new pg.Client({ connectionString: url });
  const schema = `unified_test_${randomUUID().replaceAll("-", "")}`;
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    // Estrutura real anterior à unificação.
    await client.query(await read("20261111000100_response_drafts"));
    await client.query(await read("20261111000200_knowledge_assistant"));
    await client.query(`
      INSERT INTO "response_template" ("id", "title", "category", "answer", "reviewStatus", "isActive", "updatedAt") VALUES
        ('r-uso', 'Resposta em uso', 'A', 'Texto', 'reviewed', true, now()), ('r-rascunho', 'Rascunho', 'A', 'Texto', 'draft', true, now()), ('r-off', 'Desativada', 'A', 'Texto', 'reviewed', false, now());
      INSERT INTO "knowledge_entry" ("id", "title", "category", "content", "reviewStatus", "isActive", "revision", "createdAt", "updatedAt") VALUES
        ('k-uso', 'Sobre prótese', 'B', 'Fato revisado', 'reviewed', true, 4, '2026-11-11', '2026-11-12'), ('k-exemplo', '[EXEMPLO] Papel', 'B', 'Exemplo', 'needs_review', true, 1, now(), now());
    `);
    await client.query(await read("20261215000100_unified_content"));
    const { rows } = await client.query('SELECT "id", "kind", "isActive" FROM "response_template" ORDER BY "id"');
    assert.deepEqual(rows, [
      { id: "k-exemplo", kind: "knowledge", isActive: false }, { id: "k-uso", kind: "knowledge", isActive: true },
      { id: "r-off", kind: "response", isActive: false }, { id: "r-rascunho", kind: "response", isActive: false }, { id: "r-uso", kind: "response", isActive: true },
    ]);
    const [copied] = (await client.query(`SELECT "title", "category", "answer", "revision", "questionExamples", "variations" FROM "response_template" WHERE "id" = 'k-uso'`)).rows;
    assert.deepEqual(copied, { title: "Sobre prótese", category: "B", answer: "Fato revisado", revision: 4, questionExamples: [], variations: [] });
    assert.equal((await client.query('SELECT count(*)::int AS n FROM "knowledge_entry" WHERE "isActive"')).rows[0].n, 2, "origem intacta");
    await assert.rejects(client.query(`UPDATE "response_template" SET "kind" = 'outro'`));
  } finally {
    await client.query("ROLLBACK");
    await client.query("SET search_path TO public");
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
});
