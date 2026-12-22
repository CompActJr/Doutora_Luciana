import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AutomationCommandRef, AutomationOutcome, AutomationPlan } from "@dra/contracts";
import { Prisma, type AutomationCommand } from "../../generated/prisma/client.js";
import type { AuthServices } from "../auth/routes.js";
import { AccessError } from "../users/service.js";
import { MEMORY_MESSAGES } from "../ai/privacy.js";
import { alertDoctor, alreadyForwarded, openHandoff, urgentNotice, isPaused, pauseMatches } from "../handoffs/service.js";
import { conversationWindowMs, whatsappOwner, NoticeExpired, createScheduling, type PendingBooking } from "./scheduling.js";

export const failureText="Não consegui concluir seu pedido agora. Vou deixar a conversa para a Dra. Luciana conferir.";
export type Result = {action:"reply"|"ignore";text?:string;versionId?:string|null;handoff?:boolean;alert?:{id:string;number:string;text:string};deliveryId?:string;number?:string};
export const executionId=z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
export const commandSchema=z.strictObject({
  protocolVersion:z.literal(1),runId:z.string().regex(/^[a-f0-9]{64}$/),commandId:z.uuid(),
  operation:z.enum(["availability","list","book","confirm","reschedule","cancel","handoff","direct"]),
  phase:z.enum(["prepare","read","commit","handoff","direct"])
});
type Tx=Prisma.TransactionClient;
type Database=AuthServices["database"];
type Settings={enabled:boolean;policy:Prisma.JsonValue};
const json=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export async function selection(db:Pick<Tx,"calendarConnection">) {
  return db.calendarConnection.findUnique({where:{id:"clinic"},select:{calendarId:true,generation:true,revision:true,needsReconnect:true}});
}
type Context={
  from:string;name?:string;text:string;batch:string[];revision:number;
  calendar:Awaited<ReturnType<typeof selection>>;
  history:{role:"user"|"assistant";content:string}[];
  confirmed:boolean;pending:PendingBooking|null;reason?:string;result:Result;
  /** O aceite veio junto com outra pergunta ou pedido. */
  more?:boolean;
  /** Resultado já gravado na agenda, que nenhum encaminhamento posterior pode esconder. */
  recorded?:string;
};
/** Continua a conversa depois da gravação. Definido pelo atendimento, que conhece a assistente. */
export type Resume=(input:{ctx:{from:string;text:string;history:Context["history"]};runId:string;sessionKey:string;done:{pending:PendingBooking;text:string;more?:boolean}})=>Promise<{text:string;pending:PendingBooking|null;reason?:string}>;
export const ignore=(runId:string)=>({operation:"ignore" as const,runId});
export const ref=(c:AutomationCommand):AutomationCommandRef=>commandSchema.parse({
  protocolVersion:1,runId:c.runId,commandId:c.commandId,operation:c.operation,phase:c.phase
});
const invalid=()=>new AccessError(409,"Comando expirado ou incompatível.");
function validate(c:AutomationCommand|null,key:AutomationCommandRef){
  if(!c||c.commandId!==key.commandId||c.phase!==key.phase||c.operation!==key.operation||c.expiresAt<=new Date())throw invalid();
  return c.context as unknown as Context;
}

export async function savePlan(tx:Tx,runId:string,parentId:string,ctx:Context,expiresAt:Date):Promise<AutomationPlan>{
  const commit=ctx.confirmed&&ctx.pending&&!ctx.reason;
  // Consultas e propostas já aconteceram na conversa. O n8n executa o que tem efeito externo.
  const operation=ctx.reason?"handoff":commit?ctx.pending!.action:"direct";
  const phase=operation==="handoff"||operation==="direct"?operation:"commit";
  const direct=phase==="direct";
  const changed=await tx.automationMessage.updateMany({where:{id:{in:ctx.batch},state:{in:["queued","limited"]}},data:{state:"grouped",payload:{}}});
  if(changed.count!==ctx.batch.length)throw invalid();
  await tx.automationMessage.update({where:{id:runId},data:{state:direct?"executed":"planned"}});
  const c=await tx.automationCommand.create({data:{runId,parentId,operation,phase,commandId:randomUUID(),context:json(ctx),expiresAt,outcome:direct?"success":null}});
  return ref(c);
}

