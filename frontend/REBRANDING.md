# Rebranding — etapa 1

## Complemento funcional — status da agenda, 15/12/2026

Os filtros anteriormente indisponíveis agora usam a situação administrativa
persistida pela API: aguardando, confirmada, cancelada, não compareceu e sem
status. Desktop e celular têm a mesma seleção; o Início apresenta o mesmo dado.
Eventos antigos não são classificados por inferência. Editor protege alterações
e solicita revisão da confirmação ao reagendar; estado da ocorrência é vinculado
ao horário no Google. Esta entrega foi solicitada além do rebranding visual e
inclui backend/contratos. Substitui as pendências históricas abaixo referentes
à ausência desses campos de status, sem acrescentar telefone/paciente estruturado.
Revisão posterior no mesmo dia: Concluídas foi retirada a pedido do usuário.
Verde/amarelo/vermelho/roxo/cinza identificam as cinco situações nos filtros,
contadores, selos e eventos. Cancelar mantém o registro e libera o horário;
reativar exige horário livre. Estilos centralizados em `appointmentStatusStyles`.

Typecheck/lint aprovados; 10 verificações de navegador direcionadas passaram em
320–1440px, com contraste medido e provedor Google fictício. Capturas de Agenda e
Início com os novos estados foram inspecionadas. Relatório completo e limitações
em [../docs/AGENDA_GOOGLE.md](../docs/AGENDA_GOOGLE.md).

Implementado em 09/12/2026. Referência: `docs/design/HANDOFF.md`, seção 6,
etapa 1, e `docs/design/screens/00-guia-de-estilo.png`.

## Alterações

- Regras atuais registradas em `frontend/AGENTS.md`, preservando o bloco do Next.
  O AGENTS da raiz permanece intacto, conforme o escopo restrito ao frontend.
- Paleta e variáveis semânticas shadcn do handoff mescladas em `src/app/globals.css`.
  Manrope em `src/app/fonts.ts` e aplicada no layout raiz via `next/font/google`.
- Tema claro único: areia, campos marfim, cartões brancos, ações marinhas, texto
  dourado em `gold-700`, feedbacks de sucesso/erro legíveis em superfícies claras.
- Estilos antigos adaptados sem alterar a estrutura ou os fluxos das telas.
  Removidos blur, vidro e fundos decorativos em degradê. O padrão de linhas de hora
  da agenda é funcional e foi preservado; não é um fundo decorativo.
- Sete PNGs em `public/brand/` e três SVGs oficiais em `public/integrations/`,
  sem alterações nos arquivos fornecidos. Login usa a logo vertical colorida.
- Estado de carregamento da Assistente usa `text-muted-foreground`, pois
  `--muted` agora representa uma superfície no padrão shadcn.

## Validação

- `corepack pnpm --filter @dra/frontend run typecheck`: aprovado.
- `corepack pnpm --filter @dra/frontend run lint`: indisponível; o pacote não
  possui script/configuração de lint. Não foi declarado como aprovado.
- O pacote também não possui script `test` próprio. Os ensaios do frontend estão
  nos runners de navegador da raiz, executados com Playwright já disponível.
- `corepack pnpm run test:design:browser`: 10 verificações aprovadas, incluindo
  autenticação/recuperação, persistência, navegação, teclado, prévia e ausência de
  overflow em 320/390/768/1024/1440px.
- `corepack pnpm run test:dashboard:browser`: 6 verificações aprovadas, incluindo
  estado vazio financeiro, ajustes no simulador, histórico, agenda fictícia e
  responsividade. Capturas em `backups/validation/dashboard/`.
- Verificação de estilos computados em 1440/834/390px: Manrope efetivamente
  carregada, sem overflow, cores conforme os tokens, `color-scheme: light`,
  cartões sem blur e nenhuma requisição externa no navegador.
- Dados, conta e provedores dos ensaios são fictícios e isolados. Nenhuma chamada
  externa OpenAI/Google ou envio WhatsApp. Sem builds nem remoção de volumes.

## Comparação visual e limites desta etapa

Comparados o guia de estilo, `01-desktop-login.png`, `20-celular-login.png` e
`02-desktop-inicio.png` com
capturas reais do frontend. Cores computadas: fundo `#ECE7DE`, cartão `#FFFFFF`,
campo `#FCFBF8`, botão `#1D3B53` com texto branco; cartão sem backdrop filter.
Capturas intermediárias em `frontend/.next/rebrand-stage1/` (ignoradas pelo Git).
As capturas do runner existente ficam em `backups/validation/design/`.

O layout ainda é o anterior: sidebar no desktop (opaca marinha, com sua marca
clara legível), campos e controles existentes. Shell e navegação são a etapa 2.
O login desktop ainda tem logo de 172px, título de 24px, rótulos menores, link sem
sublinhado e botão sem a sombra do print. No celular ainda há cartão, logo mais
abaixo e botão dentro do formulário. A etapa 4 implementará essas medidas e o
layout móvel do login; esta etapa não declara equivalência visual das telas.
No Início, a distribuição das conexões, o card marinho do ChatGPT, os logos de
integração e a organização do simulador/compromissos pertencem à etapa 5.

Tokens shadcn preparados; inicialização da biblioteca e componentes ficam na
etapa 3. A instalação deve preservar os tokens e o lockfile único do monorepo.

## Dependências para as próximas etapas

Esta etapa não exige dados novos da API. O handoff já aponta necessidades futuras:

- Saldo em reais e consumo mensal/diário: falta contrato de consulta financeira;
  mostrar “Consumo indisponível” enquanto ausente.
- Regras da assistente vindas do simulador: falta confirmar contrato para lista
  com texto, origem, data e edição. Não simular persistência desse recurso.
- Telefone por compromisso: falta uma fonte estruturada definida; ocultar o link
  WhatsApp quando o dado não existir.
- “Salvar = ativo” diverge da API de rascunhos/versões atual. Não alterar o backend
  nem afirmar uso no atendimento por meio de uma mudança visual.

Alterações preexistentes de dashboard, autenticação, conta única e backend não
fazem parte desta entrega e permanecem preservadas no diretório de trabalho.

# Rebranding — etapa 2

Implementado em 09/12/2026. Referência: seção 6, etapa 2, do handoff.

## Alterações e arquivos

- `src/components/app/`: `app-shell.tsx`, `top-nav.tsx`, `bottom-nav.tsx`,
  `attendance-nav.tsx`, `header-actions.tsx` e `navigation-items.ts`. Moldura
  marfim de até 1400px, topo em pílula a partir de 768px, wordmark a partir de
  1280px e barra móvel de cinco itens, com 68px de altura e afastamento de 12px.
- `src/app/(painel)/layout.tsx`: usa o shell novo e mantém `requireUser`.
  Removida a navegação antiga de `src/components/panel/navigation.tsx` e o
  componente local `panel-shell.tsx`, substituídos pelos componentes acima.
- `src/app/(painel)/mais/page.tsx`: Integrações, Conta e Sair, com nome/e-mail
  da sessão. Avatar e engrenagem abrem essa página.
- `src/app/(painel)/configuracoes/versoes/page.tsx`: rota antiga protegida
  redireciona ao Início. Sem alterações, exclusões ou ativações na API.
- `src/components/responses/response-workspace.tsx`: retirado o atalho para
  Versões. Permanecem as proteções contra perda de edição e os rascunhos reais.
- `src/components/ui/icon.tsx`: ícones usados pela nova navegação; migração
  para lucide e componentes shadcn prevista na etapa 3.
- `src/app/globals.css`: removidos estilos da sidebar e do shell antigo;
  pontos de quebra alinhados a 768px e adaptação provisória do Início no tablet.
