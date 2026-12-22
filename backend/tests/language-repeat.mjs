// Executar explicitamente com --executar. OpenAI real, sem agenda ou envios.
import assert from "node:assert/strict";
import {createAiProvider} from "../src/modules/ai/provider.ts";
import {respond} from "../src/modules/ai/engine.ts";
import {proposalReply} from "../src/modules/automation/proposal-reply.ts";
import {recommended} from "../../frontend/src/components/assistant/recommended.ts";
assert(process.argv.includes("--executar"));
const provider=createAiProvider(process.env);
assert(provider);
const snapshot={schemaVersion:1,responses:[],knowledge:[],assistant:recommended,behaviorRules:[]};
const text="Eae, td bao? como ce vai? poder se ss";
let opening=0,accepted=0;
for(let i=0;i<5;i++){
  await Promise.all([0,1].map(async()=>{
    const answer=await respond(snapshot,[{role:"user",content:text}],"openai",provider);
    const {intent}=await proposalReply(provider,{action:"book",expiresAt:Date.now()+600000},text);
    console.log(intent,answer.content);
    if(intent==="accept") accepted++;
    if(!answer.handoff && !/quis dizer|não entendi|não compreendi|repetir|agendad[ao]/i.test(answer.content) && /oi\b|olá|tudo|bem|ajudar/i.test(answer.content)) opening++;
  }));
}
console.log({opening,accepted});
assert.equal(opening,10);
assert.equal(accepted,10);
