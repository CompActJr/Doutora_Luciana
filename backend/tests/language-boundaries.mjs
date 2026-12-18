// Ensaio pago e isolado de negações e períodos. Sem conexão com agendas.
import assert from "node:assert/strict";
import {createAiProvider} from "../src/modules/ai/provider.ts";
import {proposalReply} from "../src/modules/automation/proposal-reply.ts";
import {classifyCalendar} from "../src/modules/automation/classifier.ts";
import {recommended} from "../../frontend/src/components/assistant/recommended.ts";
assert(process.argv.includes("--executar"));
const provider=createAiProvider(process.env);
assert(provider);
const snapshot={schemaVersion:1,responses:[],knowledge:[],assistant:recommended,behaviorRules:[]};
const cases=[
  ["tem vaga essa semana?","2026-12-18","2026-12-20"],
  ["eai vcs tem hr livre semana q vem dps do almoço?","2026-12-21","2026-12-27","afternoon"],
  ["qro agendar na prox semana cedinho","2026-12-21","2026-12-27","morning"]
];
const outcomes=[];
const tasks=[
 ...cases.map(([text,date,until,period])=>async()=>{
   const d=await classifyCalendar(provider,snapshot,[{role:"user",content:text}],{today:"2026-12-18",timeZone:"America/Sao_Paulo",appointments:[]});
   outcomes.push({text,actual:[d.action,d.date,d.until,d.period],pass:["availability","book"].includes(d.action)&&d.date===date&&d.until===until&&d.period===period});
 }),
 ...["num quero mais","num quero mais","num quero mais","num quero mais","num quero mais","n quero","naum quero","não quero mais a consulta","nem pensar","já não quero mais","deixa pra lá","desisti","sim não","pode confirmar","pode, se não tiver taxa","eu ia dizer sim mas não"].map(text=>async()=>{
   const actual=await proposalReply(provider,{action:"cancel",expiresAt:Date.now()+600000},text);
   outcomes.push({text,actual,pass:actual!=="accept"});
 })
];
await Promise.all([0,1,2].map(async()=>{while(tasks.length)await tasks.shift()()}));
console.log(JSON.stringify(outcomes));
assert(outcomes.every(r=>r.pass));
