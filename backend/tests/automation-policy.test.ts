import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyPolicy, schedulingPolicySchema, slotsForDay, siteOn, visitInstructions } from "../src/modules/automation/policy.js";
import { refineDecision } from "../src/modules/automation/classifier.js";
import { whatsappOwner, negative, affirmative, informationOnly, patientKey, timeReply } from "../src/modules/automation/scheduling.js";

test("pergunta informal sobre 17h30 usa a última data e oferece só a vaga livre mais próxima",()=>{
  const date="2026-12-18";
  const prior="Horários disponíveis:\n18/12/2026, 15:30\n18/12/2026, 16:30\nQual você prefere?";
  for(const content of ["Po meu nao tem as 17 e 30?", "tem às 17h30?", "tem as 17:30?"]){
    const d=refineDecision({action:"none",date:"",start:"",eventId:"",name:""},[
      {role:"assistant",content:prior},{role:"user",content}
    ],date);
    assert.equal(d.action,"availability");
    assert.equal(d.start,date+"T17:30");
  }
  const answer=timeReply(date,date,"17:30",emptyPolicy,["15:30","16:30"]);
  assert.equal(answer,"Às 17h30 não consigo, pois a consulta dura uma hora e hoje encerramos às 18h. 😊\n\nConsigo te atender às 16h30. Esse horário funciona para você?");
  assert.match(timeReply(date,date,"17:30",emptyPolicy,["15:30"]),/às 15h30/);
  assert.doesNotMatch(timeReply(date,date,"17:30",emptyPolicy,[]),/16h30|Atendemos/);
  assert.match(timeReply(date,date,"17:30",{...emptyPolicy,durationMinutes:45},[]),/45 minutos/);
  assert.match(timeReply(date,date,"07:00",emptyPolicy,[]),/começamos às 08h30/);
  assert.match(timeReply("2026-12-19",date,"11:00",emptyPolicy,[]),/Não temos atendimento amanhã/);
});

test("expediente: rejeita períodos invertidos/sobrepostos e não oferece dias sem expediente",()=>{
  assert.equal(schedulingPolicySchema.safeParse({...emptyPolicy,intervals:[{day:1,start:"12:00",end:"09:00"}]}).success,false);
  assert.equal(schedulingPolicySchema.safeParse({...emptyPolicy,intervals:[{day:1,start:"09:00",end:"12:00"},{day:1,start:"11:00",end:"13:00"}]}).success,false);
  assert.deepEqual(slotsForDay("2030-03-04","America/Sao_Paulo",{...emptyPolicy,intervals:[]},[],new Date("2030-03-01T00:00:00Z")),[]);
});
test("horários: fuso, dia inteiro, transparência, antecedência e feriados",()=>{
  const p={...emptyPolicy,minimumNoticeMinutes:0,intervals:[{day:1,start:"09:00",end:"12:00"}]};
  const now=new Date("2030-03-01T00:00:00Z");
  assert.deepEqual(slotsForDay("2030-03-04","America/Sao_Paulo",p,[],now),["2030-03-04T12:00:00.000Z","2030-03-04T13:00:00.000Z","2030-03-04T14:00:00.000Z"]);
  const allDay={id:"holiday",etag:'"x"',start:{date:"2030-03-04"},end:{date:"2030-03-05"}};
  assert.deepEqual(slotsForDay("2030-03-04","America/Sao_Paulo",p,[allDay],now),[]);
  assert.equal(slotsForDay("2030-03-04","America/Sao_Paulo",p,[{...allDay,transparency:"transparent"}],now).length,3);
  assert.deepEqual(slotsForDay("2030-03-04","America/Sao_Paulo",{...p,daysOff:["2030-03-04"]},[],now),[]);
});
test("confirmação não é inferida por IA nem por frase citada; identidade fica vinculada ao segredo",()=>{
  assert.equal(affirmative("Pode confirmar","cancel"),false);
  assert.equal(affirmative("Pode confirmar","reschedule"),false);
  assert.equal(affirmative("Pode cancelar","cancel"),true);
  assert.equal(affirmative("Sim!"),true);assert.equal(affirmative('O paciente disse "sim" mas quero outra data'),false);
  assert.equal(affirmative("sim mas às 15h"),false);
  assert.equal(affirmative("pode cancelar","book"),false);
  assert.equal(affirmative("pode agendar","cancel"),false);
  assert.equal(affirmative("Pode remarcar!","reschedule"),true);
  assert.notEqual(patientKey("secret-a","person"),patientKey("secret-b","person"));
});

