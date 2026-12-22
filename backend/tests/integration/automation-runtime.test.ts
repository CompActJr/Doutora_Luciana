import { monitor, optedOut, stopRequest } from "../../src/modules/automation/safety.js";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { AccessError } from "../../src/modules/users/service.js";
import { test } from "node:test";
import { createDatabase } from "../../src/plugins/database.js";
import { readEnvironment } from "../../src/config/env.js";
import { createCalendarFixture } from "../fixtures/calendar-provider.js";
import { encryptToken } from "../../src/modules/calendar/crypto.js";
import { createScheduling, patientKey, whatsappOwner } from "../../src/modules/automation/scheduling.js";
import { datePlus, emptyPolicy, localDate, schedulingPolicySchema } from "../../src/modules/automation/policy.js";
import { readAppointmentStatus } from "../../src/modules/calendar/appointment-status.js";
import { publicAppointment } from "../../src/modules/calendar/google.js";
import { createAutomationRuntime } from "../../src/modules/automation/runtime.js";
import { createApp } from "../../src/app.js";
import { createAuth } from "../../src/modules/auth/auth.js";
import { createTestOwner } from "../fixtures/owner.js";
import { fingerprint } from "../../src/modules/content/versions.js";
import type { ContentSnapshot } from "@dra/contracts";
import type { AiInput } from "../../src/modules/ai/provider.js";
import { agendaModel } from "../fixtures/agenda-model.js";

function testRuntime(services:Parameters<typeof createAutomationRuntime>[0]){
  const runtime=createAutomationRuntime(services);
  async function process(id:string,panelFailure=false):Promise<import("../../src/modules/automation/commands.js").Result>{
    let next=await runtime.plan(id,"test",panelFailure);
    while("commandId" in next){
      if(next.operation!=="direct")await runtime.execute(next,"test-child");
      next=await runtime.finalize(next);
    }
    const row=await services.database.automationMessage.findUnique({where:{id}});
    return next.operation==="deliver"&&row?.state==="ready"?row.result as unknown as import("../../src/modules/automation/commands.js").Result:{action:"ignore"};
  }
  return {...runtime,process};
}

