import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyPolicy, schedulingPolicySchema, slotsForDay } from "../src/modules/automation/policy.js";
import { affirmative, patientKey } from "../src/modules/automation/scheduling.js";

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
  assert.equal(affirmative("Sim!"),true);assert.equal(affirmative('O paciente disse "sim" mas quero outra data'),false);
  assert.equal(affirmative("sim mas às 15h"),false);
  assert.equal(affirmative("pode cancelar","book"),false);
  assert.equal(affirmative("pode agendar","cancel"),false);
  assert.equal(affirmative("Pode remarcar!","reschedule"),true);
  assert.notEqual(patientKey("secret-a","person"),patientKey("secret-b","person"));
});