test("perguntas e hipóteses não iniciam alterações da agenda",()=>{
  for (const text of ["Preciso cancelar, com quanto tempo preciso avisar?", "Qual o prazo para remarcar?", "Se eu cancelar pago algo?", "Não quero cancelar", "Quanto custa agendar?", "Estou pensando em cancelar"]) assert.equal(informationOnly(text),true,text);
  for (const text of ["Mesmo fora do prazo quero cancelar", "Remarcar consulta", "Tem horário amanhã?"]) assert.equal(informationOnly(text),false,text);
});

test("respostas curtas só confirmam uma proposta inequívoca",()=>{
  for(const answer of ["SS","simmm","sium","Siiiiiuuuumm","s","sim, por favor"]) assert.ok(affirmative(answer,"book"),answer);
  for(const answer of ["nn","naooo","n","não"]) assert.ok(negative(answer),answer);
  for(const answer of ["sim?","sim mas não","sim às 10","só se for amanhã"]) assert.ok(!affirmative(answer,"book"));
  assert.notEqual(whatsappOwner("secret","5511987654321"),whatsappOwner("secret","551187654321"));
});
test("semana seguinte, outros horários e primeira consulta",()=>{
  const base={action:"none" as const,date:"",name:"",start:"",eventId:""};
  const ask=(prior:string,content:string)=>refineDecision(base,[{role:"assistant",content:prior},{role:"user",content}],"2026-12-17");
  const week=ask("Para qual dia?","semana que vem");
  assert.equal(week.action,"availability");assert.equal(week.date,"2026-12-21");assert.equal(week.until,"2026-12-27");
  const more=ask("Horários disponíveis:\n21/12/2026, 11:00\nQual você prefere?","Que outros horários tem à tarde?");
  assert.equal(more.period,"afternoon");assert.equal(more.date,"2026-12-21");assert.deepEqual(more.shown,["21/12/2026, 11:00"]);
  assert.equal(ask("Já é paciente?","não").action,"availability");
  assert.equal(ask("","Quem está marcado para domingo?").privateQuery,true);
});

test("O período e a escolha específica da IA prevalecem sobre palavras soltas",()=>{
  const input={date:"2026-12-21",name:"Ana",start:"",eventId:""};
  const d=refineDecision({...input,action:"availability",period:"morning"},[{role:"user",content:"tarde não, prefiro cedinho"}],"2026-12-18");
  assert.equal(d.period,"morning");
  const b=refineDecision({...input,action:"book",start:"2026-12-21T14:00"},[{role:"user",content:"dos horários disponíveis quero 14h"}],"2026-12-18");
  assert.equal(b.action,"book");
  assert.ok(b.start);
});
test("A interpretação só autoriza a proposta existente com aceite inequívoco e evidência literal",async()=>{
  const {proposalReply}=await import("../src/modules/automation/proposal-reply.js");
  const pending={action:"book" as const,eventId:"",etag:"",start:"2026-12-28T17:00:00Z",name:"Ana Teste",operationId:"qa",revision:1,generation:"qa",calendarId:"qa",policyRevision:1,expiresAt:Date.now()+60000};
  const input="opa td bão? pode prosseguir";
  const result={intent:"accept",evidence:"pode prosseguir",unconditional:true};
  const fake=(data:object)=>({model:"test",async generate(req:{input:string}){
    assert.deepEqual(JSON.parse(req.input),{operation:"book",message:input});
    return JSON.stringify(data);
  }});
  assert.equal(await proposalReply(fake(result),pending,input),"accept");
  for(const change of [{evidence:"sim"},{unconditional:false},{eventId:"outra"},{intent:"maybe"}])
    assert.equal(await proposalReply(fake({...result,...change}),pending,input),"unclear");
  assert.equal(await proposalReply(fake(result),{...pending,expiresAt:0},input),"expired");
  assert.equal(await proposalReply({model:"offline",async generate(){throw new Error()}},pending,input),"unclear");
});

