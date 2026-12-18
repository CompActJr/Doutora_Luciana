// Teste provisório do WhatsApp via Evolution API (decisão de 14/12/2026).
// Prepara somente o ambiente local dra-dev: cria a instância "dra-teste" na
// Evolution local, aponta o webhook para o n8n e importa/publica o workflow
// [TESTE LOCAL]. Segredos viajam por stdin e nunca aparecem na saída.
// Quem recebe resposta é decidido pela API (WHATSAPP_TEST_ALLOWED_NUMBERS);
// com a lista vazia, ninguém recebe.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const envFile = new URL("../.env", import.meta.url);
process.loadEnvFile(envFile);
const compose = ["compose", "--env-file", ".env", "-f", "compose.yaml", "-f", "compose.dev.yaml", "-f", "compose.evolution.yaml"];
const instance = "dra-teste";
const evolutionUrl = "http://127.0.0.1:8081";
const apiKey = process.env.EVOLUTION_API_KEY;
const token = process.env.N8N_SERVICE_TOKEN;
assert.ok(/^[a-f0-9]{64}$/.test(apiKey ?? ""), "Configure EVOLUTION_API_KEY no .env.");
assert.ok(/^[A-Za-z0-9_-]{32,256}$/.test(token ?? ""), "Configure N8N_SERVICE_TOKEN no .env.");
let webhookId = process.env.EVOLUTION_WEBHOOK_ID;
if (!webhookId) {
  webhookId = randomUUID();
  appendFileSync(envFile, `EVOLUTION_WEBHOOK_ID=${webhookId}\n`);
}
assert.match(webhookId, /^[0-9a-f-]{36}$/);

async function evolution(path, body) {
  const response = await fetch(evolutionUrl + path, { method: body ? "POST" : "GET", headers: { apikey: apiKey, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  if (!response.ok) throw new Error(`Evolution ${path} respondeu ${response.status}.`);
  return text ? JSON.parse(text) : null;
}

const instances = await evolution("/instance/fetchInstances");
if (!instances.some((item) => item.name === instance)) {
  await evolution("/instance/create", { instanceName: instance, integration: "WHATSAPP-BAILEYS", qrcode: false, groupsIgnore: true, readMessages: false, syncFullHistory: false, alwaysOnline: false, rejectCall: false });
}
await evolution(`/webhook/set/${instance}`, { webhook: { enabled: true, url: `http://n8n:5678/webhook/${webhookId}`, byEvents: false, base64: false, events: ["MESSAGES_UPSERT"] } });

const workflow = JSON.parse(readFileSync(new URL("../n8n/workflows/whatsapp-evolution-teste.json", import.meta.url), "utf8"));
const webhook = workflow.nodes.find((node) => node.type === "n8n-nodes-base.webhook");
webhook.webhookId = webhookId; webhook.parameters.path = webhookId;
const panel = { id: "draPanelToken001", name: "[LOCAL] Painel - leitura da versão ativa" };
const evo = { id: "draEvolutionKey01", name: "[LOCAL] Evolution - chave da API" };
for (const [name, credential] of [["Pedir resposta ao painel", panel], ["Confirmar aviso no painel", panel], ["Enviar pelo WhatsApp", evo], ["Enviar aviso à doutora", evo]]) {
  workflow.nodes.find((node) => node.name === name).credentials = { httpHeaderAuth: credential };
}

const bridge = String.raw`
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { spawnSync } = require('node:child_process');
const p = JSON.parse(fs.readFileSync(0, 'utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dra-evolution-'));
let phase = 'credentials';
const run = (args) => { const r = spawnSync('n8n', args, { encoding: 'utf8', timeout: 120000, env: { ...process.env, N8N_LOG_LEVEL: 'error', N8N_RUNNERS_BROKER_PORT: String(require('node:crypto').randomInt(20000, 30000)) } }); if (r.error || r.status !== 0) throw new Error(phase); };
try {
  const c = path.join(dir, 'c.json'); const w = path.join(dir, 'w.json');
  fs.writeFileSync(c, JSON.stringify([
    { id: p.panel.id, name: p.panel.name, type: 'httpHeaderAuth', data: { name: 'Authorization', value: 'Bearer ' + p.token } },
    { id: p.evo.id, name: p.evo.name, type: 'httpHeaderAuth', data: { name: 'apikey', value: p.apiKey } },
  ]), { mode: 0o600 });
  fs.writeFileSync(w, JSON.stringify([p.workflow]), { mode: 0o600 });
  run(['import:credentials', '--input=' + c]);
  phase = 'workflow'; run(['import:workflow', '--input=' + w, '--activeState=false']);
  phase = 'publish'; run(['publish:workflow', '--id=' + p.workflow.id]);
  console.log(JSON.stringify({ ok: true }));
} catch (e) { console.log(JSON.stringify({ ok: false, phase })); }
finally { fs.rmSync(dir, { recursive: true, force: true }); }
`;
const output = execFileSync("docker", [...compose, "exec", "-T", "n8n", "node", "-e", bridge], { cwd: root, encoding: "utf8", input: JSON.stringify({ workflow, token, apiKey, panel, evo }), timeout: 400000, windowsHide: true });
const result = JSON.parse(output.trim().split("\n").at(-1));
assert.ok(result.ok, `Falha ao preparar o n8n (${result.phase}).`);
// O n8n só registra o webhook publicado ao reiniciar.
execFileSync("docker", [...compose, "restart", "n8n"], { cwd: root, stdio: "ignore", windowsHide: true });
const state = await evolution(`/instance/connectionState/${instance}`);
console.log(JSON.stringify({ instance, connection: state?.instance?.state ?? "desconhecido", workflow: workflow.name, published: true, manager: "http://localhost:8081/manager", allowedNumbersConfigured: Boolean(process.env.WHATSAPP_TEST_ALLOWED_NUMBERS) }));
