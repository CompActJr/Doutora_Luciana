// Exports adaptados: sem prompts, credenciais, contatos ou IDs privados de agenda.
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
const root=new URL("../n8n/workflows/completo/",import.meta.url);mkdirSync(root,{recursive:true});
const hash=s=>createHash("sha256").update(s).digest("hex");
const node=(name,type,parameters={},extra={})=>({id:hash(name).slice(0,32),name,type:`n8n-nodes-base.${type}`,typeVersion:{httpRequest:4.2,if:2.2,webhook:2,code:2,wait:1.1,executeWorkflowTrigger:1.1,scheduleTrigger:1.2,errorTrigger:1}[type]??1,position:[0,0],parameters,...extra});
const http=(name,path,body,extra={})=>node(name,"httpRequest",{method:"POST",url:`http://backend:3001/api/v1/automation/whatsapp/${path}`,authentication:"genericCredentialType",genericAuthType:"httpHeaderAuth",sendBody:true,specifyBody:"json",jsonBody:body,options:{timeout:180000,redirect:{redirect:{followRedirects:false}}}},extra);
const evo=(name,body)=>({...http(name,"",body,{onError:"continueErrorOutput"}),parameters:{...http(name,"",body).parameters,url:"http://evolution:8080/message/sendText/dra-teste",options:{timeout:30000,redirect:{redirect:{followRedirects:false}}}}});
const check=(name,expression)=>node(name,"if",{conditions:{options:{caseSensitive:true,typeValidation:"strict",version:2},conditions:[{id:hash(name).slice(0,8),leftValue:expression,rightValue:"",operator:{type:"boolean",operation:"true",singleValue:true}}],combinator:"and"},options:{}});
const settings={executionOrder:"v1",saveManualExecutions:false,saveDataSuccessExecution:"none",saveDataErrorExecution:"none",executionTimeout:300};
const workflow=(id,name,nodes,edges)=>{const connections={};for(const [a,b,output=0]of edges){connections[a]??={main:[]};while(connections[a].main.length<=output)connections[a].main.push([]);connections[a].main[output].push({node:b,type:"main",index:0});}nodes.forEach((n,i)=>n.position=[i*220,0]);return{id,name,active:false,nodes,connections,settings:{...settings},pinData:{},tags:[]};};
const save=(file,w)=>writeFileSync(new URL(file,root),JSON.stringify(w,null,2)+"\n");
const normalize=String.raw`const out=[];for(const item of $input.all()){
const b=item.json.body||{};if(b.event!=='messages.upsert')continue;const d=b.data||{},k=d.key||{},jid=String(k.remoteJid||'');
if(!k.id||!jid||/@(g\.us|broadcast|newsletter)$/.test(jid))continue;
const candidates=jid.endsWith('@lid')?[k.remoteJidAlt,k.senderPn,d.senderPn]:[jid];
const phones=new Set(candidates.map(v=>String(v||'').match(/^([1-9]\d{9,14})(?::\d+)?@s\.whatsapp\.net$/)?.[1]).filter(Boolean));
if(phones.size!==1)continue;
const [from]=phones;
const m=d.message||{},text=String(m.conversation||m.extendedTextMessage?.text||'').trim().slice(0,4000);
const media=m.audioMessage||m.pttMessage?'audio':m.imageMessage?'image':m.stickerMessage?'sticker':m.videoMessage||m.ptvMessage?'video':m.documentMessage?'document':undefined;
if(!text&&!media&&!k.fromMe)continue;
out.push({json:{from,messageId:String(k.id).slice(0,200),name:String(d.pushName||'').slice(0,200),text,fromMe:!!k.fromMe,...(media?{media}:{})}});
}return out;`;
const main=workflow("draCompleteMain01","[PAINEL TESTE] Chatbot - Dra",[
node("Receber da Evolution","webhook",{httpMethod:"POST",path:"CONFIGURADO_NA_IMPORTACAO",authentication:"headerAuth",responseMode:"onReceived",options:{}}),
node("Validar entrada","code",{jsCode:normalize}),
http("Enfileirar mensagem","messages","={{ JSON.stringify($json) }}",{onError:"continueErrorOutput"}),
check("Aceita?","={{ $json.accepted === true }}"),node("Agrupar mensagens","wait",{amount:"={{ $json.waitSeconds }}",unit:"seconds"}),
http("Planejar no painel","plan","={{ JSON.stringify({ id: $json.id, parentId:String($execution.id) }) }}",{onError:"continueErrorOutput"}),
http("Reservar entrega","delivery/{{ $('Enfileirar mensagem').item.json.id }}/claim","={{ JSON.stringify({}) }}",{onError:"continueErrorOutput"}),
check("Avisar doutora?","={{ Boolean($json.alert) }}"),
evo("Enviar aviso à doutora","={{ JSON.stringify({ number: $json.alert.number, text: $json.alert.text }) }}"),
http("Confirmar aviso","alerts/{{ $('Reservar entrega').item.json.alert?.id }}/sent","={{ JSON.stringify({}) }}",{onError:"continueRegularOutput"}),
check("Responder paciente?","={{ $json.action === 'reply' && Boolean($json.text) }}"),
evo("Enviar ao paciente","={{ JSON.stringify({ number: $json.number, text: $json.text }) }}"),
http("Confirmar entrega","delivery/{{ $('Enfileirar mensagem').item.json.id }}/sent","={{ JSON.stringify({ messageId: $json.key.id }) }}",{onError:"continueErrorOutput"}),
http("Registrar falha","error","={{ JSON.stringify({ deliveryId: $('Reservar entrega').item.json.deliveryId }) }}",{onError:"continueRegularOutput"}),
check("Aviso de falha disponível?","={{ Boolean($json.alert) }}"),
evo("Enviar aviso de falha","={{ JSON.stringify({ number: $json.alert.number, text: $json.alert.text }) }}"),
node("Recuperar fila","scheduleTrigger",{rule:{interval:[{field:"minutes",minutesInterval:1}]}}),
http("Buscar pendentes","recover","={{ JSON.stringify({}) }}"),
node("Expandir pendentes","code",{jsCode:"return ($json.ids || []).map(id => ({ json: { id } }));"}),
node("Identificar trabalho","code",{jsCode:"return $input.all();"}),
],[["Receber da Evolution","Validar entrada"],["Validar entrada","Enfileirar mensagem"],["Enfileirar mensagem","Aceita?"],["Aceita?","Agrupar mensagens"],["Agrupar mensagens","Planejar no painel"],["Planejar no painel","Escolher ferramenta"],["Reservar entrega","Avisar doutora?"],["Reservar entrega","Responder paciente?"],["Avisar doutora?","Enviar aviso à doutora"],["Enviar aviso à doutora","Confirmar aviso"],["Responder paciente?","Enviar ao paciente"],["Enviar ao paciente","Confirmar entrega"],["Enviar ao paciente","Registrar falha",1],["Confirmar entrega","Registrar falha",1]]);
// Expressões de URL separadas dos valores privados que só o importador fornece.
for(const n of main.nodes)if(n.type.endsWith(".httpRequest")&&n.parameters.url.includes("{{"))n.parameters.url="={{ 'http://backend:3001/api/v1/automation/whatsapp/' + "+(n.name==="Reservar entrega"?"'delivery/' + $json.runId + '/claim'":n.name==="Confirmar entrega"?"'delivery/' + $('Reservar entrega').item.json.deliveryId + '/sent'":"'alerts/' + $('Reservar entrega').item.json.alert.id + '/sent'")+" }}";
main.connections["Registrar falha"]={main:[[{node:"Aviso de falha disponível?",type:"main",index:0}]]};
main.connections["Aviso de falha disponível?"]={main:[[{node:"Enviar aviso de falha",type:"main",index:0}]]};
const errorAck=http("Confirmar aviso de falha","", "={{ JSON.stringify({}) }}",{onError:"continueRegularOutput"});
errorAck.parameters.url="={{ 'http://backend:3001/api/v1/automation/whatsapp/alerts/' + $('Aviso de falha disponível?').item.json.alert.id + '/sent' }}";
main.nodes.push(check("Aviso pertence a conversa?","={{ Boolean($('Aviso de falha disponível?').item.json.alert.id) }}"),errorAck);
main.connections["Enviar aviso de falha"]={main:[[{node:"Aviso pertence a conversa?",type:"main",index:0}]]};
main.connections["Aviso pertence a conversa?"]={main:[[{node:"Confirmar aviso de falha",type:"main",index:0}]]};
main.connections["Agrupar mensagens"]={main:[[{node:"Identificar trabalho",type:"main",index:0}]]};
main.connections["Identificar trabalho"]={main:[[{node:"Planejar no painel",type:"main",index:0}]]};
main.connections["Recuperar fila"]={main:[[{node:"Buscar pendentes",type:"main",index:0}]]};
main.connections["Buscar pendentes"]={main:[[{node:"Expandir pendentes",type:"main",index:0}]]};
main.connections["Expandir pendentes"]={main:[[{node:"Identificar trabalho",type:"main",index:0}]]};
for(const n of main.nodes)if(n.type.endsWith(".httpRequest"))for(const key of ["jsonBody","url"])if(typeof n.parameters[key]==="string"&&n.name!=="Enfileirar mensagem")n.parameters[key]=n.parameters[key].replaceAll("$('Enfileirar mensagem')","$('Identificar trabalho')");
// Retentar somente a API. A reserva única continua obrigatória antes de qualquer envio.
const retryPanel={retryOnFail:true,maxTries:5,waitBetweenTries:5000};
main.nodes.push(
  http("Recuperar entrada","messages","={{ JSON.stringify({ ...$('Validar entrada').item.json, panelFailure: true }) }}",retryPanel),
  http("Recuperar processamento","plan","={{ JSON.stringify({ id: $('Identificar trabalho').item.json.id, parentId:String($execution.id), panelFailure: true }) }}",retryPanel)
);
for(const [source,retry,next] of [["Enfileirar mensagem","Recuperar entrada","Aceita?"],["Planejar no painel","Recuperar processamento","Escolher ferramenta"]]){
  main.connections[source].main[1]=[{node:retry,type:"main",index:0}];
  main.connections[retry]={main:[[{node:next,type:"main",index:0}]]};
}
// Escalonar lotes recuperados sem exceder imediatamente as duas vagas da API.
main.nodes.find(n=>n.name==="Planejar no painel").parameters.options.batching={batch:{batchSize:1,batchInterval:1000}};
const tools=[
 ["horarios","Horários livres","availability","Há opções?"],
 ["consultar","Consultar consulta","list","Encontrou consultas?"],
 ["agendar","Agendar consulta","book","Horário disponível ou agendado?"],
 ["confirmar","Confirmar presença","confirm","Consulta apta ou confirmada?"],
 ["remarcar","Remarcar consulta","reschedule","Novo horário válido ou reservado?"],
 ["cancelar","Cancelar consulta","cancel","Consulta apta ou cancelada?"],
 ["encaminhar","Encaminhar dúvida","handoff","Conversa encaminhada?"]
];
const fields=["runId","commandId","operation","phase","protocolVersion"];
const values=fields.map(name=>({name,type:name==="protocolVersion"?"number":"string"}));
const mapping=Object.fromEntries(fields.map(name=>[name,"={{ $json."+name+" }}"]));
const dispatch="Escolher ferramenta";
const finalize="Finalizar no painel";
const outputs=[...tools.map(t=>t[2]),"direct","deliver"];
const wire=(a,b,port=0)=>{
 const ports=(main.connections[a]??={main:[]}).main;
 while(ports.length<=port)ports.push([]);
 ports[port].push({node:b,type:"main",index:0});
};
const switchNode=node(dispatch,"switch",{mode:"expression",numberOutputs:10,
 output:"={{ "+JSON.stringify([...outputs,"ignore"])+".indexOf($json.operation) }}"},{typeVersion:3.2});
