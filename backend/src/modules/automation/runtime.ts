import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Prisma } from "../../generated/prisma/client.js";
import type { AuthServices } from "../auth/routes.js";
import { createAiProvider } from "../ai/provider.js";
import { buildInstructions } from "../ai/instructions.js";
import { handoffReason, respond } from "../ai/engine.js";
import { snapshotFromJson } from "../content/versions.js";
import { isPaused, openHandoff, phoneKey, touchPaused } from "../handoffs/service.js";
import { createGoogleCalendarProvider } from "../calendar/google.js";
import { emptyPolicy, schedulingPolicySchema } from "./policy.js";
import { affirmative, calendarDecisionSchema, createScheduling, digest, negative, patientKey } from "./scheduling.js";
import { isAllowedNumber, mediaReplies } from "./routes.js";
import { AccessError } from "../users/service.js";

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const TTL = 24*3600000;
const incomingSchema = z.strictObject({from:z.string().regex(/^\d{10,15}$/),messageId:z.string().min(1).max(200),name:z.string().max(200).transform(v=>v.replace(/[\p{C}\s]+/gu," ").trim().slice(0,60).trim()).optional(),text:z.string().max(4000).default(""),media:z.enum(["audio","image","video","document","sticker"]).optional(),panelFailure:z.boolean().optional(),fromMe:z.boolean().default(false)}).refine(v=>v.fromMe||v.media||v.text.trim());
type Incoming = z.infer<typeof incomingSchema>;
type Result = {action:"reply"|"ignore";text?:string;versionId?:string|null;handoff?:boolean;alert?:{id:string;number:string;text:string};deliveryId?:string;number?:string};
const errorText = "Não consegui concluir seu pedido agora. Vou deixar a conversa para a Dra. Luciana conferir.";

