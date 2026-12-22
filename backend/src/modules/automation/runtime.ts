import { deliveryOutcome, lockSafety, monitor, observeVolume, optedOut, recordStop, repeatClaim, stopRequest, suspended } from "./safety.js";
import type { AutomationPlan } from "@dra/contracts";
import { commandSchema, coordinator, executionId, failureText, ignore, ref, savePlan, selection, type Result } from "./commands.js";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { Prisma } from "../../generated/prisma/client.js";
import type { AuthServices } from "../auth/routes.js";
import { createAiProvider } from "../ai/provider.js";
import { bookingUrl, withoutBookingLinks } from "../ai/booking-links.js";
import { proposalReply, clarifyText, declineText, expiredText } from "./proposal-reply.js";
import { classifyCalendar } from "./classifier.js";
import { guardMessage, asksHandoffStatus, handoffReason, handoffText, respond } from "../ai/engine.js";
import { snapshotFromJson } from "../content/versions.js";
import { profileName, alreadyForwarded, openHandoff, pauseForDoctor, pauseMatches, phoneKey, touchPaused } from "../handoffs/service.js";
import { createGoogleCalendarProvider } from "../calendar/google.js";
import { emptyPolicy, schedulingPolicySchema, testNumbers } from "./policy.js";
import { consultationQuestion, alternateBooking, repeatedConfirmation, calendarGreeting, informationOnly, pendingSchema, type CalendarDecision, createScheduling, digest, patientKey, whatsappOwner } from "./scheduling.js";
import { isAllowedNumber, mediaReplies } from "./routes.js";
import { parseContent } from "../content/validation.js";
import { AccessError } from "../users/service.js";

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const TTL = 24*3600000;
const incomingSchema = z.strictObject({from:z.string().regex(/^\d{10,15}$/),messageId:z.string().min(1).max(200),name:z.string().max(200).transform(v=>v.replace(/[\p{C}\s]+/gu," ").trim().slice(0,60).trim()).optional(),text:z.string().max(4000).default(""),media:z.enum(["audio","image","video","document","sticker"]).optional(),panelFailure:z.boolean().optional(),fromMe:z.boolean().default(false)}).refine(v=>v.fromMe||v.media||v.text.trim());
type Incoming = z.infer<typeof incomingSchema>;
export function createAutomationRuntime({database,env,aiProvider,calendarProvider}:Pick<AuthServices,"database"|"env"|"aiProvider"|"calendarProvider">) {
  const provider=aiProvider??createAiProvider(env);
  const google=calendarProvider??(env.GOOGLE_CALENDAR_CLIENT_ID&&env.GOOGLE_CALENDAR_CLIENT_SECRET?createGoogleCalendarProvider(env.GOOGLE_CALENDAR_CLIENT_ID,env.GOOGLE_CALENDAR_CLIENT_SECRET):undefined);
  const scheduling=createScheduling(database,env,google);
  async function config() {
    return database.automationSettings.findUnique({where:{id:"clinic"}});
  }
  function allowed(s: {enabled:boolean;policy:Prisma.JsonValue}|null, from:string) {
    if(!s?.enabled)return false;
    const rules=schedulingPolicySchema.safeParse(s.policy);
    return rules.success && !rules.data.ignoredNumbers?.some(n=>phoneKey(n)===phoneKey(from))
      && (rules.data.audience==="all" || isAllowedNumber(testNumbers(rules.data,env.WHATSAPP_TEST_ALLOWED_NUMBERS).join(","),from));
  }
  async function pendingEcho(sessionKey:string) {
    return Boolean(await database.automationMessage.findFirst({where:{sessionKey,state:"echo",expiresAt:{gt:new Date()}},select:{id:true}}));
  }
  async function unavailable(key:string){
    return await suspended(database)||await optedOut(database,key)||await pendingEcho(key);
  }
  async function enqueue(raw:unknown):Promise<{accepted:boolean;id?:string;waitSeconds?:number}> {
    const input=incomingSchema.parse(raw);
    const s=await config(); if(!s||!allowed({...s,enabled:true},input.from))return {accepted:false};
    const alert=await database.handoffAlert.findUnique({where:{id:"clinic"},select:{phone:true}});
    if(alert&&phoneKey(alert.phone)===phoneKey(input.from))return {accepted:false};
    const preference=patientKey(s.identitySecret,phoneKey(input.from));
    const key=whatsappOwner(s.identitySecret,input.from),id=digest(`${key}:${input.messageId}`);
    return database.$transaction(async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 874))::text`;
    if(await tx.automationMessage.findUnique({where:{id},select:{id:true}}))return {accepted:false};
    await lockSafety(tx);
    const stop=!input.fromMe && stopRequest(input.text);
    if(stop){await recordStop(tx,preference,stop);await recordStop(tx,key,stop);}
    if(stop||!s.enabled||await optedOut(tx,preference)||await optedOut(tx,key)||(!input.fromMe&&await suspended(tx))){
      if(stop)await tx.automationMessage.create({data:{id,sessionKey:key,state:"ignored",payload:{},availableAt:new Date(),expiresAt:new Date(Date.now()+TTL)}});
      return {accepted:false};
    }
    input.name=profileName(input.name)??undefined;
    const count=await tx.automationMessage.count({where:{sessionKey:key,state:{notIn:["echo","echoed"]},createdAt:{gt:new Date(Date.now()-60000)}}});
    // Limites persistentes: mensagens não geram chamadas de IA ilimitadas.
    const daily=await tx.automationMessage.count({where:{sessionKey:key,state:{notIn:["echo","echoed"]},createdAt:{gt:new Date(Date.now()-TTL)}}});
    if(!input.fromMe && (count>=12 || daily>=150 || await observeVolume(tx)))return {accepted:false};
    const created=await tx.automationMessage.createMany({skipDuplicates:true,data:[{id,sessionKey:key,payload:json({...input,...(input.fromMe?{text:"",name:undefined}:{})}),state:input.fromMe?"echo":"queued",availableAt:new Date(Date.now()+(input.fromMe?10000:3000)),expiresAt:new Date(Date.now()+TTL)}]});
    return {accepted:created.count===1,id,waitSeconds:input.fromMe?12:4};
    });
  }
  async function plan(id:string,parentId:string,panelFailure=false,log?:FastifyRequest["log"]):Promise<AutomationPlan> {
    const job=await database.automationMessage.findUnique({where:{id},include:{command:true}});
    if(!job||job.expiresAt<=new Date())return ignore(id);
    if(job.state==="ready")return {operation:"deliver",runId:id};
    if(["planned","executed"].includes(job.state)&&job.command){
      if(job.command.leaseUntil&&job.command.leaseUntil>new Date())return ignore(id);
      return ref(job.command);
    }
    if(!["queued","echo","limited"].includes(job.state))return ignore(id);
    if(job.availableAt>new Date())return ignore(id);
    // Uma execução por conversa, com trava persistida; a sessão permanece íntegra em reinícios.
    return database.$transaction(async tx=>{
      const acquired=await tx.$queryRaw<{acquired:boolean}[]>`SELECT pg_try_advisory_xact_lock(hashtextextended(${job.sessionKey}, 873)) AS acquired`;
      if(!acquired[0]?.acquired)return ignore(id);
      // Não esgotar o pool mantendo transações à espera da IA de outras conversas.
      let capacity=false;
      for(const slot of [94385001,94385002]){const rows=await tx.$queryRaw<{acquired:boolean}[]>`SELECT pg_try_advisory_xact_lock(${slot}::bigint) AS acquired`;if(rows[0]?.acquired){capacity=true;break;}}
      if(!capacity)return ignore(id); // A recuperação retoma a fila depois.
      const current=await tx.automationMessage.findUnique({where:{id}});
      if(!current||!["queued","echo","limited"].includes(current.state))return ignore(id);
      const s=await config();if(!s?.enabled)return ignore(id);
      const contact=(current.payload as unknown as Incoming).from;
      if(!allowed(s,contact)||whatsappOwner(s.identitySecret,contact)!==job.sessionKey){
        await tx.automationMessage.update({where:{id},data:{state:"ignored",payload:{}}});
        return ignore(id);
      }
      if(current.state==="echo") {
        const ownInput=incomingSchema.parse(current.payload);
        const own=await tx.automationMessage.findFirst({where:{sessionKey:job.sessionKey,state:"sent",result:{path:["sentMessageId"],equals:ownInput.messageId}},select:{id:true}});
        if(!own){
          await pauseForDoctor(tx,ownInput.from,current.createdAt);
          const history=[{role:"assistant",content:""}];
          const expiresAt=new Date(Date.now()+TTL);
          await tx.automationSession.upsert({where:{key:job.sessionKey},create:{key:job.sessionKey,history,expiresAt},
            update:{history,expiresAt,pending:Prisma.DbNull}});
          await tx.automationMessage.updateMany({where:{sessionKey:job.sessionKey,state:{in:["queued","limited","planned","executed","ready"]}},data:{state:"ignored",payload:{},result:{}}});
        }
        await tx.automationMessage.update({where:{id},data:{state:"echoed",payload:{}}});
        return ignore(id);
      }
      if(await unavailable(job.sessionKey))return ignore(id);
      await tx.automationMessage.updateMany({where:{sessionKey:job.sessionKey,state:{in:["planned","executed"]},expiresAt:{lte:new Date()}},data:{state:"ignored"}});
      if(await tx.automationMessage.findFirst({where:{sessionKey:job.sessionKey,state:{in:["planned","executed"]},expiresAt:{gt:new Date()}}}))return ignore(id);
      const limited=current.state==="limited";
      const batch=limited?[current]:await tx.automationMessage.findMany({where:{sessionKey:job.sessionKey,state:"queued",expiresAt:{gt:new Date()}},orderBy:[{createdAt:"asc"},{id:"asc"}]});
      // A última mensagem precisa completar a janela de agrupamento.
      if(batch.some(v=>v.availableAt>new Date()))return ignore(id);
      const messages=batch.map(v=>limited?v.payload as unknown as Incoming:incomingSchema.parse(v.payload));
      const input=messages.at(-1)!;
      const text=messages.map(v=>v.text).filter(Boolean).join("\n").slice(0,4000);
      const session=await tx.automationSession.findUnique({where:{key:job.sessionKey}});
      const valid=session&&session.expiresAt>new Date();
      const history=z.array(z.object({role:z.enum(["user","assistant"]),content:z.string()})).parse(valid?session.history:[]);
      let pending=valid&&session.pending?pendingSchema.parse(session.pending):null;
      let confirmed=false;
      let greeting="";
      let decision:CalendarDecision|undefined,reason:string|undefined;
      let result:Result={action:"reply"};
      let calendar=await selection(tx);
      const paused=await touchPaused(tx,input.from,env.APP_ORIGIN,batch.at(-1)!.createdAt);
      const guard=guardMessage(text);
      const repeated=!pending && repeatedConfirmation(text,history.at(-1)?.content);
      const duplicate=history.at(-2)?.content===text && history.at(-1)?.content===alreadyForwarded;
      if(paused)result={action:"ignore",...paused};
      else if(limited || duplicate)result={action:"ignore"};
      else if(guard){pending=null;result.text=guard;}
      else if(repeated)result.text=repeated;
      else if(panelFailure||messages.some(m=>m.panelFailure)){
        reason="Falha no atendimento automático";
        result.text=failureText;
      }else if(input.media)result={action:"reply",text:mediaReplies[input.media],versionId:null};
      else {
        const release=await database.contentRelease.findUnique({where:{id:"clinic"},include:{version:true}});
        let stage="config";
        try {
          if(!provider||!release)throw new Error("not ready");
          const snapshot=withoutBookingLinks(snapshotFromJson(release.version.snapshot));
          if(!snapshot.assistant)throw new Error("assistant missing");
          result.versionId=release.version.id;
          reason=handoffReason(text,snapshot.assistant.handoffTriggers)??undefined;
          const question=consultationQuestion(text);
          if(reason)result.text=handoffText(snapshot.assistant,history,text);
          else if(question){
            pending=null;
            greeting=calendarGreeting(snapshot.assistant.introduction,history);
            result.text=question;
          }
          else if(asksHandoffStatus(text) && await tx.whatsappHandoff.findUnique({where:{phoneKey:phoneKey(input.from),phone:input.from,resumeAt:{gt:new Date()},alertRequestedAt:{not:null}}})) {
            pending=null;result.text=alreadyForwarded;
          }
          else {
            const intent=pending ? await proposalReply(provider,pending,text) : "other";
            if(intent==="accept") confirmed=true;
            else if(intent==="decline" || intent==="expired"){
              pending=null;
              result.text=intent==="expired"?expiredText:declineText;
            } else if(intent==="unclear" && pending) result.text=clarifyText(pending.action);
            else {
              const previous=pending;
              pending=null;
              if(s.schedulingEnabled && !informationOnly(text)){
                const current=await scheduling.context(job.sessionKey,text).catch(()=>null);
                const context=current ? {today:current.today,timeZone:current.timeZone,appointments:current.appointments,policy:s.policy} : {today:"",timeZone:"",appointments:[]};
                if(current)calendar=current.calendar;
                stage="classification";
                const selected=alternateBooking(text,previous,context.timeZone) ?? await classifyCalendar(provider,snapshot,[...history,{role:"user",content:text}],context);
                if(selected.action!=="none"){
                  stage="calendar";
                  if(!current)throw new Error("Calendar unavailable");
                  selected.visibleVersions=current.visibleVersions;
                  selected.verifiedIds=current.verifiedIds;
                  if(selected.eventId && !context.appointments.some(item=>item.id===selected.eventId)) selected.verifiedIds=[];
                  decision=selected;
                  greeting=calendarGreeting(snapshot.assistant.introduction,history);
                }
              }
              if(!decision){
                stage="reply";
                const answer=await respond(snapshot,[...history,{role:"user",content:text}],"openai",provider,s.policy);
                reason=answer.handoff?.reason;
                if (bookingUrl.test(answer.content) && !reason) {
                  greeting=calendarGreeting(snapshot.assistant.introduction,history);
                  result.text="Para qual data você gostaria de consultar horários?";
                } else result.text=answer.content;
              }
            }
          }
        }catch(error){
          log?.warn({stage,status:error instanceof AccessError ? error.statusCode : undefined,
            category:error instanceof z.ZodError || error instanceof SyntaxError ? "format" : "service"},"Falha na resposta automática");
          pending=null;reason="Falha no atendimento automático";result.text=failureText;
        }
      }
      const latest=await config();
      if(!latest||latest.revision!==s.revision||!allowed(latest,input.from)||await unavailable(job.sessionKey))return ignore(id);
      return savePlan(tx,id,parentId,{from:input.from,name:input.name,text:guard?"[mensagem omitida]":text,batch:batch.map(m=>m.id),
        revision:s.revision,calendar,history,pending,confirmed,decision,greeting,reason,result},job.expiresAt);
    },{maxWait:10000,timeout:180000});
  }
  async function cleanup(){await database.whatsappHandoff.deleteMany({where:{resumeAt:{lte:new Date()}}});const [messages,sessions]=await database.$transaction([database.automationMessage.deleteMany({where:{expiresAt:{lt:new Date()}}}),database.automationSession.deleteMany({where:{expiresAt:{lt:new Date()}}})]);return {messages:messages.count,sessions:sessions.count};}
  return {enqueue,plan,cleanup,config,allowed,pendingEcho,...coordinator(database,scheduling,env.APP_ORIGIN,allowed,unavailable)};
}

export async function registerRuntimeRoutes(app:FastifyInstance,services:AuthServices) {
  const {database}=services;const runtime=createAutomationRuntime(services);
  app.post("/whatsapp/messages",async(request,reply)=>{try{return await runtime.enqueue(request.body);}catch(e){if(e instanceof z.ZodError)return reply.code(400).send({message:"Mensagem inválida"});throw e;}});
  app.post("/whatsapp/plan",async request=>{
    const input=parseContent(z.strictObject({id:z.string().regex(/^[a-f0-9]{64}$/),parentId:executionId,panelFailure:z.boolean().optional()}),request.body);
    return runtime.plan(input.id,input.parentId,input.panelFailure,request.log);
  });
  app.post("/whatsapp/commands/:commandId/execute",async request=>{
    const {commandId}=parseContent(z.object({commandId:z.uuid()}),request.params);
    const {childId,...command}=parseContent(commandSchema.extend({childId:executionId}),request.body);
    if(commandId!==command.commandId)throw new AccessError(409,"Referência inválida.");
    return runtime.execute(command,childId);
  });
  app.post("/whatsapp/finalize",async request=>runtime.finalize(parseContent(commandSchema,request.body)));
  app.post("/whatsapp/delivery/:id/claim",async request=>{
    const {id}=z.object({id:z.string().regex(/^[a-f0-9]{64}$/)}).parse(request.params);
    // Um único envio: falha ambígua não é reenviada automaticamente.
    const job=await database.automationMessage.findUnique({where:{id},include:{command:true}});
    if(!job||job.expiresAt<=new Date())return {action:"ignore"};
    if(job.state!=="ready"){
      if(["sending","sent","uncertain"].includes(job.state))await database.$transaction(async tx=>{
        await lockSafety(tx);
        if(!await suspended(tx))await repeatClaim(tx,id);
      });
      return {action:"ignore"};
    }
    const result=job.result as unknown as Result;
    const s=await runtime.config();
    if(await runtime.pendingEcho(job.sessionKey))return {action:"ignore"};
    if(!s||!result.number||whatsappOwner(s.identitySecret,result.number)!==job.sessionKey||!runtime.allowed(s,result.number)||!await runtime.deliveryAllowed(job.command)||(result.action==="reply"&&!await pauseMatches(database,result.number,!!result.handoff))){
      await database.automationMessage.updateMany({where:{id,state:"ready"},data:{state:"ignored",result:{}}});
      return {action:"ignore"};
    }
    const claimed=await database.$transaction(async tx=>{
      await lockSafety(tx);
      if(await suspended(tx)||await optedOut(tx,patientKey(s.identitySecret,phoneKey(result.number!)))||await optedOut(tx,job.sessionKey))return {count:0};
      return tx.automationMessage.updateMany({where:{id,state:"ready"},data:{state:"sending"}});
    });
    return claimed.count?result:{action:"ignore"};
  });
  app.post("/whatsapp/delivery/:id/sent",async request=>{
    const {id}=z.object({id:z.string().regex(/^[a-f0-9]{64}$/)}).parse(request.params);
    const {messageId}=z.object({messageId:z.string().min(1).max(200)}).parse(request.body);
    const job=await database.automationMessage.findUnique({where:{id}});
    if(job?.state==="sending")await database.$transaction(async tx=>{
      await lockSafety(tx);
      const saved=await tx.automationMessage.updateMany({where:{id,state:"sending"},data:{state:"sent",result:json({...job.result as object,sentMessageId:messageId})}});
      if(saved.count)await deliveryOutcome(tx,true);
    });
    return {success:true};
  });
  app.post("/whatsapp/cleanup",async()=>runtime.cleanup());
  app.post("/whatsapp/recover",async()=>{
    // Retoma trabalhos que sobreviveram a reinício. Envios ambíguos nunca são repetidos.
    const ids=await database.$queryRaw<{id:string}[]>`
      SELECT m.id FROM automation_message m
      LEFT JOIN automation_command c ON c."runId"=m.id
      WHERE m.state IN ('queued','echo','limited','planned','executed','ready')
        AND m."availableAt" < NOW()-INTERVAL '30 seconds' AND m."expiresAt" > NOW()
        AND (c."leaseUntil" IS NULL OR c."leaseUntil" <= NOW())
      ORDER BY CASE WHEN m.state='echo' THEN 0 ELSE 1 END,
        m."createdAt" LIMIT 10`;
    const alert=await monitor(services);
    return {ids:ids.map(v=>v.id),alert};
  });
  app.post("/whatsapp/error",async request=>{
    const {deliveryId}=z.object({deliveryId:z.string().regex(/^[a-f0-9]{64}$/).optional()}).parse(request.body);
    if(deliveryId){
      const job=await database.automationMessage.findUnique({where:{id:deliveryId}});
      const changed=await database.$transaction(async tx=>{
        await lockSafety(tx);
        const failed=await tx.automationMessage.updateMany({where:{id:deliveryId,state:{in:["ready","sending"]}},data:{state:"uncertain"}});
        if(failed.count)await deliveryOutcome(tx,false);
        return failed.count;
      });
      if(!changed||await suspended(database))return {};
      const result=job?.result as unknown as Result|undefined;
      if(result?.number){const opened=await openHandoff(database,{from:result.number,reason:"Falha ou entrega incerta no WhatsApp"},services.env.APP_ORIGIN);await database.automationSession.deleteMany({where:{key:job!.sessionKey}});if(opened?.alert)return {alert:opened.alert};}
    }
    // Motivo fixo, sem copiar erros internos para WhatsApp ou banco.
    const target=await database.handoffAlert.findUnique({where:{id:"clinic"}});
    const once=target?await database.automationMessage.createMany({skipDuplicates:true,data:[{id:digest(`ops:${Math.floor(Date.now()/300000)}`),sessionKey:"system",payload:{},state:"ignored",availableAt:new Date(),expiresAt:new Date(Date.now()+TTL)}]}):null;
    if(!once?.count)return {};
    return target?{alert:{number:target.phone,text:"Painel da Dra. Luciana: houve uma falha no atendimento automático. Confira o WhatsApp da clínica e assuma o atendimento."}}:{};
  });
}

export async function registerAutomationSettingsRoutes(app:FastifyInstance,{database,env,currentUser}:{database:AuthServices["database"];env:AuthServices["env"];currentUser:(r:FastifyRequest)=>Promise<unknown>}) {
  const visible=(policy:Prisma.JsonValue)=>({firstVisitMinutes:emptyPolicy.firstVisitMinutes,cassinoDay:emptyPolicy.cassinoDay,...policy as object,testNumbers:testNumbers(policy,env.WHATSAPP_TEST_ALLOWED_NUMBERS)});
  app.get("/api/v1/automation-settings",async request=>{await currentUser(request);const s=await database.automationSettings.findUnique({where:{id:"clinic"}});return s?{revision:s.revision,enabled:s.enabled,schedulingEnabled:s.schedulingEnabled,policy:visible(s.policy)}:{revision:0,enabled:false,schedulingEnabled:false,policy:visible(emptyPolicy)};});
  app.put("/api/v1/automation-settings",async(request,reply)=>{
    await currentUser(request);
    const parsed=z.strictObject({revision:z.number().int().min(0),enabled:z.boolean(),schedulingEnabled:z.boolean(),policy:schedulingPolicySchema}).safeParse(request.body);
    if(!parsed.success)return reply.code(400).send({message:"Revise os períodos e a duração."});
    const i=parsed.data;if(i.schedulingEnabled&&!i.policy.intervals.length)return reply.code(400).send({message:"Defina os períodos de atendimento."});
    return database.$transaction(async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(773946201)::text`;
      const old=await tx.automationSettings.findUnique({where:{id:"clinic"}});
      if((old?.revision??0)!==i.revision)throw new AccessError(409,"As regras mudaram. Atualize a tela.");
      const data={enabled:i.enabled,schedulingEnabled:i.schedulingEnabled,policy:json(i.policy)};
      const s=old?await tx.automationSettings.update({where:{id:"clinic"},data:{...data,revision:{increment:1}}}):await tx.automationSettings.create({data:{id:"clinic",...data,identitySecret:randomBytes(32).toString("hex")}});
      const ignored=(i.policy.ignoredNumbers??[]).map(n=>whatsappOwner(s.identitySecret,n));
      if(ignored.length){
        await tx.automationMessage.updateMany({where:{sessionKey:{in:ignored},state:{in:["queued","echo","limited","planned","executed","ready"]}},data:{state:"ignored",payload:{},result:{}}});
        await tx.automationSession.deleteMany({where:{key:{in:ignored}}});
      }
      if(!i.enabled){await tx.automationMessage.updateMany({where:{state:{in:["queued","echo","limited","planned","executed","ready"]}},data:{state:"ignored",payload:{}}});await tx.automationSession.deleteMany();}
      return {revision:s.revision,enabled:s.enabled,schedulingEnabled:s.schedulingEnabled,policy:visible(s.policy)};
    });
  });
}
