# Integração com os subworkflows recebidos

Planejamento solicitado em 15/12/2026. Nenhuma mudança de execução, importação,
publicação, build ou operação Google/WhatsApp foi feita para produzir este plano.
Decisão do usuário: aproveitar os workflows dos colegas como parte efetiva do
atendimento. Este desenho substitui a recomendação anterior de API direta; sua
implementação ainda não começou.

## Resultado esperado

O principal identifica qual ferramenta precisa usar e chama o subworkflow
correspondente. O subworkflow coordena a operação, trata seus caminhos de resultado
e chama a API do painel. A API autoriza e executa as regras compartilhadas com a
agenda manual. A resposta ao paciente só sai após resultado verificado.

Os subworkflows não serão chamados só para registrar uma ação já realizada pela
API. Será possível comprovar a relação principal → ferramenta → resultado.

```mermaid
flowchart TD
  A[WhatsApp / Evolution] --> B[Principal: validar, agrupar e registrar entrada]
  B --> C[API: decidir próximo passo, sem executar a ferramenta]
  C --> D{Encaminhar operação no n8n}
  D --> E[Responder assunto geral]
  D --> F[Subworkflow de agenda correspondente]
  D --> G[Subworkflow Encaminhar dúvida]
  F --> H[API: validar e consultar, preparar ou executar]
  G --> I[API: pausar e preparar aviso à doutora]
  E --> J[API: finalizar histórico e reservar entrega]
  H --> J
  I --> J
  J --> K[Principal: enviar mensagem e confirmar ID]
```

Há seis ferramentas de agenda: horários livres, consultar, agendar, confirmar
presença, remarcar e cancelar. Encaminhar dúvida é a sétima. Limpeza de memória e
Aviso de erro continuam como workflows auxiliares independentes.

## O que a inspeção confirmou

Foram comparados os dez originais preservados de 15/12, os exports adaptados, o
gerador/importador e os serviços atuais. O principal recebido tem 49 nós, sete
ferramentas conectadas ao agente, memória PostgreSQL, planilha e oito nós Redis.
Os subfluxos recebidos têm decisões e caminhos próprios de sucesso/falha.

No código atual:

1. `runtime.ts / process()` classifica, chama `scheduling.prepare()` ou
   `scheduling.commit()`, atualiza memória e prepara a entrega dentro da mesma
   transação. O n8n recebe o resultado depois da operação.
2. `runtime.ts / tool()` e os seis exports de agenda adaptados só consultam ou
   preparam. Não existe uma fase de execução confirmada atravessando o subworkflow.
3. O caminho de encaminhamento também abre a pausa diretamente durante o
   processamento. Só adicionar um nó de encaminhar depois não atende ao objetivo.
4. A entrada útil de uma mensagem é apagada ao fechar o lote. A ferramenta não pode
   depender de ler esse payload depois de `/process` ter terminado.
5. O gerador produz subfluxos com dois nós e o instalador publica principal,
   limpeza e erro. Será preciso adaptar a geração, a publicação dos subfluxos e o
   ensaio do encadeamento real.
6. O sistema recebeu outros ajustes recentes de público permitido, contatos
   ignorados, pausa por resposta manual e recuperação de falhas. A migração deve
   preservar o comportamento atual desses controles, confirmado no código antes
   de implementar, sem voltar a uma cópia anterior do runtime.

Portanto, isto é uma refatoração de coordenação, não somente uma alteração visual.

## Reaproveitamento do trabalho recebido

As cópias privadas originais permanecem intactas. As versões de integração serão
derivadas delas, com um inventário nó a nó: mantido, adaptado ou substituído e motivo.
Os exports públicos continuam sem credenciais, contatos ou IDs privados de agenda.

