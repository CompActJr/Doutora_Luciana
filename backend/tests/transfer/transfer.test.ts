import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { transferVersion } from "../../src/content-transfer/transfer.js";
import { fingerprint, readSnapshot } from "../../src/modules/content/versions.js";
import { createDatabase } from "../../src/plugins/database.js";
import { createTestOwner } from "../fixtures/owner.js";

test("transferência para banco vazio publica só o conteúdo em uso e recusa repetição", async t => {
  const url = process.env.TEST_DATABASE_URL!;
  assert.match(new URL(url).pathname, /^\/dra_auth_test_/);
  const db = createDatabase(url);
  t.after(() => db.$disconnect());
  const owner = await createTestOwner(db, { name: "Teste", email: "transfer@example.invalid", password: randomUUID() });
  // Gera a versão de origem e remove as fixtures antes de testar o destino vazio.
  const snapshot = await db.$transaction(async tx => {
    await tx.assistantSettings.create({ data: {
      displayName: "Teste", introduction: "Olá", tone: "Breve", boundaries: "Sem diagnóstico",
      handoffMessage: "Vou chamar a doutora.", schedulingInstructions: "Consultar a agenda",
    } });
    await tx.responseTemplate.createMany({ data: [
      { title: "Pagamento", category: "Valores", answer: "Pix", variations: ["Aceitamos Pix"] },
      { title: "Endereço", category: "Local", answer: "Rua de teste", kind: "knowledge", questionExamples: ["Onde fica?"] },
      { title: "Antigo", category: "Local", answer: "Desativado", isActive: false },
    ] });
    await tx.assistantBehaviorRule.create({ data: {
      text: "Responder brevemente", origin: "manual", createdBy: owner.id, requestId: randomUUID(), requestHash: "fixture",
    } });
    const value = await readSnapshot(tx);
    await tx.assistantBehaviorRule.deleteMany();
    await tx.responseTemplate.deleteMany();
    await tx.assistantSettings.deleteMany();
    return value;
  });
  const version = { snapshot, fingerprint: fingerprint(snapshot) };
  await assert.rejects(transferVersion({ ...version, fingerprint: "inválido" }, db), /snapshot/);
  assert.deepEqual(await transferVersion(version), { assuntos: 2, regras: 1, gravado: false });
  assert.equal(await db.responseTemplate.count(), 0);
  assert.deepEqual(await transferVersion(version, db), { assuntos: 2, regras: 1, gravado: true });
  const result = await readSnapshot(db);
  assert.equal(result.responses.length, 1);
  assert.deepEqual(result.responses[0].variations, ["Aceitamos Pix"]);
  assert.deepEqual(result.knowledge[0].questionExamples, ["Onde fica?"]);
  assert.equal(result.behaviorRules?.[0].text, "Responder brevemente");
  const release = await db.contentRelease.findUniqueOrThrow({ where: { id: "clinic" }, include: { version: true } });
  assert.equal(release.version.fingerprint, fingerprint(result));
  await assert.rejects(transferVersion(version, db), /not empty/);
  assert.equal(await db.contentVersion.count(), 1);
});
