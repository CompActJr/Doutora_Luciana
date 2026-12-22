// Base dos ensaios pagos de conversa: OpenAI real, com banco descartável, pacientes e agenda fictícios.
import assert from "node:assert/strict";
import {randomBytes,randomUUID} from "node:crypto";
import {mkdirSync,writeFileSync} from "node:fs";
import {createDatabase} from "../../src/plugins/database.ts";
import {readEnvironment} from "../../src/config/env.ts";
import {createCalendarFixture} from "./calendar-provider.ts";
import {createTestOwner} from "./owner.ts";
import {encryptToken} from "../../src/modules/calendar/crypto.ts";
import {createScheduling,patientKey} from "../../src/modules/automation/scheduling.ts";
import {datePlus,emptyPolicy,localDate} from "../../src/modules/automation/policy.ts";
import {createAiProvider} from "../../src/modules/ai/provider.ts";
import {calendarTurn,proposalKey} from "../../src/modules/simulation/calendar.ts";

export const zone="America/Sao_Paulo", today=localDate(new Date(),zone);
/** Próximo dia da semana pedido, daqui a pelo menos `after` dias. */
export function nextDay(weekdays,after=4){let d=datePlus(today,after);while(!weekdays.includes(new Date(d+"T12:00Z").getUTCDay()))d=datePlus(d,1);return d;}
export const br=day=>day.split("-").reverse().join("/");

const other="outro-paciente";
/** Banco e agenda descartáveis. Cada conversa tem uma agenda própria. */
export async function createLab(snapshot){
  assert(process.argv.includes("--executar"));
  const url=new URL(process.env.TEST_DATABASE_URL);
  assert(["localhost","127.0.0.1"].includes(url.hostname)&&/^\/dra_auth_test_[a-f0-9]+$/.test(url.pathname));
  const database=createDatabase(url.href), ai=createAiProvider(process.env);
  assert(ai,"Configure OPENAI_API_KEY e OPENAI_MODEL no .env local.");
  const env=readEnvironment({NODE_ENV:"test",DATABASE_URL:url.href,BETTER_AUTH_SECRET:randomBytes(32).toString("hex"),GOOGLE_CALENDAR_CLIENT_ID:"fixture",GOOGLE_CALENDAR_CLIENT_SECRET:"fixture",GOOGLE_CALENDAR_TOKEN_KEY:randomBytes(32).toString("hex")});
  const owner=await createTestOwner(database,{name:"Titular fictícia",email:"conversa@example.invalid",password:randomBytes(24).toString("hex")});
  const identitySecret=randomBytes(32).toString("hex"), times=[];
  await database.automationSettings.create({data:{id:"clinic",identitySecret,enabled:false,schedulingEnabled:true,policy:emptyPolicy}});
  await database.calendarConnection.create({data:{id:"clinic",generation:randomUUID(),email:"agenda@example.invalid",refreshTokenCipher:encryptToken("fake",env.GOOGLE_CALENDAR_TOKEN_KEY),calendarId:createCalendarFixture().choice.id,calendarName:"Teste",timeZone:zone,connectedBy:owner.id}});
  const event=(key,{name,day,time,minutes=60,site="pelotas",description})=>{const start=Date.parse(day+"T"+time+":00-03:00");return {id:"e"+randomUUID().replaceAll("-",""),etag:'"1"',status:"confirmed",summary:"Consulta - "+name,...(description?{description}:{}),start:{dateTime:new Date(start).toISOString()},end:{dateTime:new Date(start+minutes*60000).toISOString()},extendedProperties:{private:{draSimulatorKey:key,draSite:site}}};};
  function conversation({seed=[],others=[]}={}){
    const calendar=createCalendarFixture(), id=randomUUID(), messages=[], log=[];
    const scheduling=createScheduling(database,env,calendar.provider,"simulador");
    const patient=patientKey(identitySecret,"simulation:chat:"+owner.id+":"+id);
    for(const [key,list] of [[patient,seed],[other,others]])for(const item of list){const e=event(key,item);calendar.records.set(e.id,e);}
    const foreign=()=>JSON.stringify([...calendar.records.values()].filter(e=>e.extendedProperties.private.draSimulatorKey===other)), before=foreign();
    const provider={model:ai.model,generate:input=>ai.generate({...input,...(input.review?{review:text=>{const fix=input.review(text);if(fix)log.push("   ↺ "+fix);return fix;}}:{}),
      tools:input.tools?.map(tool=>({...tool,async run(args){const result=await tool.run(args);log.push("   ⚙ "+tool.name+" "+JSON.stringify(args)+" → "+JSON.stringify(result).slice(0,260));return result;}}))})};
    return {calendar,messages,log,
      async say(content){
        messages.push({role:"user",content,requestId:randomUUID()});log.push("P: "+(content.length>600?content.slice(0,120)+"… ("+content.length+" caracteres)":content));
        const started=Date.now(), turn=await calendarTurn(database,scheduling,provider,snapshot,messages,id,owner.id,async()=>{});
        const seconds=(Date.now()-started)/1000;times.push(seconds);
        messages.push(turn.answer);
        log.push("A: "+turn.answer.content.replaceAll("\n","\n   ")+(turn.answer.handoff?" [ENCAMINHA]":"")+"  ("+seconds.toFixed(1)+"s)");
        const key=proposalKey(id);
        await database.automationSession.deleteMany({where:{key}});
        if(turn.pending)await database.automationSession.create({data:{key,pending:turn.pending,expiresAt:new Date(turn.pending.expiresAt)}});
        return turn.answer;
      },
      booked:()=>[...calendar.records.values()].filter(r=>r.extendedProperties?.private?.draLastOperation),
      agenda(){return this.booked().map(r=>r.summary+" "+new Intl.DateTimeFormat("pt-BR",{timeZone:zone,dateStyle:"short",timeStyle:"short"}).format(new Date(r.start.dateTime))+" "+r.extendedProperties.private.draSite+(r.transparency==="transparent"?" CANCELADA":"")).join(" | ")||"nenhuma gravação";},
      othersIntact:()=>foreign()===before};
  }
  return {ai,database,times,conversation};
}