| Workflow recebido | O que reaproveitar | Adaptação necessária |
|---|---|---|
| Chatbot - Dra | Entrada, separação de grupos/mídia, agrupamento, limites, pausa, encaminhamento, envio e ferramentas | Usar decisões da API em lugar de um agente com prompt próprio; executar os sete subfluxos pelo principal; manter um único envio ao final |
| Agendar consulta | Sequência de conferir horário, decidir livre/ocupado e retornar resultado | Substituir chamadas Google por API; preparar proposta e, após confirmação posterior, executar pelo mesmo subfluxo; rechecagem final atômica na API |
| Horários livres | Entrada da data, tratamento de dia sem horário e retorno de opções | Buscar expediente, duração, fuso e ocupação pela API; cálculo autoritativo no serviço compartilhado, sem horários fixos ou segunda cópia do cálculo no n8n |
| Consultar consulta | Caminhos encontrou/não encontrou e apresentação do resultado | Identificar pelo vínculo autorizado ao remetente; retornar só consultas da agenda atual, sem escolher o primeiro evento encontrado por texto/telefone |
| Confirmar presença | Localizar, validar e devolver confirmação ou falha | Usar status privado `confirmed`, etag e confirmação explícita; retirar edição de `Status:` na descrição |
| Remarcar consulta | Localizar consulta, conferir novo horário, livre/ocupado e resultado | Duração/regra do painel, identificação inequívoca, proposta/execução em fases, etag e estado `waiting` no novo horário |
| Cancelar consulta | Localizar, caminhos encontrou/não encontrou e resposta | Substituir exclusão por cancelamento preservado, transparente; aplicar antecedência, confirmação e etag |
| Encaminhar dúvida | Operação própria de encaminhar e retorno ao principal | Pausar pela API, usar a mensagem salva pela doutora e preparar aviso seguro; envio único pelo principal, sem destinatário fixo ou cópia de conversa |
| Limpeza de memória | Gatilho periódico e prazo de retenção | Manter limpeza pela API só do estado operacional expirado; não restaurar SQL sobre memória legada nem apagar `whatsapp_handoff` |
| Aviso de erro | Error Trigger e comunicação da falha | Contexto do passo que falhou, texto seguro, pausa/entrega incerta e aviso sem stack ou conteúdo do paciente |

O reaproveitamento é das operações, da organização e dos caminhos de decisão.
Alguns nós precisam ser substituídos para respeitar a fonte de conteúdo e a agenda
do painel. Restaurar planilha, prompt fixo ou credencial Google independente do
n8n voltaria a criar duas configurações da clínica.

## Como chamar as ferramentas

Recomendação para esta adaptação: **Switch + Execute Sub-workflow**, aguardando a
conclusão. A API retorna a operação identificada; o Switch chama exatamente o
workflow previsto. Não é necessário reintroduzir um agente LangChain no n8n para
usar subworkflows de verdade.

O `AI Agent1` e os conectores de ferramenta do original terão correspondência
explícita com o novo nó de decisão e os sete ramos. Não é restauração exata daquele
agente. Manter o agente executando no n8n seria uma alternativa de escopo maior:
exigiria revisar o contrato de IA e manter a equivalência com o simulador e a
prévia do prompt. Não é a opção base deste plano.

`Execute Sub-workflow` permite aguardar o término e ler a saída da ferramenta.
O n8n também oferece links entre execução pai e filha. As entradas serão tipadas,
não `Accept all data`, e a permissão de chamada será restrita ao principal.
Publicação, ownership e opções dos nós serão verificadas na instalação existente
(n8n 2.46.6), sem atualizar a versão. A documentação online já descreve diferenças
da versão 3; não copiar parâmetros dessa versão sem ensaio na imagem instalada.

## Contrato da coordenação

Os nomes abaixo são propostas para implementação, não rotas já disponíveis.

### 1. Receber e planejar

Preservar entrada autenticada, lista/modo de atendimento, contatos ignorados,
deduplicação e agrupamento. Separar `/whatsapp/process` em uma fase de planejamento
que retorna um destes resultados:

- `reply`: resposta geral/mídia ou pergunta para completar dados;
- `ignore`: conversa pausada, eco, duplicata ou atendimento desligado;
- `tool`: operação permitida, fase e referência opaca do comando persistido.

