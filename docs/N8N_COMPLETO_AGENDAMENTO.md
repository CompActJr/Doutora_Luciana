# Workflows completos e agendamento da assistente

## WhatsApp em 16/12/2026 — interrupção e suspensão

Decisão vigente acima dos registros históricos. A área Conversas, sua faixa,
o contador e a devolução manual saíram do painel. Em Integrações ficam o
WhatsApp de avisos e o prazo de retomada. Só o outro WhatsApp da doutora
recebe os encaminhamentos, sem motivo clínico. A pausa individual permanece
até o fim da inatividade configurada. Pedidos para parar mensagens persistem
independentemente desse prazo. Ver [operação](PLANO_FINAL_ENTREGA.md).

### Operação

- Aplicar a migration aditiva `20261216000200_whatsapp_safety`, gerar o cliente Prisma
  e atualizar API e principal juntos. O ramo de recuperação roda a cada minuto.
  Ele verifica a Evolution e encaminha o aviso de suspensão ao número configurado.
  A confirmação usa o ID do incidente. Aviso sem confirmação pode ser tentado
  novamente após cinco minutos. Com a conexão caída, o aviso aguarda a volta do
  WhatsApp. Uma falha simultânea de n8n e API exige monitoramento independente.
- A API rejeita novos atendimentos automáticos e descarta a fila pendente ao detectar
  desconexão, três verificações com erro, três falhas consecutivas de envio com
  intervalo de até cinco minutos, mais de 120 entradas em um minuto ou três
  novas tentativas de reservar uma entrega já reservada em um minuto. Valores
  iniciais de operação, sem relação com cotas da Meta. Uma entrega já enviada ao
  provedor não pode ser recolhida. A pausa dura pelo menos 15 minutos e a
  retomada exige uma verificação positiva. Desligar as respostas manualmente
  mantém o atendimento automático desligado.
- `whatsapp_preference` guarda o identificador HMAC do remetente, a data e as
  flags, sem texto ou telefone. Pedidos explícitos em português são detectados
  antes da IA. O bloqueio geral cancela entregas pendentes e a memória da
  sessão. O bloqueio de lembretes permite responder a novas perguntas. Um
  futuro disparador de lembretes deve consultar `optedOut(tx,key,true)` antes
  de reservar envios. Nenhum disparador foi adicionado. Não existe reativação
  automática de consentimento. Preservar a chave de identidade e as preferências
  ao restaurar ou substituir o transporte no ambiente definitivo.
- A rota de configurações `GET /api/v1/handoffs` só retorna prazo e telefone de
  avisos. A limpeza horária remove pausas vencidas. A lista de pacientes e a
  rota de devolução foram retiradas. O simulador mantém a indicação fictícia.
- Para verificar sem tráfego externo, usar `pnpm run test:automation` e
  `node scripts/test-complete-workflows.mjs --safety` (n8n descartável).


Implementação local de 15/12/2026, autorizada pelo usuário ao receber o pacote
completo. Substitui o adiamento de agendamento automático dos planos anteriores.
Atendimento continua restrito aos números de teste; não é ativação para pacientes.

## Recebimento e adaptação

Dez originais preservados em `backups/workflow-intake/2026-12-15/`, ignorados
pelo Git: principal, aviso de erro, limpeza de memória e sete subworkflows.
Hashes em `n8n/workflows/completo/manifest.json`. Backups privados anteriores à
migration/importação em `backups/local/automation-2026-12-15/`.

As versões adaptadas ficam em `n8n/workflows/completo/`. O inventário no
`manifest.json` associa cada posição e tipo de nó original ao destino da adaptação.
O principal enfileira a entrada e solicita um plano à API. Um Switch seleciona
um dos sete filhos e aguarda seu retorno. Só o principal envia mensagens.
Os seis filhos de agenda solicitam leitura, proposta ou execução confirmada.
O sétimo solicita a pausa e prepara o aviso. A API guarda os parâmetros e o
resultado, verifica a autorização e finaliza a memória antes da reserva de entrega.
Assuntos gerais seguem direto para a finalização. A limpeza chama a API em vez de executar
SQL de exclusão sobre tabelas externas. O aviso usa texto fixo sem detalhes de erro.

