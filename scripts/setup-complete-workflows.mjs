// --prepare-production importa inativo em instalação nova, sem parear e sem publicar.
// --check-production valida a transformação em memória, sem acessar Docker ou .env.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
const check=process.argv.includes("--check-production");
const hml=process.argv.includes("--prepare-hml");
assert.ok(!(hml && process.argv.includes("--prepare-production")), "Escolha apenas um ambiente.");
const production=check||hml||process.argv.includes("--prepare-production");
const file=hml?".env.hml":production?".env.production":".env";
const config=check?{EVOLUTION_INSTANCE:"fixture-prod",N8N_SERVICE_TOKEN:"a".repeat(64),EVOLUTION_API_KEY:"b".repeat(64),EVOLUTION_WEBHOOK_ID:"c".repeat(48),EVOLUTION_WEBHOOK_KEY:"d".repeat(64),EVOLUTION_DB_PASSWORD:"e".repeat(64)}:parseEnv(readFileSync(new URL("../"+file,import.meta.url),"utf8"));
const cwd=fileURLToPath(new URL("../",import.meta.url));
const compose=["compose","--env-file",file,"-f","compose.yaml","-f",production?"compose.prod.yaml":"compose.dev.yaml","-f",production?"compose.evolution.prod.yaml":"compose.evolution.yaml"];
const isolated=process.argv.includes("--isolated-hml-check");
assert.ok(!isolated || hml);
if(hml) compose.push("-f","compose.hml.yaml","-p",isolated?"dra-hml-check":"dra-hml");
const activate=process.argv.includes("--activate-test");
assert.ok(!(production&&activate),"Ativação de teste incompatível com produção.");
const dir=new URL("../n8n/workflows/completo/",import.meta.url);
const workflows=readdirSync(dir).filter(f=>f.endsWith(".json")&&f!=="manifest.json").map(f=>JSON.parse(readFileSync(new URL(f,dir),"utf8")));
workflows.sort((a,b)=>Number(a.id==="draCompleteMain01")-Number(b.id==="draCompleteMain01"));
assert.equal(workflows.length,10);assert.ok(workflows.every(w=>!w.active));
const token=config.N8N_SERVICE_TOKEN,apiKey=config.EVOLUTION_API_KEY,webhookId=config.EVOLUTION_WEBHOOK_ID;
assert.ok(/^[A-Za-z0-9_-]{32,256}$/.test(token??"")&&apiKey&&webhookId,"Revise as credenciais de automação.");
const webhookKey=production?config.EVOLUTION_WEBHOOK_KEY:createHash("sha256").update(apiKey+":webhook:complete").digest("hex");
const panel={id:"draPanelToken001",name:"[LOCAL] Painel - leitura da versão ativa"},evo={id:"draEvolutionKey01",name:"[LOCAL] Evolution - chave da API"},incoming={id:"draWebhookAuth01",name:"[LOCAL] Evolution - autenticação de entrada"};
const instance=config.EVOLUTION_INSTANCE;
if(production){
 const keys=[token,apiKey,webhookId,webhookKey,config.EVOLUTION_DB_PASSWORD];
 assert.ok(keys.every(k=>/^[A-Za-z0-9_-]{32,128}$/.test(k??""))&&new Set(keys).size===keys.length,"Configure segredos próprios de produção.");
 assert.ok(/^[a-zA-Z0-9_-]{1,64}$/.test(instance??"")&&instance!=="dra-teste","Defina uma instância própria.");
 for(const [credential,name] of [[panel,"Painel"],[evo,"Evolution"],[incoming,"Entrada"]]){
   credential.id="draProd"+name;
   credential.name="Dra. Luciana - "+name;
 }
 for(const w of workflows){
   w.name=w.name.replace("[PAINEL TESTE] ","");
   w.id=w.id.replace(/^dra/,"prod");
   if(w.settings.callerIds)w.settings.callerIds=w.settings.callerIds.replace(/^dra/,"prod");
   for(const n of w.nodes)if(n.type.endsWith(".executeWorkflow"))n.parameters.workflowId.value=n.parameters.workflowId.value.replace(/^dra/,"prod");
   if(w.settings.errorWorkflow)w.settings.errorWorkflow=w.settings.errorWorkflow.replace(/^dra/,"prod");
   for(const n of w.nodes)if(n.parameters.url)n.parameters.url=n.parameters.url.replace("/sendText/dra-teste","/sendText/"+instance);
 }
}
for(const w of workflows)for(const n of w.nodes){
 if(n.type==="n8n-nodes-base.webhook"){n.webhookId=webhookId+"-complete";n.parameters.path=webhookId+"-complete";n.credentials={httpHeaderAuth:incoming};}
 if(n.type==="n8n-nodes-base.httpRequest")n.credentials={httpHeaderAuth:n.parameters.url.includes("evolution:8080")?evo:panel};
}
if(production){
 assert.ok(!/dra-teste|\[LOCAL\]|\[PAINEL TESTE\]/.test(JSON.stringify(workflows)));
 assert.ok(workflows.every(w=>!w.settings.errorWorkflow||workflows.some(x=>x.id===w.settings.errorWorkflow)));

}
const main=workflows.at(-1);
const links=main.nodes.filter(n=>n.type.endsWith(".executeWorkflow"));
assert.equal(new Set(links.map(n=>n.parameters.workflowId.value)).size,7);
for(const n of links)assert.ok(workflows.some(w=>w.id===n.parameters.workflowId.value&&w.settings.callerIds===main.id));
const bridge=String.raw`
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const p=JSON.parse(fs.readFileSync(0,'utf8')),d=fs.mkdtempSync(path.join(os.tmpdir(),'dra-complete-'));let phase='credentials';
const run=args=>{const r=spawnSync('n8n',args,{encoding:'utf8',timeout:120000,env:{...process.env,N8N_LOG_LEVEL:'error',N8N_RUNNERS_BROKER_PORT:String(require('node:crypto').randomInt(20000,30000))}});if(r.error||r.status!==0||/Error updating database|not found for workflow/i.test(r.stdout+r.stderr))throw Error(phase);};
(async()=>{try{
if(process.env.N8N_USE_WORKFLOW_PUBLICATION_SERVICE!=="false")throw Error("Recrie o n8n com a configuração de publicação do Compose.");
if(p.production){
 phase='prepare instance';
 const call=async(path,body)=>{
   const r=await fetch('http://evolution:8080/'+path,{method:body?'POST':'GET',headers:{apikey:p.apiKey,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error(phase);
   return r.json();
 };
 const instances=await call('instance/fetchInstances');
 if(instances.some(i=>i.name===p.instance))throw Error('existing instance');
 await call('instance/create',{instanceName:p.instance,integration:'WHATSAPP-BAILEYS',qrcode:false,groupsIgnore:true,readMessages:false,syncFullHistory:false,alwaysOnline:false,rejectCall:false});
 await call('webhook/set/'+p.instance,{webhook:{enabled:false,url:'http://n8n:5678/webhook/'+p.webhookId+'-complete',headers:{'x-dra-webhook-key':p.webhookKey},byEvents:false,base64:false,events:['MESSAGES_UPSERT']}});
 phase='credentials';
}
const c=path.join(d,'c.json'),w=path.join(d,'w.json');fs.writeFileSync(c,JSON.stringify([
{...p.panel,type:'httpHeaderAuth',data:{name:'Authorization',value:'Bearer '+p.token}},
{...p.evo,type:'httpHeaderAuth',data:{name:'apikey',value:p.apiKey}},
{...p.incoming,type:'httpHeaderAuth',data:{name:'x-dra-webhook-key',value:p.webhookKey}}]),{mode:0o600});
fs.writeFileSync(w,JSON.stringify(p.workflows),{mode:0o600});run(['import:credentials','--input='+c]);phase='import';run(['import:workflow','--input='+w,'--activeState=false']);
if(p.activate){phase='publish children';for(const w of p.workflows.filter(w=>w.settings.callerIds))run(['publish:workflow','--id='+w.id]);phase='publish error';run(['publish:workflow','--id=draCompleteError1']);phase='publish main';run(['publish:workflow','--id=draCompleteMain01']);phase='publish cleanup';run(['publish:workflow','--id=draCompleteClean1']);}
console.log(JSON.stringify({ok:true,imported:p.workflows.length,activeTest:p.activate}));
}catch{console.log(JSON.stringify({ok:false,phase}));}finally{fs.rmSync(d,{recursive:true,force:true});}})();
`;
if(check){console.log("10 fluxos e sete vínculos de produção conferidos em memória, sem ativação.");process.exit(0);}
const output=execFileSync("docker",[...compose,"exec","-T","n8n","node","-e",bridge],{cwd,input:JSON.stringify({workflows,token,apiKey,webhookKey,panel,evo,incoming,activate,production,instance,webhookId}),encoding:"utf8",timeout:600000,windowsHide:true});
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