Uma possível rota é `POST /automation/whatsapp/plan`. Ela pode consultar contexto
para a IA quando necessário, mas não deve executar a operação de agenda nem abrir
o encaminhamento que deverá atravessar o subworkflow. Se a intenção já puder ser
classificada sem Google, evitar essa consulta; dúvidas gerais devem ser tratadas
sem ferramentas desnecessárias. Otimização de IA não deve virar pré-requisito
para a migração dos subfluxos.

### 2. Chamar a operação certa

Contrato sugerido entre principal e ferramenta:

```json
{
  "runId": "referencia-do-lote",
  "commandId": "referencia-opaca-persistida",
  "operation": "agendar",
  "phase": "prepare",
  "protocolVersion": 1
}
```

O remetente, os eventos autorizados e os parâmetros originais ficam vinculados no
servidor. O subfluxo não escolhe outro telefone, outra agenda ou outra operação
mudando campos JSON. A API confere o comando, a fase, a validade e o estado do lote.
O Bearer de serviço continua necessário e não é retornado nos dados do workflow.

### 3. Consultar, preparar e executar

Cada subfluxo terá nós para ler contexto autorizado, solicitar a fase, distinguir
sucesso/conflito/dado ausente/encaminhamento e devolver um resultado tipado.
O commit final deve permanecer uma operação atômica da API: não separar a última
checagem e a gravação em duas chamadas independentes no n8n.

Possível rota: `POST /automation/whatsapp/commands/:commandId/execute`.
Apesar do nome, a rota só faz a fase autorizada pelo comando: `read`, `prepare` ou
`commit`. Não aceita `confirmed: true` fornecido pelo modelo como autorização.

Resultados devem ser confirmados no registro do servidor, não apenas no JSON
retornado ao principal. O subfluxo não pode fabricar `success` e fazer a API enviar
confirmação de algo que não ocorreu.

### 4. Confirmar em outra mensagem

Exemplo de criação de consulta:

1. Paciente escolhe horário → principal chama **Agendar / prepare**.
2. API valida e guarda proposta; subfluxo retorna a pergunta de confirmação.
3. Principal finaliza e envia a pergunta.
4. Paciente responde Sim → API encontra a proposta e autoriza seu comando.
5. Principal chama **Agendar / commit**.
6. API revalida e grava; subfluxo retorna resultado verificado.
7. Principal finaliza e envia confirmação.

O Sim dessa reserva continua no subfluxo **Agendar**. Não deve ser confundido com
**Confirmar presença**, que é outra operação para uma consulta já existente.
Remarcar e Cancelar usam o mesmo esquema de proposta e execução posterior.

### 5. Finalizar e entregar

Possível rota: `POST /automation/whatsapp/finalize`. Ela verifica o resultado
persistido do comando, atualiza histórico/pending e gera a entrega. Preservar
`delivery/:id/claim` e `sent`, rechecagem de pausa e registro do ID enviado.
Um único lugar envia ao paciente, independentemente da ferramenta utilizada.

## Estado, falhas e recuperação: parte mais delicada

Hoje há uma transação que cobre o processamento inteiro da mensagem. Não é
possível mantê-la aberta entre vários nós e chamadas HTTP do n8n. A coordenação
deve passar a usar estado persistido, revisão e uma concessão temporária de
processamento com prazo (lease), sem transação de banco atravessando workflows.

Planejar uma migration aditiva para um registro de execução/comando associado ao
lote, sem remover as três tabelas operacionais atuais. Campos mínimos:

- IDs do lote/comando e da execução n8n; vínculo com sessão e mensagens do lote;
- operação, fase e parâmetros validados; versão de conteúdo usada na decisão;
- revisão/geração da agenda, revisão das regras e expiração;
- estado, revisão de concorrência, lease e resultado confirmado;
- identificação da proposta pendente, operação idempotente e entrega associada.