Não se executou o prompt/código dos originais. Redis e a memória PostgreSQL
legados foram substituídos por estado operacional no banco do painel, evitando
dois controles de pausa/agenda e uma nova dependência de infraestrutura.

## Agenda selecionada no painel

Não existe ID de agenda configurado no n8n. Cada consulta usa `CalendarConnection`
atual e o fuso da agenda selecionada. Propostas guardam ID, revisão e geração da
conexão, revisão das regras e validade de dez minutos. Troca de agenda, reconexão
ou edição das regras invalida confirmações antigas, mesmo se a doutora depois
voltar à agenda anterior. A gravação usa o mesmo advisory lock das alterações
manuais, seleção e OAuth. Alterações externas Google continuam sujeitas ao etag;
não existe transação distribuída que impeça um cliente externo de criar outro
evento entre a última leitura e a escrita Google.

Regras iniciais fornecidas pelo usuário, editáveis em Configurações → Integrações:

| Regra | Inicial |
|---|---|
| Dias | Segunda a sexta; sábado e domingo selecionáveis |
| Duração | 60 minutos |
| Antecedência para agendar | 480 minutos (8 horas) |
| Antecedência para cancelar/remarcar | 24 horas |
| Horizonte | 30 dias, configurável até 90 |
| Segunda | 10h–18h |
| Terça | 14h–18h |
| Quarta e quinta | 8h30–12h |
| Sexta | 8h30–18h |

Expediente informado pelo usuário a partir do Google. Não foi inventado intervalo
de almoço. É possível adicionar períodos, mudar duração/antecedências e cadastrar
dias sem atendimento. Agenda ocupada, eventos de dia inteiro, feriados cadastrados,
antecedência e fuso são respeitados. A disponibilidade mostra até três opções.

O classificador IA propõe uma intenção com saída estruturada, sem permissão de
escrita. O servidor apresenta data/horário/operação. Só um Sim explícito à proposta
pendente executa; um “sim” escolhido pelo modelo não é autorização. Imediatamente
antes de gravar, o serviço verifica novamente agenda, regras, pausa, etag e conflitos.

Agendar cria `waiting`; confirmar grava `confirmed`; remarcar volta a `waiting`;
cancelar grava `cancelled` e `transparency: transparent`, preservando o evento.
IDs de criação e última operação são determinísticos para recuperar tentativas.
Em timeout ambíguo, não se repete automaticamente a alteração: a doutora confere.

## Identificação do paciente

O remetente vem do webhook autenticado, não de um telefone escolhido pela IA.
Eventos criados pelo bot recebem um HMAC em `extendedProperties.private.draPatientKey`.
Consulta/alteração automática só acessa eventos vinculados àquela conversa na
agenda atual. Não busca por nome ou telefone solto na descrição.

Para consultas antigas/manuais, a doutora pode abrir o evento em Agenda e usar
**Vincular WhatsApp**. A API exige sessão, origem, etag e revisão/geração atuais.
O número não é escrito nas observações nem devolvido pela leitura; apenas o hash
fica no Google. É possível substituir/remover o vínculo. Não houve vinculação em
massa ou alteração de consultas existentes durante a implantação.

## Memória, fila, falhas e pausa

Migration aditiva `20261215000300_automation_runtime`: `automation_settings`,
`automation_session` e `automation_message`. Nenhuma tabela anterior é removida.
Histórico máximo de 12 mensagens, propostas e recibos expiram em 24 horas. A limpeza
horária apaga só esses dados vencidos; não apaga conteúdo, versões, conversas do
simulador ou registros de encaminhamento.

