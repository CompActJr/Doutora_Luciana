// Apenas indicadores locais. Nunca imprime conteúdo, telefone, e-mail ou credenciais.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";

const cwd=fileURLToPath(new URL("../",import.meta.url));
const config=parseEnv(readFileSync(new URL("../.env",import.meta.url),"utf8"));
const sql=String.raw`
BEGIN READ ONLY;
WITH active AS (
  SELECT snapshot AS s FROM content_release r JOIN content_version v ON v.id=r."versionId"
  WHERE r.id='clinic'
), subjects AS (
  SELECT i FROM active CROSS JOIN LATERAL jsonb_array_elements((s->'responses')||(s->'knowledge')) i
  WHERE (i->>'isActive')::boolean AND i->>'reviewStatus'='reviewed'
), texts AS (
  SELECT s->>'assistant' AS t FROM active
  UNION ALL SELECT i::text FROM subjects
  UNION ALL SELECT b::text FROM active CROSS JOIN LATERAL jsonb_array_elements(s->'behaviorRules') b WHERE (b->>'isActive')::boolean
)
SELECT json_build_object(
  'assuntosCadastrados',(SELECT count(*) FROM response_template),
  'assuntosEmUso',(SELECT count(*) FROM subjects),
  'assistente',EXISTS(SELECT FROM active WHERE s->>'assistant' IS NOT NULL),
  'semExemplo',NOT EXISTS(SELECT FROM texts WHERE t ~* '(\[EXEMPLO|exemplo para revis)'),
  'semEquipe',NOT EXISTS(SELECT FROM texts WHERE t ~* '\mequipe\M'),
  'encaminhamentoConfigurado',EXISTS(SELECT FROM active WHERE
    length(trim(s->'assistant'->>'handoffMessage'))>0 AND jsonb_array_length(s->'assistant'->'handoffTriggers')>0 AND
    (EXISTS(SELECT FROM automation_settings WHERE id='clinic' AND "schedulingEnabled")
      OR s->'assistant'->>'handoffTriggers' ILIKE '%Quer marcar consulta e já informou nome, motivo e melhor período%')),
  'retomadaConfigurada',EXISTS(SELECT FROM handoff_settings WHERE id='clinic' AND hours BETWEEN 1 AND 720),
  'numeroAvisos',EXISTS(SELECT FROM handoff_alert WHERE id='clinic'),
  'agendaSelecionadaLocal',EXISTS(SELECT FROM calendar_connection WHERE "calendarId" IS NOT NULL AND NOT "needsReconnect"),
  'modoTeste',EXISTS(SELECT FROM automation_settings WHERE id='clinic' AND coalesce(policy->>'audience','test')='test')
);
COMMIT;`;
const db=spawnSync("docker",["exec","-i","dra-dev-postgres-1","psql","-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","dra_app"],{cwd,input:sql,encoding:"utf8",windowsHide:true,timeout:30000});
if(db.status!==0)throw new Error("Não foi possível verificar o banco de desenvolvimento local.");
const state=JSON.parse(db.stdout);
const configured=(...keys)=>keys.every(k=>Boolean(config[k]?.trim()));
const checks={
  ...state,
  iaConfigurada:configured("OPENAI_API_KEY","OPENAI_MODEL"),
  testeConfigurado:configured("N8N_SERVICE_TOKEN","WHATSAPP_TEST_ALLOWED_NUMBERS","EVOLUTION_API_KEY")
};
console.log("Verificação de cadastro e configuração local. Não certifica produção nem testa serviços externos.");
console.table(checks);
if(!checks.assuntosEmUso||Object.values(checks).includes(false))process.exitCode=1;