A IA e os conteúdos já usados ficam identificados pela versão imutável da decisão.
Trocar o conteúdo enquanto um subfluxo roda não deve reconstruir a resposta com
uma versão diferente sem registrar a mudança. Dados operacionais devem manter o
prazo de expiração, sem transferir texto de mensagens para `whatsapp_handoff`.

Estados sugeridos: planejando → ferramenta pendente → ferramenta em execução →
resultado registrado → entrega pronta → enviada. Falhas distinguem operação
repetível, resultado incerto e envio incerto. Limpeza só apaga estados vencidos
segundo a retenção, sem remover encaminhamentos ou conteúdo.

A retomada deve ler o último passo confirmado. Se Google gravou e a resposta HTTP
se perdeu, recuperar a mesma operação pelo identificador existente, sem nova
reserva. Se WhatsApp recebeu mas o reconhecimento se perdeu, não reenviar
automaticamente. Desligar o atendimento, ignorar o contato ou assumir pelo celular
deve invalidar trabalho pendente, inclusive entre planejamento e execução.

## Agenda selecionada pela doutora

Continua exclusivamente `CalendarConnection` do painel. O comando não carrega
credencial Google e não aceita um ID de agenda escolhido no n8n. O fuso, os dias,
a duração, as antecedências e as indisponibilidades continuam no serviço atual.

Toda execução deve revalidar revisão/geração e ID da agenda. Se ela mudar entre
oferta, chamada do subworkflow e confirmação, a tentativa antiga é recusada e a
conversa precisa de nova consulta/proposta. Isso vale mesmo se a doutora trocar
para outra agenda e depois voltar. A trava compartilhada com a agenda manual e
o etag permanecem na gravação. Clientes externos Google ainda exigem a limitação
já documentada de não haver transação distribuída entre leitura e escrita.

## Onde mudar e complexidade

| Local | Mudança planejada | Complexidade |
|---|---|---|
| `scripts/prepare-complete-workflows.mjs` | Gerar o principal com sete chamadas reais e subfluxos derivados dos originais, com entradas/saídas e ramos próprios | Média |
| `n8n/workflows/completo/chatbot.json` | Dividir processamento em planejar → encaminhar → aguardar ferramenta → finalizar → entregar | Média |
| Sete JSONs de ferramentas em `n8n/workflows/completo/` | Reconstituir caminhos úteis dos originais, substituir chamadas diretas e tratar fases/resultados | Média; agenda de escrita exige mais cuidado |
| `backend/src/modules/automation/runtime.ts` | Separar planejamento, comandos, finalização e retomada; retirar commits/encaminhamentos diretos do caminho principal | Alta; principal parte da refatoração |
| Novos módulos de comando/coordenação e `backend/prisma/` | Persistir fases e concorrência entre chamadas, lease, migração aditiva e expiração | Alta |
| `backend/src/modules/automation/scheduling.ts` | Reusar regras e commits existentes; expor chamadas por comandos autorizados; preservar idempotência | Média |
| `backend/src/modules/handoffs/` | Reusar pausa e avisos no subfluxo, sem repetir destinatário/envio | Baixa a média |
| `packages/contracts/src/index.ts` e `automation/openapi.ts` | Contratos tipados de comando, retorno, resultado e versão do protocolo | Média |
| `scripts/setup-complete-workflows.mjs` | Importar dependências antes do principal, publicar conforme versão instalada e restringir chamadores; credenciais privadas | Média |
| `scripts/check-workflows.mjs` | Verificar os sete destinos, proibir bypass e conferir ausência de agenda/credenciais fixas | Baixa a média |
| `scripts/test-complete-workflows.mjs` | Executar principal + filhos no n8n real com API/Google/Evolution fictícios e verificar a cadeia | Média |
| `backend/tests/integration/automation-runtime.test.ts` e novos testes | Cobrir fronteiras entre etapas e recuperar falhas sem duplicar ação ou envio | Alta em cobertura |
| Frontend/agenda/prompt/editor | Preservar funções atuais; só alterar se a observabilidade exigir algum estado novo | Baixa; sem redesenho previsto |