- `package.json`, `tests/run-browser.mjs`, `tests/shell-browser-checks.mjs` e
  `tests/design-browser-checks.mjs`: comando de testes do frontend, com o
  ensaio existente adaptado à nova navegação e verificações específicas do shell.
- `AGENTS.md` e este relatório: instruções e evidências atualizadas.

## Validação

- `corepack pnpm --filter @dra/frontend run typecheck`: aprovado.
- `corepack pnpm --filter @dra/frontend run lint`: executado, mas indisponível
  (`ERR_PNPM_RECURSIVE_RUN_NO_SCRIPT`); o pacote ainda não tem lint configurado.
- `corepack pnpm --filter @dra/frontend test`: 14 verificações aprovadas.
  Incluem shell em 320/390/767/768/834/1024/1279/1280/1440/1920px, teclado,
  proteção de edições, agrupamento Atendimento, redirecionamento protegido de
  Versões sem modificar registros, conta/saída e os fluxos dos editores e simulador.
- Seis áreas verificadas contra overflow em 320/390/768/1024/1440px.
  Sem erros de página/hidratação capturados ou requisições externas no navegador.
- Playwright/Chromium já instalados, selecionados por `PLAYWRIGHT_PACKAGE_JSON`;
  banco temporário, conta fictícia, fixtures existentes e portas 3100/3101.
  Servidor Next em Webpack. Sem builds ou exclusão de volumes.
- Os runners históricos da raiz permanecem intactos pelo escopo somente
  frontend; suas expectativas de sidebar/Versões foram atualizadas na cópia
  em `frontend/tests/`. Usar o comando acima para validar a navegação atual.

## Comparação visual e limites

Capturas reais `shell-1440.png`, `shell-834.png` e `shell-390.png` em
`frontend/.next/rebrand-stage2/`, comparadas com `02-desktop-inicio.png`,
`10-tablet-inicio.png` e `21-celular-inicio.png`. Os testes também capturam
Atendimento, Mais e demais áreas. As imagens locais são ignoradas pelo Git.

O shell segue cores, moldura, posições da marca e navegação das referências.
Há pequenas diferenças de largura da pílula superior e desenho dos ícones;
lucide será padronizado na etapa 3. No tablet, os cantos de 32px seguem a regra
textual do handoff, embora o print mostre a superfície chegando aos cantos retos.
O sino não recebe ponto dourado fictício; o avatar usa as iniciais da sessão
(DF no ensaio), em vez de fixar LC.

O conteúdo interno continua no layout anterior: cards de conexão, disposição
do simulador e da agenda, tamanhos de títulos e telas dos editores. No tablet,
o simulador ainda antecede a agenda; no celular, os cards ainda não têm a
organização final. Esses ajustes pertencem às etapas 5 e 6. As abas de
Atendimento já agrupam as rotas, mas sua integração com o título da página
será concluída na etapa 6. Esta entrega não declara igualdade das telas completas.

## Dado ausente

Falta um contrato de notificações (listagem e indicação de itens não lidos).
O sino mostra “Notificações indisponíveis no momento.” e não exibe contador
ou ponto de aviso. As demais dependências da API registradas na etapa 1 continuam.
Remover a interface de Versões não transforma o salvamento de rascunhos em
ativação: essa divergência funcional permanece explicitada para Atendimento.

# Rebranding — etapa 3

Implementado em 09/12/2026. Referência: componentes da seção 5 do handoff e
`00-guia-de-estilo.png`. Configuração solicitada: GPT-6 Astra, esforço HIGH.

## Implementação e arquivos

