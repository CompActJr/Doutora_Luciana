import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { n8nLocal, n8nMetadata } from "./lib/n8n-local.mjs";

process.loadEnvFile(new URL("../.env", import.meta.url));
const workflow = JSON.parse(await readFile(new URL("../n8n/workflows/consultar-conteudo-ativo.json", import.meta.url), "utf8"));
const before = n8nMetadata();
// Não sobrescrever fluxos/credenciais de outro trabalho ou alterações manuais.
if (before.workflow) {
  const nodes = structuredClone(before.workflow.nodes);
  for (const node of nodes) delete node.credentials;
  assert.equal(before.workflow.name, workflow.name);
  assert.equal(before.workflow.active, false);
  assert.ok(isDeepStrictEqual(nodes, workflow.nodes), "Workflow local foi editado; preservar e revisar antes de atualizar. Dados dos nós omitidos.");
  assert.ok(isDeepStrictEqual(before.workflow.connections, workflow.connections), "Conexões do workflow local foram editadas; revisar antes de atualizar.");
}
if (before.credential) {
  assert.equal(before.credential.name, "[LOCAL] Painel - leitura da versão ativa");
  assert.equal(before.credential.type, "httpHeaderAuth");
}
const result = n8nLocal({ workflow, token: process.env.N8N_SERVICE_TOKEN, execute: process.argv.includes("--execute") });
assert.ok(!result.error, `Falha n8n (${result.phase ?? "CLI"}): ${JSON.stringify(result.diagnostic ?? {})}`);
const after = n8nMetadata();
assert.equal(after.workflow?.active, false); assert.equal(after.credential?.type, "httpHeaderAuth");
assert.equal(after.activeWorkflows, before.activeWorkflows, "Nenhum workflow deve ser ativado.");
assert.equal(after.referenceDigest, before.referenceDigest, "Os fluxos recebidos devem permanecer intactos.");
console.log(JSON.stringify({ workflow: workflow.name, imported: true, active: false, credentialStored: true, ...result }));