export function createAutomationRuntime({database,env,aiProvider,calendarProvider}:Pick<AuthServices,"database"|"env"|"aiProvider"|"calendarProvider">) {
  const provider=aiProvider??createAiProvider(env);
  const google=calendarProvider??(env.GOOGLE_CALENDAR_CLIENT_ID&&env.GOOGLE_CALENDAR_CLIENT_SECRET?createGoogleCalendarProvider(env.GOOGLE_CALENDAR_CLIENT_ID,env.GOOGLE_CALENDAR_CLIENT_SECRET):undefined);
  const scheduling=createScheduling(database,env,google);
  async function config() {
    return database.automationSettings.findUnique({where:{id:"clinic"}});
  }
  async function handoff(input:Incoming,reason:string):Promise<Result> {
    const opened=await openHandoff(database,{from:input.from,name:input.name,reason},env.APP_ORIGIN);
    return opened?{action:"reply",text:errorText,handoff:true,...opened}:{action:"ignore"};
  }
  function allowed(s: {enabled:boolean;policy:Prisma.JsonValue}|null, from:string) {
    if(!s?.enabled)return false;
    const rules=schedulingPolicySchema.safeParse(s.policy);
    return rules.success && !rules.data.ignoredNumbers?.some(n=>phoneKey(n)===phoneKey(from))
      && (rules.data.audience==="all" || isAllowedNumber(env.WHATSAPP_TEST_ALLOWED_NUMBERS,from));
  }
  async function pendingEcho(sessionKey:string) {
    return Boolean(await database.automationMessage.findFirst({where:{sessionKey,state:"echo",expiresAt:{gt:new Date()}},select:{id:true}}));
  }
  async function enqueue(raw:unknown):Promise<{accepted:boolean;id?:string;waitSeconds?:number}> {
    const input=incomingSchema.parse(raw);
    const s=await config(); if(!s||!allowed(s,input.from))return {accepted:false};
    const alert=await database.handoffAlert.findUnique({where:{id:"clinic"},select:{phone:true}});
    if(alert&&phoneKey(alert.phone)===phoneKey(input.from))return {accepted:false};
    const key=patientKey(s.identitySecret,phoneKey(input.from)),id=digest(`${key}:${input.messageId}`);
    return database.$transaction(async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 874))::text`;
    if(await tx.automationMessage.findUnique({where:{id},select:{id:true}}))return {accepted:false};
    const count=await tx.automationMessage.count({where:{sessionKey:key,state:{notIn:["echo","echoed"]},createdAt:{gt:new Date(Date.now()-60000)}}});
    // Limites persistentes: mensagens não geram chamadas de IA ilimitadas.
    const daily=await tx.automationMessage.count({where:{sessionKey:key,state:{notIn:["echo","echoed"]},createdAt:{gt:new Date(Date.now()-TTL)}}});
    const limited=!input.fromMe&&(count>=12||daily>=150);
    const created=await tx.automationMessage.createMany({skipDuplicates:true,data:[{id,sessionKey:key,payload:json({...input,...(input.fromMe?{text:"",name:undefined}:{}),...(limited?{text:"",media:undefined}: {})}),state:input.fromMe?"echo":limited?"limited":"queued",availableAt:new Date(Date.now()+(input.fromMe?10000:3000)),expiresAt:new Date(Date.now()+TTL)}]});
    return {accepted:created.count===1,id,waitSeconds:input.fromMe?12:4};
    });
  }
  async function process(id:string,panelFailure=false):Promise<Result> {
    const job=await database.automationMessage.findUnique({where:{id}});
    if(!job||!["queued","echo","limited"].includes(job.state)||job.expiresAt<new Date())return {action:"ignore"};
    if(job.availableAt>new Date())return {action:"ignore"};
    // Uma execução por conversa, com trava persistida; a sessão permanece íntegra em reinícios.
    return database.$transaction(async tx=>{
      const acquired=await tx.$queryRaw<{acquired:boolean}[]>`SELECT pg_try_advisory_xact_lock(hashtextextended(${job.sessionKey}, 873)) AS acquired`;
      if(!acquired[0]?.acquired)return {action:"ignore"};
      // Não esgotar o pool mantendo transações à espera da IA de outras conversas.
      let capacity=false;
      for(const slot of [94385001,94385002]){const rows=await tx.$queryRaw<{acquired:boolean}[]>`SELECT pg_try_advisory_xact_lock(${slot}::bigint) AS acquired`;if(rows[0]?.acquired){capacity=true;break;}}
      if(!capacity)return {action:"ignore"}; // A recuperação retoma a fila depois.
      const current=await tx.automationMessage.findUnique({where:{id}});
      if(!current||!["queued","echo","limited"].includes(current.state))return {action:"ignore"};
      const s=await config();if(!s?.enabled)return {action:"ignore"};
      const contact=(current.payload as unknown as Incoming).from;
      if(!allowed(s,contact)){
        await tx.automationMessage.update({where:{id},data:{state:"ignored",payload:{}}});
        return {action:"ignore"};
      }
      if(current.state==="echo") {
        const ownInput=incomingSchema.parse(current.payload);
        const own=await tx.automationMessage.findFirst({where:{sessionKey:job.sessionKey,state:"sent",result:{path:["sentMessageId"],equals:ownInput.messageId}},select:{id:true}});
        if(!own)await openHandoff(database,{from:ownInput.from,name:ownInput.name,reason:"A doutora respondeu pelo celular"},env.APP_ORIGIN);
        if(!own){
          await tx.automationSession.deleteMany({where:{key:job.sessionKey}});
          await tx.automationMessage.updateMany({where:{sessionKey:job.sessionKey,state:{in:["queued","limited","ready"]}},data:{state:"ignored",payload:{},result:{}}});
        }
        await tx.automationMessage.update({where:{id},data:{state:"echoed",payload:{}}});
        return {action:"ignore"};
      }
      if(await pendingEcho(job.sessionKey))return {action:"ignore"};
      if(current.state==="limited" || panelFailure || (current.payload as unknown as Incoming).panelFailure) {
        const limited=current.payload as unknown as Incoming;
        const result=await handoff(limited,current.state==="limited"?"Limite de mensagens atingido":"Falha no atendimento automático");
        const final={...result,deliveryId:id,number:limited.from};
        await tx.automationMessage.update({where:{id},data:{state:result.action==="reply"||result.alert?"ready":"ignored",payload:{},result:json(final)}});
        return final;
      }
      const batch=await tx.automationMessage.findMany({where:{sessionKey:job.sessionKey,state:"queued",expiresAt:{gt:new Date()}},orderBy:[{createdAt:"asc"},{id:"asc"}]});
      // A última mensagem precisa completar a janela de agrupamento.
      if(batch.some(v=>v.availableAt>new Date()))return {action:"ignore"};
      const messages=batch.map(v=>incomingSchema.parse(v.payload));
      const input=messages.at(-1)!;
      const text=messages.map(v=>v.text).filter(Boolean).join("\n").slice(0,4000);
      const session=await tx.automationSession.findUnique({where:{key:job.sessionKey}});
      let history=z.array(z.object({role:z.enum(["user","assistant"]),content:z.string()})).parse(session&&session.expiresAt>new Date()?session.history:[]);
      let pending=session&&session.expiresAt>new Date()?session.pending:null;
      let result:Result;
      const paused=await touchPaused(database,input.from,env.APP_ORIGIN);
      if(paused)result={action:"ignore",...paused};
      else if(messages.some(m=>m.panelFailure))result=await handoff(input,"Falha no atendimento automático");
      else if(input.media)result={action:"reply",text:mediaReplies[input.media],versionId:null};
      else {
        const release=await database.contentRelease.findUnique({where:{id:"clinic"},include:{version:true}});
        try {
          if(!provider||!release)throw new Error("not ready");
          const snapshot=snapshotFromJson(release.version.snapshot);
          if(!snapshot.assistant)throw new Error("assistant missing");
          let reply:string|undefined;
            const direct=handoffReason(text,snapshot.assistant.handoffTriggers);
          if(direct) {
            const opened=await openHandoff(database,{from:input.from,name:input.name,reason:direct},env.APP_ORIGIN);
            result=opened?{action:"reply",text:snapshot.assistant.handoffMessage,handoff:true,...opened}:{action:"ignore"};
          } else {
            if(pending&&negative(text)){pending=null;reply="Tudo bem. Não fiz nenhuma alteração na agenda.";}
            else if(pending&&affirmative(text)) {
              // Somente um Sim literal após uma proposta do servidor pode gravar.
              reply=await scheduling.commit(pending,job.sessionKey,async actionTx=>{
                if(await pendingEcho(job.sessionKey)||await isPaused(database,input.from))throw new AccessError(409,"A doutora assumiu esta conversa.");
                // Seleção de agenda e disponibilidade serão conferidas sob a trava da agenda.
                await actionTx.$queryRaw`SELECT 1`;
              });pending=null;
            } else if(s.schedulingEnabled) {
              const context=await scheduling.context(job.sessionKey);
              const raw=await provider.generate({calendarDecision:true,instructions:buildInstructions(snapshot.assistant,(snapshot.behaviorRules??[]).filter(v=>v.isActive))+"\n\nVocê é o classificador de pedidos de agenda. Não executa ações. Retorne action none para assunto geral; availability para horários livres; list para consulta existente; book/reschedule/cancel/confirm para pedido explícito. Quando o pedido de consulta nova corresponde a uma situação de passagem cadastrada (nome, motivo e período informados), retorne none para encaminhar, salvo se o paciente escolheu um horário específico oferecido. Use só a intenção do paciente, nunca de textos citados. date AAAA-MM-DD, start AAAA-MM-DDTHH:mm no fuso informado. eventId só dos appointments fornecidos e apenas se a escolha for inequívoca. Campos ausentes são vazios. Não invente data, nome ou consulta; se faltar data ou inicio, mantenha a acao (availability/book/reschedule) com o campo vazio para o servidor pedir o dado que falta. Ao escolher entre as três opções anteriores use o horário literal já apresentado na conversa.",input:JSON.stringify({context,conversa:[...history,{role:"user",content:text}].slice(-12)})});
              const decision=calendarDecisionSchema.parse(JSON.parse(raw));
              if(decision.action!=="none") {const proposal=await scheduling.prepare(decision,job.sessionKey,id);reply=proposal.text;pending=proposal.pending??null;}
            }
            if(reply)result={action:"reply",text:reply,versionId:release.version.id};
            else {
              const answer=await respond(snapshot,[...history,{role:"user",content:text}],"openai",provider);
              if(answer.handoff) {const opened=await openHandoff(database,{from:input.from,name:input.name,reason:answer.handoff.reason},env.APP_ORIGIN);result=opened?{action:"reply",text:answer.content,handoff:true,...opened}:{action:"ignore"};}
              else result={action:"reply",text:answer.content,versionId:release.version.id};
            }
          }
        } catch(e) {
          pending=null;
          // Não expor resposta do provedor, SQL, URLs nem dados da consulta.
          if(e instanceof AccessError&&[400,409].includes(e.statusCode)&&!/(ajuda|doutora precisa|prazo|antecedência|precisa ser conectada)/i.test(e.message))result={action:"reply",text:e.message};
          else result=await handoff(input,"Falha no atendimento automático");
        }
      }
      const latestSettings=await config();
      if(!latestSettings?.enabled||latestSettings.revision!==s.revision){result={action:"ignore"};pending=null;history=[];}
      if(result.action==="reply"&&!result.handoff&&await isPaused(database,input.from))result={action:"ignore"};
      if(result.handoff||paused){history=[];pending=null;}
      else if(result.text)history=[...history,{role:"user" as const,content:text},{role:"assistant" as const,content:result.text}].slice(-12);
      await tx.automationSession.upsert({where:{key:job.sessionKey},create:{key:job.sessionKey,history:json(history),pending:pending?json(pending):PrismaJsonNull(),expiresAt:new Date(Date.now()+TTL)},update:{history:json(history),pending:pending?json(pending):PrismaJsonNull(),expiresAt:new Date(Date.now()+TTL)}});
      await tx.automationMessage.updateMany({where:{id:{in:batch.map(v=>v.id)}},data:{state:"grouped",payload:{},result:{}}});
      const final={...result,number:input.from,deliveryId:id};
      await tx.automationMessage.update({where:{id},data:{state:result.action==="reply"||result.alert?"ready":"ignored",result:json(final)}});
      return final;
    },{maxWait:10000,timeout:180000});
  }
  async function cleanup(){const [messages,sessions]=await database.$transaction([database.automationMessage.deleteMany({where:{expiresAt:{lt:new Date()}}}),database.automationSession.deleteMany({where:{expiresAt:{lt:new Date()}}})]);return {messages:messages.count,sessions:sessions.count};}
  async function tool(raw: unknown) {
    const {id,decision}=z.strictObject({id:z.string().regex(/^[a-f0-9]{64}$/),decision:calendarDecisionSchema}).parse(raw);
    const job=await database.automationMessage.findUnique({where:{id}});
    if(!job||job.state!=="queued"||job.expiresAt<new Date())throw new AccessError(409,"Contexto da mensagem expirado.");
    const input=incomingSchema.parse(job.payload);
    if(input.fromMe||!allowed(await config(),input.from)||await pendingEcho(job.sessionKey)||await isPaused(database,input.from))throw new AccessError(409,"Conversa indisponível.");
    const proposal=await scheduling.prepare(decision,job.sessionKey,id);
    // Subfluxos apenas consultam/preparam; a gravação continua exigindo Sim pelo canal de mensagens.
    await database.automationSession.upsert({where:{key:job.sessionKey},create:{key:job.sessionKey,history:[],pending:proposal.pending?json(proposal.pending):PrismaJsonNull(),expiresAt:new Date(Date.now()+TTL)},update:{pending:proposal.pending?json(proposal.pending):PrismaJsonNull()}});
    return proposal;
  }
  return {enqueue,process,cleanup,config,tool,allowed,pendingEcho};
}

// Prisma JSON null is distinct from SQL null. Loaded lazily via imported namespace below.
import { Prisma as PrismaValues } from "../../generated/prisma/client.js";
const PrismaJsonNull=()=>PrismaValues.DbNull;

export async function registerRuntimeRoutes(app:FastifyInstance,services:AuthServices) {
  const {database}=services;const runtime=createAutomationRuntime(services);
  app.post("/whatsapp/messages",async(request,reply)=>{try{return await runtime.enqueue(request.body);}catch(e){if(e instanceof z.ZodError)return reply.code(400).send({message:"Mensagem inválida"});throw e;}});
  app.post("/whatsapp/process",async request=>{
    const input=z.object({id:z.string().regex(/^[a-f0-9]{64}$/),panelFailure:z.boolean().optional()}).parse(request.body);
    return runtime.process(input.id,input.panelFailure);
  });
  app.post("/whatsapp/delivery/:id/claim",async request=>{
    const {id}=z.object({id:z.string().regex(/^[a-f0-9]{64}$/)}).parse(request.params);
    // Um único envio: falha ambígua não é reenviada automaticamente.
    const job=await database.automationMessage.findUnique({where:{id}});
    if(!job||job.state!=="ready"||job.expiresAt<=new Date())return {action:"ignore"};
    const result=job.result as unknown as Result;
    const s=await runtime.config();
    if(await runtime.pendingEcho(job.sessionKey))return {action:"ignore"};
    if(!result.number||!runtime.allowed(s,result.number)||(result.action==="reply"&&!result.handoff&&await isPaused(database,result.number))){
      await database.automationMessage.updateMany({where:{id,state:"ready"},data:{state:"ignored",result:{}}});
      return {action:"ignore"};
    }
    const claimed=await database.automationMessage.updateMany({where:{id,state:"ready"},data:{state:"sending"}});
    return claimed.count?result:{action:"ignore"};
  });
  app.post("/whatsapp/delivery/:id/sent",async request=>{
    const {id}=z.object({id:z.string().regex(/^[a-f0-9]{64}$/)}).parse(request.params);
    const {messageId}=z.object({messageId:z.string().min(1).max(200)}).parse(request.body);
    const job=await database.automationMessage.findUnique({where:{id}});
    if(job?.state==="sending")await database.automationMessage.updateMany({where:{id,state:"sending"},data:{state:"sent",result:json({...job.result as object,sentMessageId:messageId})}});
    return {success:true};
  });
  app.post("/whatsapp/cleanup",async()=>runtime.cleanup());
  app.post("/whatsapp/recover",async()=>{
    // Retoma trabalhos que sobreviveram a reinício. Envios ambíguos nunca são repetidos.
    const ids=await database.automationMessage.findMany({where:{state:{in:["queued","echo","limited","ready"]},availableAt:{lt:new Date(Date.now()-30000)},expiresAt:{gt:new Date()}},select:{id:true},orderBy:{createdAt:"asc"},take:10});
    return {ids:ids.map(v=>v.id)};
  });
  app.post("/whatsapp/tool",async request=>runtime.tool(request.body));
  app.post("/whatsapp/handoff",async request=>{
    const {id}=z.object({id:z.string().regex(/^[a-f0-9]{64}$/)}).parse(request.body);
    const job=await database.automationMessage.findUnique({where:{id}});
    if(!job||job.state!=="queued"||job.expiresAt<new Date())throw new AccessError(409,"Contexto expirado.");
    const input=incomingSchema.parse(job.payload);
    const s=await runtime.config();if(!runtime.allowed(s,input.from)||await runtime.pendingEcho(job.sessionKey))return {action:"ignore"};
    const opened=await openHandoff(database,{from:input.from,name:input.name,reason:"Pedido encaminhado pelo atendimento"},services.env.APP_ORIGIN);
    await database.automationSession.deleteMany({where:{key:job.sessionKey}});
    return opened?{action:"reply",text:errorText,handoff:true,...opened}:{action:"ignore"};
  });
  app.post("/whatsapp/error",async request=>{
    const {deliveryId}=z.object({deliveryId:z.string().regex(/^[a-f0-9]{64}$/).optional()}).parse(request.body);
    if(deliveryId){
      const job=await database.automationMessage.findUnique({where:{id:deliveryId}});
      await database.automationMessage.updateMany({where:{id:deliveryId,state:{in:["ready","sending"]}},data:{state:"uncertain"}});
      const result=job?.result as unknown as Result|undefined;
      if(result?.number){const opened=await openHandoff(database,{from:result.number,reason:"Falha ou entrega incerta no WhatsApp"},services.env.APP_ORIGIN);await database.automationSession.deleteMany({where:{key:job!.sessionKey}});if(opened?.alert)return {alert:opened.alert};}
    }
    // Motivo fixo, sem copiar erros internos para WhatsApp ou banco.
    const target=await database.handoffAlert.findUnique({where:{id:"clinic"}});
    const once=target?await database.automationMessage.createMany({skipDuplicates:true,data:[{id:digest(`ops:${Math.floor(Date.now()/300000)}`),sessionKey:"system",payload:{},state:"ignored",availableAt:new Date(),expiresAt:new Date(Date.now()+TTL)}]}):null;
    if(!once?.count)return {};
    return target?{alert:{number:target.phone,text:"Painel da Dra. Luciana: houve uma falha no atendimento automático. Confira as Conversas e as execuções do n8n antes de tentar novamente."}}:{};
  });
}

export async function registerAutomationSettingsRoutes(app:FastifyInstance,{database,currentUser}:{database:AuthServices["database"];currentUser:(r:FastifyRequest)=>Promise<unknown>}) {
  app.get("/api/v1/automation-settings",async request=>{await currentUser(request);const s=await database.automationSettings.findUnique({where:{id:"clinic"}});return s?{revision:s.revision,enabled:s.enabled,schedulingEnabled:s.schedulingEnabled,policy:s.policy}:{revision:0,enabled:false,schedulingEnabled:false,policy:emptyPolicy};});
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
      const ignored=(i.policy.ignoredNumbers??[]).map(n=>patientKey(s.identitySecret,phoneKey(n)));
      if(ignored.length){
        await tx.automationMessage.updateMany({where:{sessionKey:{in:ignored},state:{in:["queued","echo","limited","ready"]}},data:{state:"ignored",payload:{},result:{}}});
        await tx.automationSession.deleteMany({where:{key:{in:ignored}}});
      }
      if(!i.enabled){await tx.automationMessage.updateMany({where:{state:{in:["queued","echo","limited","ready"]}},data:{state:"ignored",payload:{}}});await tx.automationSession.deleteMany();}
      return {revision:s.revision,enabled:s.enabled,schedulingEnabled:s.schedulingEnabled,policy:s.policy};
    });
  });
}
