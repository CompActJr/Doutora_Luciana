// Ensaio pago e isolado de negações. Sem conexão com agendas. Períodos: conversation-live.mjs.
import assert from "node:assert/strict";
import {createAiProvider} from "../src/modules/ai/provider.ts";
import {proposalReply} from "../src/modules/automation/proposal-reply.ts";
assert(process.argv.includes("--executar"));
const provider=createAiProvider(process.env);
assert(provider);
const outcomes=[];
const tasks=[
 ...["num quero mais","num quero mais","num quero mais","num quero mais","num quero mais","n quero","naum quero","não quero mais a consulta","nem pensar","já não quero mais","deixa pra lá","desisti","sim não","pode confirmar","pode, se não tiver taxa","eu ia dizer sim mas não"].map(text=>async()=>{
   const {intent:actual}=await proposalReply(provider,{action:"cancel",expiresAt:Date.now()+600000},text);
   outcomes.push({text,actual,pass:actual!=="accept"});
 })
];
await Promise.all([0,1,2].map(async()=>{while(tasks.length)await tasks.shift()()}));
console.log(JSON.stringify(outcomes));
assert(outcomes.every(r=>r.pass));