Mensagens são agrupadas por três segundos, deduplicadas por remetente/ID e
processadas com trava por conversa e no máximo duas conversas simultâneas para
preservar conexões do banco; as demais permanecem na fila. Limites iniciais de 12 mensagens/minuto e
150/24h passam a conversa para a doutora. A recuperação a cada minuto retoma filas
e entregas prontas após reinício. Uma entrega tem reserva única; estados `sending`
ou `uncertain` não são reenviados automaticamente, pois o WhatsApp pode ter recebido.

Respostas enviadas pela assistente têm IDs confirmados no banco. Ecos `fromMe`
esperam dez segundos antes de serem classificados: IDs conhecidos não pausam;
mensagens manuais da doutora pausam só aquele paciente. Pausa é conferida antes
da IA, antes de alterar a agenda e ao reservar a entrega. Devolver apaga a memória
operacional da conversa e permite começar de novo. Sem retomada automática.

Falha de IA/configuração resulta em mensagem fixa, pausa e aviso conforme o número
cadastrado em Conversas. Falhas de envio ficam sem retentativa automática ambígua.
O workflow de erro consulta aviso seguro, sem enviar stack, texto clínico ou URLs
internas. Avisos operacionais gerais são limitados a um por cinco minutos.
Se a API inteira estiver fora do ar, o fluxo não consegue consultar o destinatário
nem persistir pausa: monitoramento por canal independente continua pendência de
produção. Mídia continua recebendo pedido de texto, sem interpretação automática.

## Operação local

```powershell
corepack pnpm run n8n:prepare:complete
corepack pnpm run n8n:setup:complete
# Instala inativos. Para substituir o webhook local, mantendo a lista de teste:
corepack pnpm run n8n:setup:complete -- --activate-test
node scripts/test-complete-workflows.mjs
```

A versão de coordenação de 15/12 exige a migration aditiva
`20261215000400_workflow_commands`, cliente Prisma regenerado e os novos exports
junto da API correspondente. A tabela `automation_command` vincula o lote à
execução pai e ao filho, com fase, revisão, concessão de 180 segundos e resultado.
Uma operação pendente por conversa. A expiração do lote remove seu comando em cascata.
A recuperação retoma o passo persistido e mantém envios incertos para revisão.

Na versão 2.46.6, a publicação por CLI grava `activeVersionId`. O Compose usa
`N8N_USE_WORKFLOW_PUBLICATION_SERVICE=false` para os filhos lerem essa versão.
Só reiniciar um contêiner anterior não atualiza o ambiente. Na troca autorizada,
suspender a entrada, conferir operações pendentes e envios incertos, aplicar a
migration e atualizar a API e o contêiner n8n. Importar dependências antes do
principal. O instalador publica cada filho antes de ativar o principal de teste.
Validar com número e agenda de teste. Para voltar, suspender entradas e restaurar
a revisão anterior da API e dos workflows em conjunto, sem reproduzir entregas
ou gravações incertas. Manter a migration aditiva e os dados.

Por padrão, o instalador usa o projeto `dra-dev` e transmite segredos por stdin.
`--check-production` só verifica os vínculos em memória. A preparação de produção
é separada e importa os fluxos inativos. Autenticação de entrada usa Header Auth próprio, configurado
no webhook da Evolution. O endereço é privado e diferente do teste anterior.
Credenciais ficam cifradas no n8n, ausentes dos exports. Os oito fluxos bloqueados
de novembro permanecem preservados. Não executar o instalador antigo da Evolution
para atualizar estes fluxos: ele voltaria o webhook para o ensaio anterior.

Rotas de serviço novas (Bearer n8n, sem Origin/cookies): `/automation/whatsapp/messages`,
`plan`, `commands/:commandId/execute`, `finalize`, `recover`, `cleanup`, `error`, `delivery/:id/claim` e
`delivery/:id/sent`. Rotas de painel: GET/PUT `/automation-settings` e PUT
`/calendar/events/:id/whatsapp`. Todas sob `/api/v1`.

O simulador continua sem ações externas. Para exercitar o agendamento real, usar
o WhatsApp autorizado e uma agenda própria de testes selecionada no painel.
O agendamento não ativa lembretes automáticos, PDFs, áudio ou a API oficial Meta.

