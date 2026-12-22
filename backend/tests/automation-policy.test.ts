import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyPolicy, holiday, schedulingPolicySchema, slotsForDay, siteOn, visitInstructions } from "../src/modules/automation/policy.js";
import { whatsappOwner, negative, affirmative, patientKey } from "../src/modules/automation/scheduling.js";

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

test("respostas curtas só confirmam uma proposta inequívoca",()=>{
  for(const answer of ["SS","simmm","sium","Siiiiiuuuumm","s","sim, por favor"]) assert.ok(affirmative(answer,"book"),answer);
  for(const answer of ["nn","naooo","n","não"]) assert.ok(negative(answer),answer);
  for(const answer of ["sim?","sim mas não","sim às 10","só se for amanhã"]) assert.ok(!affirmative(answer,"book"));
  assert.notEqual(whatsappOwner("secret","5511987654321"),whatsappOwner("secret","551187654321"));
});
test("A interpretação só autoriza a proposta existente com aceite inequívoco e evidência literal",async()=>{
  const {proposalReply}=await import("../src/modules/automation/proposal-reply.js");
  const pending={action:"book" as const,eventId:"",etag:"",start:"2026-12-28T17:00:00Z",name:"Ana Teste",operationId:"qa",revision:1,generation:"qa",calendarId:"qa",policyRevision:1,expiresAt:Date.now()+60000};
  const input="opa td bão? pode prosseguir";
  const result={intent:"accept",evidence:"pode prosseguir",unconditional:true,other_request:""};
  const fake=(data:object)=>({model:"test",async generate(req:{input:string}){
    assert.deepEqual(JSON.parse(req.input),{operation:"book",proposal:{start:"2026-12-28 14:00",weekday:"segunda-feira",name:"Ana Teste"},message:input});
    return JSON.stringify(data);
  }});
  assert.equal((await proposalReply(fake(result),pending,input)).intent,"accept");
  for(const change of [{evidence:"sim"},{unconditional:false},{eventId:"outra"},{intent:"maybe"}])
    assert.notEqual((await proposalReply(fake({...result,...change}),pending,input)).intent,"accept");
  assert.equal((await proposalReply(fake(result),{...pending,expiresAt:0},input)).intent,"expired");
  assert.equal((await proposalReply({model:"offline",async generate(){throw new Error()}},pending,input)).intent,"unavailable");
});

test("Aceite que repete os dados da proposta vale; qualquer dado diferente não grava",async()=>{
  const {proposalReply}=await import("../src/modules/automation/proposal-reply.js");
  const pending={action:"book" as const,eventId:"",etag:"",start:"2026-12-28T17:00:00Z",name:"Ana Teste",site:"pelotas" as const,operationId:"qa",revision:1,generation:"qa",calendarId:"qa",policyRevision:1,expiresAt:Date.now()+60000};
  // A IA fictícia aceita tudo: a conferência dos dados é do servidor.
  const reply=(text:string)=>proposalReply({model:"yes",async generate(){return JSON.stringify({intent:"accept",unconditional:true,evidence:text,other_request:""})}},pending,text);
  for(const text of ["confirmo, segunda dia 28 às 14h","sim, 28/12/2026 às 14:00 em Pelotas","isso, 2 da tarde","pode ser dia 28"]) assert.equal((await reply(text)).intent,"accept",text);
  for(const text of ["confirmo às 16h","sim, terça","sim, dia 29 às 14h","sim, no cassino","confirmo 14:30","sim, amanhã às 14h"]) assert.equal((await reply(text)).intent,"change",text);
  const split=(text:string,evidence:string,other_request:string)=>proposalReply({model:"yes",async generate(){return JSON.stringify({intent:"accept",unconditional:true,evidence,other_request})}},pending,text);
  // O outro assunto da mesma mensagem não derruba o aceite nem se perde.
  for(const [text,evidence,other] of [["sim, confirmo a Ana. agora marca a Lara às 15h30","sim, confirmo a Ana","agora marca a Lara às 15h30"],
    ["sim! e quanto custa?","sim","e quanto custa?"],["pode sim, mas vcs não atendem sábado?","pode sim","vcs não atendem sábado?"],
    ["isso, e minha mãe quer às 16h","isso","e minha mãe quer às 16h"]]) assert.deepEqual(await split(text,evidence,other),{intent:"accept",more:true},text);
  // Mesmo que a IA separe errado, mudança, condição ou desistência da própria proposta não gravam.
  for(const [text,evidence,other] of [["sim, às 15h30","sim","às 16h"],["sim, às 15h30","sim","às 15h30"],["sim, mas às 15h30","sim","às 15h30"],["sim, mas quero às 15h30","sim","quero às 15h30"],
    ["sim, mas só se for às 15h30","sim","mas só se for às 15h30"],["sim, talvez","sim","talvez"],["sim, mas não quero mais","sim","não quero mais"],["sim, depende do preço","sim","depende do preço"]])
    assert.notEqual((await split(text,evidence,other)).intent,"accept",text);
});

test("Uma negação nunca autoriza cancelar mesmo se o classificador inverter a intenção",async()=>{
  const {proposalReply,clarifyText}=await import("../src/modules/automation/proposal-reply.js");
  const pending={action:"cancel" as const,eventId:"x",etag:"1",start:"2026-12-28T17:00:00Z",name:"Ana Teste",operationId:"qa",revision:1,generation:"qa",calendarId:"qa",policyRevision:1,expiresAt:Date.now()+60000};
  for (const text of ["num quero mais","n quero","naum quero","nem pensar","sim não","sim... pera","desisti","esquece","negativo","não quero mais a consulta","nunca","deixa pra lá"]) {
    const model={model:"inverted",async generate(){return JSON.stringify({intent:"accept",unconditional:true,evidence:text,other_request:""})}};
    assert.notEqual((await proposalReply(model,pending,text)).intent,"accept",text);
  }
  assert.match(clarifyText("cancel"),/Mantive sua consulta/);
});

test("Confirmação de presença ambígua não cancela uma consulta",async()=>{
  const {proposalReply}=await import("../src/modules/automation/proposal-reply.js");
  const pending={action:"cancel" as const,eventId:"x",etag:"1",start:"2026-12-28T17:00:00Z",name:"Ana Teste",operationId:"qa",revision:1,generation:"qa",calendarId:"qa",policyRevision:1,expiresAt:Date.now()+60000};
  for(const intent of ["accept","decline"]){
    const text="por mim ta confirmado sim";
    assert.equal((await proposalReply({model:"mock",async generate(){return JSON.stringify({intent,unconditional:true,evidence:text,other_request:""})}},pending,text)).intent,"unclear");
  }
});

test("feriados nacionais são fatos para a assistente, inclusive a Sexta-feira Santa",()=>{
  assert.equal(holiday("2026-12-25"),"Natal"); assert.equal(holiday("2027-01-01"),"Confraternização Universal");
  assert.equal(holiday("2026-04-03"),"Sexta-feira Santa"); assert.equal(holiday("2027-03-26"),"Sexta-feira Santa");
  for(const date of ["2026-12-24","2026-12-28","2027-03-28"]) assert.equal(holiday(date),undefined);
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