Estimativa de escopo: cerca de 20–30 arquivos entre exports, módulos, contratos,
instalador, testes e documentação; não é uma contagem fechada. O núcleo de OAuth,
login, conteúdo e edição manual da agenda não precisa ser refeito. A maior parte
do risco está na confirmação e recuperação distribuída entre nós, não nos nomes
ou nas conexões visuais do desenho.

## Etapas para implementar posteriormente

1. **Inventário e cópia de trabalho:** mapa nó a nó dos dez originais, versões de
   nós da imagem instalada e baseline de testes. Preservar as correções atuais.
2. **Contrato e estado:** definir comandos/fases/retornos e migration; testar
   exclusividade de processamento, validade e autorização antes de ligar ferramentas.
3. **Planejamento/finalização:** extrair do runtime, mantendo o caminho atual
   disponível até a validação da nova coordenação.
4. **Primeira ferramenta de leitura:** integrar Horários livres ao principal e
   demonstrar no n8n pai → filho → retorno antes de avançar.
5. **Demais ferramentas:** Consultar; Agendar em duas fases; Remarcar, Cancelar,
   Confirmar presença; Encaminhar com pausa e aviso. Validar uma por vez.
6. **Auxiliares e recuperação:** ligar limpeza, erro, retorno de lease expirado e
   retomada do ponto certo após reinício.
7. **Regressão e aceite local:** testar a cadeia completa com dados fictícios,
   depois com agenda e número próprios de teste. Não ativar pacientes.
8. **Troca controlada do principal:** instalar a revisão nova e trocar somente
   após os critérios abaixo, com procedimento de retorno à revisão anterior.

Não enviar a mesma mensagem simultaneamente pelos dois principais. Se houver
retorno à revisão anterior, suspender novas entradas e conferir comandos em
andamento; não reproduzir mensagens com operação ou entrega incerta.

## Critérios de conclusão

- Cada uma das sete operações gera execução filha identificável a partir do
  principal; ela não aparece como concluída antes de passar pelo subworkflow.
- Consultas de leitura não escrevem. Agendar/Remarcar/Cancelar/Confirmar só fazem
  commit após confirmação válida; o Sim da reserva volta ao subfluxo correto.
- A mesma mensagem, comando ou retorno duplicado não produz segunda alteração.
- Trocar/reconectar a agenda entre quaisquer fases impede uso da agenda antiga.
- Revisão das regras, contato ignorado, desligamento, mídia, pausa e resposta
  manual continuam funcionando em todos os pontos de espera.
- Dois pacientes não compartilham contexto; duas reservas simultâneas do mesmo
  horário pelo painel/API não passam juntas.
- Falhar depois da gravação Google ou depois do envio WhatsApp não causa repetição
  automática; a retomada usa o registro correto e os avisos não são duplicados.
- Prompt e assuntos continuam os do painel; não há planilha, credencial Google
  paralela, horário fixo ou permissão do paciente definida pelo modelo.
- Medir chamadas de IA/Google e tempo de execução antes/depois com os mesmos
  cenários. Chamadas técnicas extras não devem chamar outra IA só para encaminhar.
- Os logs mantêm vínculo técnico entre pai/filho/comando, sem voltar a guardar
  indiscriminadamente texto de pacientes nas execuções do n8n.

## Fontes consultadas

- Código e originais privados do projeto, comparados em 15/12/2026.
- [Execute Sub-workflow](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.executeworkflow/): espera pela conclusão e retorno ao principal.
- [Subworkflows](https://docs.n8n.io/flow-logic/subworkflows/): entradas, restrição de chamadores e navegação entre execuções.
- [Call n8n Workflow Tool](https://docs.n8n.io/integrations/builtin/cluster-nodes/sub-nodes/n8n-nodes-langchain.toolworkflow/): alternativa com agente; publicação e cuidado com múltiplos itens. Não é a opção base deste plano.
