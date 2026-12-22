// n8n real, API e Evolution fictícias. Não toca no webhook/credenciais em uso.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { readFileSync,readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
export async function runWorkflow({panel,safety=false,alert=false,outage=false,seven=false}={}){
const prefix="/"+randomUUID();
const id="draFixture"+randomUUID().replaceAll("-","").slice(0,15),job="a".repeat(64);
const ops=["availability","list","book","confirm","reschedule","cancel","handoff"];
const all=seven||(!panel&&!outage&&!alert);
const calls=[];const result={action:"reply",text:"Resposta inteiramente fictícia",number:"5511900000000",deliveryId:job};
if(alert)result.alert={id:randomUUID(),number:"5511900000001",text:"Aviso fictício à doutora"};
const server=createServer(async(req,res)=>{
 if(req.method!=="POST"||!req.url.startsWith(prefix+"/")){res.writeHead(404);res.end();return;}
 let raw="";for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};const path=req.url.slice(prefix.length);calls.push({path,body});res.setHeader("content-type","application/json");

 if(outage && (path.endsWith("/messages")||path.endsWith("/plan")) && !body.panelFailure){
   res.writeHead(503);res.end("{}");return;
 }
 if(panel && path.startsWith("/api/v1/automation/whatsapp/")){
   try{const response=await panel(path,body);if(seven&&path.endsWith("/plan"))console.log("Plano da fixture",JSON.parse(response.body).operation);res.statusCode=response.statusCode;res.end(response.body);}
   catch{res.writeHead(500);res.end("{}");}
   return;
 }
 const index=Number(body.messageId?.split("-").at(-1))||0;
 const operation=all?ops[parseInt(body.id?.[0],16)]:alert?"handoff":"availability";
 const phase=operation==="handoff"?"handoff":["availability","list"].includes(operation)?"read":"prepare";
 const response=path.endsWith("/recover")?{ids:[],alert:{id:job,number:"5511900000001",text:"Pausa fictícia"}}
  :path.endsWith("/messages")?{accepted:true,id:all?String(index).repeat(64):job,waitSeconds:1}
  :path.endsWith("/plan")?{protocolVersion:1,runId:body.id,commandId:randomUUID(),operation,phase}
  :path.endsWith("/execute")?{...body,outcome:"success"}
  :path.endsWith("/finalize")?{operation:"deliver",runId:body.runId}
  :path.endsWith("/claim")?result:path.includes("/message/sendText/")?{key:{id:"FICTITIOUS-OUT"}}:{success:true};
 res.end(JSON.stringify(response));
});
await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"0.0.0.0",resolve);});
const endpoint="http://host.docker.internal:"+server.address().port+prefix;
const workflow=JSON.parse(readFileSync(new URL("../n8n/workflows/completo/chatbot.json",import.meta.url),"utf8"));workflow.id=id;workflow.name="[FIXTURE] Completo sem ações externas";delete workflow.settings.errorWorkflow;
const dir=new URL("../n8n/workflows/completo/",import.meta.url);
const children=readdirSync(dir).filter(f=>f.endsWith(".json")).map(f=>JSON.parse(readFileSync(new URL(f,dir),"utf8"))).filter(w=>w.id?.startsWith("draTool"));
assert.equal(children.length,7);
for(const child of children)child.settings.callerIds=id;
const trigger=workflow.nodes.find(n=>n.type==="n8n-nodes-base.webhook");trigger.type="n8n-nodes-base.manualTrigger";trigger.typeVersion=1;trigger.parameters={};delete trigger.webhookId;
const first=workflow.nodes.find(n=>n.name==="Validar entrada");const event=remoteJid=>({json:{body:{event:"messages.upsert",data:{key:{id:"FICTITIOUS-IN",remoteJid,fromMe:false},message:{conversation:"Oi"}}}}});
const inputs=[event("5511900000000@g.us"),event("5511900000000@s.whatsapp.net")];
if(all)for(let i=1;i<ops.length;i++){
 const item=event("551190000000"+i+"@s.whatsapp.net");item.json.body.data.key.id+="-"+i;inputs.push(item);
}
if(seven)for(const [i,item] of inputs.slice(1).entries()){
 const data=item.json.body.data;
 data.key.id="SEVEN-"+i;
 data.key.remoteJid="551198765470"+i+"@s.whatsapp.net";
 data.message.conversation=["Ver horários","Minhas consultas","Sim","Sim","Sim","Sim","Quero falar com a doutora"][i];
}
if(safety){
 workflow.connections[trigger.name]={main:[[{node:"Buscar pendentes",type:"main",index:0}]]};
 const branch=[trigger.name,"Buscar pendentes","Expandir pendentes","Aviso de suspensão?","Avisar suspensão","Confirmar aviso de suspensão"];
 workflow.nodes=workflow.nodes.filter(n=>branch.includes(n.name));
 workflow.connections=Object.fromEntries(Object.entries(workflow.connections).filter(([name])=>branch.includes(name)&&name!=="Expandir pendentes"));
 children.length=0;
}
first.parameters.jsCode=first.parameters.jsCode.replace("$input.all()",JSON.stringify(inputs));
for(const n of [workflow,...children].flatMap(w=>w.nodes)){delete n.credentials;if(n.type.endsWith(".httpRequest")){n.parameters.authentication="none";delete n.parameters.genericAuthType;n.parameters.url=n.parameters.url.replaceAll("http://backend:3001",endpoint).replaceAll("http://evolution:8080",endpoint);}}
const bridge=String.raw`const fs=require('node:fs'),{spawnSync}=require('node:child_process');const p=JSON.parse(fs.readFileSync(0,'utf8'));const file='/tmp/'+p.id+'.json';let phase='import';try{fs.writeFileSync(file,JSON.stringify([...p.children,p.workflow]),{mode:0o600});const env={...process.env,N8N_LOG_LEVEL:'info',N8N_RUNNERS_BROKER_PORT:String(require('node:crypto').randomInt(20000,30000))};for(const args of [['import:workflow','--input='+file,'--activeState=false'],...p.publish.map(id=>['publish:workflow','--id='+id]),['execute','--id='+p.id,'--raw']]){const r=spawnSync('n8n',args,{encoding:'utf8',timeout:180000,killSignal:"SIGKILL",env,maxBuffer:8*1024*1024});if(r.error||r.status!==0||/Error updating database|not found for workflow/i.test(r.stdout+r.stderr)){ console.log(JSON.stringify({ok:false,phase:args[0],publish:p.publish,diagnostic:(r.stdout+r.stderr).split('\n').filter(s=>/message"|description"|cause"|not published|cannot|failed|not allowed|permission|not found/i.test(s)&&!/(token|password|credential|http|authorization)/i.test(s)).slice(0,15).join(' ').slice(0,1000)}));process.exitCode=1;break;}phase='execute';}if(!process.exitCode)console.log(JSON.stringify({ok:true}));}finally{fs.rmSync(file,{force:true});}`;
try{
 const child=execFile("docker",["run","--rm","--pull=never","-i","-e","N8N_USE_WORKFLOW_PUBLICATION_SERVICE=false","-e","N8N_DIAGNOSTICS_ENABLED=false","-e","N8N_VERSION_NOTIFICATIONS_ENABLED=false","--entrypoint","node","docker.n8n.io/n8nio/n8n:2.46.6","-e",bridge],{encoding:"utf8",timeout:900000,maxBuffer:8*1024*1024,windowsHide:true},()=>{});
 let stdout="",stderr="";child.stdout.on("data",v=>stdout+=v);child.stderr.on("data",v=>stderr+=v);child.stdin.end(JSON.stringify({workflow,children,id,publish:children.filter(w=>all||w.nodes[1].parameters.jsonBody.includes("\'"+(alert?"handoff":"availability")+"\'")).map(w=>w.id)}));
 const status=await new Promise(resolve=>child.on("close",resolve));assert.equal(status,0,stdout.slice(-3000)+stderr.slice(-500));assert.ok(JSON.parse(stdout.trim().split("\n").at(-1)).ok);
 if(safety){
   assert.equal(calls.length,3);
   assert.ok(calls[0].path.endsWith("/recover"));
   assert.deepEqual(calls[1].body,{number:"5511900000001",text:"Pausa fictícia"});
   assert.ok(calls[2].path.endsWith("/alerts/"+job+"/sent"));
   console.log("Aviso de suspensão e confirmação validados em n8n descartável.");
   return;
 }
 assert.equal(calls.filter(v=>v.path.endsWith("/messages")).length,all?7:outage?2:1);
 if(outage)assert.equal(calls.filter(v=>v.body.panelFailure).length,2);
 assert.ok(calls.some(v=>v.path.endsWith("/messages")));assert.ok(calls.some(v=>v.path.endsWith("/claim")));assert.equal(calls.filter(v=>v.path.includes("/message/sendText/")).length,seven?8:all?7:result.alert?2:1);assert.ok(calls.some(v=>v.path.endsWith("/sent")&&v.body.messageId==="FICTITIOUS-OUT"));
 const executed=calls.filter(v=>v.path.endsWith("/execute"));
 assert.deepEqual(executed.map(v=>v.body.operation).sort(),seven?ops.slice(2).sort():all?[...ops].sort():[alert?"handoff":"availability"]);
 assert.equal(new Set(executed.map(v=>v.body.childId)).size,executed.length);
 // Consultas acontecem na conversa: o principal finaliza sem chamar filho.
 assert.equal(calls.filter(v=>v.path.endsWith("/finalize")).length,seven?ops.length:executed.length);
 if(result.alert||seven)assert.ok(calls.some(v=>v.path.includes("/alerts/")&&v.path.endsWith("/sent")));
 console.log(JSON.stringify({passed:true,n8n:"real",api:panel?"real":"fixture",evolution:"fixture",externalActions:0}));
 return calls;
}finally{
 await new Promise(r=>server.close(r));
}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 await runWorkflow({safety:process.argv.includes("--safety"),outage:process.argv.includes("--outage"),alert:process.argv.includes("--alert")});
}