test("Uma negação nunca autoriza cancelar mesmo se o classificador inverter a intenção",async()=>{
  const {proposalReply,clarifyText}=await import("../src/modules/automation/proposal-reply.js");
  const pending={action:"cancel" as const,eventId:"x",etag:"1",start:"2026-12-28T17:00:00Z",name:"Ana Teste",operationId:"qa",revision:1,generation:"qa",calendarId:"qa",policyRevision:1,expiresAt:Date.now()+60000};
  for (const text of ["num quero mais","n quero","naum quero","nem pensar","sim não","sim... pera","desisti","esquece","negativo","não quero mais a consulta","nunca","deixa pra lá"]) {
    const model={model:"inverted",async generate(){return JSON.stringify({intent:"accept",unconditional:true,evidence:text})}};
    assert.notEqual(await proposalReply(model,pending,text),"accept",text);
  }
  assert.match(clarifyText("cancel"),/Mantive sua consulta/);
});

test("A busca desta semana termina no domingo mesmo se a IA não preencher a data",()=>{
  const d=refineDecision({action:"availability",date:"",week:"current",start:"",eventId:"",name:""},[{role:"user",content:"tem vaga essa semana?"}],"2026-12-18");
  assert.equal(d.date,"2026-12-18");
  assert.equal(d.until,"2026-12-20");
});

test("Confirmação de presença ambígua não cancela uma consulta",async()=>{
  const {proposalReply}=await import("../src/modules/automation/proposal-reply.js");
  const pending={action:"cancel" as const,eventId:"x",etag:"1",start:"2026-12-28T17:00:00Z",name:"Ana Teste",operationId:"qa",revision:1,generation:"qa",calendarId:"qa",policyRevision:1,expiresAt:Date.now()+60000};
  for(const intent of ["accept","decline"]){
    const text="por mim ta confirmado sim";
    assert.equal(await proposalReply({model:"mock",async generate(){return JSON.stringify({intent,unconditional:true,evidence:text})}},pending,text),"unclear");
  }
});

test("agenda antiga recebe padrão semanal e o contexto usa a alteração do painel sem telefones",()=>{
  const old=schedulingPolicySchema.parse({...emptyPolicy,cassinoDay:undefined,firstVisitMinutes:undefined});
  assert.equal(old.firstVisitMinutes,90);
  for(const date of ["2026-12-23","2026-12-30","2027-01-06"]) assert.equal(siteOn(date,old),"cassino");
  const custom={...old,cassinoDay:4,firstVisitMinutes:105,testNumbers:["5511999999999"]};
  assert.equal(siteOn("2026-12-23",custom),"pelotas");
  assert.equal(siteOn("2026-12-24",custom),"cassino");
  assert.match(visitInstructions(custom),/105 minutos.*quinta-feira/);
  assert.doesNotMatch(visitInstructions(custom),/5511999999999/);
  for(const invalid of [{cassinoDay:7},{firstVisitMinutes:0},{firstVisitMinutes:241},{firstVisitMinutes:18.5}])
    assert.equal(schedulingPolicySchema.safeParse({...old,...invalid}).success,false);
});

test("Cassino quinzenal reserva o dia inteiro sem deslocar o ciclo em feriados",()=>{
  const policy=schedulingPolicySchema.parse({...emptyPolicy,cassinoAnchor:"2026-12-23",daysOff:["2027-01-06"]});
  for(const day of ["2026-12-23","2027-01-06","2027-01-20"])assert.equal(siteOn(day,policy),"cassino");
  for(const day of ["2026-12-24","2026-12-30","2027-01-13"])assert.equal(siteOn(day,policy),"pelotas");
  assert.deepEqual(slotsForDay("2027-01-06","America/Sao_Paulo",policy,[],new Date("2026-12-22T12:00Z")),[]);
  assert.equal(schedulingPolicySchema.safeParse({...policy,cassinoDay:4}).success,false);
  assert.equal(siteOn("2026-12-30",{...policy,cassinoAnchor:"2026-12-30"}),"cassino");
  assert.equal(siteOn("2026-12-30",{...policy,cassinoAnchor:undefined}),"cassino");
});
