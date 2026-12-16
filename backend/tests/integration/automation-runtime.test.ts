import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { AccessError } from "../../src/modules/users/service.js";
import { test } from "node:test";
import { createDatabase } from "../../src/plugins/database.js";
import { readEnvironment } from "../../src/config/env.js";
import { createCalendarFixture } from "../fixtures/calendar-provider.js";
import { encryptToken } from "../../src/modules/calendar/crypto.js";
import { createScheduling, patientKey } from "../../src/modules/automation/scheduling.js";
import { datePlus, emptyPolicy, localDate } from "../../src/modules/automation/policy.js";
import { readAppointmentStatus } from "../../src/modules/calendar/appointment-status.js";
import { createAutomationRuntime } from "../../src/modules/automation/runtime.js";
import { createApp } from "../../src/app.js";
import { createAuth } from "../../src/modules/auth/auth.js";
import { createTestOwner } from "../fixtures/owner.js";
import { fingerprint } from "../../src/modules/content/versions.js";
import type { ContentSnapshot } from "@dra/contracts";

test("automação completa: agenda do painel, confirmação, isolamento, concorrência e memória",async t=>{
  const url=process.env.TEST_DATABASE_URL!;assert.match(new URL(url).pathname,/^\/dra_auth_test_/);
  const database=createDatabase(url),fixture=createCalendarFixture(),token=randomBytes(32).toString("hex");
  const env=readEnvironment({NODE_ENV:"test",DATABASE_URL:url,BETTER_AUTH_SECRET:randomBytes(32).toString("hex"),N8N_SERVICE_TOKEN:token,WHATSAPP_TEST_ALLOWED_NUMBERS:"5511987654321,5511987654322",GOOGLE_CALENDAR_CLIENT_ID:"fixture",GOOGLE_CALENDAR_CLIENT_SECRET:"fixture",GOOGLE_CALENDAR_TOKEN_KEY:randomBytes(32).toString("hex")});
  const password=randomBytes(24).toString("hex");
  const owner=await createTestOwner(database,{name:"Automação fictícia",email:"automation-owner@example.invalid",password});
  const policy={...emptyPolicy,workingDays:[0,1,2,3,4,5,6],minimumNoticeMinutes:0,cancellationNoticeHours:0,intervals:Array.from({length:7},(_,day)=>({day,start:"09:00",end:"18:00"}))};
  const settings=await database.automationSettings.create({data:{id:"clinic",enabled:true,schedulingEnabled:true,identitySecret:randomBytes(32).toString("hex"),policy}});
  await database.calendarConnection.create({data:{id:"clinic",generation:randomUUID(),email:"fixture@example.invalid",refreshTokenCipher:encryptToken("test-token",env.GOOGLE_CALENDAR_TOKEN_KEY!),calendarId:fixture.choice.id,calendarName:"Teste",timeZone:fixture.choice.timeZone,connectedBy:owner.id}});
  const usedCalendars:string[]=[];
  const google={...fixture.provider,events:async(token:string,id:string,start:string,end:string)=>{usedCalendars.push(id);return fixture.provider.events(token,id,start,end);}};
  const scheduler=createScheduling(database,env,google),key=patientKey(settings.identitySecret,"551187654321"),other=patientKey(settings.identitySecret,"551187654322");
  const date=datePlus(localDate(new Date(),fixture.choice.timeZone),3),start=date+"T09:00",later=date+"T11:00";
  const decision={action:"book" as const,date:"",start,eventId:"",name:"Paciente fictício"};
  let eventId="";
  let proposal=await scheduler.prepare(decision,key,"job-book");
  const snapshot:ContentSnapshot={schemaVersion:1,responses:[],knowledge:[],assistant:{id:"clinic",displayName:"Assistente",introduction:"Sou a assistente virtual.",tone:"Curto",boundaries:"Não diagnosticar",handoffTriggers:[],handoffMessage:"Vou deixar sua mensagem para a doutora.",schedulingInstructions:"Atendimento pelo painel.",revision:1,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()},behaviorRules:[]};
  const prior=await database.contentRelease.findUnique({where:{id:"clinic"}});
  const version=await database.contentVersion.create({data:{snapshot:JSON.parse(JSON.stringify(snapshot)),fingerprint:fingerprint(snapshot),note:"Fixture runtime",actorId:owner.id}});
  await database.contentRelease.upsert({where:{id:"clinic"},create:{id:"clinic",versionId:version.id},update:{versionId:version.id}});
  let calls=0,failure=false;
  let nextDecision={action:"none",date:"",start:"",eventId:"",name:""};
  const provider={model:"fake",async generate(input:{calendarDecision?:boolean}){calls++;if(failure)throw new Error("PRIVATE PROVIDER DIAGNOSTIC");return input.calendarDecision?JSON.stringify(nextDecision):JSON.stringify({mensagem:"Resposta fictícia",passar_para_doutora:false,situacao:""});}};
  const services={database,env,calendarProvider:google,aiProvider:provider,auth:createAuth(database,env),resetEmailEnabled:false};
  const app=createApp({logger:false,checkDatabase:async()=>{},authServices:services});
  t.after(async()=>{await app.close();await database.automationMessage.deleteMany();await database.automationSession.deleteMany();await database.automationSettings.deleteMany();await database.whatsappHandoff.deleteMany();await database.handoffAlert.deleteMany();await database.calendarConnection.deleteMany();if(prior)await database.contentRelease.update({where:{id:"clinic"},data:{versionId:prior.versionId}});else await database.contentRelease.deleteMany();await database.$disconnect();});
  await t.test("proposta não grava; Sim grava aguardando e repetição não duplica",async()=>{
    assert.match(proposal.text,/confirma/);assert.equal(fixture.controls.inserted,0);
    assert.match(await scheduler.commit(proposal.pending,key),/agendada/);assert.equal(fixture.controls.inserted,1);
    eventId=[...fixture.records.keys()][0];assert.equal(readAppointmentStatus(fixture.records.get(eventId)!).appointmentStatus,"waiting");
    await scheduler.commit(proposal.pending,key);assert.equal(fixture.controls.inserted,1);
  });
  await t.test("outro WhatsApp não consulta nem altera a consulta",async()=>{
    assert.match((await scheduler.prepare({...decision,action:"list"},other,"list-other")).text,/Não encontrei/);
    await assert.rejects(scheduler.prepare({...decision,action:"cancel",eventId},other,"other"));
  });
  await t.test("confirma, remarca e cancela usando status privado sem excluir",async()=>{
    const confirm=await scheduler.prepare({...decision,action:"confirm",eventId},key,"confirm");await scheduler.commit(confirm.pending,key);
    assert.equal(readAppointmentStatus(fixture.records.get(eventId)!).appointmentStatus,"confirmed");
    const move=await scheduler.prepare({...decision,action:"reschedule",eventId,start:later},key,"move");await scheduler.commit(move.pending,key);
    assert.equal(readAppointmentStatus(fixture.records.get(eventId)!).appointmentStatus,"waiting");
    const cancel=await scheduler.prepare({...decision,action:"cancel",eventId},key,"cancel");await scheduler.commit(cancel.pending,key);
    assert.equal(readAppointmentStatus(fixture.records.get(eventId)!).appointmentStatus,"cancelled");assert.equal(fixture.records.get(eventId)!.transparency,"transparent");
  });
  await t.test("trocar agenda ou geração invalida confirmação pendente",async()=>{
    const p=await scheduler.prepare(decision,key,"changed-calendar");
    await database.calendarConnection.update({where:{id:"clinic"},data:{calendarId:"other@example.invalid",revision:{increment:1}}});
    await assert.rejects(scheduler.commit(p.pending,key),/agenda ou suas regras mudaram/);
    await scheduler.context(key);assert.equal(usedCalendars.at(-1),"other@example.invalid");
    await database.calendarConnection.update({where:{id:"clinic"},data:{calendarId:fixture.choice.id,revision:{increment:1}}});
    const q=await scheduler.prepare(decision,key,"reconnect");await database.calendarConnection.update({where:{id:"clinic"},data:{generation:randomUUID()}});
    await assert.rejects(scheduler.commit(q.pending,key),/agenda ou suas regras mudaram/);
  });
  await t.test("conflito surgido após proposta impede gravação",async()=>{
    const p=await scheduler.prepare(decision,key,"race");
    fixture.records.set("blocker",{id:"blocker",etag:'"block"',start:{dateTime:p.pending!.start},end:{dateTime:new Date(Date.parse(p.pending!.start)+3600000).toISOString()}});
    await assert.rejects(scheduler.commit(p.pending,key),/ocupado|disponível/);fixture.records.delete("blocker");
  });
  await t.test("etag alterado e política revisada impedem confirmação antiga",async()=>{
    const made=await scheduler.prepare(decision,key,"fresh");await scheduler.commit(made.pending,key);
    const id=[...fixture.records.keys()].at(-1)!;
    const p=await scheduler.prepare({...decision,action:"cancel",eventId:id},key,"etag");fixture.records.get(id)!.etag='"changed"';await assert.rejects(scheduler.commit(p.pending,key),/consulta mudou/);
    const q=await scheduler.prepare({...decision,action:"cancel",eventId:id},key,"policy");await database.automationSettings.update({where:{id:"clinic"},data:{revision:{increment:1}}});await assert.rejects(scheduler.commit(q.pending,key),/regras mudaram/);
  });
  const runtime=createAutomationRuntime(services);
  const queue=async(text:string,messageId:string=randomUUID(),from="5511987654321")=>{const r=await runtime.enqueue({from,messageId,text});if("id"in r)await database.automationMessage.update({where:{id:r.id},data:{availableAt:new Date(0)}});return r;};
  await t.test("token de serviço obrigatório e sessão não libera ações",async()=>{
    assert.equal((await app.inject({method:"POST",url:"/api/v1/automation/whatsapp/messages",payload:{from:"5511987654321",messageId:"one",text:"oi"}})).statusCode,401);
    assert.equal((await app.inject({url:"/api/v1/automation-settings",headers:{authorization:`Bearer ${token}`}})).statusCode,401);
  });
  await t.test("duas confirmações simultâneas não ocupam o mesmo horário",async()=>{
    const a=await scheduler.prepare({...decision,start:date+"T15:00"},key,"concurrent-a"),b=await scheduler.prepare({...decision,start:date+"T15:00"},other,"concurrent-b");
    const results=await Promise.allSettled([scheduler.commit(a.pending,key),scheduler.commit(b.pending,other)]);assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  });
  await t.test("doutora vincula consulta manual com etag, sem gravar telefone no Google",async()=>{
    const login=await app.inject({method:"POST",url:"/api/v1/auth/sign-in/email",headers:{origin:env.APP_ORIGIN},payload:{email:owner.email,password}});
    assert.equal(login.statusCode,200);const cookie=[login.headers["set-cookie"]].flat().map(v=>String(v).split(";")[0]).join("; ");
    const c=await database.calendarConnection.findUniqueOrThrow({where:{id:"clinic"}});
    fixture.records.set("legacy-manual",{id:"legacy-manual",etag:'"legacy"',summary:"Consulta manual",description:"Telefone aqui não autoriza nada.",start:{dateTime:date+"T19:00:00Z"},end:{dateTime:date+"T20:00:00Z"},extendedProperties:{private:{thirdParty:"keep"}}});
    const payload={phone:"5511987654321",etag:'"legacy"',connectionRevision:c.revision,connectionGeneration:c.generation};
    const link=(p:object)=>app.inject({method:"PUT",url:"/api/v1/calendar/events/legacy-manual/whatsapp",headers:{origin:env.APP_ORIGIN,cookie},payload:p});
    const linked=await link(payload);assert.equal(linked.statusCode,200);assert.equal(linked.json().event.whatsappLinked,true);assert.ok(!linked.body.includes("5511987654321"));
    assert.equal(fixture.records.get("legacy-manual")!.extendedProperties!.private!.draPatientKey,key);assert.equal(fixture.records.get("legacy-manual")!.extendedProperties!.private!.thirdParty,"keep");assert.equal((await link(payload)).statusCode,409);
    assert.equal((await link({...payload,phone:"",etag:linked.json().event.etag})).statusCode,200);assert.equal(fixture.records.get("legacy-manual")!.extendedProperties!.private!.draPatientKey,undefined);fixture.records.delete("legacy-manual");
    const settings=await app.inject({url:"/api/v1/automation-settings",headers:{cookie}});assert.equal(settings.statusCode,200);assert.ok(!settings.body.includes("identitySecret"));
  });
  await t.test("agrupa mensagens, persiste memória e ignora reentrega",async()=>{
    const one=await queue("Oi","unique-1"),two=await queue("Tudo bem?","unique-2");assert.ok(one.id&&two.id);
    const r=await runtime.process(two.id);assert.equal(r.action,"reply");const called=calls;
    assert.equal((await runtime.process(one.id!)).action,"ignore");assert.equal(calls,called);
    assert.equal((await runtime.enqueue({from:"5511987654321",messageId:"unique-2",text:"Tudo bem?"})).accepted,false);
    const session=await database.automationSession.findUnique({where:{key}});assert.match(JSON.stringify(session!.history),/Oi\\nTudo bem/);
  });
  await t.test("entrega tem reserva única e eco do bot não pausa a conversa",async()=>{
    const queued=await queue("Outra pergunta","delivery");const r=await runtime.process(queued.id!);const headers={authorization:`Bearer ${token}`};
    const claim=()=>app.inject({method:"POST",url:`/api/v1/automation/whatsapp/delivery/${r.deliveryId}/claim`,headers,payload:{}});
    assert.equal((await claim()).json().action,"reply");assert.equal((await claim()).json().action,"ignore");
    await app.inject({method:"POST",url:`/api/v1/automation/whatsapp/delivery/${r.deliveryId}/sent`,headers,payload:{messageId:"bot-echo"}});
    const echo=await runtime.enqueue({from:"5511987654321",messageId:"bot-echo",text:"Resposta",fromMe:true});await database.automationMessage.update({where:{id:echo.id},data:{availableAt:new Date(0)}});await runtime.process(echo.id!);
    assert.equal(await database.whatsappHandoff.count(),0);
  });
  await t.test("conversa IA propõe e só grava após Sim do canal, sem repetir ação",async()=>{
    nextDecision={...decision,start:date+"T13:00"};
    const before=fixture.controls.inserted;
    const ask=await queue("Quero marcar às 13h, meu nome é Paciente fictício","ask-book");const proposed=await runtime.process(ask.id!);assert.match(proposed.text!,/confirma/);assert.equal(fixture.controls.inserted,before);
    nextDecision={action:"none",date:"",start:"",eventId:"",name:""};
    const yes=await queue("Sim","yes-book");assert.match((await runtime.process(yes.id!)).text!,/agendada/);assert.equal(fixture.controls.inserted,before+1);await runtime.process(yes.id!);assert.equal(fixture.controls.inserted,before+1);
  });
  await t.test("falha da IA gera resposta fixa e pausa sem vazar diagnóstico",async()=>{
    failure=true;const q=await queue("Pergunta geral","failure");const r=await runtime.process(q.id!);failure=false;
    assert.equal(r.handoff,true);assert.ok(!r.text!.includes("PRIVATE"));assert.equal(await database.whatsappHandoff.count(),1);await database.whatsappHandoff.deleteMany();
  });
  await t.test("resposta da doutora pausa só o paciente e impede IA",async()=>{
    const echo=await runtime.enqueue({from:"5511987654321",messageId:"doctor-message",text:"Sou a doutora",fromMe:true});
    const early=await queue("Resposta imediata");const previous=calls;
    assert.equal((await runtime.process(early.id!)).action,"ignore");assert.equal(previous,calls);
    await database.automationMessage.update({where:{id:echo.id},data:{availableAt:new Date(0)}});await runtime.process(echo.id!);
    const n=calls;const q=await queue("Oi doutora");assert.equal((await runtime.process(q.id!)).action,"ignore");assert.equal(calls,n);
    const other=await queue("Oi",randomUUID(),"5511987654322");assert.equal((await runtime.process(other.id!)).action,"reply");
  });
  await t.test("limpeza apaga somente memória expirada",async()=>{
    await database.automationSession.create({data:{key:"expired",history:[],expiresAt:new Date(0)}});const r=await runtime.cleanup();assert.equal(r.sessions,1);assert.ok(await database.automationSession.count()>0);
  });
  await t.test("desligar descarta fila e confirmação; religar não responde mensagens antigas",async()=>{
    const login=await app.inject({method:"POST",url:"/api/v1/auth/sign-in/email",headers:{origin:env.APP_ORIGIN},payload:{email:owner.email,password}});
    const cookie=[login.headers["set-cookie"]].flat().map(v=>String(v).split(";")[0]).join("; ");
    const settings=await database.automationSettings.findUniqueOrThrow({where:{id:"clinic"}});
    const q=await queue("Mensagem que será descartada","discarded","5511987654322");
    const put=(p:object)=>app.inject({method:"PUT",url:"/api/v1/automation-settings",headers:{cookie,origin:env.APP_ORIGIN},payload:p});
    const body={revision:settings.revision,enabled:false,schedulingEnabled:true,policy:settings.policy};
    const off=await put(body);assert.equal(off.statusCode,200);assert.equal((await runtime.process(q.id!)).action,"ignore");assert.equal(await database.automationSession.count(),0);
    assert.equal((await put({...body,enabled:true,revision:off.json().revision})).statusCode,200);const before=calls;assert.equal((await runtime.process(q.id!)).action,"ignore");assert.equal(calls,before);
    const from="5511987654333";
    const input={from,messageId:"only-all",text:"Oi"};
    assert.equal((await runtime.enqueue(input)).accepted,false);
    const all={...body,enabled:true,revision:off.json().revision+1,policy:{...policy,audience:"all"}};
    const saved=await put(all);assert.equal(saved.statusCode,200);
    const accepted=await queue("Oi",input.messageId,from);assert.equal(accepted.accepted,true);
    await runtime.process(accepted.id!);
    const blocked=await put({...all,revision:saved.json().revision,policy:{...all.policy,ignoredNumbers:["551187654333"]}});
    assert.equal(blocked.statusCode,200);
    assert.equal((await runtime.enqueue({...input,messageId:"blocked"})).accepted,false);
    const claim=await app.inject({method:"POST",url:"/api/v1/automation/whatsapp/delivery/"+accepted.id+"/claim",headers:{authorization:"Bearer "+token},payload:{}});
    assert.equal(claim.json().action,"ignore");
  });
  await t.test("falhas do painel, crédito, demora e JSON inválido passam uma só vez",async()=>{
    await database.handoffAlert.create({data:{phone:"5521912345678"}});
    for(const [i,fault] of ["ingress","process","429","timeout","json"].entries()){
      const from="551198765440"+i;
      const api=createAutomationRuntime({...services,aiProvider:{model:"fixture",async generate(){
        if(fault==="json")return "{";
        if(fault==="429")throw new AccessError(429,"private");
        throw new Error("timeout");
      }}});
      const job=await api.enqueue({from,text:"Oi",messageId:fault,panelFailure:fault==="ingress"});
      await database.automationMessage.update({where:{id:job.id},data:{availableAt:new Date(0)}});
      const result=await api.process(job.id!,fault==="process");
      assert.ok(result.alert?.id);assert.match(result.text!,/Não consegui/);
      assert.equal((await api.process(job.id!)).action,"ignore");
      const claim=()=>app.inject({method:"POST",url:"/api/v1/automation/whatsapp/delivery/"+job.id+"/claim",headers:{authorization:"Bearer "+token},payload:{}});
      assert.ok((await claim()).json().alert);assert.deepEqual((await claim()).json(),{action:"ignore"});
    }
  });
  await t.test("memória simultânea por remetente, sem tratar avisos como pacientes",async()=>{
    assert.equal((await runtime.enqueue({from:"5521912345678",messageId:"alert",fromMe:true})).accepted,false);
    const senders=["5511987654480","5511987654481"];
    const jobs=await Promise.all(senders.map((from,i)=>queue("paciente-"+i,"simultaneous",from)));
    await Promise.all(jobs.map(job=>runtime.process(job.id!)));
    for(const [i,from] of senders.entries()){
      const key=patientKey(settings.identitySecret,from.slice(0,4)+from.slice(5));
      const session=await database.automationSession.findUniqueOrThrow({where:{key}});
      assert.ok(JSON.stringify(session.history).includes("paciente-"+i));
      assert.ok(!JSON.stringify(session.history).includes("paciente-"+(1-i)));
    }
  });
  await t.test("retoma fila após interrupção longa e nunca repete envio incerto",async()=>{
    const from="5511987654477";
    const post=async(path:string,payload:object={})=>{
      const res=await app.inject({method:"POST",url:"/api/v1/automation/whatsapp/"+path,headers:{authorization:"Bearer "+token},payload});
      assert.equal(res.statusCode,200);
      return res.json();
    };
    const job=await queue("Mensagem pendente","delayed",from);
    const past=new Date(Date.now()-6*3600000);
    await database.automationMessage.update({where:{id:job.id},data:{createdAt:past,availableAt:past}});
    assert.ok((await post("recover")).ids.includes(job.id));
    const restarted=createAutomationRuntime(services);
    assert.equal((await restarted.process(job.id!)).action,"reply");
    assert.ok((await post("recover")).ids.includes(job.id));
    const path="delivery/"+job.id+"/claim";
    assert.equal((await post(path)).action,"reply");
    assert.ok(!(await post("recover")).ids.includes(job.id));
    await post("error",{deliveryId:job.id});
    assert.deepEqual(await post(path),{action:"ignore"});
    assert.ok(!(await post("recover")).ids.includes(job.id));
    assert.ok(await database.whatsappHandoff.findFirst({where:{phone:from}}));
  });
  if(process.env.TEST_WORKFLOW_E2E==="true")await t.test("n8n descartável e API real recuperam falha sem duplicar aviso ou resposta",async()=>{
    const script=new URL("../../../scripts/test-complete-workflows.mjs",import.meta.url);
    const {runWorkflow}=await import(script.href);
    const before=calls;
    const sent=await runWorkflow({alert:true,outage:true,panel:(url:string,payload:object)=>app.inject({
      method:"POST",url,headers:{authorization:"Bearer "+token},payload,
    })});
    assert.equal(calls,before);
    const outbound=sent.filter((c:{path:string})=>c.path.includes("/message/sendText/")).map((c:{body:{number:string}})=>c.body.number);
    assert.deepEqual(outbound.sort(),["5511900000000","5521912345678"]);
    const pause=await database.whatsappHandoff.findFirstOrThrow({where:{phone:"5511900000000"}});
    assert.ok(pause.alertSentAt);
    assert.equal(pause.reason,"Falha no atendimento automático");
    assert.equal((await runtime.enqueue({from:pause.phone,messageId:"FICTITIOUS-IN",text:"Oi"})).accepted,false);
  });
  await t.test("limites por minuto e 24h com entradas simultâneas e ecos",async()=>{
    for(const [from,total] of [["5511987654455",12],["5511987654466",150]] as const){
      const key=patientKey(settings.identitySecret,from.slice(0,4)+from.slice(5));
      await database.automationMessage.createMany({data:Array.from({length:total-1},()=>({id:randomBytes(32).toString("hex"),sessionKey:key,state:"sent",payload:{},createdAt:new Date(Date.now()-(total===150?120000:0)),expiresAt:new Date(Date.now()+100000),availableAt:new Date(0)}))});
      const echo=await runtime.enqueue({from,fromMe:true,messageId:"eco"});
      await database.automationMessage.update({where:{id:echo.id},data:{state:"echoed"}});
      const jobs=await Promise.all([queue("Olá","a",from),queue("Oi","b",from)]);
      const limited=await database.automationMessage.findMany({where:{sessionKey:key,state:"limited"}});
      assert.equal(limited.length,1);assert.ok(jobs.some(j=>j.id===limited[0].id));
      const result=await runtime.process(limited[0].id);
      assert.ok(result.handoff&&result.alert);
    }
  });
});