- `components.json`: shadcn inicializado com Radix/preset nova pelo CLI 4.24.1.
  O CSS e o layout foram conferidos após o inicializador: Manrope e os tokens
  anteriores foram preservados. Base técnica: [instalação oficial do shadcn](https://ui.shadcn.com/docs/installation/next).
- `src/components/ui/`: Button, Badge, Card, Input, Textarea, NativeSelect,
  Toggle, ToggleGroup e Sheet gerados pelo registro oficial e adaptados.
  Botão principal marinho com altura mínima de 44px e formato de pílula;
  variantes secondary/ghost/highlight/outline e tamanho icon. Campos de 48px,
  cantos de 14px, fundo marfim; cartões brancos de 22px e sem borda.
  O select nativo mantém teclado e seletor do sistema operacional no celular.
- `src/components/app/`: Segmented, StatusBadge, AppCard, Field,
  IntegrationLogo, ConnectionCard, AppointmentItem, WhatsAppLink,
  MonthCalendar, DayTimeline, WeekGrid, ChatBubble, ChatComposer,
  PhoneFrame, AdjustPanel e AdjustSheet.
- `bottom-nav.tsx` e `header-actions.tsx`: navegação passa a usar lucide;
  sino reutiliza Button. `top-nav.tsx`: imagens locais pelo componente Image,
  com dimensões explícitas e sem serviço externo de otimização.
- `src/lib/utils.ts`: utilitário `cn` usado pelas bases shadcn.
- `src/app/globals.css`: somente importação de `tw-animate-css` nesta etapa.
  Os estilos anteriores não relacionados permanecem preservados.
- `package.json` e `eslint.config.mjs`: dependências exatas e lint configurado
  com regras Next/React/TypeScript. O CLI shadcn foi usado para geração, mas
  não permanece como dependência da aplicação.
- `tests/fixtures/component-gallery.tsx`, `tests/components-browser-checks.mjs`,
  `tests/run-browser.mjs` e `tests/shell-browser-checks.mjs`: catálogo e ensaios
  dos componentes, integrados aos testes do frontend.
- `tests/design-browser-checks.mjs`: aguarda o título da resposta carregada
  antes de abrir sua prévia, eliminando a disputa com a resposta assíncrona
  da API no teste desktop.
- `src/app/(painel)/design-system-test/page.tsx`: entrada do catálogo, protegida
  por sessão e pela combinação `DRA_BROWSER_TEST=true` + origem local 3100.
  Fora do ensaio, chama `notFound`. Sem link na navegação do produto.
- `AGENTS.md` e este relatório: instruções e evidências.
- `pnpm-lock.yaml` da raiz: única exceção de arquivo fora de `frontend/`,
  necessária às dependências do workspace. Preservadas as resoluções anteriores
  do backend, os outros manifests e o lockfile único. Nenhum código de backend,
  Prisma, contratos ou n8n foi alterado nesta etapa.

## Contratos dos componentes

Os componentes são bases visuais controladas, sem chamadas à API ou persistência
embutida. A ligação com cada tela pertence às etapas seguintes.

- `Segmented` recebe valor/opções/callback; mantém uma seleção e usa navegação
  por teclado do Radix. O trilho escuro é uma variante explícita.
- `Field` associa rótulo, descrição e erro ao controle filho. Selos aceitam
  status explícito; ausência de status não vira confirmação automática.
- `WhatsAppLink` só renderiza com número internacional válido, sem inferir país
  ou DDD. Nome longo quebra linha e o item reserva espaço para o alvo de 44px.
- `MonthCalendar` recebe mês, seleção, hoje, semana e contagens. Usa segunda
  como início da semana; setas/Home/End movimentam o foco entre dias e meses.
  Datas são calculadas em UTC para evitar deslocamento pelo fuso do navegador.
- `DayTimeline`/`WeekGrid` recebem datas locais, minutos, eventos e o horário
  atual explicitamente. Não derivam status do evento nem inventam procedimento
  ou telefone. Eventos simultâneos dividem colunas. Grade semanal estreita tem
  rolagem interna; não expande a página inteira.
- `ChatComposer` trata envio por formulário/Enter, composição de caracteres,
  mensagem vazia e processamento. `ChatBubble` permite seleção por botão,
  com indicação acessível e anel visual.
- `AdjustPanel` bloqueia salvamento por padrão. Exige callback e disponibilidade
  explícitos; “Sempre” fica indisponível sem suporte a regras. Não declara
  “já em uso no atendimento”. `AdjustSheet` contém foco, restaura-o ao fechar
  e bloqueia fechamento enquanto o salvamento informado está em andamento.

## Validação e comparação

As capturas do catálogo ficam em `frontend/.next/rebrand-stage3/`, ignoradas
pelo Git: `components-1440/834/390/320.png`, `base-1440/834/390/320.png`,
`selected-bubble.png` e `sheet-390.png`. A captura completa usa somente fixtures
identificadas, em uma rota exclusiva de ensaio.

Resultados finais:

- `corepack pnpm --filter @dra/frontend run typecheck`: aprovado.
- `corepack pnpm --filter @dra/frontend test`: **20 verificações aprovadas**,
  sendo 14 de regressão e 6 dos componentes. Incluem teclado, mudança de mês/ano,
  sobreposição de consultas, nome longo, ausência de telefone, envio por Enter,
  foco do Sheet e bloqueio de salvamento sem capacidade fornecida.
- Lint de `src/components/app`, `src/components/ui`, `src/lib/utils.ts`,
  `tests`, rota do catálogo e configuração ESLint: **zero erros e avisos**,
  com `--max-warnings 0`.
- `corepack pnpm --filter @dra/frontend run lint`: **reprovado**, com 12 erros
  e 6 avisos em código preexistente. Todos os erros são da regra
  `react-hooks/set-state-in-effect`; as regras não foram relaxadas.
- `corepack pnpm install --frozen-lockfile --ignore-scripts`: aprovado;
  importer do backend conferido como idêntico ao anterior.

| Arquivo em `src/components/` | Erros preexistentes de lint |
|---|---:|
| `assistant/assistant-workspace.tsx` | 2 |
| `calendar/calendar-workspace.tsx` | 2 |
| `calendar/connection-panel.tsx` | 1 |
| `content/integrations-workspace.tsx` | 1 |
| `content/versions-workspace.tsx` | 1 |
| `dashboard/dashboard-calendar.tsx` | 1 |
| `dashboard/dashboard-workspace.tsx` | 1 |
| `knowledge/knowledge-workspace.tsx` | 1 |
| `responses/response-workspace.tsx` | 1 |
| `simulator/simulator-workspace.tsx` | 1 |

Os seis avisos estão em `postcss.config.mjs`, `auth/auth-form.tsx` (dois),
`auth/logout-button.tsx`, `dashboard/dashboard-calendar.tsx` e
`simulator/simulator-workspace.tsx`: exportação anônima, imagem nativa ou
navegação por `location.assign`. O JSON detalhado está em
`.next/rebrand-stage3/lint-final.json`. O Next também emite aviso de dimensões
das imagens responsivas da marca no ambiente de desenvolvimento; não houve
erro de hidratação nem overflow nas larguras verificadas.

Ensaios executados com banco temporário e dados fictícios; nenhuma chamada
externa, build ou remoção de volume. Os serviços próprios do ensaio foram
encerrados e seu banco temporário removido ao terminar.

Comparados botões, segmentados, selos, item de consulta e bolhas com o guia de
estilo; calendário/conexões/conversa com `02-desktop-inicio.png` e
`10-tablet-inicio.png`; grade com `05-desktop-agenda.png`; painel inferior com
`25-celular-simulador-ajuste.png`.

Diferenças deliberadas: controles móveis têm alvo mínimo de 44px, maior que
alguns chips do print; calendário em larguras muito pequenas rola internamente
para preservar esse alvo. Blocos da agenda têm altura mínima de 50px para
legibilidade e interação, em vez dos 42px da versão compacta do mockup.
O catálogo apresenta estados adicionais de erro/desabilitado. O painel de
ajuste mostra indisponibilidade de regras/salvamento quando não há capacidade
fornecida; não replica o sucesso fictício do print. A altura do Sheet acompanha
esse conteúdo, com limite de 90dvh e rolagem.

As telas completas ainda serão montadas nas etapas 4–9. Esta etapa valida as
bases reutilizáveis e não declara igualdade visual dessas telas.

## Pendências funcionais preservadas

Nenhuma API nova é necessária para criar estas bases. Para integrá-las às telas,
continuam faltando saldo/consumo em reais, regras estruturadas da assistente,
fonte definida de telefone dos pacientes e notificações. A relação entre
salvar rascunho e ativar atendimento continua divergindo do handoff; não foi
alterada por esta entrega.

## Etapa 4 — Login (09/12/2026)

Login refeito com React, Tailwind e as bases Button/Input: cartão branco de
420px no desktop/tablet, logo oficial, campos de 50px, olho Lucide e botão de
52px. No celular, fundo marfim sem cartão, logo no topo e ação inferior fixa.
Em telas com altura até 600px, as ações voltam ao fluxo para permitir rolagem
sem cobrir campos. Recuperação e redefinição compartilham os controles e
preservam endpoints, validações, token, cookies e mensagens de erro.

Arquivos: `src/components/auth/auth-form.tsx`,
`src/components/ui/password-field.tsx`, `tests/auth-browser-checks.mjs`,
`tests/design-browser-checks.mjs`, `tests/run-browser.mjs` e este relatório.
Alterações anteriores do workspace foram preservadas, inclusive o destino
de login `/dashboard`, que permanece como alteração anterior não incluída
neste commit. Nenhuma alteração em API, contratos, Prisma ou n8n.

Comparação visual: `01-desktop-login.png` e `20-celular-login.png` conferidos
com as capturas em `.next/rebrand-stage4/login-{1440,834,390,320}.png`.
O cartão desktop mantém 420×544px e a composição móvel acompanha a referência.
Diferenças: subtítulo “Acesso exclusivo da Dra. Luciana.” respeita a conta única;
alvo móvel do link de recuperação tem 44px, deslocando o botão cerca de 7px
acima do print. Há pequenas diferenças de tipografia, sombra e recorte do
símbolo decorativo; não se declara igualdade pixel a pixel. Tablet e telas
baixas usam adaptações responsivas, sem print específico de login no tablet.

Validação: typecheck aprovado; lint dos arquivos alterados sem erros e com
um aviso preexistente de `location.assign` (fluxo mantido). Lint geral executado:
12 erros preexistentes de `react-hooks/set-state-in-effect` e 5 avisos;
o aviso de imagem nativa do formulário foi eliminado com `next/image`.
Os testes adicionais verificam responsividade, envio por Enter, estado
pendente, falha de login, recuperação indisponível sem SMTP, ausência de token
e confirmação de senha. A descrição da confirmação foi separada do rótulo
com `aria-describedby`, após a primeira execução detectar nome acessível
incorreto. Ensaio final: **23 verificações aprovadas**, incluindo as 20
verificações anteriores; sem erros de hidratação nem requisições externas.

Nenhum dado ou endpoint adicional é necessário para esta etapa. Não houve
build, envio externo nem acesso a credenciais reais.

## Etapa 5 — Início (14/12/2026)

Início refeito com React/Tailwind: cards com logos oficiais, saudação responsiva,
agenda mensal ligada aos compromissos, Dia/Semana/Mês, Lista/Grade e mapa de
contagens. Semana de segunda a sábado; compromissos de dia inteiro ou fora de
8h–18h continuam acessíveis. No celular, tira semanal, lista do dia, linha do
horário atual e atalho dourado para o simulador. No tablet, agenda e compromissos
lado a lado e ajuste sobre a parte inferior da conversa.

Simulador integrado reutiliza a API existente, revisão e idempotência. Conversar /
Ajustar respostas, seleção por teclado, atalhos de orientação, nova conversa,
menu de modo/conteúdo/histórico e compositor limitado a 2.000 caracteres.
Sempre salva a regra revisada, sem chamada IA; ajuste de texto usa a proposta
editável existente e exige modelo vinculado. Nada ativa WhatsApp ou altera
conversas antigas. O complemento funcional autorizado está documentado em
`../docs/REGRAS_DE_COMPORTAMENTO.md`.

Arquivos principais:
- `src/app/(painel)/dashboard/page.tsx` e `src/components/dashboard/*.tsx`;
- `src/components/simulator/{simulator-workspace,behavior-adjustment,adjustment-panel}.tsx`;
- `src/components/assistant/{behavior-rule-editor,behavior-rules,assistant-workspace}.tsx`;
- `src/components/app/chat-composer.tsx`;
- `tests/{dashboard-rebrand-checks,behavior-rules-browser-checks,shell-browser-checks,run-browser}.mjs`;
- complemento de regras em Prisma/migration, contratos, API de assistente,
  snapshot, motor IA, projeção de automação, OpenAPI e teste de integração.

Validação:
- Typecheck do frontend aprovado após a revisão final.
- Ensaio completo: 30 verificações aprovadas; após o refinamento visual,
  reensaio específico do Início: 4 aprovações. Sem erro de hidratação ou
  requisição externa; banco e provedores fictícios isolados.
- Lint dos componentes do dashboard/simulador, novos editores e teste novo:
  sem erros/avisos. Lint geral executado, ainda reprovado por 9 erros e 3 avisos
  preexistentes em telas legadas/configuração. Reduzido de 12 erros e 5 avisos
  registrados na etapa 4; nenhuma regra desabilitada.
- A integração do pré-requisito funcional foi validada em 10/12: 81 aprovações
  e 2 cenários externos não executados, conforme relatório próprio.
- Capturas em `.next/rebrand-stage5/inicio-{1440,834,390,320}.png` e
  `inicio-1440-vazio.png`, comparadas com prints 02, 10 e 21 do handoff.

Diferenças dos prints: dados e data refletem a API/relógio, sem os pacientes do
mockup; consumo indisponível substitui saldo/barra fictícios; itens neutros sem
status clínico ou WhatsApp quando os campos não existem. Mensagens não exibem
hora inventada. Avisos distinguem demonstração de IA e regras para novos testes
com rascunhos, sem afirmar “já em uso no atendimento”. O ajuste mantém revisão,
feedback e opção de fechar, portanto tem altura maior que o exemplo do tablet.
Há pequenas diferenças de espaçamento, tipografia e altura; sem promessa de
igualdade pixel a pixel. As capturas com eventos usam fixtures somente no ensaio.

Dados ainda ausentes: endpoint financeiro de saldo/consumo mensal OpenAI em R$;
campos estruturados de paciente, procedimento, telefone e status clínico nos
compromissos; timestamp por mensagem da simulação. A API de regras deixou de
ser pendência (`GET/POST /api/v1/assistant-rules`, `PATCH /:id`).

O commit é específico desta etapa, preservando trabalho anterior no workspace.
Os testes validam esse workspace, que já continha bases de conta única,
automação e ajustes ainda não commitadas; não representam ensaio de checkout
limpo do commit isolado. Nenhum workflow n8n foi modificado nesta etapa.
Docker foi iniciado para os ensaios; a pedido do usuário, os 11 containers da
Castilho foram parados, sem remover dados/volumes. Sem build ou chamada paga.

## Etapa 6 — Atendimento (14/12/2026)

Respostas e Conhecimento usam lista/editor compartilhados em React e Tailwind,
abas internas junto ao título Atendimento, busca, filtros Todas/Exemplos/Suas,
selos e aviso de exemplos. As páginas da API são percorridas para o filtro por
origem incluir todo o resultado da busca; filtros de categoria, revisão e
atividade continuam em Mais filtros. O prefixo `[EXEMPLO]` é preservado no dado
legado e removido apenas da apresentação/edição, com selo próprio.

Perguntas são chips editáveis, com inclusão/remoção e limite de 20. Salvar,
descartar, duplicar, desativar/reativar, variações, revisão e proteção contra
sobrescrita permanecem nos endpoints existentes. No celular, o editor ocupa a
tela, oculta a navegação global e oferece voltar e Salvar fixo embaixo.

O painel lateral oferece prévia instantânea do formulário e conversas reais da
API de simulação. Iniciar teste com IA é uma ação explícita, condicionada à
disponibilidade; o modo demonstrativo continua sem IA. Conversas usam uma cópia
de todos os rascunhos salvos, com revisão, limite e idempotência das mensagens.
Alterações locais exigem salvar antes de iniciar outro teste. No celular,
o teste abre sobre o editor. Não há chamada paga nos ensaios.

Assistente tem cinco etapas horizontais, quatro estilos, segmentado de tamanho,
contador, prévia dos textos e regras persistentes com edição/atividade. Estilo
e tamanho são serializados como orientações no campo `tone` existente, junto
ao texto livre, respeitando os 2.000 caracteres. Conteúdo legado é preservado;
opções não escolhidas ficam sem seleção. Salvar e continuar persiste a
configuração completa e avança somente após sucesso; a validação abre a etapa
com campo obrigatório inválido.

Arquivos principais: `src/components/content/{attendance-editor,attendance-parts,
content-test-panel}.tsx`, workspaces de Respostas, Conhecimento e Assistente,
`assistant/behavior-rules.tsx`, `app/{app-shell,attendance-nav}.tsx` e testes em
`tests/{attendance-rebrand-checks,design-browser-checks,behavior-rules-browser-checks,
shell-browser-checks,run-browser}.mjs`.

Dependências funcionais ainda ausentes:
- Salvar e colocar o conteúdo em uso são operações diferentes na API atual.
  A interface usa “rascunho no painel”, sem declarar uso no atendimento.
- A API não aceita conteúdo transitório do formulário no simulador. Seria
  necessário um contrato de simulação com sobreposição do item não salvo para
  testar exatamente esse formulário com IA. O teste atual informa que usa todos
  os rascunhos salvos; a prévia do texto local funciona sem IA.
- Não há timestamp por mensagem. Nenhum horário é inventado nas conversas.

Capturas em `.next/rebrand-stage6/`, comparadas aos prints 03, 04, 23 e 24.
Dados, quantidades e mensagens são fixtures isoladas, diferentes do mockup.
Campos de categoria/revisão e ações existentes continuam acessíveis. Avisos,
estados vazios e controles adicionais aumentam algumas alturas; os testes
exibem seu modo e escopo reais. A prévia da Assistente mostra os textos atuais,
sem fabricar uma resposta no tom escolhido. A revisão móvel geral segue na
etapa 9. Somente o frontend foi alterado nesta etapa.

Validação final:
- Typecheck aprovado; lint dos arquivos alterados sem erros ou avisos.
- Lint geral executado: 5 erros preexistentes e 3 avisos em áreas legadas,
  contra 9 erros e 3 avisos ao final da etapa 5. Sem desabilitar regras.
- Suíte completa do frontend: 34 verificações aprovadas, incluindo as quatro
  novas verificações de Atendimento. Sem erro de hidratação ou requisição
  externa; banco temporário e provedor IA fictício, removidos ao terminar.
- Capturas revisadas de Respostas, Conhecimento e Assistente no desktop,
  lista/editor em 390px e responsividade em 834/320px. A lista longa tem rolagem
  própria; as capturas preservam o item selecionado após percorrer 22 exemplos.
  Há diferenças de espaçamento e altura, além dos dados e estados descritos.

As alterações anteriores do workspace foram preservadas. A validação foi
executada nesse workspace, com suas bases funcionais anteriores, sem ensaio de
checkout limpo do commit isolado. Nenhuma alteração fora de `frontend/`, build,
ativação de integração ou remoção de volumes nesta etapa.

## Etapa 7 — Agenda (14/12/2026)

Agenda adaptada aos prints 05 (desktop) e 22 (celular), com os tokens e a
Manrope existentes. Desktop: cabeçalho com período/quantidade, navegação,
segmentado Dia/Semana/Mês, mini calendário, filtros indisponíveis identificados
e cartão oficial do Google Agenda. Tablet organiza o calendário e os controles
em duas colunas, acima da grade. Celular mostra calendário e compromissos do dia
selecionado. As opções secundárias ficam recolhidas em “Opções da agenda”.

A grade reutiliza `DayTimeline`, com 56px por hora e blocos de 12px de raio.
Eventos sobrepostos dividem colunas. O intervalo padrão 8h–18h se amplia quando
necessário; domingo, eventos de dia inteiro e eventos que atravessam dias não
são descartados. Hoje e o horário atual usam dourado, no fuso da agenda. O
calendário consulta a união do mês e do período visível, dentro do limite de
42 dias da API, para mostrar os pontos de compromissos do mês corretamente.

O editor usa `Sheet`, com foco e teclado, confirmação de descarte, bloqueio
durante requisições e preservação do formulário em erro/conflito. OAuth com
PKCE, escolha de agenda, criação idempotente, reagendamento, etag, cancelamento
confirmado e leitura de eventos especiais continuam usando a API existente.
Sem configuração, a conexão mostra indisponibilidade, sem ação de autorização.
O cartão informa o horário real da consulta à API; não promete sincronização
contínua. A autorização usada nos testes é interceptada, sem acessar o Google.

Arquivos alterados nesta etapa:
- `src/components/calendar/calendar-workspace.tsx`, `connection-panel.tsx` e
  o novo `agenda-views.tsx`.
- `src/components/app/day-timeline.tsx` e `month-calendar.tsx`: opções para a
  Agenda, mantendo o comportamento padrão das outras telas.
- `src/components/responses/response-workspace.tsx` e
  `src/components/knowledge/knowledge-workspace.tsx`: restauração do seletor de
  revisão, que havia desaparecido na etapa 6; o teste verifica persistência.
- `tests/calendar-rebrand-checks.mjs` (novo), `tests/run-browser.mjs`,
  `tests/attendance-rebrand-checks.mjs` e este relatório.

Dados/contratos ainda ausentes:
- Telefone estruturado do paciente para WhatsApp; os links são omitidos.
- Nome do paciente, procedimento e status clínico separados do título do evento.
  Não interpretar `editable`, evento passado ou confirmação técnica do Google
  como consulta confirmada/aguardando/concluída. Filtros e contagens de status
  ficam desabilitados com “—”; todos os eventos permanecem visíveis.
- Estado de sincronização contínua; `fetchedAt` comprova somente uma consulta.

Diferenças em relação aos prints: dados e datas fictícios do ensaio são outros;
eventos têm superfície neutra, sem status ou WhatsApp inventados. A semana tem
sete dias para preservar compromissos de domingo. Eventos de dia inteiro usam
uma faixa adicional. Avisos de indisponibilidade e alvos de toque de 44px
aumentam a altura de alguns blocos. A lista móvel pode exigir rolagem conforme
a quantidade de eventos. Capturas em `.next/rebrand-stage7/`, com a revisão
móvel geral ainda prevista para a etapa 9.

Validação final da etapa 7:
- Typecheck aprovado; lint dos dez arquivos de código/testes alterados limpo.
- Lint geral executado: dois erros preexistentes (`integrations-workspace` e
  `versions-workspace`) e três avisos; os três erros da Agenda foram resolvidos
  sem desabilitar regras.
- Suíte geral: 34 verificações aprovadas. Ensaio `test -- --calendar`: oito
  verificações aprovadas com OAuth interceptado e provedor Google fictício.
  Os testes cobrem CRUD, sobreposição, conflito entre abas, recorrência,
  eventos somente leitura, dia/semana/mês, horários extremos e teclado.
- Capturas finais 1440/834/390/320px; desktop e celular inspecionados contra
  os prints correspondentes. Sem overflow global, erro de hidratação ou
  requisição a serviço externo. Bancos temporários removidos ao terminar.

Onze arquivos somente no frontend. As alterações anteriores do usuário foram
preservadas. Testes executados sobre o workspace atual, sem validação de um
checkout limpo do commit isolado. Docker Desktop iniciado para o PostgreSQL de
teste; containers Castilho continuam parados. Sem build, remoção de volumes,
alteração de backend/contratos/n8n ou conexão real ativada.

## Etapa 8 — Integrações (14/12/2026)

Tela refeita conforme o print 06: três cartões com logos oficiais, ChatGPT em
marinho, Google Agenda e WhatsApp em branco, selos e ações em pílula. A grade
usa colunas de pelo menos 340px no tablet/desktop e uma coluna no celular.
O acesso continua exclusivo da doutora, com a sessão validada na página.

O cartão ChatGPT usa `GET /api/v1/ai/status` para configuração e modelo. Atualizar
mostra carregamento, remove informação antiga e permite repetir após falha,
sem gerar respostas ou gastar créditos. “Configurada” indica presença da
configuração, sem afirmar conexão externa validada. Saldo, consumo e histórico
continuam com estados vazios; não há barras, valores ou porcentagens fictícias.
“Adicionar créditos” abre o painel oficial da OpenAI em outra aba.

Google Agenda reutiliza o painel e os handlers existentes com uma variante
visual: autorização, seleção de agenda, revisão/geração, reconexão, confirmação
de desconexão e estados de erro permanecem disponíveis. Os benefícios descrevem
a gestão manual existente, sem prometer consulta de horários pela assistente.
Sem configuração, a autorização não aparece. WhatsApp mostra “Desconectado”,
“Em preparação”, número/última resposta indisponíveis e atalho ao simulador.
O botão antigo “Publicar no WhatsApp” foi removido, e seu teste foi atualizado.

Esclarecimento sobre consumo e saldo:
- A configuração local já contém chave e modelo da OpenAI; não foram alterados
  nem expostos. Configuração da IA e integração financeira são coisas distintas.
- Consultar gasto é tecnicamente possível pela
  [API Costs](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs),
  com credencial administrativa conforme
  [OpenAI Docs — Admin APIs](https://developers.openai.com/api/docs/guides/admin-apis).
  Falta integrar essa consulta ao backend e fornecer os dados ao frontend,
  delimitados por projeto/período, com moeda explícita e atualização conhecida.
- Mostrar valores em R$ exige definir também a conversão e sua referência.
  Gasto acumulado não equivale ao saldo restante de créditos. Não foi encontrado
  um endpoint público documentado para esse saldo nas referências consultadas.
- Portanto, “indisponível” descreve o contrato atual do nosso painel, não uma
  impossibilidade de obter consumo. Esta etapa permanece restrita ao frontend.

Arquivos alterados: `src/components/content/integrations-workspace.tsx`,
`src/components/calendar/connection-panel.tsx`,
`tests/integrations-rebrand-checks.mjs` (novo),
`tests/design-browser-checks.mjs`, `tests/run-browser.mjs` e este relatório.
A limpeza anterior de acesso por perfil no workspace foi mantida na reescrita
do componente; a página e as demais alterações preexistentes foram preservadas.

Capturas em `.next/rebrand-stage8/`, incluindo conexão ausente, conta Google
conectada, 1440/834/390/320px. Diferenças do print: modelo e dados são fixtures;
saldo/gráfico são vazios, WhatsApp está desconectado e o Google descreve uso
manual. Mensagens explicativas, refresh da IA e estados de conexão aumentam
algumas alturas. A moldura mantém a altura mínima definida no shell. Não há
print móvel específico de Integrações; a revisão geral segue na etapa 9.

Validação final da etapa 8:
- Typecheck aprovado; lint dos cinco arquivos de código/testes alterados limpo.
- Lint geral: um erro preexistente em `versions-workspace.tsx` e três avisos.
  O erro antigo de atualização de estado em Integrações foi resolvido.
- Suíte geral do frontend: 38 verificações aprovadas, quatro delas novas nesta
  etapa. Regressão da Agenda: oito verificações aprovadas, incluindo OAuth com
  PKCE interceptado, CRUD no provedor fictício e conflitos entre abas.
- Novos testes de cartão usam respostas HTTP fictícias para estados e erros;
  não comprovam conexão real ou dados financeiros. Nenhuma chamada OpenAI paga,
  acesso ao Google real ou envio de WhatsApp foi realizado. Sem erro de
  hidratação, requisição externa de navegador ou overflow global nas larguras
  verificadas. Bancos e servidores temporários foram removidos ao terminar.

Seis arquivos somente no frontend. Alterações anteriores do workspace
preservadas; os testes validam esse workspace, sem ensaio de checkout limpo do
commit isolado. Sem build, alteração de credenciais, remoção de volumes ou
mudança em backend/Prisma/contratos/n8n. Castilho permanece parado.

## Etapa 9 — revisão do celular — 14/12/2026

Modelo/esforço solicitado para esta rodada: GPT-6.1 Sol / MEDIUM, conforme a
preferência posterior do usuário. Revisão em 390 × 844, com verificações
adicionais de 320, 767 e 834 px e viewport de 390 × 500.

Implementado:
- A rota do Simulador recebe cabeçalho marinho, marca, retorno ao Início,
  recomeço e segmentado Conversar/Ajustar respostas. Tipo de simulação,
  conteúdo e histórico ficam em Opções e histórico; a demonstração continua
  identificada como sem IA, sem consumo fictício de créditos.
- O ajuste no celular usa Sheet inferior Radix/shadcn com overlay, foco
  contido, rolagem e fechamento por Escape/botão. Cancelar o descarte mantém
  o texto. A resposta citada, atalhos, orientação e Sempre/Só esta ficam no
  painel. Sempre preserva o cadastro persistente de regras; Só esta mantém
  a proposta por IA e revisão antes de alterar o rascunho existente.
- Conversas longas rolam no histórico; o compositor permanece acessível
  acima da navegação inferior, inclusive na viewport reduzida. Opções e
  histórico têm rolagem própria. A implementação desktop existente foi
  preservada, assim como o simulador integrado ao Início.
- Editor em tela cheia conferido: navegação global oculta, Salvar fixo,
  retorno à lista e confirmação de alterações não salvas. Login, Início,
  Agenda, Respostas, Conhecimento, Assistente, Integrações e Mais revisados.

Arquivos desta etapa (oito, somente frontend):
- `src/lib/use-mobile.ts` — assinatura de media query com snapshot de servidor.
- `src/components/simulator/simulator-workspace.tsx` — apresentação móvel.
- `src/components/simulator/behavior-adjustment.tsx` — Sheet e escopo.
- `src/components/assistant/behavior-rule-editor.tsx` — posição do escopo e
  descrição compacta, sem mudança no contrato de persistência.
- `tests/mobile-rebrand-checks.mjs` — quatro verificações agrupadas e capturas.
- `tests/design-browser-checks.mjs` — rótulos e histórico do novo simulador.
- `tests/run-browser.mjs` — integração da revisão e opção `--mobile`.
- `REBRANDING.md` — este registro.

Comparação visual com os prints 20–25 de `docs/design/screens/`: capturas em
`.next/rebrand-stage9/`, inspecionadas visualmente. Login mantém estrutura e
posições próximas, com texto de acesso exclusivo da doutora. Início mantém
dupla de conexões, cartão marinho, agenda e atalho dourado. Atendimento mantém
lista, filtros, editor com voltar e barra inferior. Simulador tem cabeçalho,
bolhas e Sheet com o escopo abaixo da orientação.

Diferenças preservadas conscientemente:
- Saldo/consumo, telefone e status clínico continuam sem os dados necessários
  na API atual; não foram copiados números, pacientes ou conexões dos prints.
- Editor mantém categoria editável, revisão, variações e ações existentes;
  por isso tem mais campos e rolagem que o print 24. O salvamento continua
  identificado como rascunho, sem declarar ativação no WhatsApp.
- Simulador tem acesso explícito às opções/histórico, atalhos de 44 px e
  avisos sobre novos testes/WhatsApp. O Sheet fica mais alto que o print 25,
  conforme o texto citado. Não há horários inventados nas mensagens, pois
  esse dado não é fornecido por mensagem no contrato atual.
- Assistente, Integrações e Mais não têm print móvel próprio; foram
  conferidos com os mesmos tokens e navegação, sem overflow global.

Validação:
- Typecheck aprovado; lint dos sete arquivos de código/testes desta etapa
  aprovado. Lint geral mantém um erro preexistente em Versões e três avisos.
- Suíte geral: 42 verificações aprovadas, incluindo as quatro novas. O ensaio
  móvel isolado também passou antes do refinamento final. Seletores antigos
  foram atualizados para os novos controles e rótulos exatos.
- Agenda: oito verificações adicionais aprovadas, incluindo OAuth interceptado,
  CRUD, conflitos e responsividade. Captura conectada de 390 px em
  `.next/rebrand-stage7/agenda-390.png` regenerada e comparada ao print 22:
  calendário/lista mantidos, com datas e eventos do ensaio, sem status clínico
  ou telefone fictício na aplicação. Total final: 50 verificações aprovadas.
- Regras verificadas no banco temporário; histórico reaberto, texto preservado
  ao cancelar descarte, Sheet testado por teclado, conversa longa com rolagem
  interna e compositor conferido na viewport reduzida.

Os testes usam o workspace atual, com alterações anteriores preservadas; não
comprovam checkout limpo do commit nem conexão externa. Nenhuma chamada paga
OpenAI, envio WhatsApp, build ou remoção de volumes. Credenciais e os pacotes
backend, Prisma, contratos e n8n não foram alterados nesta etapa.

## Etapa 10 — testes e comparação final — 14/12/2026

Modelo/esforço solicitado: GPT-6 Astra / HIGH, confirmado pelo usuário.
Esta etapa consolida a validação das etapas 1–9; não ativa serviços externos.

Arquivos desta etapa (cinco, somente frontend):
- `tests/final-rebrand-checks.mjs`: passagem adicional por seis áreas em
  834 px, verificando conteúdo carregado, região principal, navegação superior,
  Manrope, carregamento das imagens, atributo alt e ausência de overflow global.
  O alt vazio continua permitido para imagens decorativas.
- `tests/attendance-rebrand-checks.mjs`: reposiciona a rolagem da lista antes
  da captura desktop, para incluir busca e filtros na evidência.
- `tests/run-browser.mjs`: executa a revisão final na suíte completa e grava
  resultados datados dos ensaios geral/Agenda; invalida o resultado anterior
  ao iniciar cada ensaio correspondente.
- `tests/rebrand-visual-report.mjs`: reúne os 13 pares referência/implementação
  em HTML independente, com imagens incorporadas, e gera manifesto JSON com
  dimensões, datas e SHA-256. Recusa capturas anteriores ao início da suíte
  aprovada correspondente e larguras divergentes. Não altera os prints.
- `REBRANDING.md`: comparação, reprodução e dependências abaixo.

### Reprodução e artefatos

Executar na raiz, com Docker/PostgreSQL e Playwright/Chromium disponíveis:

```powershell
corepack pnpm --filter @dra/frontend run lint
corepack pnpm --filter @dra/frontend run typecheck
# Se Playwright não estiver resolvível, definir PLAYWRIGHT_PACKAGE_JSON
# apontando para seu package.json já instalado, conforme as etapas anteriores.
corepack pnpm --filter @dra/frontend test
corepack pnpm --filter @dra/frontend test -- --calendar
node frontend/tests/rebrand-visual-report.mjs
```

Relatório local: `frontend/.next/rebrand-stage10/comparison.html`.
Manifesto e resultados: `comparison.json`, `general-results.json` e
`calendar-results.json` no mesmo diretório. As seis capturas extras do tablet
também ficam ali. Os artefatos são ignorados pelo Git e podem ser regenerados;
o relatório HTML funciona sem servidor e sem buscar imagens na internet.

### Comparação visual

Comparação manual, sem alegação de igualdade de pixels. Os dados dos ensaios
são deliberadamente diferentes dos exemplos de pacientes/valores dos prints.
As capturas de página inteira podem ser mais altas; barras fixas aparecem na
posição da viewport inicial, não no fim de toda a imagem.

| Referência | Resultado e diferença observada |
|---|---|
| 01 / 20 — Login | Cartão desktop, marca, campos e ação móvel mantêm a composição. Texto informa acesso exclusivo da doutora. Pequenas diferenças no símbolo de fundo e posições verticais. |
| 02 — Início desktop | Duas colunas, conexões, calendário, conversa e ajuste presentes. Consumo indisponível; agenda usa eventos isolados de ensaio. Ajuste contém escopo, histórico e avisos funcionais; sem horários inventados nas bolhas. |
| 10 — Início tablet | Três conexões, calendário/compromissos lado a lado e simulador abaixo. Botão Atualizar e controles extras aumentam alturas. Ajuste inferior contém ações/avisos adicionais. |
| 21 — Início celular | Dupla de conexões, cartão marinho e atalho dourado preservados. Estado de agenda indisponível ocupa o lugar da lista de pacientes. |
| 03 — Respostas desktop | Lista, editor e telefone de teste nas três colunas. Revisão, variações e ações existentes deixam o editor mais alto; teste exige conteúdo salvo. |
| 23 — Atendimento celular | Lista, busca, chips, botão de criação e navegação inferior. Aba ativa marinha segue o texto do handoff, embora o print use branco; Mais filtros permanece. Quantidade de itens varia com o ensaio. |
| 24 — Editor celular | Tela cheia, retorno, acesso ao teste e Salvar fixo. Categoria editável, revisão e variações exigem rolagem. Rodapé diz rascunho no painel, sem prometer atendimento ativo. |
| 04 — Assistente | Cinco etapas, estilos, tamanho, orientações, regras e prévia. Regras permitem editar/desativar e ampliam o formulário; prévia mostra textos salvos, sem diálogo clínico inventado. |
| 05 / 22 — Agenda | Grade desktop e calendário/lista móvel preservados. Domingo e eventos de dia inteiro são mantidos para não ocultar compromissos. Eventos neutros, sem telefone/status clínico; filtros indisponíveis e horário de consulta dos dados, sem falsa sincronização. Calendário móvel mais alto por alvos de toque. |
| 06 — Integrações | Três cartões com logos oficiais, ChatGPT marinho e ação dourada. Sem gráfico/saldo fictício; Configurada não implica acesso verificado. WhatsApp permanece desconectado/em preparação. |
| 25 — Ajuste móvel | Cabeçalho marinho, bolhas, overlay e Sheet inferior. Opções/histórico, alvos de toque e avisos tornam o cabeçalho e o Sheet mais altos. Sempre/Só esta preservam os fluxos implementados. |

O guia de estilo 00 é coberto pelos testes dos componentes (tokens, campos,
cartões e botões); não corresponde a uma rota de produto. Conhecimento,
Integrações/Mais no celular e demais telas do tablet não têm prints próprios;
recebem verificações de navegação, layout e componentes compartilhados.

### Dependências que continuam fora do rebranding

- Dados financeiros: endpoint autenticado com consumo agregado/diário e
  saldo disponível quando suportado, além de política de conversão para R$.
  `/ai/status` fornece configuração/modelo, não esses valores.
- Agenda: telefone E.164 validado, nome/procedimento estruturados e status
  clínico de confirmação/conclusão. Os eventos atuais não autorizam inferi-los.
- WhatsApp: número, estado real da automação e última resposta enviada;
  conexão e atendimento ainda não são comprovados pelos ensaios locais.
- Salvar = ativo: a API mantém rascunhos e versão ativa separada. O rebranding
  não altera esse contrato nem ativa automaticamente a versão ou o WhatsApp.
- Teste do formulário: a conversa usa cópia salva, sem contrato para contexto
  transitório do formulário nem garantia de limitar a resposta ao item aberto.
  A prévia acompanha o texto local, mas não é uma resposta gerada por IA.
- Regras persistentes já foram implementadas na exceção autorizada da etapa 5;
  não são mais uma dependência de cadastro. Valem para novos testes com
  rascunhos e respeitam a versão ativa na leitura de automação.

### Fechamento e evidências — 14/12/2026

A retomada encontrou a execução da sessão anterior concluída e os dois
resultados gravados. Não foi necessário repetir os ensaios Playwright:
nenhum arquivo de `frontend/src`, `frontend/tests`, `backend/src`,
`backend/tests/fixtures` ou `packages/contracts/src` tinha modificação posterior
ao encerramento dos testes.

- Suíte geral: **43 verificações aprovadas**, de 14h43min40s a 14h47min11s.
- Agenda com provedor fictício: **8 verificações aprovadas**, de 14h47min15s
  a 14h48min34s. Total: **51 verificações**, sem erros de página registrados
  nem requisições externas inesperadas. Horários de São Paulo (UTC−3).
- Retomada: `corepack pnpm --filter @dra/frontend run typecheck` aprovado.
- Retomada: ESLint dos quatro arquivos de testes desta etapa aprovado, sem
  avisos (`attendance-rebrand-checks.mjs`, `final-rebrand-checks.mjs`,
  `rebrand-visual-report.mjs` e `run-browser.mjs`).
- Lint geral reexecutado: permanece **não aprovado**, com o erro preexistente
  `react-hooks/set-state-in-effect` em `versions-workspace.tsx:24` e três
  avisos em `postcss.config.mjs`, `auth-form.tsx` e `logout-button.tsx`.
  Esses arquivos não foram alterados nesta etapa.
- Relatório HTML e manifesto regenerados; os **13 pares** foram revistos
  visualmente. Todas as capturas têm a largura da referência e foram gravadas
  entre o início e o fim da suíte correspondente. Contagens e listas de
  resultados conferidas; hashes SHA-256 recalculados pelo gerador.

Etapa 10 concluída com as diferenças visuais e dependências acima registradas.
O commit contém somente os cinco arquivos desta etapa; alterações anteriores
do workspace permanecem fora dele. Os artefatos locais ficam em `.next/`,
fora do versionamento, e podem ser regenerados pelos comandos documentados.

### Limites da validação

Os testes usam o workspace atual, incluindo alterações anteriores preservadas;
não comprovam checkout limpo de cada commit, implantação ou conexão externa.
As verificações de acessibilidade cobrem teclado, foco, rótulos e alvos nos
fluxos testados, sem constituir auditoria WCAG completa. Sem build, chamada
OpenAI paga, envio WhatsApp, alteração de credenciais ou remoção de volumes.
Castilho deve permanecer parado.

## Rodada de correções pós-revisão — 14/12/2026

Origem: `docs/PROMPT_REVISAO_CORRECOES_REBRANDING.md`. Cada hipótese foi
verificada no código antes da correção. Sem commits nesta rodada; alterações
anteriores do workspace foram preservadas e não revertidas.

### Situação por ponto

| Ponto | Situação | Evidência |
|---|---|---|
| 1. Salvar = conteúdo ativo | **Aguardando decisão** | Confirmado: salvar altera só rascunhos; a automação lê apenas a versão ativa; ativação existe só na API (`POST /api/v1/content/versions`), sem rota acessível no painel (`/configuracoes/versoes` redireciona). Texto enganoso do ajuste no simulador corrigido. Proposta em `docs/PROPOSTA_SALVAR_ATIVO_E_TESTE_TEMPORARIO.md`. Não resolvido. |
| 2. Teste lateral / prévia do Assistente | **Aguardando decisão** | Confirmado: o teste lateral usa a cópia de todos os rascunhos salvos, não o item aberto nem alterações não salvas; a prévia do Assistente é estática. Textos corrigidos para dizer isso; contrato temporário proposto no mesmo documento. Não resolvido. |
| 3. Totais das abas de Atendimento | **Corrigido** (reproduzido) | `AttendanceHeading` buscava totais só na montagem. Agora recarrega por `countsKey` após salvar, duplicar, desativar/reativar e nova tentativa; leitura antiga é abortada; falha mostra "—". Reprodução: com dependências `[]` o teste novo expira; com a correção passa. |
| 4. Contraste de `ink-muted` | **Corrigido no escopo varrido** | Texto de apoio sobre marfim, pedra, chat e navy-50 passou a `ink-soft` (#4F5D69): placeholders, `--muted-foreground`, `--text-muted`, `.eyebrow`, subtítulos do Teste rápido, dicas do Assistente, cabeçalhos da Agenda e domingo na semana selecionada. `ink-muted` permanece só para texto sobre branco e decoração (`--text-faint`, horas da grade com `aria-hidden`). Não é auditoria WCAG completa. |
| 5. Lint | **Corrigido** | 1 erro + 3 avisos → 0. `versions-workspace` carrega no efeito com guarda de desmontagem; PostCSS exporta objeto nomeado; login usa `router.replace` + `router.refresh`; logout usa `window.location.replace("/login")` (navegação completa intencional para descartar o cache do roteador e o estado da sessão encerrada; `replace` retira a página protegida do histórico). Nenhuma regra desativada. |

### Arquivos e comportamento antes/depois

- `src/components/content/attendance-parts.tsx`, `attendance-editor.tsx`,
  `responses/response-workspace.tsx`, `knowledge/knowledge-workspace.tsx`,
  `app/attendance-nav.tsx`: totais ficavam congelados até recarregar a página;
  agora acompanham cada mutação, sem sobrescrita por resposta antiga e sem
  zero fictício em falha. Totais são globais (itens ativos), não da página ou
  do filtro.
- `src/components/simulator/adjustment-panel.tsx`: antes mandava "utilizar a
  ativação de versão existente", inexistente na interface; agora informa que a
  versão ativa não muda ao salvar e que a ativação ainda não está no painel.
- `src/components/content/content-test-panel.tsx` e
  `assistant/assistant-workspace.tsx`: antes sugeriam testar "este item" e
  avaliar o tom na prévia; agora dizem que a conversa usa todos os rascunhos
  salvos, que alterações não salvas não entram e que a prévia do Assistente é
  estática.
- `src/app/globals.css`, `src/components/app/month-calendar.tsx`,
  `src/components/calendar/agenda-views.tsx`, `content/attendance-parts.tsx`:
  troca semântica para `ink-soft` onde `ink-muted` ficava abaixo de 4,5:1.
- `src/components/content/versions-workspace.tsx` (legado sem rota),
  `postcss.config.mjs`, `src/components/auth/auth-form.tsx`,
  `src/components/auth/logout-button.tsx`: correções de lint pela causa.
- Testes novos: `tests/contrast.mjs` (cálculo e varredura renderizada),
  `tests/contrast-browser-checks.mjs` (flag `--contrast`),
  `tests/attendance-counts-checks.mjs`; ampliados `tests/run-browser.mjs`,
  `tests/design-browser-checks.mjs` (logout: `/api/v1/me` 401, voltar no
  histórico e rotas protegidas levam ao login sem conteúdo anterior) e
  `tests/calendar-rebrand-checks.mjs` (contraste da Agenda conectada).
- Documentação: `docs/PROPOSTA_SALVAR_ATIVO_E_TESTE_TEMPORARIO.md` (novo),
  seção de 14/12/2026 em `docs/VERSOES_SIMULADOR_IA.md`, regra de contraste em
  `frontend/AGENTS.md`.

### Comandos e resultados (14/12/2026, host Windows, Playwright 1.63/Chromium já instalados)

| Comando | Resultado |
|---|---|
| `corepack pnpm --filter @dra/frontend run lint` | 0 erros, 0 avisos (antes: 1 erro, 3 avisos) |
| `corepack pnpm --filter @dra/frontend run typecheck` | aprovado |
| `corepack pnpm --filter @dra/frontend test` | 50 verificações aprovadas, incluindo 5 de totais, logout e contraste (2090 combinações renderizadas, 37 estados, 1440/390px, 0 falhas) |
| `corepack pnpm --filter @dra/frontend test -- --contrast` | aprovado: 1207 combinações, 37 estados, 0 falhas, 0 sobre degradê |
| `corepack pnpm --filter @dra/frontend test -- --calendar` | aprovado, incluindo contraste da Agenda conectada em 618 combinações |
| `node frontend/tests/rebrand-visual-report.mjs` | relatório regenerado, 13 pares verificados |

A primeira execução completa falhou em duas verificações novas e expôs
problemas reais, corrigidos antes da reexecução: cabeçalhos da Agenda e domingo
da semana selecionada a 3,95–4,17:1; e a ordem de teclado testada a partir de
um clique no título, pois o painel de Teste rápido não move o foco ao abrir.
Resultados detalhados de contraste ficam em `.next/contrast-review/` (fora do
versionamento). Bancos temporários `dra_auth_test_ui_*`, provedores fictícios.

### Pendências e limites

- Pontos 1 e 2 dependem de decisão; nada foi alterado no backend ou nas
  migrations. A instrução "salvar = ativo" continua não atendida.
- O Teste rápido no celular ocupa a tela, mas não é diálogo modal nem move o
  foco ao abrir (comportamento anterior, não alterado nesta rodada).
- `versions-workspace.tsx` não tem rota; a correção foi verificada por lint e
  typecheck, não em navegador.
- A varredura de contraste cobre os estados listados nos testes; texto sobre
  degradê ou imagem é registrado como desconhecido, e outros estados (por
  exemplo, menus abertos não percorridos) não foram medidos. Não constitui
  auditoria WCAG completa.
- Sem build, OpenAI paga, Google real, WhatsApp ou alteração de volumes.

### Atualização do mesmo dia — ponto 1 implementado

O usuário aprovou “salvar = em uso”. Situação do ponto 1: **implementado,
validado localmente**. Toda gravação de conteúdo publica a base
salva como nova versão imutável na mesma transação (`saveAndPublish`). Textos
da interface passaram de “rascunho” para “salvo e em uso”, indicando quando um
item fica fora do atendimento por não estar Revisado. Typecheck, lint e testes
unitários aprovados. Com o Docker ligado: `test:integration` 89 aprovados e 2
pulados (SMTP/n8n reais), incluindo `save-publishes.test.ts`; `frontend test`
50 verificações e `--calendar` aprovados. Testes antigos que esperavam
"rascunho separado" foram atualizados. `test:dashboard:browser` (runner antigo em
`scripts/testing`) falha em `.dashboard-connections`, classe que nenhum
componente usa desde o rebranding do Início: falha preexistente, coberta pela
suíte nova (`frontend test`).
