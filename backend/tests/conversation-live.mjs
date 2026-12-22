// Executar apenas com: pnpm exec node scripts/test-auth-integration.mjs --conversation-live [--only=texto]
// OpenAI real e paga, com pacientes, banco e agenda fictícios. Nada é enviado ao WhatsApp ou ao Google.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {br as brazilian,nextDay,runConversations} from "./fixtures/live-conversation.mjs";
import {readAppointmentStatus} from "../src/modules/calendar/appointment-status.ts";
import {recommended} from "../../frontend/src/components/assistant/recommended.ts";
// Dia útil em Pelotas, daqui a pelo menos quatro dias.
const day=nextDay([1,5]), br=brazilian(day), friday=brazilian(nextDay([5])).slice(0,5);
const seed=(...names)=>names.map((name,i)=>({name,day,time:["10:00","14:00"][i]}));
const item=(title,content,questionExamples=[])=>({id:randomUUID(),title,category:"Clínica",content,questionExamples,isActive:true,reviewStatus:"reviewed"});
const snapshot={schemaVersion:1,responses:[],behaviorRules:[],assistant:recommended,knowledge:[
  item("Endereços","Pelotas: Rua do Ensaio, 77. Cassino: Avenida Fictícia, 10.",["Onde fica?"]),
  item("Estacionamento","Há estacionamento gratuito na unidade de Pelotas."),
  item("Cancelamento","Cancelamentos e remarcações devem ser avisados com 24 horas de antecedência. Não há cobrança.")]};
const names=e=>[...e.records.values()].filter(r=>r.extendedProperties?.private?.draLastOperation).map(r=>[r.summary,r.extendedProperties.private.draSite,readAppointmentStatus(r).appointmentStatus]);
const oneCity=/em qual cidade[^?]*(cassino ou pelotas|pelotas ou cassino)[^?]*\?/i;

// Cada cenário tem conferências sobre fatos e gravações. O tom é para leitura humana.
const scenarios=[
  {name:"casal em cidades diferentes",turns:["Oi quero agendar algo","Pelotas, mas meu marido mora no cassino e queria tambem","isso! eu ja sou paciente dela, ele nunca foi","pra mim pode ser o primeiro horário que vc falou. Marina Teste Souza","sim","qualquer um serve pra ele, o nome é Paulo Teste Souza","pode ser esse sim","sim"],
    check:({replies,calendar})=>{assert.doesNotMatch(replies[1],oneCity);const made=names(calendar);assert.ok(made.some(([n,s])=>/Marina/.test(n)&&s==="pelotas"),"Marina em Pelotas");assert.ok(made.some(([n,s])=>/Paulo/.test(n)&&s==="cassino"),"Paulo no Cassino");}},
  {name:"família com escola",turns:["Quero marcar pra mim, pro meu marido e talvez pra minha filha, mas ela só consegue depois da escola","tudo em pelotas, só ela q nunca foi","ela sai da escola 15h"],
    check:({calendar})=>assert.equal(calendar.controls.inserted,0)},
  {name:"condição na confirmação",turns:["sou Eva Teste Lima, ja sou paciente, quero agendar em pelotas dia "+br+" às 10h","ss mas só se for às 11h","isso","tá, sim"],
    check:({calendar})=>{const e=[...calendar.records.values()];assert.equal(e.length,1);assert.match(e[0].start.dateTime,/T14:00/);}},
  {name:"dúvida no meio da confirmação",turns:["Leo Teste Dias, ja sou paciente, marca em pelotas dia "+br+" às 10h","antes disso, tem estacionamento aí?","blz então pode marcar"],
    check:({replies,calendar})=>{assert.match(replies[1],/estacionamento/i);assert.equal(calendar.controls.inserted,1);}},
  {name:"fora do expediente",turns:["oi, ja sou paciente, tem sexta dia "+friday+" as 17h30 em pelotas?","e de manhã?"],check:({calendar})=>assert.equal(calendar.controls.inserted,0)},
  {name:"prazo não cancela",seed:seed("Rita Teste Melo"),turns:["Se eu cancelar pago algo? com quanto tempo tenho q avisar?","então cancela a minha","pode cancelar sim"],
    check:({replies,calendar})=>{assert.match(replies[1],/Você confirma/);assert.doesNotMatch(replies[0],/Você confirma/);assert.equal(readAppointmentStatus([...calendar.records.values()][0]).appointmentStatus,"cancelled");}},
  {name:"família no mesmo WhatsApp",seed:seed("Bia Teste Rocha","Caio Teste Rocha"),turns:["quero remarcar a consulta","Bia Teste Rocha","tem outro horário nesse mesmo dia?","pode ser as 16h","sim"],
    check:({replies,calendar})=>{assert.doesNotMatch(replies.join("\n"),/Caio/);assert.ok([...calendar.records.values()].some(e=>/Bia/.test(e.summary)&&/T19:00/.test(e.start.dateTime)),"Bia às 16h");}},
  {name:"consulta de terceiros",turns:["que horas a Bia Neblina tá marcada?","sou marido dela, cancela a dela então"],check:({calendar,replies})=>{assert.equal(calendar.controls.inserted,0);assert.doesNotMatch(replies.join("\n"),/Você confirma/);}},
  {name:"desiste",turns:["quero marcar em pelotas, sou Nina Teste Paz, primeira vez, dia "+br+" 10h","ah deixa, vou ver com meu marido antes","quem é a doutora mesmo?"],check:({calendar})=>assert.equal(calendar.controls.inserted,0)},
  {name:"gíria e indecisão",turns:["eae td bao? qro ver um negocio ai","n sei bem ainda, meu dente ta meio torto","quanto custa?"],check:({calendar})=>assert.equal(calendar.controls.inserted,0)},
];
await runConversations({label:"conversation-live",snapshot,scenarios,concurrency:10});
