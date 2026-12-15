import { execFile, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));

export const composeArgs = ["compose", "--env-file", ".env", "-f", "compose.yaml", "-f", "compose.dev.yaml"];
export const workflowId = "draPanelRead0001";
export const credentialId = "draPanelToken001";

function clearProbeExecutions() {
  // A CLI persiste payload mesmo com saveData*=none. Limpar exclusivamente os
  // ensaios CLI concluídos deste workflow reservado; FKs removem seus payloads.
  const sql = `DELETE FROM execution_entity WHERE "workflowId" = '${workflowId}' AND mode = 'cli' AND "stoppedAt" IS NOT NULL;`;
  try {
    execFileSync("docker", [...composeArgs, "exec", "-T", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "n8n", "-f", "-"], { cwd: root, input: sql, encoding: "utf8", windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  } catch { throw new Error("Não foi possível remover os dados transitórios do teste CLI n8n."); }
}

function validate(workflow, token, fixture = false) {
  const allowed = ["http://backend:3001/api/v1/automation/content"];
  if (fixture) allowed.push("http://host.docker.internal:3102/api/v1/automation/content");
  if (workflow.id !== workflowId || workflow.active !== false || workflow.nodes?.length !== 3
    || workflow.nodes.map((node) => node.type).join(",") !== "n8n-nodes-base.manualTrigger,n8n-nodes-base.httpRequest,n8n-nodes-base.set"
    || workflow.nodes[1].parameters.method !== "GET" || !allowed.includes(workflow.nodes[1].parameters.url)
    || workflow.nodes[1].parameters.options?.redirect?.redirect?.followRedirects !== false) throw new Error("Workflow de leitura local inesperado.");
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(token ?? "")) throw new Error("Configure N8N_SERVICE_TOKEN privado com formato válido.");
}

// O payload privado viaja por stdin, nunca por argumentos, logs ou arquivo do host.
const bridge = String.raw`
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const payload = JSON.parse(fs.readFileSync(0, 'utf8'));
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dra-panel-n8n-'));
let phase = 'import-credentials';
const diagnostic = {};
function run(args) {
  const result = spawnSync('n8n', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 90000,
    env: { ...process.env, N8N_LOG_LEVEL: args[0] === 'execute' ? 'info' : 'error', N8N_RUNNERS_BROKER_PORT: String(require('node:crypto').randomInt(20000, 30000)),
      EXECUTIONS_DATA_SAVE_ON_SUCCESS: 'none', EXECUTIONS_DATA_SAVE_ON_ERROR: 'none', EXECUTIONS_DATA_SAVE_MANUAL_EXECUTIONS: 'false' } });
  if (result.error || result.status !== 0) throw new Error('Falha na CLI local n8n.');
  return result.stdout;
}
(async () => { try {
  const workflow = payload.workflow;
  workflow.nodes.find(node => node.type === 'n8n-nodes-base.httpRequest').credentials = {
    httpHeaderAuth: { id: payload.credentialId, name: '[LOCAL] Painel - leitura da versão ativa' }
  };
  const credentialsPath = path.join(directory, 'credentials.json');
  const workflowPath = path.join(directory, 'workflow.json');
  fs.writeFileSync(credentialsPath, JSON.stringify([{ id: payload.credentialId, name: '[LOCAL] Painel - leitura da versão ativa', type: 'httpHeaderAuth', data: { name: 'Authorization', value: 'Bearer ' + payload.token } }]), { mode: 0o600 });
  fs.writeFileSync(workflowPath, JSON.stringify([workflow]), { mode: 0o600 });
  run(['import:credentials', '--input=' + credentialsPath]);
  phase = 'import-workflow';
  run(['import:workflow', '--input=' + workflowPath, '--activeState=false']);
  if (payload.execute) {
    phase = 'execute';
    const output = run(['execute', '--id=' + workflow.id, '--rawOutput']);
    const start = output.indexOf('{');
    const end = output.lastIndexOf('}');
    const result = JSON.parse(output.slice(start, end + 1));
    // Saída da CLI pode conter todo o runData. Divulgar somente o resumo projetado.
    if (result.data?.resultData?.error) throw new Error('Execução n8n falhou.');
    const item = result.data?.resultData?.runData?.['Resultado sem conteúdo clínico']?.at(-1)?.data?.main?.[0]?.[0]?.json;
    if (!item || !Number.isInteger(item.status) || typeof item.ready !== 'boolean') throw new Error('Resumo n8n ausente.');
    console.log(JSON.stringify({ status: item.status, ready: item.ready, versionId: item.versionId, versionNumber: item.versionNumber, responseCount: item.responseCount, knowledgeCount: item.knowledgeCount }));
  } else console.log(JSON.stringify({ imported: true }));
} catch {
  console.log(JSON.stringify({ error: 'Não foi possível importar ou executar o teste local n8n.', phase, diagnostic }));
} finally { fs.rmSync(directory, { recursive: true, force: true }); } })();
`;

export function n8nLocal({ workflow, token, execute = false }) {
  validate(workflow, token);
  try {
    const output = execFileSync("docker", [...composeArgs, "exec", "-T", "n8n", "node", "-e", bridge], {
      cwd: root, encoding: "utf8", input: JSON.stringify({ workflow, token, credentialId, execute }), maxBuffer: 1024 * 1024, timeout: 240000, windowsHide: true,
    });
    const result = JSON.parse(output.trim());
    if (result.error) return { error: result.error, phase: result.phase, diagnostic: result.diagnostic };
    return result;
  } catch { throw new Error("Falha na preparação/execução local n8n. Saída privada da CLI omitida."); }
  finally { if (execute) clearProbeExecutions(); }
}

// Permite manter o servidor de ensaio respondendo enquanto o n8n executa a chamada.
export function n8nLocalAsync({ workflow, token, execute = false }) {
  validate(workflow, token, true);
  return new Promise((resolve, reject) => {
    const child = execFile("docker", [...composeArgs, "exec", "-T", "n8n", "node", "-e", bridge], { cwd: root, encoding: "utf8", maxBuffer: 1024 * 1024, timeout: 240000, windowsHide: true }, (error, stdout) => {
      if (error) return reject(new Error("Falha no ensaio n8n. Saída privada omitida."));
      try { const result = JSON.parse(stdout.trim()); if (result.error) return reject(new Error(`Falha n8n (${result.phase}): ${JSON.stringify(result.diagnostic)}`)); resolve(result); }
      catch { reject(new Error("Resultado de ensaio n8n inválido. Saída privada omitida.")); }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify({ workflow, token, credentialId, execute }));
  }).finally(() => { if (execute) clearProbeExecutions(); });
}

export function n8nMetadata() {
  const sql = `SELECT json_build_object('workflow', (SELECT json_build_object('id', id, 'name', name, 'active', active, 'nodes', nodes, 'connections', connections) FROM workflow_entity WHERE id = '${workflowId}'), 'credential', (SELECT json_build_object('id', id, 'name', name, 'type', type) FROM credentials_entity WHERE id = '${credentialId}'), 'activeWorkflows', (SELECT count(*) FROM workflow_entity WHERE active = true), 'probePayloads', (SELECT count(*) FROM execution_data d JOIN execution_entity e ON e.id = d."executionId" WHERE e."workflowId" = '${workflowId}' AND e.mode = 'cli'), 'referenceDigest', (SELECT md5(coalesce(string_agg(id || nodes::text || connections::text || active::text, '' ORDER BY id), '')) FROM workflow_entity WHERE id <> '${workflowId}'));`;
  const output = execFileSync("docker", [...composeArgs, "exec", "-T", "postgres", "psql", "-U", "postgres", "-d", "n8n", "-tA", "-f", "-"], { cwd: root, input: sql, encoding: "utf8", windowsHide: true });
  return JSON.parse(output.trim());
}
