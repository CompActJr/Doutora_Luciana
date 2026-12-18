import { randomUUID } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";
import type { AuthServices } from "../auth/routes.js";
import { readWhatsappStatus } from "../whatsapp/status.js";

type Tx = Prisma.TransactionClient;
const where = { id: "clinic" };
const minute = 60_000;
const pending = ["queued", "limited", "planned", "executed", "ready"];

export function stopRequest(text: string) {
  const value = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (/^(?:sair|stop|parar|pare|cancelar inscricao)$/.test(value) ||
      /\b(?:remova|remover|retire|exclua|apague) (?:o )?meu (?:numero|contato)\b/.test(value)) return "all";
  const requests = value.matchAll(/\b(?:nao (?:quero|desejo|gostaria de)(?: mais)? (?:receber|que (?:me )?(?:mande|envie))|par[ea] de (?:me )?(?:mandar|enviar)|nao (?:me )?(?:mande|envie)|nao (?:quero|desejo)) (?:mais )?(?:(?:nenhum[ao]?|essas?|esses?|outras?|os|as|seus|suas) )?(mensage(?:m|ns)|msgs?|lembretes?|avisos?|notificac(?:ao|oes)|contato)\b/g);
  let reminders = false;
  for (const match of requests) {
    if (!/^(lembrete|aviso|notificac)/.test(match[1]) && !/^(?: de)? lembrete/.test(value.slice(match.index! + match[0].length))) return "all";
    reminders = true;
  }
  return reminders ? "reminders" : null;
}

export async function discard(tx:Tx, key?:string) {
  await tx.automationMessage.updateMany({where:{sessionKey:key,state:{in:pending}},data:{state:"ignored",payload:{},result:{}}});
  await tx.automationSession.deleteMany({where:{key}});
}

export async function recordStop(tx:Tx,key:string,scope:"all"|"reminders") {
  const blocked = scope === "all";
  await tx.whatsappPreference.upsert({where:{key},create:{key,blocked},
    update:{noReminders:true,...(blocked ? {blocked:true} : {})}});
  if(blocked) await discard(tx,key);
}

// Um pedido de interrupção não expira junto com a memória e não é revertido por uma saudação.
export async function optedOut(tx:Tx,key:string,reminder=false) {
  const pref=await tx.whatsappPreference.findUnique({where:{key}});
  return Boolean(pref?.blocked || (reminder && pref?.noReminders));
}

export async function suspended(tx:Tx) {
  return Boolean((await tx.whatsappSafety.findUnique({where}))?.until);
}

export async function lockSafety(tx:Tx) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(773946203)::text`;
}

async function trip(tx:Tx,reason:string) {
  const until=new Date(Date.now()+15*minute);
  const old=await tx.whatsappSafety.findUnique({where});
  if(old?.until) return;
  const data={until,reason,notice:randomUUID(),claimedAt:null,failures:0};
  await tx.whatsappSafety.upsert({where,create:{...where,...data},update:data});
  await discard(tx);
}

export async function observeVolume(tx:Tx) {
  const volume=await tx.automationMessage.count({where:{createdAt:{gt:new Date(Date.now()-minute)},sessionKey:{not:"system"},state:{notIn:["echo","echoed","repeat"]}}});
  if(volume>=120){await trip(tx,"volume");return true;}
  return false;
}

// Não contar reentregas de webhook como falha de envio. Apenas reservas repetidas.
export async function repeatClaim(tx:Tx,id:string) {
  const now=new Date();
  const key="claim:"+id;
  const count=await tx.automationMessage.count({where:{sessionKey:key,createdAt:{gt:new Date(Date.now()-minute)}}});
  if(count>=2){await trip(tx,"repetição");return;}
  await tx.automationMessage.create({data:{id:randomUUID(),sessionKey:key,state:"repeat",payload:{},availableAt:now,expiresAt:new Date(Date.now()+minute)}});
}

export async function deliveryOutcome(tx:Tx,ok:boolean) {
  const old=await tx.whatsappSafety.findUnique({where});
  const failures=ok?0:1+(old?.lastFailureAt && +old.lastFailureAt>Date.now()-5*minute ? old.failures : 0);
  const data={failures,lastFailureAt:ok?null:new Date()};
  await tx.whatsappSafety.upsert({where,create:{...where,...data},update:data});
  if(failures>=3)await trip(tx,"envios");
}

// Executado pela recuperação periódica do n8n. Não libera por tempo apenas.
export async function monitor({database,env,whatsappTransport}:Pick<AuthServices,"database"|"env"|"whatsappTransport">) {
  if(!env.EVOLUTION_API_URL || !env.EVOLUTION_API_KEY || !(await database.automationSettings.findUnique({where}))?.enabled)return;
  const {state}=await readWhatsappStatus(env,whatsappTransport);
  return database.$transaction(async tx=>{
    await lockSafety(tx);
    const old=await tx.whatsappSafety.findUnique({where});
    const connectionErrors=state==="connected"?0:(old?.connectionErrors??0)+1;
    const current=await tx.whatsappSafety.upsert({where,create:{...where,connectionErrors},update:{connectionErrors}});
    if(state!=="connected"){
      if(state==="disconnected"||connectionErrors>=3)await trip(tx,"conexão");
      return;
    }
    const resumed=current.until && current.until<=new Date();
    if(resumed)await tx.whatsappSafety.update({where,data:{until:null}});
    if(!current.notice || (current.claimedAt && +current.claimedAt>Date.now()-5*minute))return;
    const target=await tx.handoffAlert.findUnique({where});
    if(!target)return;
    await tx.whatsappSafety.update({where,data:{claimedAt:new Date()}});
    const message=resumed||!current.until?"As respostas automáticas foram retomadas. Confira as mensagens recebidas durante a pausa.":"As respostas automáticas estão pausadas por segurança. Assuma o atendimento no WhatsApp da clínica. A retomada depende de conexão estável e pode ocorrer após "+current.until.toLocaleTimeString("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"})+" (Brasília).";
    return {id:current.notice,number:target.phone,text:"Dra. Luciana, houve um problema de "+current.reason+". "+message};
  });
}