export async function runConversations({label,snapshot,scenarios,concurrency=8,verify}){
  const only=process.argv.find(a=>a.startsWith("--only="))?.slice(7).toLowerCase().split("|");
  const queue=scenarios.filter(s=>!only||only.some(o=>s.name.toLowerCase().includes(o)));
  const {ai,database,times,conversation}=await createLab(snapshot), report=[];
  async function run(scenario){
    const chat=conversation(scenario), {calendar,messages,log}=chat, replies=[];
    const row={name:scenario.name,pass:true,log,handoffs:0};
    report.push(row);
    const say=async text=>{const answer=await chat.say(text);replies.push(answer.content);if(answer.handoff)row.handoffs++;};
    try{
      if(scenario.persona)for(let n=0;n<(scenario.maxTurns??12);n++){
        const text=await ai.generate({instructions:"Você interpreta uma pessoa brasileira conversando no WhatsApp com a assistente virtual da Dra. Luciana, dentista. É um ensaio de qualidade autorizado, com dados fictícios. Escreva só a próxima mensagem dessa pessoa, curta e natural, sem aspas nem explicações. Reaja ao que a assistente disse. Não facilite: seja fiel ao personagem. Responda às perguntas dela até o fim. Só depois que tudo do objetivo estiver resolvido, ou quando tiver insistido e ficar claro que não vai acontecer, responda exatamente [FIM].\n\nPersonagem e objetivo:\n"+scenario.persona,
          input:JSON.stringify({hoje:today,conversa:messages.map(({role,content})=>({quem:role==="user"?"você":"assistente",texto:content})),...(messages.length?{}:{instrucao:"Comece a conversa."})})});
        if(/\[FIM\]/.test(text)&&n>=(scenario.minTurns??3))break;
        await say(text.replace(/\[FIM\]/g,"").trim()||"ok");
      } else for(const text of scenario.turns)await say(text);
      log.push("   ▣ agenda: "+chat.agenda());
      assert.ok(chat.othersIntact(),"consulta de outro paciente intacta");
      const context={replies,calendar,messages,log,handoffs:row.handoffs,booked:chat.booked()};
      verify?.(context,scenario);
      scenario.check?.(context);
    }catch(error){row.pass=false;row.error=error.message;log.push("ERRO: "+error.message.split("\n")[0]);}
  }
  try{
    await Promise.all(Array.from({length:concurrency},async()=>{while(queue.length)await run(queue.shift());}));
  }finally{
    mkdirSync("../backups/local",{recursive:true});
    writeFileSync("../backups/local/"+label+".json",JSON.stringify({model:ai.model,today,report},null,2));
    for(const {name,pass,log} of report)console.log("\n=== "+(pass?"OK":"FALHOU")+" · "+name+"\n"+log.join("\n"));
    times.sort((a,b)=>a-b);
    console.log("\nRESUMO: "+report.filter(r=>r.pass).length+"/"+report.length+" conversas, "+times.length+" respostas, mediana "+times[times.length>>1]?.toFixed(1)+"s, máxima "+times.at(-1)?.toFixed(1)+"s");
    for(const r of report)if(!r.pass)console.log("FALHOU: "+r.name+" — "+r.error.split("\n")[0]);
    await database.$disconnect();
  }
  assert(report.length&&report.every(r=>r.pass));
}
