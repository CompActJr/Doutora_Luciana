# Agenda de consultas — integração Google Agenda

## Agendamento pela assistente — 15/12/2026

Implementado no pacote completo local autorizado pelo usuário. Usa exclusivamente
a agenda selecionada aqui, com fuso/revisão/geração atuais, confirmação explícita
e status privados existentes. O editor também permite vincular/remover WhatsApp de
consultas manuais. Operação, regras e testes em
[N8N_COMPLETO_AGENDAMENTO.md](N8N_COMPLETO_AGENDAMENTO.md). Menções abaixo a agenda
somente manual descrevem etapas anteriores. Não há ativação para pacientes.

## Revisão de situações e cores — 15/12/2026

Decisão posterior do usuário: retirar **Concluídas**. As opções vigentes são
**Confirmadas** (verde), **Aguardando confirmação** (amarelo), **Cancelados**
(vermelho), **Não compareceu** (roxo) e **Sem status** (cinza). A paleta é
compartilhada pelos filtros, contagens, selos, barras, grade e Início. O contador
tem espaço e superfície próprios; não fica colado ao rótulo.

Cancelamento agora é administrativo: o evento permanece na agenda e recebe
`appointmentStatus: cancelled` na propriedade privada, junto de
`transparency: transparent`. Assim fica filtrável e libera o horário sem excluir
o registro. O campo de disponibilidade é documentado na
[referência oficial de eventos Google](https://developers.google.com/workspace/calendar/api/v3/reference/events#resource).
O Google continua sendo a fonte dos eventos, sem cópia local ou nova migration.

`DELETE /events/:id`, já usado pelo botão Cancelar consulta, agora faz esse PATCH
com confirmação/etag e retorna `{ success: true, event }`. O seletor de situação
também permite cancelar, com confirmação explícita na interface. Não remover
eventos reais para implementar esse estado. O servidor não altera o `status`
nativo para `cancelled`, pois isso eliminaria o evento da listagem corrente.

Reativar uma cancelada (inclusive limpar para Sem status) verifica sobreposição
e volta a marcar o horário como ocupado. Se outra consulta ocupar o intervalo,
retorna 409 e preserva o cancelamento. Editar/reagendar uma consulta que permanece
cancelada não bloqueia horários. Mudanças externas de horário não reabrem um
cancelamento; é necessária ação explícita no painel. Outras classificações seguem
a validação de horário existente. Falta continua disponível somente após o início.

Registros legados `done` não são transformados em cancelados: o metadado original
permanece intacto em leitura e a projeção mostra Sem status para revisão manual.
Eventos excluídos anteriormente pelo Google ou pela implementação antiga não são
recuperados automaticamente. Esta seção substitui as regras de conclusão e
exclusão abaixo, que descrevem o primeiro incremento.

Validação desta revisão: typecheck e lint aprovados, 22 testes unitários do
backend e integração com 100 aprovados, zero falhas e dois pulados. Navegador:
10 verificações aprovadas em 320–1440px, incluindo cancelamento preservado,
reativação com conflito, filtros e contagens; contraste em 576 combinações
renderizadas. Imagem móvel conferida visualmente. Provedor Google fictício e
banco isolado; disponibilidade no Google real ainda depende de aceite. Sem build.

## Status administrativos e filtros — 15/12/2026

A agenda permite registrar manualmente **Aguardando confirmação**, **Confirmada**,
**Concluída**, **Não compareceu** e limpar a classificação para **Sem status**.
Novas consultas começam aguardando, com opção explícita de confirmação no
formulário. Eventos antigos e externos não são classificados ao carregar.
O estado técnico `confirmed` do Google e o horário passado não comprovam
confirmação do paciente, realização ou falta.

O estado é um JSON versionado na propriedade privada `draAppointmentState` do
evento Google. Contém hash do ID da ocorrência, início/fim, estado, última
alteração e origem `panel`; não contém dados clínicos ou telefone. Não há nova
tabela, migration, credencial ou escopo OAuth. O hash de criação `draPayloadHash`
e propriedades de terceiros são preservados. Apenas a última situação é mantida;
isso não é auditoria imutável nem histórico de canceladas.

- `GET /events` projeta `appointmentStatus`, `statusUpdatedAt`, `statusSource` e
  `statusIssue`; nunca grava para classificar eventos antigos.
- `POST /events` aceita `appointmentStatus` inicial opcional (`waiting`/`confirmed`),
  com padrão `waiting`. A idempotência inclui o estado inicial e aceita recuperação
  de pedidos legados omitindo esse campo, sem alterar a classificação recuperada.
- `PATCH /events/:id` aceita o estado opcional, inclusive `null` para limpeza,
  junto com os campos administrativos. Notas/título preservam o estado anterior.
- `PATCH /events/:id/status` muda só a situação, com etag e revisão/geração de
  conexão; não exige reescrever horário nem passa pela checagem de sobreposição.
- Conclusão/falta só podem ser registradas após o início. Reagendar uma confirmada
  volta a aguardando, salvo confirmação explícita do novo horário. Concluídas e
  faltas precisam de correção para estado aberto ou sem status antes de reagendar.
- Alterar o horário diretamente no Google torna a classificação obsoleta na
  projeção; mostrar Sem status e pedir revisão. O estado é individual por
  ocorrência; não se aplica à série inteira.
- Tipos de evento que já eram somente leitura permanecem assim. Cancelamento
  continua removendo o evento, com confirmação e etag, sem virar conclusão/falta.

Filtros de desktop e celular incluem todas as categorias por padrão. Contagens
consideram IDs únicos no período principal, antes do filtro; o mini calendário
mostra o total por dia. Grade, mês e lista móvel usam a mesma seleção. O Início
exibe o mesmo estado. Mutações invalidam o cache; uma consulta anterior ainda em
andamento é descartada e refeita para não reverter visualmente o estado salvo.
Outras abas e alterações externas seguem a atualização existente por atividade
ou ação manual, sem promessa de sincronização instantânea.

WhatsApp não altera esses estados nesta entrega. As linhas `Status:` dos exports
legados não são interpretadas automaticamente. Plano, contratos, alternativas e
critérios de aceite: [PLANO_STATUS_CONSULTAS.md](PLANO_STATUS_CONSULTAS.md).

### Evidências locais — 15/12/2026

- `corepack pnpm run typecheck` e lint do frontend: aprovados após as alterações.
- `corepack pnpm test`: um teste de ambiente e 20 testes do backend aprovados,
  incluindo seis novos testes de domínio/adaptador de status.
- `corepack pnpm run test:integration`: **104 testes, 102 aprovados, zero falhas,
  dois pulados** (SMTP e n8n reais). A agenda inclui quatro novos agrupamentos
  cobrindo persistência, propriedades de terceiros/hash, status isolado em horário
  sobreposto, validações, timeout após escrita, transições, recorrência e hash legado.
- Navegador com Google fictício, conta/banco temporários e Next/Webpack:
  **10 verificações direcionadas aprovadas**, com
  `TEST_APPOINTMENT_STATUS_ONLY=true` e
  `corepack pnpm --filter @dra/frontend test -- --calendar`. Esse modo repete os
  novos estados, persistência/recarga, filtros e contagens de período, 320–1440px,
  correções, falta/conclusão, reagendamento, conflito, resposta antiga do cache,
  Início, contraste, OAuth e desconexão. Não é a suíte completa de todas as áreas.
- Os sete cenários existentes da agenda também passaram na execução anterior,
  antes da interrupção no novo teste do seletor. A rodada identificou um rótulo
  acessível que incorporava as opções do select; corrigido com nome explícito.
  O teste de duas abas agora prepara a edição local antes de abrir a segunda aba,
  verificando preservação de dados realmente alterados, inclusive diante de reload
  no ambiente de desenvolvimento. Houve uma primeira falha de inicialização do
  servidor isolado; o runner passou a expor diagnóstico de startup com segredos
  removidos, em vez de aguardar silenciosamente todo o timeout.
- Contraste: cinco situações medidas em desktop/celular; a varredura adicional da
  agenda conectada, editor e Início aprovou **576 combinações renderizadas**.
- Evidências ignoradas pelo Git: `frontend/.next/rebrand-stage10/calendar-results.json`,
  `frontend/.next/rebrand-stage7/agenda-status-320.png`,
  `frontend/.next/rebrand-stage7/inicio-status-1440.png` e resultados em
  `frontend/.next/contrast-review/`. Capturas de status inspecionadas visualmente.
- Ambiente de desenvolvimento: backend reiniciado para carregar as novas rotas,
  sem build. Saúde/prontidão em 8090 responderam 200; a nova rota de status
  respondeu 401 sem sessão. Não houve classificação de eventos reais ou alteração
  dos dados existentes da doutora.

Nenhum build, nova migration ou envio WhatsApp. A persistência foi comprovada no
provedor fictício da API, não em uma agenda Google real. Aceite com eventos
fictícios em uma agenda de teste real permanece pendente.

## Decisão vigente — uso exclusivo da doutora (23/11/2026)

O painel tem uma única titular: a Dra. Luciana. Não haverá equipe com login, perfil de editor, convites, cadastro de outras pessoas ou gestão de usuários. Login, recuperação de senha e sessões continuam protegidos. A conta original, credenciais e conteúdos devem ser preservados; contas legadas não recebem acesso. A tabela interna `panelOwner` identifica a titular, sem administração dessa titularidade pela interface ou API.

Não implementar uma aprovação/liberação adicional de conteúdo para o n8n separada da ativação de versão já existente. Na etapa 3, a automação deverá consumir a versão ativa do painel, mantendo identificação da versão utilizada. Rascunhos, histórico e restauração continuam disponíveis. Esta decisão não ativa integrações externas nem envio de WhatsApp, que permanecem pendentes.

Referências antigas a admin/editor e administração de acessos são históricas e foram substituídas por esta decisão. Não reintroduzir essas funcionalidades ou a liberação adicional sem nova solicitação explícita do usuário.


Data: 11/11/2026. Por solicitação do usuário, esta entrega foi **antecipada à etapa 3 de WhatsApp/n8n**, que permanece adiada e pendente. Não depende de OpenAI ou n8n para funcionar.

## O que foi implementado

- Área `/agenda`, com acesso exclusivo de `admin`, também validado em cada rota da API. A equipe `editor` não recebe automaticamente acesso aos dados de consultas.
- Conexão pelo botão **Conectar Google Agenda**, autorização da conta Google e seleção de uma agenda com permissão de edição. Não é necessário tornar a agenda pública.
- Visualização por dia, semana ou mês, navegação de datas, horário de início/término, recorrência e eventos de dia inteiro. Desde 12/11/2026, dia/semana usam grade horária no desktop e seleção de dia com compromissos em lista no celular; referência em [INTERFACE_REFERENCIA.md](INTERFACE_REFERENCIA.md). Atualização manual; sem sincronização por push ou polling automático.
- Criação de consultas com título, observações administrativas, início e término. Não há duração clínica padrão: horários são preenchidos pela administradora.
- Edição/reagendamento e cancelamento confirmado de eventos comuns com horário e sem convidados. Recorrências expandidas permitem alterar **somente a ocorrência escolhida**, sem editar a série inteira.
- Eventos especiais, bloqueados, de dia inteiro, com convidados ou com textos acima dos limites de edição são exibidos como somente leitura; devem ser gerenciados no Google Agenda. Nenhum convite ou participante é cadastrado pelo painel.
- Indicação de carregamento, erros, ausência de conexão, necessidade de reconexão, vazio, alteração não salva e conflito. Uma falha não é apresentada como consulta salva.

O Google é a fonte dos compromissos. Não há cópia local de consultas ou informações clínicas no PostgreSQL: os eventos são consultados diretamente pela API. Conta, agenda escolhida, fuso e credencial cifrada ficam persistidos para a conexão sobreviver a reinícios.

O simulador e a IA **não têm acesso à agenda** neste incremento. Não há agendamento automático, envio de WhatsApp, lembretes implementados pelo painel ou alteração do workflow n8n. Regras e notificações próprias da agenda/conta Google continuam sujeitas à configuração do Google.

## Conectar pela primeira vez

Ajuste de interface em 12/11/2026: tutorial técnico, link do console e URI OAuth removidos do painel a pedido do usuário. Verificação executada: `pnpm --filter @dra/frontend run typecheck`, aprovada; busca no código confirmou ausência desses elementos na interface. Nenhum build ou teste com conta Google real foi executado por essa alteração.

Há uma configuração técnica inicial do aplicativo, de responsabilidade da equipe de desenvolvimento. Este roteiro é documentação interna e não aparece na interface da doutora. Depois dessa preparação, ela usa o botão de conexão e escolhe sua conta/agenda.

1. No projeto Google Cloud da clínica, habilitar a **Google Calendar API**.
2. Configurar a tela de consentimento OAuth. Em modo de teste, cadastrar a conta da doutora como usuária de teste. Disponibilidade, verificação do aplicativo e expiração de autorizações em modo de teste devem ser conferidas no Google antes do uso real.
3. Criar um cliente OAuth do tipo **Aplicativo da Web**. Não usar apenas uma chave de API ou credencial do n8n.
4. Cadastrar exatamente a URI de retorno correspondente ao `APP_ORIGIN` do ambiente, conforme a tabela abaixo. O endereço e as instruções do Google Cloud ficam nesta documentação interna:

| Ambiente | URI |
|---|---|
| Docker de desenvolvimento | `http://localhost:8090/api/v1/calendar/oauth/callback` |
| Frontend/API no host | `http://localhost:3000/api/v1/calendar/oauth/callback` |
| Produção | `https://DOMINIO_DO_PAINEL/api/v1/calendar/oauth/callback` |

5. Configurar somente no ambiente privado do backend:

```dotenv
GOOGLE_CALENDAR_CLIENT_ID=
GOOGLE_CALENDAR_CLIENT_SECRET=
GOOGLE_CALENDAR_TOKEN_KEY=
```

`GOOGLE_CALENDAR_TOKEN_KEY` é uma chave exclusiva AES-256: **64 caracteres hexadecimais aleatórios**, gerados com ferramenta criptográfica. Não reutilizar segredo de sessão, chave n8n ou senha do banco. Guardar a chave com o ambiente privado/backups criptografados; perder/trocar essa chave impede ler credenciais anteriores. Não enviar segredos pelo chat nem versioná-los.

6. Com banco já migrado, carregar as variáveis no backend sem build:

```powershell
docker compose --env-file .env -f compose.yaml -f compose.dev.yaml up -d --no-build --no-deps --wait backend
```

7. Entrar como administradora em `/agenda`, clicar **Conectar Google Agenda**, autorizar as permissões solicitadas e clicar **Escolher agenda**. Preferir uma agenda da clínica, conferindo seu nome e fuso. Apenas agendas editáveis são oferecidas.
8. Validar primeiro em uma agenda de teste, com compromissos fictícios. Só depois selecionar a agenda de consultas real e obter o aceite da doutora.

Sem as três configurações, o botão fica desabilitado e a aplicação mostra apenas “A conexão com o Google Agenda ainda não está disponível.” Não há tutorial, link do Google Cloud ou URI de retorno na interface. Não cria dados demonstrativos nem exibe horários fictícios como reais. O estado de configuração não comprova que as credenciais do Google são válidas.

## Autorização e proteção das credenciais

O fluxo segue a [autorização OAuth para aplicações Web do Google](https://developers.google.com/identity/protocols/oauth2/web-server). O backend solicita acesso offline e consentimento explícito para obter refresh token. Escopos: `openid`, `email`, `calendar.calendarlist.readonly` e `calendar.events`, com os dois últimos sob `https://www.googleapis.com/auth/`.

- `state` aleatório, armazenado apenas como SHA-256, vinculado à administradora e com validade de dez minutos/uso único. Uma nova tentativa da mesma administradora substitui a anterior. O callback exige sessão e perfil válidos.
- PKCE S256; o verificador fica cifrado no banco. O callback não confia em Host/headers do cliente para construir URLs.
- Refresh token cifrado com AES-256-GCM, IV aleatório e autenticação do conteúdo. Access token é obtido para a operação e não é enviado ao navegador nem persistido.
- Respostas públicas não incluem tokens, segredos ou verificador OAuth. Logs de requisições permanecem desativados; erros brutos do Google não são repassados.
- Falha/rejeição do OAuth preserva uma conexão existente. Revogação ou `invalid_grant` solicita reconexão. Reautorizar reinicia a seleção da agenda.
- Desconectar apaga a credencial local e tenta revogar o acesso no Google, **sem apagar eventos**. Se a revogação externa não for confirmada, a interface avisa para revisar as permissões da conta Google.

Use dados administrativos mínimos no título/observações e evite diagnósticos ou detalhes clínicos. Credenciais e ambiente precisam permanecer protegidos também nos backups.

## Horários, conflitos e retentativas

A API usa o fuso IANA da agenda selecionada, sem supor deslocamento UTC fixo. Horários inexistentes ou ambíguos em transições de fuso são rejeitados. O fim precisa ser posterior ao início, com limite técnico de 12 horas por consulta; isso não define duração clínica aprovada. Consultas de listagem aceitam períodos de até 42 dias, com limite superior exclusivo.

Antes de salvar/reagendar, o painel consulta eventos sobrepostos, incluindo bloqueios de dia inteiro; eventos transparentes não bloqueiam. Operações do próprio painel são serializadas por trava transacional. **Isso não oferece exclusão atômica contra outros aplicativos**: um evento pode ser criado diretamente no Google entre a verificação e a gravação. Atualize a visualização e valide esse comportamento no uso real.

Edição/cancelamento enviam o `etag` atual com [`If-Match`](https://developers.google.com/workspace/calendar/api/guides/version-resources), impedindo sobrescrita do mesmo evento alterado externamente. Um conflito mantém o formulário; reabra a versão atual antes de salvar.

Criação usa `requestId` e ID determinístico aceito pelo Google, com hash do corpo em propriedade privada. Uma retentativa após timeout recupera a criação anterior em vez de duplicá-la. Reutilizar a tentativa com conteúdo diferente é rejeitado. A API nunca repete automaticamente uma gravação que possa já ter sido realizada.

Revisão e geração da conexão acompanham as operações e o editor, evitando que um formulário antigo seja aplicado silenciosamente a outra conta/agenda após reconexão. A [listagem de eventos](https://developers.google.com/workspace/calendar/api/v3/reference/events/list) trata paginação e expande recorrências; não toma uma página incompleta como ausência de conflito.

## Banco e operação

Sexta migration aditiva: `20261111000400_google_calendar`, com `calendar_connection` e `calendar_oauth_state`. Não altera contas, senhas, sessões, rascunhos, versões ou conversas existentes.

```powershell
pnpm run db:generate
pnpm run db:migrate
```

Desenvolvimento usa aplicação das migrations pelo host. A imagem antiga do serviço `migrate` **não deve ser utilizada** até um build explícito que inclua as migrations novas. Nenhum build é executado pelo fluxo de conexão ou pelos testes.

O Compose passa as três variáveis somente ao backend; frontend e n8n não recebem credenciais. `.env.example` e `.env.production.example` têm valores vazios. A API pode permanecer ativa com Google não configurado.

## API

Todas as rotas exigem administradora ativa. Mutações, exceto o callback OAuth GET controlado por state, exigem origem exata e JSON. Contratos públicos em `packages/contracts/`; OpenAPI autenticada atualizada em `/api/v1/openapi.json`.

| Método e rota sob `/api/v1/calendar` | Função |
|---|---|
| `GET /status` | Configuração, conta, seleção, fuso e necessidade de reconectar, sem tokens |
| `POST /connect` | URL de autorização Google com state e PKCE |
| `GET /oauth/callback` | Consome autorização e redireciona ao painel |
| `GET /calendars` | Agendas editáveis da conta |
| `PUT /selection` | Selecionar agenda/fuso com revisão e geração da conexão |
| `POST /disconnect` | Desconectar localmente e tentar revogação |
| `GET /events` | Eventos no período `from`/`to`, com revisão/geração |
| `POST /events` | Criar consulta com `requestId` |
| `PATCH /events/:id` | Editar/reagendar com `etag` |
| `DELETE /events/:id` | Cancelar com `etag` e confirmação explícita |

## Validação e pendências

Os testes automatizados usam PostgreSQL temporário, contas fictícias e provedor Google injetado. Não representam autorização ou operação de uma conta real da doutora.

- `pnpm run typecheck`: três workspaces aprovados.
- `pnpm test`: um teste de ambiente e quatro de API/configuração aprovados.
- `pnpm run test:infra`: dois testes de Compose aprovados.
- `pnpm run db:validate`: schema válido.
- `pnpm run test:integration`: 61 aprovados, incluindo cinco agrupamentos; um cenário SMTP pulado nesta rodada. Dezesseis cenários novos em `backend/tests/integration/calendar.test.ts`.
- Casos novos: admin/editor/anônimo, origem/JSON, ausência de configuração, state/PKCE/expiração/replay/vínculo, cifra/decifra e chave errada, seleção/revisões/gerações, fuso/DST, idempotência após timeout, concorrência e sobreposição, listagem/dia inteiro, etags, convidados somente leitura, cancelamento, reconexão, revogação, falha OAuth, bloqueio de acesso e contrato HTTP Google/paginação/limites.

Runner de navegador: `pnpm run test:calendar:browser`, com os mesmos requisitos de Playwright/Chromium do [ensaio da etapa 2](VERSOES_SIMULADOR_IA.md). Usa portas 3100/3101 e banco `dra_auth_test_ui_*` exclusivos. A autorização é interceptada pelo navegador e as operações ficam em provedor fictício. O código de fixture não é importado pelo servidor real. Capturas ficam em `backups/validation/calendar/`, ignoradas pelo Git.

Resultado final: **13 verificações de navegador aprovadas**. Incluem OAuth interceptado/seleção, horários, criar/reagendar/cancelar, conflitos preservando formulário, concorrência em duas abas, recorrências e eventos de dia inteiro, teclado, conexão após recarga, desconexão e bloqueio da equipe. Dia/semana/mês em 320/390/768/1024/1536px sem overflow horizontal. Capturas desktop/celular inspecionadas. Não representa auditoria formal de acessibilidade ou aceite do Google real.

As primeiras tentativas identificaram ajustes no rótulo do seletor e na sincronização do runner. Um redirecionamento inicial chegou à tela de erro OAuth do Google usando somente cliente fictício inválido; nenhum token ou autorização real foi obtido. A interceptação foi corrigida para abranger todas as requisições. Um ensaio interrompido deixou banco temporário, identificado pelo nome exclusivo e removido após confirmar o encerramento dos servidores de ensaio. A execução final terminou aprovada com limpeza normal.

Migration aplicada no desenvolvimento sem build. Comparação `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`: sem diferenças. SHA-256 de todos os registros anteriores idêntico após migration/reinício: uma administradora, uma conta, uma sessão, sete respostas, cinco informações e uma configuração da assistente. Os exemplos continuam em revisão; nenhum evento fictício ou conta Google foi criado no desenvolvimento.

Regressão de navegador da etapa 2 reexecutada: **14 verificações aprovadas**. Conferência final: zero bancos temporários restantes e zero conexões/estados OAuth no desenvolvimento. Backend/frontend/PostgreSQL/n8n saudáveis; painel e prontidão HTTP 200, `/agenda` redireciona anônimos ao login e `/api/v1/calendar/status` responde 401 sem sessão. Serviços deixados em execução em `http://localhost:8080`, com dados/volumes e outros projetos Docker preservados. Nenhum build realizado.

Pendências para aceite real:

- Criar/configurar cliente Google Cloud, consentimento e permissões; cadastrar URI exata e ambiente privado.
- A doutora autorizar sua conta e selecionar uma agenda de teste; confirmar calendário/fuso/compartilhamento corretos.
- Validar leitura, criação, edição/reagendamento e cancelamento diretamente no Google, com dados fictícios; conferir que outros eventos e recorrências são preservados.
- Validar expiração, revogação, reconexão e indisponibilidade com o provedor real, sem duplicar consultas.
- Avaliar conflitos feitos por aplicativos externos e obter aceite de uso da doutora.
- Build/validação dos novos artefatos de produção/migrador dependem de pedido explícito. VPS, HTTPS e demais pendências operacionais continuam abertas.

WhatsApp/n8n, OpenAI real e revisão clínica da etapa 2 mantêm suas pendências próprias. Lembretes e agendamento automático por IA não foram antecipados nesta entrega.