export function coordinator(database:Database,scheduling:ReturnType<typeof createScheduling>,origin:string,
  allowed:(s:Settings|null,from:string)=>boolean,pendingEcho:(key:string)=>Promise<boolean>,resume:Resume){
  async function active(ctx:Context,sessionKey:string){
    const settings=await database.automationSettings.findUnique({where:{id:"clinic"}});
    return settings?.revision===ctx.revision && whatsappOwner(settings.identitySecret,ctx.from)===sessionKey && allowed(settings,ctx.from) && !await pendingEcho(sessionKey);
  }
  async function matches(ctx:Context){
    const c=await selection(database);
    return !!c?.calendarId&&!c.needsReconnect&&c.calendarId===ctx.calendar?.calendarId&&
      c.generation===ctx.calendar.generation&&c.revision===ctx.calendar.revision;
  }
  async function execute(key:AutomationCommandRef,childId:string){
    if(key.operation==="direct")throw invalid();
    const c=await database.automationCommand.findUnique({where:{runId:key.runId},include:{run:true}});
    const ctx=validate(c,key);
    if(!c)throw invalid();
    if(c.outcome)return {...key,outcome:c.outcome};
    if(c.run.state!=="planned")throw invalid();
    const lease=await database.automationCommand.updateMany({
      where:{commandId:key.commandId,revision:c.revision,outcome:null,OR:[{leaseUntil:null},{leaseUntil:{lte:new Date()}}]},
      data:{childId,leaseUntil:new Date(Date.now()+180000),revision:{increment:1}}
    });
    if(!lease.count)throw invalid();
    const sessionKey=c.run.sessionKey;
    return database.$transaction(async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${sessionKey},873))::text`;
      const fresh=await tx.automationCommand.findUnique({where:{runId:key.runId},include:{run:true}});
      validate(fresh,key);
      if(fresh?.revision!==c.revision+1||fresh.run.state!=="planned")throw invalid();
      let outcome:AutomationOutcome="success";
      const check=async()=>{
        if(!await active(ctx,sessionKey)||await isPaused(database,ctx.from))throw invalid();
      };
      const stale=()=>{
        outcome="stale";ctx.pending=null;
        ctx.result={action:"reply",text:"A agenda mudou. Vamos consultar os horários novamente."};
      };
      if(!await active(ctx,sessionKey)||await isPaused(database,ctx.from)){
        outcome="stale";ctx.result={action:"ignore"};ctx.pending=null;
      }else if(key.operation==="handoff"&&ctx.reason===urgentNotice){
        // A resposta da assistente segue como está, sem pausa e sem citar o aviso.
        const alert=await alertDoctor(tx,ctx),kept=ctx.result.alert;
        ctx.result={...ctx.result,action:"reply",...(alert?{alert:kept?{...alert,text:alert.text+"\n\n"+kept.text}:alert}:{})};
        ctx.pending=null;
      }else if(key.operation==="handoff"){
        const opened=await openHandoff(tx,{from:ctx.from,name:ctx.name,reason:ctx.reason!,text:ctx.text},origin);
        const kept=ctx.result.alert;
        ctx.result=opened?.repeated ? {...ctx.result,action:"reply",text:ctx.recorded??alreadyForwarded} : opened?{...ctx.result,action:"reply",handoff:true,...opened}:{action:"ignore"};
        // Um único aviso para a doutora quando há reserva no Cassino e encaminhamento na mesma resposta.
        if(kept && opened?.alert) ctx.result.alert={...opened.alert,text:opened.alert.text+"\n\n"+kept.text};
        ctx.pending=null;
      }else if(key.phase!=="commit"){
        // Comando planejado por uma versão anterior da API, sem nada gravado.
        outcome="stale";ctx.pending=null;ctx.result={action:"reply",text:"Não consegui concluir a consulta à agenda. Pode repetir seu pedido, por favor?"};
      }else if(!await matches(ctx))stale();
      else try{
        const booking = ctx.pending;
        const notify = booking?.site==="cassino" && (booking.action==="book" || booking.action==="reschedule");
        const recipient = notify ? await tx.handoffAlert.findUnique({where:{id:"clinic"}}) : null;
        if (notify && !recipient) throw new AccessError(409,"Não consegui concluir a reserva no Cassino. Por favor, fale diretamente com a Dra. Luciana.");
        const text=ctx.recorded=ctx.result.text=await scheduling.commit(booking,sessionKey,check);
        if (notify && recipient) {
          const calendar = await tx.calendarConnection.findUniqueOrThrow({where:{id:"clinic"}});
          const when = new Intl.DateTimeFormat("pt-BR",{timeZone:calendar.timeZone,dateStyle:"short",timeStyle:"short"}).format(new Date(booking.start));
          ctx.result.alert={id:key.commandId,number:recipient.phone,text:"Cassino • Consulta " + (booking.action==="book"?"agendada":"remarcada") + " para " + when + " (" + booking.durationMinutes + " min). Confira na agenda."};
        }
        ctx.pending=null;
        if(!await matches(ctx))stale();
        else if(booking){
          const next=await resume({ctx,runId:key.runId,sessionKey,done:{pending:booking,text,more:ctx.more}});
          ctx.result.text=next.text;ctx.pending=next.pending;
          if(next.reason){outcome="handoff";ctx.reason=next.reason;}
        }
      }catch(e){
        ctx.pending=null;
        if (e instanceof NoticeExpired) {
          outcome="handoff";
          ctx.reason="Prazo para cancelar ou remarcar encerrado";
          ctx.result.text=e.message;
        } else if(e instanceof AccessError && [400,409].includes(e.statusCode)&&!/(ajuda|doutora precisa|prazo|antecedência|precisa ser conectada)/i.test(e.message)){
          outcome="conflict";ctx.result.text=e.message;
        }else{
          outcome="handoff";ctx.reason="A doutora precisa conferir a operação da agenda";
          ctx.result.text=e instanceof AccessError && e.statusCode===409 && e.message.includes("vinculada") ? "Não encontrei uma consulta vinculada a esta conversa. Vou pedir à doutora que confira." : failureText;
        }
      }
      const saved=await tx.automationMessage.updateMany({where:{id:key.runId,state:"planned"},data:{state:"executed"}});
      if(!saved.count)throw invalid();
      await tx.automationCommand.update({where:{commandId:key.commandId},data:{context:json(ctx),leaseUntil:null,outcome,revision:{increment:1}}});
      return {...key,outcome};
    },{timeout:170000});
  }
  async function finalize(key:AutomationCommandRef):Promise<AutomationPlan>{
    return database.$transaction(async tx=>{
      const job=await tx.automationMessage.findUnique({where:{id:key.runId}});
      if(!job)throw invalid();
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${job.sessionKey},873))::text`;
      const c=await tx.automationCommand.findUnique({where:{runId:key.runId},include:{run:true}});
      const ctx=validate(c,key);
      if(!c?.outcome)throw invalid();
      const deliver={runId:key.runId,operation:"deliver" as const};
      if(c.run.state==="ready")return deliver;
      if(c.run.state!=="executed")return ignore(key.runId);
      if(await pendingEcho(job.sessionKey))return ignore(key.runId);
      const paused=await isPaused(database,ctx.from);
      const ok=await active(ctx,job.sessionKey)&&
        (ctx.result.action==="ignore"||await pauseMatches(database,ctx.from,Boolean(ctx.result.handoff)));
      if(ok&&c.outcome==="handoff"){
        await tx.automationMessage.update({where:{id:key.runId},data:{state:"planned"}});
        return ref(await tx.automationCommand.update({where:{runId:key.runId},data:{
          operation:"handoff",phase:"handoff",commandId:randomUUID(),outcome:null,childId:null,revision:{increment:1}
        }}));
      }
      const stale=ok&&!["direct","handoff"].includes(key.operation)&&!await matches(ctx);
      if(stale){
        ctx.pending=null;ctx.result={action:"reply",text:"A agenda mudou. Vamos consultar os horários novamente."};
      }
      const result=ok?ctx.result:{action:"ignore" as const};
      const ready=result.action==="reply"||!!result.alert;
      const updated=await tx.automationMessage.updateMany({where:{id:key.runId,state:"executed"},data:{
        state:ready?"ready":"ignored",result:json({...result,number:ctx.from,deliveryId:key.runId})
      }});
      if(!updated.count)return ignore(key.runId);
      if(ok){
        const history=result.text?[...ctx.history,{role:"user",content:ctx.text},{role:"assistant",content:result.text}].slice(-MEMORY_MESSAGES):ctx.history;
        const data={history:json(history),pending:!paused&&ctx.pending?json(ctx.pending):Prisma.DbNull,expiresAt:new Date(Date.now()+conversationWindowMs)};
        await tx.automationSession.upsert({where:{key:job.sessionKey},create:{key:job.sessionKey,...data},update:data});
      }
      await tx.automationCommand.update({where:{runId:key.runId},data:{outcome:stale?"stale":c.outcome,context:json({batch:ctx.batch,versionId:ctx.result.versionId,calendar:ctx.calendar,revision:ctx.revision}),revision:{increment:1}}});
      return ready?deliver:ignore(key.runId);
    });
  }
  async function deliveryAllowed(c:AutomationCommand|null){
    if(!c)return true; // entregas anteriores à migração
    const ctx=c.context as unknown as Context;
    if((await database.automationSettings.findUnique({where:{id:"clinic"}}))?.revision!==ctx.revision)return false;
    return ["direct","handoff"].includes(c.operation)||c.outcome==="stale"||await matches(ctx);
  }
  return {execute,finalize,deliveryAllowed};
}
