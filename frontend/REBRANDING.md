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