main.nodes.push(switchNode,http(finalize,"finalize","={{ JSON.stringify({ runId:$json.runId, commandId:$json.commandId, operation:$json.operation, phase:$json.phase, protocolVersion:$json.protocolVersion }) }}"));
for(const [i,[file,label,operation,question]] of tools.entries()){
 const id=operation==="handoff"?"draToolHandoff01":"draTool"+hash(file).slice(0,9);
 const trigger=node("Comando autorizado","executeWorkflowTrigger",{inputSource:"workflowInputs",workflowInputs:{values}},{typeVersion:1.2});
 const run=http("Solicitar fase ao painel","", "={{ JSON.stringify({ ...$json, operation: '"+operation+"', childId:String($execution.id) }) }}");
 run.parameters.url="={{ 'http://backend:3001/api/v1/automation/whatsapp/commands/' + $json.commandId + '/execute' }}";
 const result=(name,ok)=>node(name,"code",{mode:"runOnceForEachItem",jsCode:
   "if ($json.operation !== '"+operation+"' || !"+JSON.stringify(ok?["success"]:["missing","empty","conflict","stale","handoff"])+".includes($json.outcome)) throw Error('Resultado inválido'); return {json:$json};"});
 const child=workflow(id,"[PAINEL TESTE] "+label,[trigger,run,check(question,"={{ $json.outcome === 'success' }}"),
   result("Retornar sucesso",true),result("Retornar pendência",false)],
   [[trigger.name,run.name],[run.name,question],[question,"Retornar sucesso"],[question,"Retornar pendência",1]]);
 child.settings.callerPolicy="workflowsFromAList";
 child.settings.callerIds=main.id;
 child.nodes.at(-1).position[1]=180;
 save(file+".json",child);
 main.nodes.push(node(label,"executeWorkflow",{source:"database",workflowId:{__rl:true,value:id,mode:"list"},mode:"each",
   workflowInputs:{mappingMode:"defineBelow",value:mapping,matchingColumns:[],schema:values.map(({name,type})=>({id:name,displayName:name,type,required:true,display:true,defaultMatch:false,canBeUsedToMatch:true})),attemptToConvertTypes:false,convertFieldsToString:false},
   options:{waitForSubWorkflow:true}},{typeVersion:1.3,position:[1800,i*200-600]}));
 wire(dispatch,label,i);wire(label,finalize);
}
wire(dispatch,finalize,7);wire(dispatch,"Reservar entrega",8);wire(finalize,dispatch);
switchNode.position=[1520,0];
main.nodes.find(n=>n.name===finalize).position=[2100,0];
main.settings.errorWorkflow="draCompleteError1";
const safetyCheck=check("Aviso de suspensão?","={{ Boolean($json.alert) }}");
const safetySend=evo("Avisar suspensão","={{ JSON.stringify({number:$json.alert.number,text:$json.alert.text}) }}");
const safetyAck=http("Confirmar aviso de suspensão","","={{ JSON.stringify({}) }}",{onError:"continueRegularOutput"});
safetyAck.parameters.url="={{ 'http://backend:3001/api/v1/automation/whatsapp/alerts/' + $('Aviso de suspensão?').item.json.alert.id + '/sent' }}";
[safetyCheck,safetySend,safetyAck].forEach((n,i)=>{n.position=[800+i*240,800];main.nodes.push(n);});
wire("Buscar pendentes",safetyCheck.name);
wire(safetyCheck.name,safetySend.name);
wire(safetySend.name,safetyAck.name);
save("chatbot.json",main);
save("limpeza-memoria.json",workflow("draCompleteClean1","[PAINEL TESTE] Limpeza de memória do bot",[node("A cada hora","scheduleTrigger",{rule:{interval:[{field:"hours"}]}}),http("Apagar somente memória expirada","cleanup","={{ JSON.stringify({}) }}")],[["A cada hora","Apagar somente memória expirada"]]));
save("aviso-erro.json",workflow("draCompleteError1","[PAINEL TESTE] Aviso de erro",[node("Erro do workflow","errorTrigger"),http("Consultar aviso seguro","error","={{ JSON.stringify({}) }}"),check("Há destinatário?","={{ Boolean($json.alert) }}"),evo("Avisar falha à doutora","={{ JSON.stringify({ number: $json.alert.number, text: $json.alert.text }) }}")],[["Erro do workflow","Consultar aviso seguro"],["Consultar aviso seguro","Há destinatário?"],["Há destinatário?","Avisar falha à doutora"]]));
const source=new URL("../backups/workflow-intake/2026-12-15/",import.meta.url);
const manifest=[];for(const name of readdirSync(source)){if(!name.endsWith(".json"))continue;manifest.push({file:name,sha256:hash(readFileSync(new URL(name,source)))});}const sub=new URL("Subworkflows%20-%20Dra/",source);for(const name of readdirSync(sub))if(name.endsWith(".json"))manifest.push({file:"Subworkflows - Dra/"+name,sha256:hash(readFileSync(new URL(name,sub)))});
// Apenas posição e tipo do nó de origem. Nunca exportar parâmetros, textos ou IDs privados.
const replacements={
 agent:"Planejar no painel e Escolher ferramenta: decisão validada pela API",
 googleSheetsTool:"Versão ativa do painel: fonte única de assuntos",
 lmChatOpenAi:"Provedor do painel: instruções compartilhadas",
 lmChatGoogleGemini:"Provedor do painel: sem decisão paralela",
 memoryPostgresChat:"automation_session: memória isolada com validade",
 redis:"Fila, memória, limites e pausas transacionais na API",
 googleCalendar:"Solicitar fase ao painel: agenda selecionada, regras e etag",
 postgres:"Apagar somente memória expirada: retenção validada na API",
 noOp:"Fim do ramo sem envio: nenhuma ação necessária",
 stickyNote:"Inventário sem anotações privadas"
};
const maintained={webhook:"Receber da Evolution",wait:"Agrupar mensagens",errorTrigger:"Erro do workflow",scheduleTrigger:"A cada hora"};
const adaptations={
 executeWorkflowTrigger:"Comando autorizado: entrada tipada e principal restrito",
 if:"Decisão sobre estado validado ou resultado da fase",
 set:"Mapeamento de campos no contrato da API",
 code:"Normalização no principal e regras de agenda no painel",
 httpRequest:"Chamadas autenticadas à API ou envio centralizado, sem destinatário fixo"
};
const toolMap={13:"confirmar",14:"agendar",15:"cancelar",16:"remarcar",17:"consultar",18:"encaminhar",20:"horarios"};
for(const item of manifest){
 const original=JSON.parse(readFileSync(new URL(item.file,source),"utf8").replace(/^\uFEFF/,""));
 item.nodes=original.nodes.map((n,index)=>{
   const type=n.type.split(".").at(-1);
   const destination=type==="toolWorkflow"?tools.find(t=>t[0]===toolMap[index])?.[1]:replacements[type]??maintained[type]??adaptations[type];
   if(!destination)throw Error("Revise o inventário antes de gerar os exports");
   return {index,type,status:maintained[type]?"mantido":replacements[type]?"substituído":"adaptado",destination};
 });
}
save("manifest.json",{status:"adapted-test-only",date:"2026-12-15",source:manifest,notes:"Sete subworkflows selecionados pelo principal. Autorização, estado, agenda e resultado permanecem na API."});
console.log("Dez workflows adaptados gerados, todos inativos e sem credenciais.");
