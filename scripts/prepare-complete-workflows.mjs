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
const resolved=jid.endsWith('@lid')?String(k.remoteJidAlt||k.senderPn||d.senderPn||''):jid;
const from=resolved.split('@')[0].replace(/\D/g,'');if(!/^\d{10,15}$/.test(from))continue;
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
http("Processar no painel","process","={{ JSON.stringify({ id: $('Enfileirar mensagem').item.json.id }) }}",{onError:"continueErrorOutput"}),
http("Reservar entrega","delivery/{{ $('Enfileirar mensagem').item.json.id }}/claim","={{ JSON.stringify({}) }}",{onError:"continueErrorOutput"}),
check("Avisar doutora?","={{ Boolean($json.alert) }}"),
evo("Enviar aviso à doutora","={{ JSON.stringify({ number: $json.alert.number, text: $json.alert.text }) }}"),
http("Confirmar aviso","alerts/{{ $('Reservar entrega').item.json.alert?.id }}/sent","={{ JSON.stringify({}) }}",{onError:"continueRegularOutput"}),
check("Responder paciente?","={{ $json.action === 'reply' && Boolean($json.text) }}"),
evo("Enviar ao paciente","={{ JSON.stringify({ number: $json.number, text: $json.text }) }}"),
http("Confirmar entrega","delivery/{{ $('Enfileirar mensagem').item.json.id }}/sent","={{ JSON.stringify({ messageId: $json.key.id }) }}",{onError:"continueErrorOutput"}),
http("Registrar falha","error","={{ JSON.stringify({ deliveryId: $('Enfileirar mensagem').item.json.id }) }}",{onError:"continueRegularOutput"}),
check("Aviso de falha disponível?","={{ Boolean($json.alert) }}"),
evo("Enviar aviso de falha","={{ JSON.stringify({ number: $json.alert.number, text: $json.alert.text }) }}"),
node("Recuperar fila","scheduleTrigger",{rule:{interval:[{field:"minutes",minutesInterval:1}]}}),
http("Buscar pendentes","recover","={{ JSON.stringify({}) }}"),
node("Expandir pendentes","code",{jsCode:"return ($json.ids || []).map(id => ({ json: { id } }));"}),
node("Identificar trabalho","code",{jsCode:"return $input.all();"}),
],[["Receber da Evolution","Validar entrada"],["Validar entrada","Enfileirar mensagem"],["Enfileirar mensagem","Aceita?"],["Aceita?","Agrupar mensagens"],["Agrupar mensagens","Processar no painel"],["Processar no painel","Reservar entrega"],["Reservar entrega","Avisar doutora?"],["Reservar entrega","Responder paciente?"],["Avisar doutora?","Enviar aviso à doutora"],["Enviar aviso à doutora","Confirmar aviso"],["Responder paciente?","Enviar ao paciente"],["Enviar ao paciente","Confirmar entrega"],["Enviar ao paciente","Registrar falha",1],["Confirmar entrega","Registrar falha",1]]);
// Expressões de URL separadas dos valores privados que só o importador fornece.
for(const n of main.nodes)if(n.type.endsWith(".httpRequest")&&n.parameters.url.includes("{{"))n.parameters.url="={{ 'http://backend:3001/api/v1/automation/whatsapp/' + "+(n.name==="Reservar entrega"?"'delivery/' + $('Enfileirar mensagem').item.json.id + '/claim'":n.name==="Confirmar entrega"?"'delivery/' + $('Enfileirar mensagem').item.json.id + '/sent'":"'alerts/' + $('Reservar entrega').item.json.alert.id + '/sent'")+" }}";
main.connections["Registrar falha"]={main:[[{node:"Aviso de falha disponível?",type:"main",index:0}]]};
main.connections["Aviso de falha disponível?"]={main:[[{node:"Enviar aviso de falha",type:"main",index:0}]]};
const errorAck=http("Confirmar aviso de falha","", "={{ JSON.stringify({}) }}",{onError:"continueRegularOutput"});
errorAck.parameters.url="={{ 'http://backend:3001/api/v1/automation/whatsapp/alerts/' + $('Aviso de falha disponível?').item.json.alert.id + '/sent' }}";
main.nodes.push(check("Aviso pertence a conversa?","={{ Boolean($('Aviso de falha disponível?').item.json.alert.id) }}"),errorAck);
main.connections["Enviar aviso de falha"]={main:[[{node:"Aviso pertence a conversa?",type:"main",index:0}]]};
main.connections["Aviso pertence a conversa?"]={main:[[{node:"Confirmar aviso de falha",type:"main",index:0}]]};
main.connections["Agrupar mensagens"]={main:[[{node:"Identificar trabalho",type:"main",index:0}]]};
main.connections["Identificar trabalho"]={main:[[{node:"Processar no painel",type:"main",index:0}]]};
main.connections["Recuperar fila"]={main:[[{node:"Buscar pendentes",type:"main",index:0}]]};
main.connections["Buscar pendentes"]={main:[[{node:"Expandir pendentes",type:"main",index:0}]]};
main.connections["Expandir pendentes"]={main:[[{node:"Identificar trabalho",type:"main",index:0}]]};
for(const n of main.nodes)if(n.type.endsWith(".httpRequest"))for(const key of ["jsonBody","url"])if(typeof n.parameters[key]==="string"&&n.name!=="Enfileirar mensagem")n.parameters[key]=n.parameters[key].replaceAll("$('Enfileirar mensagem')","$('Identificar trabalho')");
// Retentar somente a API. A reserva única continua obrigatória antes de qualquer envio.
const retryPanel={retryOnFail:true,maxTries:5,waitBetweenTries:5000};
main.nodes.push(
  http("Recuperar entrada","messages","={{ JSON.stringify({ ...$('Validar entrada').item.json, panelFailure: true }) }}",retryPanel),
  http("Recuperar processamento","process","={{ JSON.stringify({ id: $('Identificar trabalho').item.json.id, panelFailure: true }) }}",retryPanel)
);
for(const [source,retry,next] of [["Enfileirar mensagem","Recuperar entrada","Aceita?"],["Processar no painel","Recuperar processamento","Reservar entrega"]]){
  main.connections[source].main[1]=[{node:retry,type:"main",index:0}];
  main.connections[retry]={main:[[{node:next,type:"main",index:0}]]};
}
main.settings.errorWorkflow="draCompleteError1";
save("chatbot.json",main);
save("limpeza-memoria.json",workflow("draCompleteClean1","[PAINEL TESTE] Limpeza de memória do bot",[node("A cada hora","scheduleTrigger",{rule:{interval:[{field:"hours"}]}}),http("Apagar somente memória expirada","cleanup","={{ JSON.stringify({}) }}")],[["A cada hora","Apagar somente memória expirada"]]));
save("aviso-erro.json",workflow("draCompleteError1","[PAINEL TESTE] Aviso de erro",[node("Erro do workflow","errorTrigger"),http("Consultar aviso seguro","error","={{ JSON.stringify({}) }}"),check("Há destinatário?","={{ Boolean($json.alert) }}"),evo("Avisar falha à doutora","={{ JSON.stringify({ number: $json.alert.number, text: $json.alert.text }) }}")],[["Erro do workflow","Consultar aviso seguro"],["Consultar aviso seguro","Há destinatário?"],["Há destinatário?","Avisar falha à doutora"]]));
for(const [file,label,action]of [["agendar","Agendar consulta","book"],["remarcar","Remarcar consulta","reschedule"],["cancelar","Cancelar consulta","cancel"],["confirmar","Confirmar presença","confirm"],["consultar","Consultar consulta","list"],["horarios","Horários livres","availability"]]){
const w=workflow("draTool"+hash(file).slice(0,9),"[PAINEL TESTE] "+label,[node("Contexto da mensagem","executeWorkflowTrigger",{inputSource:"passthrough"}),http("Preparar pelo painel","tool",`={{ JSON.stringify({ id: $json.id, decision: { action: '${action}', date: $json.date || '', start: $json.start || '', eventId: $json.eventId || '', name: $json.name || '' } }) }}`)],[["Contexto da mensagem","Preparar pelo painel"]]);save(file+".json",w);
}
save("encaminhar.json",workflow("draToolHandoff01","[PAINEL TESTE] Encaminhar dúvida",[node("Contexto da mensagem","executeWorkflowTrigger",{inputSource:"passthrough"}),http("Encaminhar pelo painel","handoff","={{ JSON.stringify({ id: $json.id }) }}")],[["Contexto da mensagem","Encaminhar pelo painel"]]));
const source=new URL("../backups/workflow-intake/2026-12-15/",import.meta.url);
const manifest=[];for(const name of readdirSync(source)){if(!name.endsWith(".json"))continue;manifest.push({file:name,sha256:hash(readFileSync(new URL(name,source)))});}const sub=new URL("Subworkflows%20-%20Dra/",source);for(const name of readdirSync(sub))if(name.endsWith(".json"))manifest.push({file:"Subworkflows - Dra/"+name,sha256:hash(readFileSync(new URL(name,sub)))});
save("manifest.json",{status:"adapted-test-only",date:"2026-12-15",source:manifest,notes:"Originais privados preservados. Operações clínicas passam pela API; sem planilha ou prompt duplicado. Sete subfluxos expõem os contratos; o principal usa o mesmo serviço diretamente pela API."});
console.log("Dez workflows adaptados gerados, todos inativos e sem credenciais.");
