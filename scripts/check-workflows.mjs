import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { readdir } from "node:fs/promises";

const directory = new URL("../n8n/workflows/", import.meta.url);
const probe = JSON.parse(await readFile(new URL("consultar-conteudo-ativo.json", directory), "utf8"));
assert.equal(probe.id, "draPanelRead0001");
assert.equal(probe.active, false);
assert.equal(probe.nodes.length, 3);
assert.deepEqual(probe.nodes.map((node) => node.type), ["n8n-nodes-base.manualTrigger", "n8n-nodes-base.httpRequest", "n8n-nodes-base.set"]);
const httpProbe = probe.nodes[1];
assert.equal(httpProbe.parameters.url, "http://backend:3001/api/v1/automation/content");
assert.equal(httpProbe.parameters.method, "GET");
assert.equal(httpProbe.parameters.genericAuthType, "httpHeaderAuth");
assert.equal(httpProbe.parameters.options.redirect.redirect.followRedirects, false);
assert.equal(probe.settings.saveManualExecutions, false);
assert.equal(probe.settings.saveDataSuccessExecution, "none");
assert.equal(probe.settings.saveDataErrorExecution, "none");
assert.ok(!JSON.stringify(probe).includes('"credentials"'));
assert.ok(!/Bearer |sk-|N8N_SERVICE_TOKEN/.test(JSON.stringify(probe)));
// WhatsApp de teste: sem credenciais no export, e o aviso à doutora nunca trava a resposta ao paciente.
const whatsapp = JSON.parse(await readFile(new URL("whatsapp-evolution-teste.json", directory), "utf8"));
const step = (name) => whatsapp.nodes.find((node) => node.name === name);
assert.equal(whatsapp.active, false);
assert.ok(!JSON.stringify(whatsapp).includes('"credentials"'));
assert.ok(whatsapp.nodes.filter((node) => node.type === "n8n-nodes-base.httpRequest").every((node) => /^(=\{\{ ')?http:\/\/(backend:3001|evolution:8080)\//.test(node.parameters.url)));
assert.equal(step("Enviar aviso à doutora").onError, "continueErrorOutput");
assert.deepEqual(whatsapp.connections["Enviar aviso à doutora"].main[0].map((edge) => edge.node), ["Confirmar aviso no painel"]);
const runCode = (name, globals) => new Function("$getWorkflowStaticData", "$input", "$", "$json", step(name).parameters.jsCode)(() => globals.store, { all: () => globals.items ?? [] }, () => ({ item: { json: globals.source } }), globals.json);
const store = {};
const incoming = { json: { body: { event: "messages.upsert", data: { key: { id: "FICTICIO-1", remoteJid: "5511900000000@s.whatsapp.net" }, pushName: "Paciente fictício", message: { conversation: "Oi" } } } } };
const [received] = runCode("Filtrar mensagem", { store, items: [incoming] });
assert.equal(received.json.name, "Paciente fictício");
assert.equal(runCode("Filtrar mensagem", { store, items: [incoming] }).length, 0, "mensagem repetida é ignorada");
runCode("Guardar histórico", { store, source: received.json, json: { text: "Olá" } });
assert.equal(store.history[received.json.from].length, 2);
runCode("Guardar histórico", { store, source: received.json, json: { text: "A doutora responde", handoff: true } });
assert.equal(store.history[received.json.from], undefined, "encaminhamento encerra o histórico curto");
const manifest = JSON.parse(await readFile(new URL("equipe.manifest.json", directory), "utf8"));
assert.equal(manifest.status, "blocked-reference");
assert.equal(manifest.workflows.length, 8);
const ids = new Set(manifest.workflows.map((item) => item.id));
assert.equal(ids.size, 8);
let nodeCount = 0, toolCount = 0;
const harmless = new Set(["n8n-nodes-base.executeWorkflowTrigger", "n8n-nodes-base.set", "n8n-nodes-base.code", "n8n-nodes-base.if", "n8n-nodes-base.switch", "n8n-nodes-base.noOp", "n8n-nodes-base.convertToFile", "n8n-nodes-base.stopAndError"]);
function inspect(value, key = "") {
  assert.notEqual(key, "credentials", "Referências a credenciais não podem ser versionadas");
  assert.notEqual(key, "meta");
  assert.ok(!key.startsWith("cachedResult"));
  if (typeof value === "string") {
    for (const match of value.matchAll(/https?:\/\/[^\s"'<>]+/g)) assert.equal(new URL(match[0]).hostname, "example.invalid");
    for (const match of value.matchAll(/[\w.%+-]+@[\w.-]+\.[A-Za-z]{2,}/g)) assert.ok(match[0].endsWith("@example.invalid"));
    assert.ok(!/\b\d{10,16}\b/.test(value), "Contato ou identificador numérico não revisado");
    assert.ok(!/\b(?:sk|gsk)[-_][A-Za-z0-9_-]{20,}|Bearer\s+[A-Za-z0-9._-]{12,}/.test(value), "Possível segredo");
  } else if (value && typeof value === "object") for (const [k, item] of Object.entries(value)) inspect(item, k);
}
for (const entry of manifest.workflows) {
  assert.match(entry.file, /^[a-z-]+\.json$/);
  const workflow = JSON.parse(await readFile(new URL(`equipe/${entry.file}`, directory), "utf8"));
  assert.equal(workflow.id, entry.id); assert.equal(workflow.active, false);
  assert.deepEqual(workflow.pinData, {}); assert.deepEqual(workflow.tags, []);
  assert.equal(workflow.nodes.length, entry.sourceNodes + 1);
  const names = new Set(workflow.nodes.map((node) => node.name));
  assert.equal(names.size, workflow.nodes.length);
  const guard = workflow.nodes.find((node) => node.type === "n8n-nodes-base.stopAndError");
  assert.ok(guard && !guard.disabled);
  assert.equal(workflow.connections[guard.name], undefined);
  for (const node of workflow.nodes) {
    if (!harmless.has(node.type)) assert.equal(node.disabled, true, `Ação externa habilitada em ${entry.file}`);
    if (["n8n-nodes-base.executeWorkflowTrigger", "n8n-nodes-base.webhook"].includes(node.type)) assert.deepEqual(workflow.connections[node.name], { main: [[{ node: guard.name, type: "main", index: 0 }]] });
    if (node.parameters.workflowId) { assert.ok(ids.has(node.parameters.workflowId.value)); toolCount++; }
  }
  for (const [name, outputs] of Object.entries(workflow.connections)) {
    assert.ok(names.has(name));
    for (const channels of Object.values(outputs)) for (const edges of channels) for (const edge of edges) assert.ok(names.has(edge.node), `Conexão sem destino em ${entry.file}`);
  }
  inspect(workflow); nodeCount += workflow.nodes.length;
}
assert.equal(toolCount, 7);
console.log(`Aprovado: 8 workflows inativos, ${nodeCount} nós, 7 referências internas; entradas bloqueadas, ações externas desabilitadas e dados privados removidos.`);
console.log("Aprovado: teste manual separado, somente GET local autenticado, sem credenciais no export ou ações externas.");
const completeDirectory=new URL("completo/",directory);
const complete=[];
for(const file of await readdir(completeDirectory)){
  if(!file.endsWith(".json")||file==="manifest.json")continue;
  const w=JSON.parse(await readFile(new URL(file,completeDirectory),"utf8"));complete.push(w);
  assert.equal(w.active,false);assert.ok(!JSON.stringify(w).includes('"credentials"'));
  const names=new Set(w.nodes.map(n=>n.name));assert.equal(names.size,w.nodes.length);
  for(const n of w.nodes){assert.ok(!/googleSheets|googleCalendar|langchain|redis|postgres/i.test(n.type),"Regras e memória não devem ser duplicadas no n8n");if(n.type.endsWith(".httpRequest")){assert.ok(n.parameters.url.includes("http://backend:3001/")||n.parameters.url.includes("http://evolution:8080/"));assert.equal(n.parameters.options.redirect.redirect.followRedirects,false);}}
  for(const [from,ports]of Object.entries(w.connections)){assert.ok(names.has(from));for(const groups of Object.values(ports))for(const edges of groups)for(const e of edges)assert.ok(names.has(e.node));}
}
assert.equal(complete.length,10);
const inventory=JSON.parse(await readFile(new URL("manifest.json",completeDirectory),"utf8"));
assert.equal(inventory.source.length,10);
assert.equal(inventory.source.flatMap(s=>s.nodes).filter(n=>n.type==="toolWorkflow").length,7);
for(const item of inventory.source)assert.ok(item.nodes.every((n,i)=>n.index===i&&n.destination&&n.status));
const main=complete.find(w=>w.id==="draCompleteMain01");assert.equal(main.nodes.find(n=>n.type.endsWith(".webhook")).parameters.authentication,"headerAuth");
const subcalls=main.nodes.filter(n=>n.type.endsWith(".executeWorkflow"));
assert.equal(subcalls.length,7);
assert.equal(new Set(subcalls.map(n=>n.parameters.workflowId.value)).size,7);
const routes=main.connections["Escolher ferramenta"].main;
const ops=["availability","list","book","confirm","reschedule","cancel","handoff"];
for(const [i,op] of ops.entries()){
 const call=subcalls.find(n=>n.name===routes[i][0].node);
 assert.equal(call.parameters.options.waitForSubWorkflow,true);
 assert.equal(call.parameters.mode,"each");
 const child=complete.find(w=>w.id===call.parameters.workflowId.value);
 assert.equal(child.settings.callerPolicy,"workflowsFromAList");
 assert.equal(child.settings.callerIds,main.id);
 const trigger=child.nodes.find(n=>n.type.endsWith(".executeWorkflowTrigger"));
 assert.equal(trigger.parameters.inputSource,"workflowInputs");
 assert.deepEqual(trigger.parameters.workflowInputs.values.map(v=>v.name),Object.keys(call.parameters.workflowInputs.value));
 const http=child.nodes.filter(n=>n.type.endsWith(".httpRequest"));
 assert.equal(http.length,1);
 assert.ok(http[0].parameters.url.includes("/commands/")&&http[0].parameters.jsonBody.includes("'"+op+"'"));
 assert.equal(main.connections[call.name].main[0][0].node,"Finalizar no painel");
}
assert.deepEqual(main.connections["Planejar no painel"].main[0].map(e=>e.node),["Escolher ferramenta"]);
assert.equal(routes[7][0].node,"Finalizar no painel");
assert.equal(routes[8][0].node,"Reservar entrega");
assert.ok(!main.nodes.some(n=>/\/(process|tool|handoff|commands)(\/|$)/.test(n.parameters.url??"")));
const code=main.nodes.find(n=>n.name==="Validar entrada").parameters.jsCode;
const normalize=items=>new Function("$input",code)({all:()=>items});
const input=(jid,fromMe=false)=>({json:{body:{event:"messages.upsert",data:{key:{id:"FICTITIOUS-ID",remoteJid:jid,fromMe},message:{conversation:"Oi"}}}}});
assert.equal(normalize([input("group@g.us")]).length,0);
assert.equal(normalize([input("5511900000000@s.whatsapp.net")]).length,1);
assert.equal(normalize([input("5511900000000@s.whatsapp.net",true)])[0].json.fromMe,true);
console.log("Aprovado: dez workflows completos adaptados, inativos no export, entrada autenticada, sem credenciais ou agenda fixa; regras e memória na API.");
