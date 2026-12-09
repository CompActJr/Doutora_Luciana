# Rebranding — etapa 1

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
