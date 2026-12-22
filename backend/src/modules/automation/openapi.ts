import { z } from "zod";
import { schedulingPolicySchema } from "./policy.js";
const obj=(properties:Record<string,object>,required=Object.keys(properties))=>({type:"object",properties,required,additionalProperties:false});
const text={type:"string"};
const job={type:"string",pattern:"^[a-f0-9]{64}$"};
const settings={revision:{type:"integer",minimum:0},enabled:{type:"boolean"},schedulingEnabled:{type:"boolean"},policy:z.toJSONSchema(schedulingPolicySchema,{unrepresentable:"any"})};
const operation=(summary:string,body?:object,service=true)=>({summary,tags:["Automação"],...(service?{security:[{n8nService:[]}]}:{}),...(body?{requestBody:{required:true,content:{"application/json":{schema:body}}}}:{}),responses:{200:{description:"Resultado seguro. ignore não autoriza envio nem alteração de agenda."},400:{description:"Corpo inválido"},401:{description:"Credencial ausente ou inválida"},403:{description:"Origem ou acesso não permitido"},409:{description:"Estado, vínculo, agenda ou regras mudaram"}}});
const command={protocolVersion:{const:1},runId:job,commandId:{type:"string",format:"uuid"},phase:{enum:["read","prepare","commit","handoff","direct"]},operation:{enum:["availability","list","book","confirm","reschedule","cancel","handoff","direct"]}};
export const automationPaths={
  "/automation-settings":{get:operation("Regras de atendimento da doutora, sem segredo de identidade",undefined,false),put:operation("Salvar regras com revisão; desligar descarta filas pendentes e memória",obj(settings),false)},
  "/whatsapp/connect":{post:operation("Iniciar a conexão ou obter o QR Code em curso; não encerra uma conexão aberta",obj({}),false)},
  "/whatsapp/disconnect":{post:operation("Encerrar a sessão do WhatsApp, preservando instância e webhook",obj({}),false)},
  "/automation/whatsapp/messages":{post:operation("Receber mensagem autenticada, respeitar modo e contatos ignorados, deduplicar e enfileirar",obj({from:{type:"string",pattern:"^\\d{10,15}$"},messageId:text,text,media:{enum:["audio","image","video","document","sticker"]},name:text,panelFailure:{type:"boolean"},fromMe:{type:"boolean"}},["from","messageId"]))},
  "/automation/whatsapp/plan":{post:operation("Planejar operação sem executá-la",obj({id:job,parentId:text,panelFailure:{type:"boolean"}},["id","parentId"]))},
  "/automation/whatsapp/recover":{post:operation("Listar IDs de filas recuperáveis; não repetir envios incertos",obj({}))},
  "/automation/whatsapp/commands/{commandId}/execute":{parameters:[{name:"commandId",in:"path",required:true,schema:command.commandId}],post:operation("Executar somente a fase persistida",obj({...command,childId:text}))},
  "/automation/whatsapp/finalize":{post:operation("Verificar resultado e preparar entrega",obj(command))},
  "/automation/whatsapp/cleanup":{post:operation("Apagar somente memória e recibos operacionais expirados",obj({}))},
  "/automation/whatsapp/error":{post:operation("Marcar entrega incerta e retornar aviso fixo sem detalhes internos",obj({deliveryId:job},[]))},
  "/automation/whatsapp/delivery/{id}/claim":{parameters:[{name:"id",in:"path",required:true,schema:job}],post:operation("Reservar uma única entrega, rechecando pausa e atendimento ligado",obj({}))},
  "/automation/whatsapp/delivery/{id}/sent":{parameters:[{name:"id",in:"path",required:true,schema:job}],post:operation("Confirmar ID enviado para reconhecer eco da assistente",obj({messageId:text}))},
};
