<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Status de consultas — 15/12/2026

Status administrativos e filtros agora usam os campos públicos de `Appointment`:
`appointmentStatus`, `statusUpdatedAt`, `statusSource` e `statusIssue`. Não inferir
estados de títulos, observações, eventos passados ou status técnico Google.
`AppointmentStatus` vem de `@dra/contracts`; rótulos/filtros ficam em
`src/lib/appointment-status.ts`. Filtros são locais ao período carregado; não
restringem a busca de conflitos na API. “Sem status” mantém eventos antigos e
bloqueios acessíveis. Desktop e celular usam a mesma seleção; Início exibe o mesmo
estado, sem filtro próprio. A implementação funcional solicitada abrange também
API e contratos e não está limitada ao escopo histórico do rebranding visual.
Decisão posterior de 15/12: não há Concluídas; usar Cancelados. Paleta e estilos
compartilhados em `appointmentStatusStyles`: verde/amarelo/vermelho/roxo/cinza
para confirmada/aguardando/cancelada/falta/sem status. Cancelar preserva o evento,
libera horário e mantém o compromisso filtrável. Reativação pode acusar conflito.
Detalhes em [../docs/PLANO_STATUS_CONSULTAS.md](../docs/PLANO_STATUS_CONSULTAS.md).

## Rebranding visual — 09/12/2026

A solicitação atual substitui as regras visuais históricas da raiz. A referência é
[HANDOFF.md](../docs/design/HANDOFF.md), com os prints em `docs/design/screens/`.
Implementar uma etapa por vez, um commit por etapa; aguardar “ok, próxima” entre etapas.
Alterar somente o frontend. Preservar alterações anteriores do usuário.

### Interface e identidade visual

- **Fonte:** Manrope via `next/font` (`src/app/fonts.ts`, variável `--font-manrope`).
- **Tema:** claro, único. Não há modo escuro. Não usar glassmorphism, `backdrop-blur`, fundos degradê ou transparências decorativas.
- **Tokens:** `src/app/globals.css`, Tailwind 4 e variáveis semânticas shadcn/ui. Usar os tokens (`bg-navy-900`, `text-ink-soft`, `rounded-card`, `shadow-card`), sem hex soltos nos componentes.
- **Cores:** marinho `#1D3B53` para ações e seleção; dourado `#EBB42D` para destaques; texto dourado em fundo claro usa `gold-700`. Fundo areia `#ECE7DE`, moldura marfim `#F7F4EE`, cartões brancos.
- **Contraste (14/12/2026):** `ink-muted` só atinge 4,5:1 sobre branco; em marfim, pedra, `ivory-soft`, conversa ou `navy-50` use `ink-soft`. `--text-muted` e `--muted-foreground` apontam para `ink-soft`. A varredura `frontend/tests/contrast-browser-checks.mjs` (`test -- --contrast`) mede as combinações renderizadas.
- **Formas:** botões, abas, chips e selos em pílula; campos de 14px, cartões de 22px, moldura de 32px. Evitar cartões com borda e sombra dentro de cartões.
- **Integrações:** logos oficiais em `public/integrations/`; marca em `public/brand/`.
- **Paciente → WhatsApp:** logo no canto superior direito, nome sem truncamento; só criar link `wa.me` quando houver telefone válido fornecido pelo sistema.
- **Navegação implementada na etapa 2:** `components/app/AppShell`, `TopNav` e `BottomNav`; abas no topo a partir de 768px e cinco itens na barra inferior abaixo disso. Atendimento agrupa `/respostas`, `/conhecimento` e `/assistente`. `/mais` contém Integrações, Conta e Sair. `/configuracoes/versoes` valida a sessão e redireciona ao Início, sem ativar ou excluir versões na API.
- **Salvar = ativo é uma intenção do handoff, ainda sem suporte funcional comprovado.** Não declarar conteúdo em uso no atendimento quando a API salvar apenas rascunhos. Não alterar backend, contratos nem chamar ativação automaticamente como parte do rebranding. Registrar a dependência para a etapa de Atendimento.
- **Dados ausentes:** mostrar estados vazios; nunca copiar pacientes, valores, saldo ou conexões fictícias dos prints para a aplicação.
- **Validação:** lint, typecheck, testes de navegador existentes e comparação visual ao fim de cada etapa. Sem builds, exclusão de volumes ou alterações no comando Webpack do Compose.

shadcn inicializado na etapa 3 (Radix, preset nova), com componentes adaptados
em `src/components/ui/` e bases do painel em `src/components/app/`. Reutilizar
essas bases nas próximas telas. Preservar Manrope e os tokens; não reaplicar o
tema padrão do inicializador. Dependências têm versões exatas no pacote frontend
e no lockfile único da raiz; não criar outro lockfile.

Os componentes de agenda recebem datas locais, status e horário atual de quem
os utiliza; não inferem telefone, paciente ou estado de consulta. `AdjustPanel`
é controlado por propriedades e callbacks e bloqueia salvamento por padrão.
Não habilitar regras persistentes sem o contrato necessário nem afirmar ativação
de conteúdo por uma mudança visual.

Os testes atuais da navegação ficam em `frontend/tests/`; executar
`corepack pnpm --filter @dra/frontend test`. O runner usa os provedores fictícios
existentes, banco temporário e portas 3100/3101, com `next dev --webpack`.
Os runners históricos da raiz ainda refletem sidebar/Versões; não reintroduzir
essas interfaces para satisfazer expectativas antigas. O lint está configurado
na etapa 3: `corepack pnpm --filter @dra/frontend run lint`. As pendências
preexistentes encontradas estão registradas em `REBRANDING.md`; não desabilitar
regras para ocultá-las. O catálogo `/design-system-test` exige sessão e só existe
com `DRA_BROWSER_TEST=true` e origem de ensaio em 3100; não liberar em produção.

## Escopo vigente do painel

Desde 23/11/2026, somente a doutora acessa o sistema. Não reintroduzir perfil editor, gestão de usuários, convites ou interface para outras pessoas. Consultar a decisão vigente no [AGENTS.md da raiz](../AGENTS.md). As versões e integrações são acessíveis à conta única autenticada; não adicionar aprovação adicional para liberar conteúdo ao n8n.