test("automação completa: agenda do painel, confirmação, isolamento, concorrência e memória",async t=>{
  const url=process.env.TEST_DATABASE_URL!;assert.match(new URL(url).pathname,/^\/dra_auth_test_/);
  const database=createDatabase(url),fixture=createCalendarFixture(),token=randomBytes(32).toString("hex");
  const env=readEnvironment({NODE_ENV:"test",DATABASE_URL:url,BETTER_AUTH_SECRET:randomBytes(32).toString("hex"),N8N_SERVICE_TOKEN:token,WHATSAPP_TEST_ALLOWED_NUMBERS:"5511987654321,5511987654322,5511987654123",GOOGLE_CALENDAR_CLIENT_ID:"fixture",GOOGLE_CALENDAR_CLIENT_SECRET:"fixture",GOOGLE_CALENDAR_TOKEN_KEY:randomBytes(32).toString("hex")});
  const password=randomBytes(24).toString("hex");
  const owner=await createTestOwner(database,{name:"Automação fictícia",email:"automation-owner@example.invalid",password});
  const policy={...emptyPolicy,workingDays:[0,1,2,3,4,5,6],minimumNoticeMinutes:0,cancellationNoticeHours:0,intervals:Array.from({length:7},(_,day)=>({day,start:"09:00",end:"18:00"}))};
  const settings=await database.automationSettings.create({data:{id:"clinic",enabled:true,schedulingEnabled:true,identitySecret:randomBytes(32).toString("hex"),policy}});
  await database.calendarConnection.create({data:{id:"clinic",generation:randomUUID(),email:"fixture@example.invalid",refreshTokenCipher:encryptToken("test-token",env.GOOGLE_CALENDAR_TOKEN_KEY!),calendarId:fixture.choice.id,calendarName:"Teste",timeZone:fixture.choice.timeZone,connectedBy:owner.id}});
  const usedCalendars:string[]=[];
  const google={...fixture.provider,
    calendar:async(token:string,id:string)=>id==="other@example.invalid"?{...fixture.choice,id}:fixture.provider.calendar(token,id),
    events:async(token:string,id:string,start:string,end:string)=>{usedCalendars.push(id);return fixture.provider.events(token,id,start,end);}};
  const scheduler=createScheduling(database,env,google),key=whatsappOwner(settings.identitySecret,"5511987654321"),other=whatsappOwner(settings.identitySecret,"5511987654322");
  const candidate=datePlus(localDate(new Date(),fixture.choice.timeZone),3);
  const date=datePlus(candidate,(5-new Date(candidate).getUTCDay()+7)%7),start=date+"T09:00",later=date+"T11:00";
  const decision={site:"pelotas" as const,firstVisit:false,action:"book" as const,date:"",start,eventId:"",name:"Paciente fictício"};
  let eventId="";
  let proposal=await scheduler.prepare(decision,key,"job-book");
  const snapshot:ContentSnapshot={schemaVersion:1,responses:[],knowledge:[],assistant:{id:"clinic",displayName:"Assistente",introduction:"Sou a assistente virtual.",tone:"Curto",boundaries:"Não diagnosticar",handoffTriggers:[],handoffMessage:"Vou deixar sua mensagem para a doutora.",schedulingInstructions:"Atendimento pelo painel.",revision:1,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()},behaviorRules:[]};
  const greeting = "Olá! Sou a assistente virtual.";
  snapshot.assistant!.introduction = greeting + " Como posso ajudar?";
  const prior=await database.contentRelease.findUnique({where:{id:"clinic"}});
  const version=await database.contentVersion.create({data:{snapshot:JSON.parse(JSON.stringify(snapshot)),fingerprint:fingerprint(snapshot),note:"Fixture runtime",actorId:owner.id}});
  await database.contentRelease.upsert({where:{id:"clinic"},create:{id:"clinic",versionId:version.id},update:{versionId:version.id}});
  let calls=0,failure=false;
  // A IA fictícia usa as ferramentas reais conforme a decisão de cada teste.
  const none={action:"none",date:"",start:"",eventId:"",name:""};
  let nextDecision:Parameters<typeof agendaModel>[1]=none;
  const inputs:AiInput[]=[];
  const provider={model:"fake",async generate(input:AiInput){
    calls++;inputs.push(input);
    if(input.proposalReply)return JSON.stringify({intent:"accept",unconditional:true,evidence:JSON.parse(input.input).message,other_request:""});
    if(failure)throw new Error("PRIVATE PROVIDER DIAGNOSTIC");
    return agendaModel(input,nextDecision);
  }};
  const services={database,env,calendarProvider:google,aiProvider:provider,auth:createAuth(database,env),resetEmailEnabled:false};
  const app=createApp({logger:false,checkDatabase:async()=>{},authServices:services});
  t.after(async()=>{await app.close();await database.whatsappSafety.deleteMany();await database.whatsappPreference.deleteMany();await database.automationMessage.deleteMany();await database.automationSession.deleteMany();await database.automationSettings.deleteMany();await database.whatsappHandoff.deleteMany();await database.handoffAlert.deleteMany();await database.calendarConnection.deleteMany();if(prior)await database.contentRelease.update({where:{id:"clinic"},data:{versionId:prior.versionId}});else await database.contentRelease.deleteMany();await database.$disconnect();});
  await t.test("proposta não grava; Sim grava aguardando e repetição não duplica",async()=>{
    assert.match(proposal.text!,/confirma/);assert.equal(fixture.controls.inserted,0);
    assert.match(await scheduler.commit(proposal.pending,key),/agendada/);assert.equal(fixture.controls.inserted,1);
    eventId=[...fixture.records.keys()][0];assert.equal(readAppointmentStatus(fixture.records.get(eventId)!).appointmentStatus,"waiting");
    await scheduler.commit(proposal.pending,key);assert.equal(fixture.controls.inserted,1);
  });
  await t.test("outro WhatsApp não consulta nem altera a consulta",async()=>{
    assert.deepEqual((await scheduler.context(other)).appointments,[]);
    await assert.rejects(scheduler.prepare({...decision,action:"cancel",eventId},other,"other"));
    await assert.rejects(scheduler.commit(proposal.pending,other),/proposta/);
    await assert.rejects(scheduler.commit({...proposal.pending,name:"Outra pessoa"},key),/proposta/);
    await assert.rejects(scheduler.commit({...proposal.pending,proof:undefined},key),/proposta/);
    const link=await scheduler.prepare({...decision,start:later,name:"https://calendar.app.google/teste"},key,"link");
    assert.ok(!link.pending);
    assert.deepEqual(link.problem,{falta:"nome"});
    const initial=await scheduler.context(key);
    const changed={...decision,action:"cancel" as const,eventId,visibleVersions:[{id:eventId,etag:"old"}]};
    await assert.rejects(scheduler.prepare(changed,key,"stale-version"),{statusCode:409});
    const near=whatsappOwner(settings.identitySecret,"551187654321");
    assert.deepEqual((await scheduler.context(near)).appointments,[]);
    await assert.rejects(scheduler.prepare({...decision,action:"reschedule",eventId,start:later},near,"near"));
    // Pedido sobre outra pessoa nunca alcança a única consulta de quem escreve.
    for(const name of ["Bia Neblina","Bia","Paciente Neblina"]){
      const stranger=await scheduler.context(key,{name,said:"cancela a consulta de "+name});
      assert.equal(stranger.otherName,true,name);assert.deepEqual(stranger.appointments,[],name);
    }
    for(const name of [null,"Paciente","paciente ficticio","Paciente Fictício da Silva"]) assert.deepEqual((await scheduler.context(key,{name})).appointments.map(e=>[e.id,e.patient]),[[eventId,"Paciente"]],String(name));
    assert.match((await scheduler.prepare({...decision,action:"cancel",eventId},key,"whose")).text!,/cancelar a consulta de Paciente de /);
    const move=await scheduler.prepare({...decision,action:"reschedule",eventId,start:later},key,"move-test");
    await assert.rejects(scheduler.commit(move.pending,near));
    const family={...fixture.records.get(eventId)!,id:"family",summary:"Consulta - Bia Teste"};
    fixture.records.set(family.id,family);
    try {
      await assert.rejects(scheduler.prepare({...decision,action:"cancel",eventId:"family",visibleVersions:initial.visibleVersions},key,"snapshot"),{statusCode:409});
      const hidden=await scheduler.context(key,{said:"Quero remarcar"});
      assert.deepEqual(hidden.appointments,[]);
      assert.equal(hidden.needsName,true);
      await assert.rejects(scheduler.prepare({...decision,action:"reschedule",eventId,start:later,verifiedIds:hidden.verifiedIds},key,"blocked"),{statusCode:409});
      const said="Quero remarcar para Bia Teste";
      const verified=await scheduler.context(key,{name:"Bia Teste",said});
      assert.deepEqual(verified.appointments.map(e=>e.id),["family"]);
      // O nome precisa ter sido escrito pelo paciente, não apenas informado pela IA.
      assert.deepEqual((await scheduler.context(key,{name:"Bia Teste",said:"Quero remarcar"})).appointments,[]);
      assert.deepEqual((await scheduler.context(key,{name:null,said})).appointments,[]);
      assert.deepEqual((await scheduler.context(other,{name:"Bia Teste",said})).appointments,[]);
    } finally { fixture.records.delete(family.id); }
  });
  await t.test("agenda devolve fatos: vagas livres, motivo e próximas opções, sem expor consultas",async()=>{
    const ask=(d:object)=>scheduler.availability({site:"pelotas",firstVisit:false,from:date,until:date,...d},key) as Promise<{falta?:string;erro?:string;duracao_minutos:number;dias:{data:string;horarios:string[];expediente?:string[]}[];ha_mais_dias?:boolean;periodo_pedido:{motivo:string;expediente?:string[]}[];proximas_opcoes:{data:string;horarios:string[]}[]}>;
    const day=await ask({});
    assert.equal(day.dias.length,1);
    assert.ok(!day.dias[0].horarios.includes("09:00"),"horário ocupado não aparece");
    assert.ok(day.dias[0].horarios.includes("17:00")&&!day.dias[0].horarios.includes("17:30"));
    assert.deepEqual(day.dias[0].expediente,["09:00 às 18:00"]);
    assert.doesNotMatch(JSON.stringify(day),/fictício|draPatientKey|etag|"id"|America/);
    assert.deepEqual((await ask({period:"afternoon"})).dias[0].horarios,["12:00","13:00","14:00","15:00","16:00","17:00"]);
    const night=await ask({period:"evening"});
    assert.deepEqual(night.dias,[]);assert.ok(night.proximas_opcoes.length,"sem o turno pedido, traz alternativas");
    assert.equal((await ask({firstVisit:true})).duracao_minutos,90);
    assert.equal((await ask({from:undefined,until:undefined})).ha_mais_dias,true);
    const far=await ask({from:datePlus(date,300),until:datePlus(date,300)});
    assert.match(far.periodo_pedido[0].motivo,/fora do período/);assert.ok(far.proximas_opcoes.length);
    assert.equal((await ask({site:null})).falta,"cidade");
    assert.equal((await ask({firstVisit:null})).falta,"primeira_consulta");
    assert.ok((await ask({from:"2026-02-31"})).erro);
    for(const [start,problem] of [[date+"T20:00",/não está livre/],[date+"T17:30",/não está livre/],[date+"T28:60",/data real/],[datePlus(date,300)+"T10:00",/fora do período/]] as const){
      const refused=await scheduler.prepare({...decision,start},key,"refused");
      assert.equal(refused.pending,undefined);assert.match(JSON.stringify(refused.problem),problem);
    }
    assert.ok(!(await ask({eventId})).dias[0].horarios.includes("08:00"));
    assert.ok((await ask({eventId})).dias[0].horarios.includes("09:00"),"remarcar não esbarra na própria consulta");
    await assert.rejects(scheduler.availability({eventId},other),{statusCode:409});
  });
  await t.test("confirma, remarca e cancela usando status privado sem excluir",async()=>{
    const confirm=await scheduler.prepare({...decision,action:"confirm",eventId},key,"confirm");await scheduler.commit(confirm.pending,key);
    assert.equal(readAppointmentStatus(fixture.records.get(eventId)!).appointmentStatus,"confirmed");
    const move=await scheduler.prepare({...decision,action:"reschedule",eventId,start:later},key,"move");await scheduler.commit(move.pending,key);
    assert.equal(readAppointmentStatus(fixture.records.get(eventId)!).appointmentStatus,"waiting");
    const cancel=await scheduler.prepare({...decision,action:"cancel",eventId},key,"cancel");await scheduler.commit(cancel.pending,key);
    assert.equal(readAppointmentStatus(fixture.records.get(eventId)!).appointmentStatus,"cancelled");assert.equal(fixture.records.get(eventId)!.transparency,"transparent");
  });
  await t.test("HML-01 mudar fuso invalida a proposta e atualiza o contexto sem abrir o painel",async()=>{
    const p=await scheduler.prepare(decision,key,"changed-zone");
    const zone=fixture.choice.timeZone;
    const before=structuredClone(fixture.records);
    fixture.choice.timeZone="UTC";
    await assert.rejects(scheduler.commit(p.pending,key),/agenda ou suas regras mudaram/);
    assert.equal((await scheduler.context(key)).timeZone,"UTC");
    fixture.choice.timeZone=zone;
    assert.equal((await scheduler.context(key)).timeZone,zone);
    assert.deepEqual(fixture.records,before);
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
  const runtime=testRuntime(services);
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
  await t.test("resposta com condição encerra a proposta, a assistente prepara outra e só o aceite grava",async()=>{
    const from="5511987654123";
    nextDecision={...decision,start:date+"T13:00"};
    const before=fixture.controls.inserted;
    const ask=await queue("Quero marcar às 13h, meu nome é Paciente fictício","ask-book",from);const proposed=await runtime.process(ask.id!);assert.match(proposed.text!,/confirma/);assert.equal(fixture.controls.inserted,before);
    nextDecision={...decision,start:date+"T16:00"};
    const hold=await queue("sim mas só se for às 16h",randomUUID(),from);
    assert.match((await runtime.process(hold.id!)).text!,/Você confirma.*16:00/s);
    const state=JSON.parse(inputs.at(-1)!.input).estado.proposta_anterior;
    assert.equal(state.inicio,date+"T13:00");assert.match(state.situacao,/nada foi gravado/);
    assert.equal(fixture.controls.inserted,before);
    nextDecision=none;
    const yes=await queue("poder se ss","yes-book",from);assert.match((await runtime.process(yes.id!)).text!,/agendada.*16:00/);assert.equal(fixture.controls.inserted,before+1);await runtime.process(yes.id!);assert.equal(fixture.controls.inserted,before+1);
    const again=await queue("sim",randomUUID(),from);
    assert.equal((await runtime.process(again.id!)).text,"Resposta fictícia");assert.equal(fixture.controls.inserted,before+1);
  });
  await t.test("mudar de assunto encerra a proposta e um sim posterior não grava",async()=>{
    const from="5511987654123",before=fixture.controls.inserted;
    nextDecision={...decision,start:date+"T14:00"};
    const ask=await queue("Marca às 14h para Paciente fictício",randomUUID(),from);assert.match((await runtime.process(ask.id!)).text!,/confirma/);
    nextDecision=none;
    const side=await queue("Tem 2 vagas de estacionamento?",randomUUID(),from);await runtime.process(side.id!);
    const yes=await queue("sim",randomUUID(),from);assert.equal((await runtime.process(yes.id!)).text,"Resposta fictícia");
    assert.equal(fixture.controls.inserted,before);
  });
  await t.test("duas pessoas na mesma mensagem: consultas independentes, uma confirmação por vez e continuação",async()=>{
    const from="5511987654322",wed=datePlus(date,5),before=fixture.controls.inserted;
    let used:unknown[]=[];
    const pair=testRuntime({...services,aiProvider:{model:"casal",async generate(input:AiInput){
      const call=(name:string,args:object)=>input.tools!.find(tool=>tool.name===name)!.run(args);
      const recorded=JSON.parse(input.input).estado.acabou_de_gravar;
      if(recorded){
        assert.equal(recorded.ainda_falta,"marcar o marido Paulo Teste no Cassino");
        assert.deepEqual(await call("preparar_agendamento",{nome:"Paulo Teste",cidade:"cassino",primeira_consulta:true,inicio:wed+"T09:00",depois_de_confirmar:null}).then(value=>(value as {preparado:boolean}).preparado),true);
        return JSON.stringify({mensagem:"Agora a do seu marido.",passar_para_doutora:false,situacao:""});
      }
      const search={de:null,ate:null,turno:null,consulta:null};
      const own=await call("buscar_horarios",{...search,cidade:"pelotas",primeira_consulta:false});
      const spouse=await call("buscar_horarios",{...search,cidade:"cassino",primeira_consulta:true});
      const first=await call("preparar_agendamento",{nome:"Marina Teste",cidade:"pelotas",primeira_consulta:false,inicio:date+"T12:00",depois_de_confirmar:"marcar o marido Paulo Teste no Cassino"});
      const second=await call("preparar_agendamento",{nome:"Paulo Teste",cidade:"cassino",primeira_consulta:true,inicio:wed+"T09:00",depois_de_confirmar:null});
      const invented=await call("preparar_agendamento",{nome:"Nome Inventado",cidade:"pelotas",primeira_consulta:false,inicio:date+"T12:00",depois_de_confirmar:null});
      used=[own,spouse,first,second,invented];
      return JSON.stringify({mensagem:"Começo pela sua.",passar_para_doutora:false,situacao:""});
    }}});
    const q=await queue("Marina Teste em Pelotas, e meu marido Paulo Teste no Cassino",randomUUID(),from);
    const proposed=await pair.process(q.id!);
    assert.match(proposed.text!,/^Começo pela sua\.\n\nVocê confirma.*Marina Teste\?$/s);
    assert.match(JSON.stringify(used[0]),/"cidade":"Pelotas","duracao_minutos":60/);
    assert.match(JSON.stringify(used[1]),/"cidade":"Cassino","duracao_minutos":90/);
    assert.match(JSON.stringify(used[3]),/uma por vez/i);
    assert.deepEqual((used[4] as {falta:string}).falta,"nome");
    const yes=await queue("sim",randomUUID(),from);
    assert.match((await pair.process(yes.id!)).text!,/agendada.*\n\nAgora a do seu marido\.\n\nVocê confirma.*Paulo Teste\?$/s);
    assert.equal(fixture.controls.inserted,before+1);
    const both=await queue("sim",randomUUID(),from);
    // Sem outro WhatsApp cadastrado para avisar a doutora, o Cassino não é gravado.
    assert.match((await pair.process(both.id!)).text!,/Não consegui concluir a reserva no Cassino/);
    assert.equal(fixture.controls.inserted,before+1);
  });
  await t.test("Cassino toda quarta, primeira consulta e aviso após confirmação",async()=>{
    const wed=datePlus(date,5), from="5511987654123";
    assert.deepEqual((await scheduler.prepare({...decision,site:null},key,"city")).problem,{falta:"cidade"});
    assert.deepEqual((await scheduler.prepare({...decision,firstVisit:null},key,"type")).problem,{falta:"primeira_consulta"});
    for(const day of [wed,datePlus(wed,7)]) {
      const blocked=await scheduler.prepare({...decision,start:day+"T09:00"},key,"blocked");
      assert.equal(blocked.pending,undefined);
      assert.match(JSON.stringify(blocked.problem),/atendimento é em Cassino/);
    }
    const cycle={...policy,cassinoAnchor:wed,firstVisitMinutes:105};
    await database.automationSettings.update({where:{id:"clinic"},data:{policy:cycle}});
    try {
      const request={site:"cassino" as const,firstVisit:true,from:wed,until:wed};
      const slots=JSON.stringify(await scheduler.availability(request,key));
      assert.match(slots,/"duracao_minutos":105.*quarta-feira/);
      assert.doesNotMatch(slots,/quinzenal|alternada|15 em 15/i);
      const off=datePlus(wed,7);
      assert.equal((await scheduler.prepare({...decision,...request,start:off+"T09:00"},key,"off")).pending,undefined);
      assert.ok((await scheduler.prepare({...decision,start:off+"T09:00"},key,"other")).pending);
    } finally {
      await database.automationSettings.update({where:{id:"clinic"},data:{policy}});
    }
    const visit={...decision,site:"cassino" as const,firstVisit:true,start:wed+"T09:00"};
    assert.equal((await scheduler.prepare({...visit,start},key,"wrong")).pending,undefined);
    await database.handoffAlert.create({data:{phone:"5521912345678"}});
    try{
      nextDecision=visit;
      const ask=await queue("Primeira consulta no Cassino, Paciente fictício",randomUUID(),from);
      const proposed=await runtime.process(ask.id!);
      assert.match(proposed.text!,/90 minutos, no Cassino/);
      assert.equal(proposed.alert,undefined);
      const yes=await queue("sim",randomUUID(),from), result=await runtime.process(yes.id!);
      assert.match(result.text!,/agendada/);
      assert.equal(result.alert?.number,"5521912345678");
      assert.match(result.alert!.text,/Cassino.*90 min/);
      assert.doesNotMatch(result.alert!.text,/Paciente fictício/);
      const event=[...fixture.records.values()].find(e=>e.extendedProperties?.private?.draSite==="cassino")!;
      assert.equal(Date.parse(event.end.dateTime!)-Date.parse(event.start.dateTime!),90*60000);
      fixture.records.delete(event.id);
    } finally {
      await database.handoffAlert.deleteMany();
      nextDecision=none;
    }
  });
  await t.test("HML-04 e HML-06: urgência e reclamação encaminham sem consultar a agenda, mesmo que a IA não marque a urgência",async()=>{
    const before=calls, queries=usedCalendars.length;
    for(const text of ["Tô com muita dor e o rosto inchado","Que atendimento horrível!"]){
      const q=await queue(text);
      const result=await runtime.process(q.id!);
      assert.equal(result.handoff,true);
      assert.ok(result.text!.endsWith(snapshot.assistant!.handoffMessage));
      assert.equal(calls,before+(text.includes("horrível")?2:1));
      assert.equal(usedCalendars.length,queries);
      await database.whatsappHandoff.deleteMany();
    }
  });
  await t.test("mensagem de risco avisa a doutora uma vez, sem pausar nem contar ao paciente, e não esconde encaminhamento comum",async()=>{
    const from="5511987654322",text="Sinto muito. Ligue para o CVV, 188, ou para o 192 se houver risco imediato.";
    const alertWas=await database.handoffAlert.findUnique({where:{id:"clinic"}});
    await database.handoffAlert.upsert({where:{id:"clinic"},create:{id:"clinic",phone:"5521912345678"},update:{phone:"5521912345678"}});
    let crisis=true;const states:Record<string,unknown>[]=[];
    const care=testRuntime({...services,aiProvider:{model:"risco",async generate(input:AiInput){
      states.push(JSON.parse(input.input).estado);
      return JSON.stringify({mensagem:crisis?text:"",passar_para_doutora:!crisis,situacao:"",risco_de_vida:crisis});
    }}});
    const say=async(message:string)=>care.process((await queue(message,randomUUID(),from)).id!);
    try{
      for(const pauseEnabled of [true,false]){
        await database.whatsappHandoff.deleteMany();crisis=true;
        await database.handoffSettings.upsert({where:{id:"clinic"},create:{id:"clinic",pauseEnabled},update:{pauseEnabled}});
        const first=await say("não aguento mais viver");
        assert.equal(first.text,text);assert.equal(first.handoff,undefined);
        assert.equal(first.alert?.number,"5521912345678");
        assert.match(first.alert!.text,/atenção o quanto antes/);assert.doesNotMatch(first.alert!.text,/viver|188|CVV|morr/i);
        // A assistente segue respondendo, sem repetir o aviso.
        const again=await say("é sério");
        assert.equal(again.text,text);assert.equal(again.alert,undefined);
        assert.notEqual(states.at(-1)?.ja_encaminhado,true);
        crisis=false;
        const normal=await say("quero falar com a doutora");
        assert.equal(normal.handoff,true);assert.ok(normal.alert);
      }
      assert.doesNotMatch(JSON.stringify(await database.whatsappHandoff.findMany()),/viver|CVV/);
    }finally{
      await database.whatsappHandoff.deleteMany();await database.handoffSettings.deleteMany();
      if(!alertWas)await database.handoffAlert.deleteMany();else await database.handoffAlert.update({where:{id:"clinic"},data:{phone:alertWas.phone}});
    }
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
  await t.test("somente a doutora renova a pausa manual, eco do bot não renova e inatividade libera a próxima resposta",async()=>{
    const from="5511987654321";
    const where={phoneKey:"551187654321"};
    const first=await database.whatsappHandoff.findUniqueOrThrow({where});
    assert.ok(first.lastMessageAt);
    assert.equal(first.resumeAt.getTime()-first.lastMessageAt.getTime(),600000);
    const echo=async(messageId:string)=>{
      const message=await runtime.enqueue({from,fromMe:true,messageId});
      await database.automationMessage.update({where:{id:message.id},data:{availableAt:new Date(0)}});
      await runtime.process(message.id!);
    };
    await database.handoffSettings.upsert({where:{id:"clinic"},create:{pauseEnabled:false},update:{pauseEnabled:false}});
    await echo("doctor-again");
    const second=await database.whatsappHandoff.findUniqueOrThrow({where});
    assert.ok(second.resumeAt>first.resumeAt);
    assert.equal(second.id,first.id);
    const sent=await database.automationMessage.findFirstOrThrow({where:{state:"sent",result:{path:["sentMessageId"],equals:"bot-echo"}}});
    await database.automationMessage.update({where:{id:sent.id},data:{result:{sentMessageId:"another-echo"}}});
    await echo("another-echo");
    assert.equal((await database.whatsappHandoff.findUniqueOrThrow({where})).resumeAt.getTime(),second.resumeAt.getTime());
    assert.equal((await runtime.process((await queue("Já voltou?",randomUUID(),from)).id!)).action,"ignore");
    assert.equal((await database.whatsappHandoff.findUniqueOrThrow({where})).resumeAt.getTime(),second.resumeAt.getTime());
    await database.handoffSettings.update({where:{id:"clinic"},data:{pauseEnabled:true}});
    await database.whatsappHandoff.update({where,data:{resumeAt:new Date(0)}});
    assert.equal((await runtime.process((await queue("Oi de novo")).id!)).action,"reply");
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
    // A lista do painel substitui a do servidor, inclusive quando fica vazia.
    const tests=await put({...all,policy:{...policy,audience:"test",testNumbers:[from]}});assert.equal(tests.statusCode,200);
    assert.deepEqual(tests.json().policy.testNumbers,[from]);
    const stored=()=>database.automationSettings.findUniqueOrThrow({where:{id:"clinic"}});
    assert.equal(runtime.allowed(await stored(),from),true);assert.equal(runtime.allowed(await stored(),"5511987654321"),false);
    const none=await put({...all,revision:tests.json().revision,policy:{...policy,audience:"test",testNumbers:[]}});assert.equal(none.statusCode,200);
    assert.equal(runtime.allowed(await stored(),"5511987654321"),false);
    all.revision=none.json().revision;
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
      const api=testRuntime({...services,aiProvider:{model:"fixture",async generate(){
        if(fault==="json")return "{";
        if(fault==="429")throw new AccessError(429,"private");
        throw new Error("timeout");
      }}});
      const job=await api.enqueue({from,text:"Oi",messageId:fault,panelFailure:fault==="ingress"});
      await database.automationMessage.update({where:{id:job.id},data:{availableAt:new Date(0)}});
      const result=await api.process(job.id!,fault==="process");
      assert.ok(result.alert?.id);assert.match(result.text!,/Não consegui/);
      assert.equal((await api.plan(job.id!,"retry")).operation,"deliver");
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
      const key=whatsappOwner(settings.identitySecret,from);
      const session=await database.automationSession.findUniqueOrThrow({where:{key}});
      assert.ok(JSON.stringify(session.history).includes("paciente-"+i));
      assert.ok(!JSON.stringify(session.history).includes("paciente-"+(1-i)));
    }
  });
  const commandFor=async(text:string,from="5511987654590")=>{
    const q=await queue(text,randomUUID(),from);
    const p=await runtime.plan(q.id!,"parent-1");
    assert.ok("commandId" in p);
    assert.deepEqual(Object.keys(p).sort(),["commandId","operation","phase","protocolVersion","runId"]);
    return p;
  };
  await t.test("histórico evita nova saudação até vencerem 24 horas de inatividade",async()=>{
    const from="5511987654563";
    const api=testRuntime({...services,aiProvider:{model:"fixture",async generate(input){
      assert.equal(input.instructions.includes(greeting),!JSON.parse(input.input).conversa.some((m:{role:string})=>m.role==="assistant"));
      return JSON.stringify({mensagem:"Olá! Resposta.",passar_para_doutora:false,situacao:""});
    }}});
    const ask=async()=>api.process((await queue("Oi",randomUUID(),from)).id!);
    assert.equal((await ask()).text,"Olá! Resposta.");
    const sessionKey=whatsappOwner(settings.identitySecret,from);
    const session=await database.automationSession.findUniqueOrThrow({where:{key:sessionKey}});
    assert.ok(Math.abs(session.expiresAt.getTime()-Date.now()-86400000)<10000);
    assert.equal((await ask()).text,"Resposta.");
    await database.automationSession.update({where:{key:sessionKey},data:{expiresAt:new Date(0)}});
    assert.equal((await ask()).text,"Olá! Resposta.");
  });
  await t.test("cancelar ou remarcar fora do prazo abre pausa e preserva a consulta, mesmo sem nova data",async()=>{
    const previous=schedulingPolicySchema.parse((await database.automationSettings.findUniqueOrThrow({where:{id:"clinic"}})).policy);
    await database.automationSettings.update({where:{id:"clinic"},data:{policy:{...previous,cancellationNoticeHours:120}}});
    try {
      for (const [i,action] of ["cancel","reschedule"].entries()) {
        const from="551198765456"+(i+1);
        const sessionKey=whatsappOwner(settings.identitySecret,from);
        const booking=await scheduler.prepare({...decision,start:datePlus(date,-1)+"T"+(13+i)+":00"},sessionKey,randomUUID());
        await scheduler.commit(booking.pending,sessionKey);
        const event=[...fixture.records.values()].find(e=>e.extendedProperties?.private?.draPatientKey===sessionKey)!;
        const original=structuredClone(event);
        nextDecision={...decision,action,eventId:"consulta_1",start:""};
        const h=await commandFor(i?"Mesmo fora do prazo quero remarcar":"Quero cancelar",from);
        assert.equal(h.operation,"handoff");
        await runtime.execute(h,"transfer");
        await runtime.finalize(h);
        const job=await database.automationMessage.findUniqueOrThrow({where:{id:h.runId}});
        assert.match(JSON.stringify(job.result),/menos de 120h/);
        assert.equal(await database.whatsappHandoff.count({where:{phone:from}}),1);
        assert.deepEqual(fixture.records.get(event.id),original);
      }
    } finally {
      await database.automationSettings.update({where:{id:"clinic"},data:{policy:previous}});
    }
  });
  // Proposta feita na conversa e aceita: o comando de gravação fica pronto para o filho do n8n.
  const acceptedFor=async(from:string,choice:Partial<typeof decision>={})=>{
    nextDecision={...decision,...choice};
    const prep=await commandFor("Solicitação de Paciente fictício",from);
    assert.equal(prep.operation,"direct");
    await runtime.finalize(prep);
    nextDecision=none;
    return commandFor("Sim",from);
  };
  await t.test("planejar não executa e o filho não pode trocar fase, comando ou remetente",async()=>{
    const before=fixture.controls.inserted;
    const p=await acceptedFor("5511987654590",{start:datePlus(date,1)+"T10:00"});
    assert.equal(p.phase,"commit");
    assert.equal(fixture.controls.inserted,before);
    assert.deepEqual(await runtime.plan(p.runId,"retry"),p);
    await assert.rejects(runtime.finalize(p));
    await assert.rejects(runtime.execute({...p,operation:"cancel"},"child"));
    await assert.rejects(runtime.execute({...p,phase:"read"},"child"));
    await assert.rejects(runtime.execute({...p,commandId:randomUUID()},"child"));
    const request=(payload:object)=>app.inject({method:"POST",url:"/api/v1/automation/whatsapp/commands/"+p.commandId+"/execute",headers:{authorization:"Bearer "+token},payload});
    assert.equal((await request({...p,childId:"child",from:"5511987654591"})).statusCode,400);
    await database.automationCommand.update({where:{runId:p.runId},data:{leaseUntil:new Date(Date.now()+30000)}});
    await assert.rejects(runtime.execute(p,"busy"));
    await database.automationCommand.update({where:{runId:p.runId},data:{leaseUntil:new Date(0)}});
    const n=calls;
    const done=await runtime.execute(p,"child");
    assert.equal(done.outcome,"success");
    assert.deepEqual(await runtime.execute(p,"retry"),done);
    assert.equal((await runtime.finalize(p)).operation,"deliver");
    assert.equal((await runtime.finalize(p)).operation,"deliver");
    assert.equal(calls,n);
    assert.equal(fixture.controls.inserted,before+1);
  });
  await t.test("cada Sim volta ao filho da proposta, com recuperação após timeout de escrita",async()=>{
    const from="5511987654592";
    const before=fixture.controls.inserted;
    let target="";
    for(const action of ["book","confirm","reschedule","cancel"]){
      nextDecision={...decision,action,start:datePlus(date,1)+(action==="reschedule"?"T17:00":"T16:00")};
      const prep=await commandFor("Solicitação "+action+" de Paciente fictício",from);
      assert.equal(prep.phase,"direct");
      await runtime.finalize(prep);
      const n=calls;
      const commit=await commandFor("Sim",from);
      assert.equal(commit.phase,"commit");assert.equal(commit.operation,action);
      assert.equal(fixture.controls.inserted,before+(action==="book"?0:1));
      if(action==="book")fixture.controls.failAfterInsert=true;
      else fixture.controls.failAfterUpdate=true;
      const attempts=await Promise.allSettled([runtime.execute(commit,"commit"),runtime.execute(commit,"retry")]);
      assert.ok(attempts.some(r=>r.status==="fulfilled"&&r.value.outcome==="success"));
      assert.equal((await runtime.execute(commit,"replay")).outcome,"success");
      await runtime.finalize(commit);
      assert.equal(calls,n);assert.equal(fixture.controls.inserted,before+1);
      if(!target)target=[...fixture.records.values()].find(e=>e.extendedProperties?.private?.draPatientKey===whatsappOwner(settings.identitySecret,"5511987654592"))!.id;
      const ev=fixture.records.get(target)!;
      assert.equal(readAppointmentStatus(ev).appointmentStatus,action==="confirm"?"confirmed":action==="cancel"?"cancelled":"waiting");
      if(action==="cancel")assert.equal(ev.transparency,"transparent");
    }
  });
  await t.test("troca de agenda e intervenção manual invalidam a fase pendente",async()=>{
    const p=await acceptedFor("5511987654593",{start:datePlus(date,1)+"T11:00"});
    await database.calendarConnection.update({where:{id:"clinic"},data:{generation:randomUUID()}});
    assert.equal((await runtime.execute(p,"child")).outcome,"stale");
    await runtime.finalize(p);
    const from="5511987654594";
    const h=await commandFor("Quero falar com a doutora",from);
    assert.equal(h.operation,"handoff");
    assert.equal(await database.whatsappHandoff.count({where:{phone:from}}),0);
    const echo=await runtime.enqueue({from,fromMe:true,messageId:"manual-while-pending"});
    await database.automationMessage.update({where:{id:echo.id},data:{availableAt:new Date(0)}});
    await runtime.plan(echo.id!,"echo");
    await assert.rejects(runtime.execute(h,"too-late"));
    assert.equal((await database.whatsappHandoff.findFirstOrThrow({where:{phone:from}})).reason,"Intervenção manual pelo celular");
  });
  await t.test("erro de vínculo abre pausa apenas após o filho de encaminhamento",async()=>{
    const from="5511987654517";
    const booked=await acceptedFor(from,{start:datePlus(date,1)+"T12:00"});
    await runtime.execute(booked,"book");await runtime.finalize(booked);
    const first=await acceptedFor(from,{action:"cancel" as "book"});
    const own=[...fixture.records.values()].find(e=>e.extendedProperties?.private?.draPatientKey===whatsappOwner(settings.identitySecret,from))!;
    fixture.records.delete(own.id);
    assert.equal((await runtime.execute(first,"unlinked")).outcome,"handoff");
    const second=await runtime.finalize(first);
    assert.ok("commandId" in second&&second.operation==="handoff");
    assert.equal(await database.whatsappHandoff.count({where:{phone:from}}),0);
    await assert.rejects(runtime.execute(first,"replay"));
    await runtime.execute(second,"transfer");
    await runtime.finalize(second);
    assert.equal(await database.whatsappHandoff.count({where:{phone:from}}),1);
  });
  await t.test("alterar regras ou ignorar entre fases impede a entrega e a execução",async()=>{
    const from="5511987654518";
    const waiting=await acceptedFor(from,{start:datePlus(date,1)+"T13:00"});
    const old=await database.automationSettings.findUniqueOrThrow({where:{id:"clinic"}});
    const policy=old.policy as Record<string,unknown>;
    const update=async (numbers:string[])=>database.automationSettings.update({where:{id:"clinic"},data:{
      revision:{increment:1},policy:JSON.parse(JSON.stringify({...policy,ignoredNumbers:numbers}))
    }});
    const before=usedCalendars.length;
    await update([from]);
    assert.equal((await runtime.execute(waiting,"ignored")).outcome,"stale");
    assert.equal(usedCalendars.length,before);
    assert.equal((await runtime.finalize(waiting)).operation,"ignore");
    await update([]);
    await database.automationSession.deleteMany({where:{key:whatsappOwner(settings.identitySecret,from)}});
    const executed=await commandFor("Horários",from);
    await update([]);
    assert.equal((await runtime.finalize(executed)).operation,"ignore");
  });
  await t.test("conversa sem assunto de agenda não consulta o Google e uma busca faz uma única leitura",async()=>{
    const from="5511987654519";
    const measure=async(text:string)=>{const n=calls,g=usedCalendars.length;const r=await runtime.process((await queue(text,randomUUID(),from)).id!);return {text:r.text,ai:calls-n,lists:usedCalendars.length-g};};
    nextDecision=none;
    assert.deepEqual(await measure("Oi"),{text:"Resposta fictícia",ai:1,lists:0});
    nextDecision={...decision,action:"availability",date};
    const found=await measure("Horários?");
    assert.deepEqual([found.ai,found.lists],[1,1]);assert.match(found.text!,/"dias"/);
    nextDecision=none;
  });
  await t.test("agenda fora do ar vira orientação à assistente, sem derrubar a conversa",async()=>{
    await database.calendarConnection.update({where:{id:"clinic"},data:{needsReconnect:true}});
    try{
      nextDecision={...decision,action:"availability",date};
      const r=await runtime.process((await queue("Tem horário?",randomUUID(),"5511987654519")).id!);
      assert.match(r.text!,/agenda indisponivel/);assert.equal(r.handoff,undefined);
      assert.doesNotMatch(r.text!,/painel|conectada/);
    }finally{nextDecision=none;await database.calendarConnection.update({where:{id:"clinic"},data:{needsReconnect:false}});}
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
    const restarted=testRuntime(services);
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
  if(process.env.TEST_WORKFLOW_E2E==="true")await t.test("cinco filhos com API real, consultas na conversa, quatro confirmações e Google isolado",async()=>{
    const {runWorkflow}=await import(new URL("../../../scripts/test-complete-workflows.mjs",import.meta.url).href);
    const day=datePlus(date,2);
    const ops=["book","confirm","reschedule","cancel"] as const;
    const targets:string[]=[];
    for(const [index,action] of ops.entries()){
      const owner=whatsappOwner(settings.identitySecret,"551198765470"+(index+2));
      let eventId="";
      if(action!=="book"){
        const prep=await scheduler.prepare({...decision,start:day+"T"+(10+index)+":00"},owner,"seed-"+action);
        await scheduler.commit(prep.pending,owner);
        eventId=[...fixture.records.values()].find(e=>e.extendedProperties?.private?.draPatientKey===owner)!.id;
        targets.push(eventId);
      }
      const prep=await scheduler.prepare({...decision,action,eventId,start:day+(action==="book"?"T14:00":"T15:00")},owner,"seven-"+action);
      assert.ok(prep.pending);
      await database.automationSession.create({data:{key:owner,history:[],pending:prep.pending,expiresAt:new Date(Date.now()+600000)}});
    }
    const inserted=fixture.controls.inserted;
    const baseline=usedCalendars.length;
    const startTime=Date.now();
    let count=0;
    const ai={model:"fake",async generate(input:AiInput){
      count++;
      return agendaModel(input,{...decision,action:input.input.includes("Ver horários")?"availability":"list",date:day});
    }};
    const panel=createApp({logger:false,checkDatabase:async()=>{},authServices:{...services,aiProvider:ai}});
    try{
      const calls=await runWorkflow({seven:true,panel:(url:string,payload:object)=>panel.inject({
        method:"POST",url,headers:{authorization:"Bearer "+token},payload,
      })});
      const executed=calls.filter((c:{path:string})=>c.path.endsWith("/execute"));
      assert.equal(executed.filter((c:{body:{phase:string}})=>c.body.phase==="commit").length,4);
      const records=await database.automationCommand.findMany({where:{runId:{in:executed.map((c:{body:{runId:string}})=>c.body.runId)}}});
      assert.equal(new Set(records.map(c=>c.parentId)).size,1);
      assert.equal(new Set(records.map(c=>c.childId)).size,5);
      assert.equal(fixture.controls.inserted,inserted+1);
      assert.equal(readAppointmentStatus(fixture.records.get(targets[0])!).appointmentStatus,"confirmed");
      assert.equal(readAppointmentStatus(fixture.records.get(targets[1])!).appointmentStatus,"waiting");
      assert.equal(fixture.records.get(targets[2])!.transparency,"transparent");
      assert.equal(count,3); // duas consultas e o pedido para falar com a doutora, que a IA interpreta
      t.diagnostic(JSON.stringify({children:records.length,classifications:count,eventLists:usedCalendars.length-baseline,elapsedMs:Date.now()-startTime}));
    }finally{await panel.close();}
  });
  await t.test("limites por minuto e 24h com entradas simultâneas e ecos",async()=>{
    for(const [from,total] of [["5511987654455",12],["5511987654466",150]] as const){
      const key=whatsappOwner(settings.identitySecret,from);
      await database.automationMessage.createMany({data:Array.from({length:total-1},()=>({id:randomBytes(32).toString("hex"),sessionKey:key,state:"sent",payload:{},createdAt:new Date(Date.now()-(total===150?120000:0)),expiresAt:new Date(Date.now()+100000),availableAt:new Date(0)}))});
      const echo=await runtime.enqueue({from,fromMe:true,messageId:"eco"});
      await database.automationMessage.update({where:{id:echo.id},data:{state:"echoed"}});
      const jobs=await Promise.all([queue("Olá","a",from),queue("Oi","b",from)]);
      assert.equal(jobs.filter(job=>job.accepted).length,1);
      assert.equal(await database.automationMessage.count({where:{sessionKey:key,state:"limited"}}),0);
      assert.equal(await database.automationMessage.count({where:{sessionKey:key,state:"queued"}}),1);
    }
  });
  const postSafety=async(path:string,payload:object={})=>{
    const res=await app.inject({method:"POST",url:"/api/v1/automation/whatsapp/"+path,headers:{authorization:"Bearer "+token},payload});
    assert.equal(res.statusCode,200);
    return res.json();
  };
  await t.test("interrupção persiste sem guardar o pedido e invalida entrega pronta",async()=>{
    for(const text of ["Não quero receber mensagens.", "Pare de me mandar mensagens.", "Remova meu número."])assert.equal(stopRequest(text),"all");
    assert.equal(stopRequest("Não quero cancelar minha consulta"),null);
    const from="5511987654511";
    const id=whatsappOwner(settings.identitySecret,"5511987654511");
    const ready=await queue("Oi",randomUUID(),from);
    await runtime.process(ready.id!);
    assert.equal((await queue("Remova meu número.",randomUUID(),from)).accepted,false);
    assert.equal(await optedOut(database,id),true);
    assert.equal((await postSafety("delivery/"+ready.id+"/claim")).action,"ignore");
    assert.equal((await testRuntime(services).enqueue({from,text:"Oi",messageId:randomUUID()})).accepted,false);
    assert.equal((await runtime.enqueue({from:"551187654511",media:"audio",messageId:randomUUID()})).accepted,false);
    assert.equal(await database.automationSession.count({where:{key:id}}),0);
    assert.ok(!JSON.stringify(await database.automationMessage.findMany({where:{sessionKey:id}})).includes("Remova"));
  });
  await t.test("opt-out só de lembretes preserva atendimento, sem desfazer bloqueio total",async()=>{
    const from="5511987654512",id=whatsappOwner(settings.identitySecret,"5511987654512");
    assert.equal((await queue("Não quero receber lembretes.",randomUUID(),from)).accepted,false);
    assert.equal(await optedOut(database,id,true),true);
    assert.equal(await optedOut(database,id),false);
    assert.equal((await queue("Gostaria de informações",randomUUID(),from)).accepted,true);
    await queue("Não quero receber mensagens.",randomUUID(),from);
    await queue("Não quero receber lembretes.",randomUUID(),from);
    assert.ok(await optedOut(database,id));
  });
  const target="5511987654513";
  const probe=(state:string)=>monitor({database,env:{...env,EVOLUTION_API_URL:"http://fixture.invalid",EVOLUTION_API_KEY:"test"},whatsappTransport:async()=>{
    if(state==="error")throw Error("fixture");
    return Response.json([{name:env.EVOLUTION_INSTANCE,connectionStatus:state}]);
  }});
  await t.test("desconexão suspende, reconexão entrega um aviso e só retoma após prazo",async()=>{
    await database.whatsappSafety.deleteMany();
    await probe("close");
    assert.equal((await queue("Oi",randomUUID(),target)).accepted,false);
    const alert=await probe("open");
    assert.ok(alert?.text.includes("pausadas"));
    assert.equal(await probe("open"),undefined);
    await postSafety("alerts/"+alert!.id+"/sent");
    const where={id:"clinic"};
    assert.equal((await database.whatsappSafety.findUniqueOrThrow({where})).notice,null);
    await database.whatsappSafety.update({where,data:{until:new Date(0)}});
    await probe("error");
    assert.equal((await queue("Oi",randomUUID(),target)).accepted,false);
    await probe("open");
    assert.equal((await queue("Oi",randomUUID(),target)).accepted,true);
    for(let i=0;i<3;i++)await probe("error");
    assert.equal((await queue("Oi",randomUUID(),target)).accepted,false);
  });
  await t.test("três falhas distintas suspendem e um erro repetido não conta duas vezes",async()=>{
    await database.whatsappSafety.deleteMany();
    for(let i=0;i<3;i++){
      const id=randomBytes(32).toString("hex");
      await database.automationMessage.create({data:{id,sessionKey:"fixture",payload:{},state:"sending",availableAt:new Date(),expiresAt:new Date(Date.now()+60000)}});
      await postSafety("error",{deliveryId:id});
      await postSafety("error",{deliveryId:id});
      const row=await database.whatsappSafety.findFirstOrThrow();
      assert.equal(Boolean(row.until),i===2);
    }
  });
  await t.test("reservas repetidas de envio e excesso de volume suspendem sem reenvio",async()=>{
    await database.whatsappSafety.deleteMany();
    const job=await queue("Oi",randomUUID(),target);
    await database.automationMessage.update({where:{id:job.id},data:{state:"sent"}});
    for(let i=0;i<3;i++)assert.equal((await postSafety("delivery/"+job.id+"/claim")).action,"ignore");
    assert.equal((await database.whatsappSafety.findFirstOrThrow()).reason,"repetição");
    await database.whatsappSafety.deleteMany();
    await database.automationMessage.createMany({data:Array.from({length:120},()=>({id:randomUUID(),sessionKey:"fixture",payload:{},state:"sent",availableAt:new Date(),expiresAt:new Date(Date.now()+60000)}))});
    assert.equal((await queue("Oi",randomUUID(),target)).accepted,false);
    assert.equal((await database.whatsappSafety.findFirstOrThrow()).reason,"volume");
  });

  await t.test("HML-10 simulador em produção agenda, remarca e cancela com WhatsApp desligado", async () => {
    const origin = "https://clinica.example.invalid";
    const production = { ...env, APP_ORIGIN: origin, NODE_ENV: "production" as const };
    const testCalendar = createCalendarFixture();
    await database.automationSettings.update({ where: { id: "clinic" }, data: { enabled: false, schedulingEnabled: true, policy } });
    await database.calendarConnection.update({ where: { id: "clinic" }, data: { calendarId: testCalendar.choice.id, needsReconnect: false, timeZone: testCalendar.choice.timeZone } });
    const server = createApp({ logger: false, checkDatabase: async () => {}, authServices: {
      ...services, env: production, auth: createAuth(database, production), calendarProvider: testCalendar.provider,
    } });
    try {
      const login = await server.inject({ method: "POST", url: "/api/v1/auth/sign-in/email", headers: { origin }, payload: { email: owner.email, password } });
      assert.equal(login.statusCode, 200);
      const raw = login.headers["set-cookie"]!;
      const cookie = (Array.isArray(raw) ? raw : [raw]).map(c => c.split(";")[0]).join("; ");
      const post = async (path: string, payload: object) => {
        const result = await server.inject({ method: "POST", url: "/api/v1/simulations" + path, headers: { origin, cookie }, payload });
        assert.ok([200,201].includes(result.statusCode), result.body);
        assert.doesNotMatch(result.body, /draPatientKey|draSimulatorKey|operationId|calendarId|pending/);
        return result.json().simulation;
      };
      let sim = await post("", { mode: "openai", versionId: version.id });
      const send = async (content: string, requestId = randomUUID()) => {
        sim = await post("/" + sim.id + "/messages", { content, revision: sim.revision, requestId });
        assert.doesNotMatch(sim.messages.at(-1).content, /simulador|simulação|Integrações|painel/i);
        return sim.messages.at(-1).content;
      };
      failure = false;
      nextDecision = { ...decision, action: "availability", date, start: "" };
      assert.match(await send("Quais horários?"), /"dias"/);
      assert.ok(inputs.at(-1)!.instructions.includes(greeting));
      await database.simulation.update({ where: { id: sim.id }, data: { updatedAt: new Date(Date.now() - 23 * 3600000) } });
      await send("E à tarde?");
      assert.ok(!inputs.at(-1)!.instructions.includes(greeting), "a conversa continua dentro de 24 horas");
      await database.simulation.update({ where: { id: sim.id }, data: { updatedAt: new Date(Date.now() - 24 * 3600000) } });
      await send("Oi de novo");
      assert.ok(inputs.at(-1)!.instructions.includes(greeting), "após 24 horas a conversa recomeça");
      assert.equal(sim.messages.length, 6);
      assert.ok(!JSON.stringify(sim).includes("startsWindow"));
      nextDecision = { ...decision };
      const proposalText = await send("Marque às 9 para Paciente fictício");
      assert.match(proposalText, /Você confirma/);
      assert.ok(!proposalText.includes(greeting));
      assert.deepEqual(sim.messages.at(-1).calendarConfirmation, { name: "Teste", timeZone: testCalendar.choice.timeZone });
      assert.equal(testCalendar.controls.inserted, 0);
      const requestId = randomUUID();
      assert.match(await send("Siiiiiuuuumm", requestId), /agendada/);
      await send("Siiiiiuuuumm", requestId);
      assert.equal(testCalendar.controls.inserted, 1);
      const [created] = testCalendar.records.values();
      assert.equal(created.summary, "Consulta - " + decision.name);
      assert.ok(created.extendedProperties?.private?.draSimulatorKey);
      assert.equal(created.extendedProperties?.private?.draPatientKey, undefined);
      assert.equal(publicAppointment(created).whatsappLinked, undefined);
      const ownChat = sim;
      sim = await post("", { mode: "openai", versionId: version.id });
      nextDecision = { ...decision, action:"list", start:"" };
      assert.match(await send("Quando é minha consulta?"),/"consultas":\[\]/);
      nextDecision = { ...decision, action:"reschedule", reference:created.id, start:later };
      assert.match(await send("Remarque às 11"),/Consulta desconhecida/);
      assert.equal(testCalendar.records.get(created.id)!.etag,created.etag);
      await database.simulation.delete({where:{id:sim.id}});
      sim = ownChat;
      nextDecision = { ...decision, action: "cancel", reference: "foreign-event" };
      assert.match(await send("Cancelar outra consulta"), /Consulta desconhecida/);
      nextDecision = { ...decision, action: "reschedule", eventId: "consulta_1", start: later };
      assert.match(await send("Remarque às 11"), /confirma/);
      assert.match(await send("sim?"), /Você confirma/, "resposta ambígua não grava");
      assert.equal(testCalendar.records.get(created.id)!.etag,created.etag);
      assert.ok(sim.messages.at(-1).calendarConfirmation);
      assert.match(await send("pd sim"), /remarcada/);
      await database.aiRequestWindow.deleteMany({ where: { userId: owner.id } });
      nextDecision = { ...decision, action: "cancel", eventId: "consulta_1" };
      assert.match(await send("Cancelar"), /confirma/);
      nextDecision = none;
      assert.equal(await send("Não"), "Resposta fictícia");
      assert.match(inputs.at(-1)!.input,/a pessoa recusou/);
      nextDecision = { ...decision, action: "cancel" };
      assert.match(await send("Cancelar"), /confirma/);
      assert.match(await send("Sim"), /cancelada/);
      assert.equal(readAppointmentStatus(testCalendar.records.get(created.id)!).appointmentStatus, "cancelled");
      await database.aiRequestWindow.deleteMany({ where: { userId: owner.id } });
      nextDecision = { ...decision };
      assert.match(await send("Marque às 9"), /Você confirma/);
      const original = sim;
      sim = await post("", { mode: "openai", versionId: version.id });
      nextDecision = { ...decision, action: "none" };
      assert.equal(await send("Sim"), "Resposta fictícia");
      await database.simulation.delete({ where: { id: sim.id } });
      sim = original;
      await database.calendarConnection.update({ where: { id: "clinic" }, data: { generation: randomUUID() } });
      assert.match(await send("Sim"), /mudaram/);
      assert.equal(testCalendar.controls.inserted, 1);
      await database.calendarConnection.update({ where: { id: "clinic" }, data: { needsReconnect: true } });
      nextDecision = { ...decision, action: "availability" };
      const unavailable = await send("Quais horários tem?");
      assert.match(unavailable, /agenda indisponivel/);
      assert.doesNotMatch(unavailable, /Integrações|painel|simulador/i);
      await database.simulation.delete({ where: { id: sim.id } });
    } finally { await server.close(); }
  });

  await t.test("HML-10 vincular telefone transfere a consulta e invalida a proposta do simulador", async () => {
    await database.automationSettings.update({ where: { id: "clinic" }, data: { enabled: true, schedulingEnabled: true, policy } });
    const connection = await database.calendarConnection.update({ where: { id: "clinic" },
      data: { calendarId: fixture.choice.id, needsReconnect: false, timeZone: fixture.choice.timeZone } });
    const simulator = createScheduling(database, env, google, "simulador");
    const simulatorKey = patientKey(settings.identitySecret, "simulation:user:" + owner.id);
    const day = datePlus(date, 4);
    const booking = await simulator.prepare({ ...decision, start: day + "T09:00" }, simulatorKey, randomUUID());
    await simulator.commit(booking.pending, simulatorKey);
    const [appointment] = (await simulator.context(simulatorKey)).appointments;
    const id = appointment.id;
    const event = () => fixture.records.get(id)!;
    const cancel = { ...decision, action: "cancel" as const, eventId: id };
    const pending = await simulator.prepare(cancel, simulatorKey, randomUUID());
    assert.equal(publicAppointment(event()).whatsappLinked, undefined);
    assert.ok(!(await scheduler.context(key)).appointments.some(item => item.id === id));
    await assert.rejects(scheduler.prepare(cancel, key, randomUUID()), { statusCode: 409 });

    const login = await app.inject({ method: "POST", url: "/api/v1/auth/sign-in/email",
      headers: { origin: env.APP_ORIGIN }, payload: { email: owner.email, password } });
    assert.equal(login.statusCode, 200);
    const cookie = [login.headers["set-cookie"]].flat().map(value => String(value).split(";")[0]).join("; ");
    const phone = "5511987654321";
    const linked = await app.inject({ method: "PUT", url: `/api/v1/calendar/events/${id}/whatsapp`,
      headers: { origin: env.APP_ORIGIN, cookie }, payload: { phone, etag: event().etag,
        connectionRevision: connection.revision, connectionGeneration: connection.generation } });
    assert.equal(linked.statusCode, 200, linked.body);
    assert.equal(linked.json().event.whatsappLinked, true);
    assert.doesNotMatch(linked.body, /draSimulatorKey|draPatientKey|5511987654321/);
    assert.ok(!JSON.stringify(event()).includes(phone));
    assert.equal(event().extendedProperties?.private?.draSimulatorKey, undefined);
    assert.equal(event().extendedProperties?.private?.draPatientKey, key);
    assert.equal(readAppointmentStatus(event()).appointmentStatus, "waiting");

    const linkedEtag = event().etag;
    await assert.rejects(simulator.commit(pending.pending, simulatorKey), { statusCode: 409 });
    await assert.rejects(simulator.prepare(cancel, simulatorKey, randomUUID()), { statusCode: 409 });
    assert.deepEqual((await simulator.context(simulatorKey)).appointments, []);
    assert.ok(!(await scheduler.context(other)).appointments.some(item => item.id === id));
    await assert.rejects(scheduler.prepare(cancel, other, randomUUID()), { statusCode: 409 });
    assert.ok((await scheduler.context(key)).appointments.some(item => item.id === id));
    const move = await scheduler.prepare({ ...decision, action: "reschedule", eventId: id, start: day + "T11:00" }, key, randomUUID());
    assert.equal(event().etag, linkedEtag);
    await scheduler.commit(move.pending, key);
    assert.equal(event().start.dateTime, move.pending!.start);
    const cancellation = await scheduler.prepare(cancel, key, randomUUID());
    await scheduler.commit(cancellation.pending, key);
    assert.equal(readAppointmentStatus(event()).appointmentStatus, "cancelled");
    assert.equal(event().transparency, "transparent");
  });
});