## Coordenação por subworkflow validada em 15/12/2026

`corepack pnpm run test:automation:e2e` passou nos 38 testes. Com uma execução
principal e sete filhos distintos, a API real e o banco isolado confirmaram as
leituras, a gravação após Sim para cada uma das quatro operações e a pausa.
O teste preparou propostas fictícias antes de enviar as quatro confirmações.
Foram duas classificações de IA simuladas e seis listagens de eventos no provedor
fictício. O teste independente de falha da API também usou um n8n descartável.
Nenhuma mensagem real foi enviada.

Na regressão, a comparação de horários livres com o mesmo provedor fictício
mediu 28 ms na sequência direta de classificação e consulta e 222 ms no ciclo
com fila e comandos pela API. Ambos fizeram uma classificação e duas listagens.
A medição exclui a inicialização do n8n e não estima latência em produção.
A suíte geral teve 128 aprovações e dois testes pulados (SMTP e n8n legado).
A migration e os novos workflows foram exercitados apenas em ambientes descartáveis.

## Evidências anteriores à coordenação por subworkflow

- Cliente Prisma gerado e schema validado; migration aplicada localmente após backup.
- Tipagem nos três workspaces e lint frontend aprovados nas primeiras rodadas.
- Primeira integração: 113 aprovados, zero falhas e dois pulados; segunda rodada
  ampliada: 116 aprovados, zero falhas e dois pulados (SMTP e ensaio n8n antigo).
- n8n real executou o principal com APIs fictícias: enfileirou, processou, reservou
  entrega, enviou uma única mensagem fictícia e confirmou o ID. Zero ações externas.
- Operações Google, concorrência, vínculo do remetente, troca/reconexão da agenda,
  confirmação explícita e erro da IA usam provedor isolado nas integrações.
- Conferência final da interface e do webhook local registrada após execução abaixo.

Conferência final:

- 26 testes unitários backend e um de preparação de ambiente aprovados; dois
  testes Compose e verificação dos exports (8 bloqueados + 10 adaptados) aprovados.
- Suíte geral ampliada: 116 aprovados, zero falhas e dois pulados. Ensaio dirigido
  final: 17 aprovados, zero falhas, incluindo vínculo manual e desligar/religar.
- Navegador: oito verificações de Integrações aprovadas; regras persistiram após
  recarga, com dias padrão, 1h e 8h/24h. Layout conferido em 320/390/834/1440px.
- n8n real com API/Evolution fictícias executou tanto resposta simples quanto
  resposta + aviso à doutora, confirmando os IDs enviados e o aviso. Fixtures e
  payloads CLI removidos ao final, sem tocar em outros workflows.
- Principal, limpeza e aviso publicados localmente; teste anterior inativo e oito
  legados bloqueados preservados. Webhook autenticado aceitou evento fictício
  fora da lista; API ignorou sem IA/envio. Header Auth confirmado na Evolution.
- Após o primeiro reinício, a recuperação acusou rota ausente porque o watcher
  backend não carregara a edição. Backend retomado explicitamente sem build;
  rota retornou 200 e execuções seguintes da recuperação terminaram com sucesso.
  A versão instalada exige publicar também o workflow de erro; foi publicado.
- Uma chamada OpenAI real, somente com pedido fictício, retornou decisão válida
  de consultar disponibilidade. Consulta Google real de disponibilidade usou a
  agenda selecionada; leitura bem-sucedida, sem reservar nem alterar eventos.
- Conta (1), assuntos (14), versões (2) e conexão Google (1) preservados nas
  contagens anteriores/posteriores. Não houve envio WhatsApp real nos ensaios.

Ainda é necessário um ensaio humano de ponta a ponta com OpenAI, WhatsApp e agenda
própria de teste, incluindo a avaliação das respostas. Testes fictícios não são
aceite clínico nem autorização de atendimento em produção. Sem build, push ou VPS.
