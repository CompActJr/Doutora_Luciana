// Instala somente em dra-dev. --activate-test muda o webhook do número de teste.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
process.loadEnvFile(new URL("../.env",import.meta.url));
const cwd=fileURLToPath(new URL("../",import.meta.url));
const compose=["compose","--env-file",".env","-f","compose.yaml","-f","compose.dev.yaml","-f","compose.evolution.yaml"];
const activate=process.argv.includes("--activate-test");
const dir=new URL("../n8n/workflows/completo/",import.meta.url);
const workflows=readdirSync(dir).filter(f=>f.endsWith(".json")&&f!=="manifest.json").map(f=>JSON.parse(readFileSync(new URL(f,dir),"utf8")));
assert.equal(workflows.length,10);assert.ok(workflows.every(w=>!w.active));
const token=process.env.N8N_SERVICE_TOKEN,apiKey=process.env.EVOLUTION_API_KEY,webhookId=process.env.EVOLUTION_WEBHOOK_ID;
assert.match(token??"",/^[A-Za-z0-9_-]{32,256}$/);assert.ok(apiKey&&webhookId);
const webhookKey=createHash("sha256").update(apiKey+":webhook:complete").digest("hex");
const panel={id:"draPanelToken001",name:"[LOCAL] Painel - leitura da versão ativa"},evo={id:"draEvolutionKey01",name:"[LOCAL] Evolution - chave da API"},incoming={id:"draWebhookAuth01",name:"[LOCAL] Evolution - autenticação de entrada"};
for(const w of workflows)for(const n of w.nodes){
 if(n.type==="n8n-nodes-base.webhook"){n.webhookId=webhookId+"-complete";n.parameters.path=webhookId+"-complete";n.credentials={httpHeaderAuth:incoming};}
 if(n.type==="n8n-nodes-base.httpRequest")n.credentials={httpHeaderAuth:n.parameters.url.includes("evolution:8080")?evo:panel};
}
const bridge=String.raw`
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const p=JSON.parse(fs.readFileSync(0,'utf8')),d=fs.mkdtempSync(path.join(os.tmpdir(),'dra-complete-'));let phase='credentials';
const run=args=>{const r=spawnSync('n8n',args,{encoding:'utf8',timeout:120000,env:{...process.env,N8N_LOG_LEVEL:'error',N8N_RUNNERS_BROKER_PORT:String(require('node:crypto').randomInt(20000,30000))}});if(r.error||r.status!==0)throw Error(phase);};
try{const c=path.join(d,'c.json'),w=path.join(d,'w.json');fs.writeFileSync(c,JSON.stringify([
{...p.panel,type:'httpHeaderAuth',data:{name:'Authorization',value:'Bearer '+p.token}},
{...p.evo,type:'httpHeaderAuth',data:{name:'apikey',value:p.apiKey}},
{...p.incoming,type:'httpHeaderAuth',data:{name:'x-dra-webhook-key',value:p.webhookKey}}]),{mode:0o600});
fs.writeFileSync(w,JSON.stringify(p.workflows),{mode:0o600});run(['import:credentials','--input='+c]);phase='import';run(['import:workflow','--input='+w,'--activeState=false']);
if(p.activate){phase='publish error';run(['publish:workflow','--id=draCompleteError1']);phase='publish main';run(['publish:workflow','--id=draCompleteMain01']);phase='publish cleanup';run(['publish:workflow','--id=draCompleteClean1']);}
console.log(JSON.stringify({ok:true,imported:p.workflows.length,activeTest:p.activate}));
}catch{console.log(JSON.stringify({ok:false,phase}));}finally{fs.rmSync(d,{recursive:true,force:true});}
`;
const output=execFileSync("docker",[...compose,"exec","-T","n8n","node","-e",bridge],{cwd,input:JSON.stringify({workflows,token,apiKey,webhookKey,panel,evo,incoming,activate}),encoding:"utf8",timeout:600000,windowsHide:true});
const r=JSON.parse(output.trim().split("\n").at(-1));assert.ok(r.ok,`Falha ao instalar workflows (${r.phase}). Detalhes privados omitidos.`);
if(activate){
 execFileSync("docker",[...compose,"restart","n8n"],{cwd,stdio:"ignore",windowsHide:true});
 let ready=false;for(let i=0;i<30;i++){try{ready=(await fetch("http://localhost:5678/healthz")).ok;}catch{}if(ready)break;await new Promise(r=>setTimeout(r,1000));}assert.ok(ready,"n8n não retomou.");
 const webhookUrl=`http://localhost:5678/webhook/${webhookId}-complete`;
 let denied;for(let i=0;i<20;i++){denied=await fetch(webhookUrl,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({event:"noop"})});if([401,403].includes(denied.status))break;await new Promise(r=>setTimeout(r,1000));}assert.ok([401,403].includes(denied.status),"Webhook sem credencial deve ser recusado.");
 const probe=await fetch(webhookUrl,{method:"POST",headers:{"content-type":"application/json","x-dra-webhook-key":webhookKey},body:JSON.stringify({event:"noop"})});assert.ok(probe.ok,"Webhook autenticado não respondeu.");
 const response=await fetch("http://127.0.0.1:8081/webhook/set/dra-teste",{method:"POST",headers:{apikey:apiKey,"content-type":"application/json"},body:JSON.stringify({webhook:{enabled:true,url:`http://n8n:5678/webhook/${webhookId}-complete`,headers:{"x-dra-webhook-key":webhookKey},byEvents:false,base64:false,events:["MESSAGES_UPSERT"]}})});
 assert.ok(response.ok,"Não foi possível configurar o webhook da Evolution.");
 execFileSync("docker",[...compose,"exec","-T","n8n","n8n","unpublish:workflow","--id=draEvolutionTest1"],{cwd,stdio:"ignore",windowsHide:true});
 execFileSync("docker",[...compose,"restart","n8n"],{cwd,stdio:"ignore",windowsHide:true});
}
console.log(JSON.stringify(r));
