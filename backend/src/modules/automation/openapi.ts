import { z } from "zod";
import { schedulingPolicySchema } from "./policy.js";
const obj=(properties:Record<string,object>,required=Object.keys(properties))=>({type:"object",properties,required,additionalProperties:false});
const text={type:"string"};
const job={type:"string",pattern:"^[a-f0-9]{64}$"};
const settings={revision:{type:"integer",minimum:0},enabled:{type:"boolean"},schedulingEnabled:{type:"boolean"},policy:z.toJSONSchema(schedulingPolicySchema,{unrepresentable:"any"})};
const operation=(summary:string,body?:object,service=true)=>({summary,tags:["Automação"],...(service?{security:[{n8nService:[]}]}:{}),...(body?{requestBody:{required:true,content:{"application/json":{schema:body}}}}:{}),responses:{200:{description:"Resultado seguro. ignore não autoriza envio nem alteração de agenda."},400:{description:"Corpo inválido"},401:{description:"Credencial ausente ou inválida"},403:{description:"Origem ou acesso não permitido"},409:{description:"Estado, vínculo, agenda ou regras mudaram"}}});
export const automationPaths={
  "/automation-settings":{get:operation("Regras de atendimento da doutora, sem segredo de identidade",undefined,false),put:operation("Salvar regras com revisão; desligar descarta filas pendentes e memória",obj(settings),false)},
  "/automation/whatsapp/messages":{post:operation("Receber mensagem autenticada, respeitar modo e contatos ignorados, deduplicar e enfileirar",obj({from:{type:"string",pattern:"^\\d{10,15}$"},messageId:text,text,media:{enum:["audio","image","video","document","sticker"]},name:text,panelFailure:{type:"boolean"},fromMe:{type:"boolean"}},["from","messageId"]))},
  "/automation/whatsapp/process":{post:operation("Agrupar e processar conversa; gravações exigem confirmação explícita de proposta pendente",obj({id:job,panelFailure:{type:"boolean"}},["id"]))},
  "/automation/whatsapp/recover":{post:operation("Listar IDs de filas recuperáveis; não repetir envios incertos",obj({}))},
  "/automation/whatsapp/tool":{post:operation("Consultar ou preparar proposta no contexto de mensagem; não executa escrita por decisão da IA",obj({id:job,decision:obj({action:{enum:["none","availability","list","book","reschedule","cancel","confirm"]},date:text,start:text,eventId:text,name:text})}))},
  "/automation/whatsapp/handoff":{post:operation("Passar conversa para a doutora pelo contexto da mensagem",obj({id:job}))},
  "/automation/whatsapp/cleanup":{post:operation("Apagar somente memória e recibos operacionais expirados",obj({}))},
  "/automation/whatsapp/error":{post:operation("Marcar entrega incerta e retornar aviso fixo sem detalhes internos",obj({deliveryId:job},[]))},
  "/automation/whatsapp/delivery/{id}/claim":{parameters:[{name:"id",in:"path",required:true,schema:job}],post:operation("Reservar uma única entrega, rechecando pausa e atendimento ligado",obj({}))},
  "/automation/whatsapp/delivery/{id}/sent":{parameters:[{name:"id",in:"path",required:true,schema:job}],post:operation("Confirmar ID enviado para reconhecer eco da assistente",obj({messageId:text}))},
};
