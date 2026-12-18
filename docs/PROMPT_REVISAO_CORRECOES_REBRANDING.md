# Prompt — revisar e corrigir as pendências do rebranding

Use o texto abaixo como instrução para uma nova sessão neste repositório.
Documento preparado em 14/12/2026. Este arquivo é uma tarefa de revisão e
correção; sua criação não executa as alterações descritas.

---

## Objetivo

Revise o Painel da Dra. Luciana e corrija os cinco pontos descritos neste
prompt. Confira as hipóteses no estado atual do código antes de alterá-lo.
Entregue correções verificáveis, testes pertinentes e um relatório que separe
o que foi implementado, o que foi testado e o que continua pendente.

Não considere o rebranding integralmente aprovado apenas porque existem dez
commits ou porque a suíte atual passou. Os testes anteriores não cobrem todos
os critérios funcionais e de acessibilidade deste prompt.

## Contexto e leitura inicial

O guia das dez etapas é `docs/design/HANDOFF.md`, especialmente as seções 2,
4 e 6. `PLANO.md` é um planejamento histórico mais amplo; não é a lista das dez
etapas do rebranding nem um retrato confiável do estado atual.

Leia, conforme a área afetada:

- `AGENTS.md` da raiz e `frontend/AGENTS.md`.
- `docs/design/HANDOFF.md`, os prints em `docs/design/screens/` e os tokens
  em `docs/design/tokens/`.
- `frontend/REBRANDING.md`, especialmente a etapa 10 e as dependências finais.
- `docs/REGRAS_DE_COMPORTAMENTO.md`.
- `docs/VERSOES_SIMULADOR_IA.md` e `docs/INTEGRACAO_N8N.md` para conteúdo ativo.
- Contratos, rotas e testes atuais antes de propor alterações de API.
- Guias pertinentes em `frontend/node_modules/next/dist/docs/` antes de
  escrever código Next.js.

As etapas 1–9 foram registradas em commits próprios. A etapa 10 foi concluída
no commit `cd2745a`, com testes e comparação visual. A execução de 14/12/2026
registrou 43 verificações gerais e oito da Agenda, usando provedores fictícios.
Esses são resultados históricos, não aprovação automática de novas mudanças.

## Regras de execução

1. Não use nenhuma skill `superpowers:*`.
2. Não execute builds: `next build`, scripts `build`, `docker build`,
   `docker compose build` ou comandos com build implícito. Ao iniciar serviços
   existentes, use `--no-build`. Preserve `next dev --webpack` no Compose.
3. Comece com `git status`, inspeção dos diffs e identificação do trabalho
   preexistente. Há alterações anteriores em frontend, backend, migrations,
   contratos e documentação. Não as reverta, sobrescreva ou inclua indiscriminadamente
   em commits. Não use `git add .`.
4. Preserve contas, senhas, sessões, conteúdo, versões imutáveis e volumes.
   Use somente bancos temporários exclusivos nos testes. Não execute bootstrap
   sobre o banco existente, limpeza global, `down -v` ou restauração sobre dados.
5. Preserve a conta única da doutora. Não reintroduza equipe, convites, outros
   perfis ou uma aprovação adicional para o n8n.
6. Não ative WhatsApp, workflows ou atendimento externo. Não faça chamadas
   pagas à OpenAI nem use Google real para validar estas correções. Use fixtures.
   Não exponha chaves, cookies, tokens ou dados clínicos em logs e capturas.
7. Preserve tema claro, Manrope, logos oficiais, tokens, navegação móvel e
   componentes existentes. Não importe o runtime dos HTMLs de referência.
8. Saldo, consumo, telefone e status clínico ausentes devem continuar com
   estados honestos. Esses dados não devem ser inventados para aproximar prints.
9. Use pnpm e o lockfile único. Não instale dependências ou navegadores
   automaticamente se os recursos necessários já estiverem disponíveis.
10. Faça primeiro as correções independentes já permitidas pelo escopo atual.
    As mudanças de backend/contratos e de ativação descritas nos pontos 1 e 2
    precisam respeitar a fronteira de escopo abaixo. Uma pendência nesses pontos
    não deve impedir a correção dos demais.

## Fronteira de escopo e decisões funcionais

O handoff pede “Salvar = ativo”, mas as instruções vigentes preservam rascunhos,
versão ativa e histórico. O `frontend/AGENTS.md` também proíbe ativação automática
e alterações de backend/contratos como consequência do rebranding visual.

Não trate este prompt como autorização implícita para apagar esse modelo,
publicar todos os rascunhos existentes ou mudar a versão ativa do ambiente real.
Prepare uma proposta concreta para resolver o ponto 1, com comportamento,
validação, transação, compatibilidade, testes e arquivos afetados. Se a sessão
não tiver autorização explícita para a mudança funcional, apresente essa decisão
para aprovação após concluir as correções independentes.

Para o ponto 2, documente o contrato exato de simulação temporária antes de
alterar backend e contratos. Se a ampliação necessária do escopo ainda não
estiver autorizada, entregue a proposta e os critérios de aceite, corrigindo
desde já textos enganosos que possam ser resolvidos no frontend. Não declare
essa implementação concluída apenas por ter descrito o contrato.

Não peça novamente uma autorização que já tenha sido dada na própria sessão.

## Ponto 1 — salvar, conteúdo ativo e caminho de ativação

### Constatação a verificar

O handoff pede que salvar passe a valer no atendimento. Atualmente, os editores
e ajustes persistem rascunhos, enquanto a versão ativa continua separada.
`/configuracoes/versoes` redireciona ao Início, mas ainda há instrução para usar
a ativação de versão em `frontend/src/components/simulator/adjustment-panel.tsx`.
Confirme se existe outro caminho acessível de ativação antes de concluir que
ele está ausente.

### Trabalho necessário

- Mapeie salvar Respostas, Conhecimento, Assistente, regras e ajustes; identifique
  quais operações alteram rascunho, snapshot e ponteiro ativo.
- Corrija instruções que apontam para uma ação inacessível. Não restaure a tela
  antiga de Versões ou prometa ativação imediata sem decisão funcional.
- Na proposta de “Salvar = ativo”, explique o destino dos outros rascunhos não
  relacionados à edição, dos itens desativados, das regras e dos conteúdos ainda
  não revisados. Salvar um item não pode ativar silenciosamente alterações alheias.
- Preserve rastreabilidade e snapshots anteriores. Não remova revisão concorrente,
  autorização, origem exata, idempotência ou validação clínica/editorial existente.
- Uma operação que prometa salvar e ativar deve ser atômica no servidor, com
  comportamento definido em falha; não encadeie duas requisições no navegador
  que possam deixar o salvamento e a ativação em estados divergentes.
- Diferencie “conteúdo ativo no painel/API” de “atendimento WhatsApp funcionando”.

### Aceite e testes, caso a mudança funcional seja autorizada

- Salvar conteúdo válido produz exatamente o efeito ativo acordado, confirmado
  pela leitura autenticada da API de automação.
- Conteúdo inválido, conflito e falha transacional não alteram a versão ativa
  nem deixam uma atualização parcial contrária ao contrato.
- Repetir a mesma operação não duplica publicações ou ajustes indevidamente.
- Outros rascunhos não são ativados sem a política explicitamente aprovada.
- Conversas e versões anteriores continuam com suas cópias fixas.
- Sessão inválida e token de serviço não permitem editar o painel.
- Nenhum teste envia WhatsApp ou ativa workflows.

## Ponto 2 — teste lateral do formulário e prévia da Assistente

### Constatação a verificar

Em `frontend/src/components/content/content-test-panel.tsx`, iniciar conversa
envia `{ mode, versionId: null }`. A prévia estática recebe o formulário local,
mas a conversa usa todos os rascunhos salvos. Alterações não salvas bloqueiam
o início. Isso difere de testar com IA o conteúdo do formulário aberto.

### Trabalho necessário

- Defina se o teste usa a base completa com o item aberto substituído pela edição
  local ou apenas aquele item. Recomende uma opção e explicite o escopo na UI.
- A proposta de contrato deve indicar tipo/id do item, campos permitidos,
  tratamento de item novo, revisão, limites e origem da base. O cliente não deve
  poder substituir instruções de segurança ou campos internos arbitrariamente.
- Uma simulação temporária deve manter cópia fixa do contexto ao iniciar, sem
  salvar a edição no conteúdo, alterar a versão ativa ou mudar conversas antigas.
- Preserve autenticação, privacidade, limites, quotas, revisão e idempotência.
- Não gere chamadas IA ao digitar, abrir a prévia ou selecionar um estilo.
- Na Assistente, deixe claro que a prévia estática não demonstra uma resposta
  gerada no tom escolhido. Se o teste de tom for implementado, deve consumir a
  configuração temporária e depender de ação explícita da doutora.
- Preserve o modo demonstrativo e identifique suas limitações.

### Aceite e testes

- Uma alteração não salva é recebida pelo provedor fictício no contexto correto.
  Verifique a entrada do provedor; não basta conferir uma resposta fixa da fixture.
- O banco de conteúdo e a versão ativa permanecem inalterados após o teste.
- Alterações posteriores do formulário não mudam a conversa já criada.
- Teste item existente, item novo e campos inválidos; cubra isolamento de sessão.
- Teste erro, indisponibilidade e repetição sem duplicar mensagens.
- Confira Respostas e Conhecimento no desktop e celular; inclua Assistente
  caso seu teste temporário seja implementado.

## Ponto 3 — contadores desatualizados nas abas de Atendimento

### Constatação a verificar

`AttendanceHeading`, em `frontend/src/components/content/attendance-parts.tsx`,
busca os totais apenas na montagem. Criar, duplicar, desativar ou reativar pode
atualizar a lista sem atualizar os números das abas. Este achado foi feito por
leitura do código e precisa de reprodução no navegador.

### Correção e aceite

- Reproduza a diferença entre a quantidade da lista e o cabeçalho.
- Atualize os totais após mutação bem-sucedida, compartilhando ou invalidando
  os dados de maneira coerente com a arquitetura atual.
- Defina se as abas contam itens ativos globais ou resultados filtrados. Preserve
  uma semântica consistente; não use o tamanho de uma página como total global.
- Evite respostas antigas sobrescrevendo resultados recentes e trate falhas sem
  converter indisponibilidade em zero fictício.
- Teste criação e desativação/reativação em Respostas e Conhecimento, duplicação
  onde houver suporte, filtros e mais de uma página de dados.
- As contagens devem mudar sem reload e sem depender de sair e voltar à rota.

## Ponto 4 — contraste e acessibilidade

### Constatação a verificar

O token `ink-muted` (`#6B7783`) tem aproximadamente estes contrastes:

| Fundo | Contraste |
|---|---:|
| Branco `#FFFFFF` | 4,57:1 |
| Marfim `#F7F4EE` | 4,17:1 |
| Pedra `#F2EEE6` | 3,95:1 |
| Conversa `#EFE9DF` | 3,79:1 |

O handoff exige 4,5:1 para texto. Um uso concreto a inspecionar é a legenda
externa de “Teste rápido” sobre marfim em `content-test-panel.tsx`.
Nem toda combinação acima necessariamente está em uso; verifique as superfícies
efetivamente renderizadas antes de registrar uma falha.

### Correção e aceite

- Inspecione cores computadas, fundos herdados, transparências e estados.
- Ajuste os usos inadequados com tokens semânticos, por exemplo `ink-soft`
  quando apropriado. Evite hex avulso e mudança indiscriminada da paleta.
- Texto normal não desabilitado deve atingir pelo menos 4,5:1. Confira também
  placeholders, legendas, mensagens de erro, seleção e superfícies marinhas.
- Preserve foco visível, rótulos e alvos móveis de 44px. Verifique Sheet, editor
  móvel e ordem de teclado nas áreas alteradas.
- Acrescente testes de regressão sobre combinações reais renderizadas e o cálculo
  de contraste; não apenas sobre o nome da classe ou a cor isolada do token.
- Não declare auditoria WCAG completa com base em verificações limitadas.

## Ponto 5 — lint geral do frontend

### Constatação a verificar

A última execução tinha um erro `react-hooks/set-state-in-effect` em
`frontend/src/components/content/versions-workspace.tsx:24` e três avisos:

- `frontend/postcss.config.mjs`: exportação anônima de objeto.
- `frontend/src/components/auth/auth-form.tsx`: navegação interna por
  `window.location.assign()`.
- `frontend/src/components/auth/logout-button.tsx`: o mesmo aviso de navegação.

### Correção e aceite

- Execute o lint atual para confirmar os diagnósticos e inspecione os diffs
  preexistentes desses arquivos antes de modificá-los.
- Corrija o efeito e seu ciclo assíncrono pela causa. Preserve tratamento de
  erro, carregamento, mudanças de página e descarte de resultados obsoletos.
- Não reative a tela de Versões para corrigir um componente legado.
- Em login/logout, escolha navegação compatível com sessão e cache do Next.
  Não troque por `router.push()` mecanicamente se isso mantiver conteúdo de uma
  sessão antiga. Justifique a solução e verifique acesso protegido após logout.
- Não desabilite regras, ignore arquivos nem introduza atrasos artificiais só
  para silenciar o lint. Se um aviso exigir exceção legítima, documente a causa
  e a validação em vez de declarar zero avisos.
- Valide login, logout e redirecionamentos com o runner isolado.
- Meta: lint geral sem erros e sem avisos pendentes sem justificativa.

## Sequência de trabalho e validação final

1. Faça a inspeção inicial e apresente brevemente as constatações confirmadas.
2. Corrija contadores, contraste, lint e textos incoerentes dentro do escopo
   autorizado. Prepare as propostas funcionais dos pontos 1 e 2 em paralelo
   ao progresso independente, sem presumir decisões sobre conteúdo ativo.
3. Quando as mudanças funcionais estiverem autorizadas, implemente-as com
   testes de API e navegador. Atualize contratos e documentação afetados.
4. Execute os comandos pertinentes na raiz, sem build:

```powershell
corepack pnpm --filter @dra/frontend run lint
corepack pnpm --filter @dra/frontend run typecheck
# Se backend/contratos forem alterados, execute também o typecheck do monorepo.
corepack pnpm run typecheck
corepack pnpm --filter @dra/frontend test
corepack pnpm --filter @dra/frontend test -- --calendar
node frontend/tests/rebrand-visual-report.mjs
```

Use o Playwright/Chromium já instalado; se necessário, configure
`PLAYWRIGHT_PACKAGE_JSON` conforme o runner existente. Não inicie servidores
em portas ocupadas nem encerre processos de outros projetos. Castilho deve
permanecer parado conforme o registro operacional existente.

Se houver mudança de backend, execute os testes pertinentes pelo runner da
raiz que prepara banco temporário e migrations. Testes pulados não contam
como aprovação. Inspecione os scripts antes de executar; não use comandos
que construam imagens implicitamente. Gere Prisma somente se necessário.

Regere as capturas afetadas em 1440, 834, 390 e 320px. Compare com os prints,
preservando dados fictícios apenas nas fixtures. Confira editor e Sheet com
conteúdo longo e viewport reduzida. Não apague evidências antigas nem altere
as referências para fazer o resultado parecer aprovado.

O gerador visual atual verifica imagens e datas, mas não substitui testes
funcionais, revisão visual ou validação da autenticidade dos resultados.
Após modificar código, os resultados antigos deixam de comprovar a nova versão.

## Entrega obrigatória

- Liste cada ponto como **corrigido**, **parcial**, **não reproduzido** ou
  **aguardando decisão**, com evidência e motivo.
- Informe arquivos alterados, comportamento anterior e comportamento resultante.
- Registre comandos, resultados, cenários novos, data e limites da validação.
- Atualize `frontend/REBRANDING.md` e os documentos funcionais pertinentes;
  preserve o histórico, registrando a nova rodada em seção própria.
- Não marque os pontos 1 e 2 como resolvidos por uma troca de textos ou pela
  entrega de uma proposta quando o comportamento requerido continuar ausente.
- Separe correções de defeitos e dependências de dados externos. Não inclua
  integração financeira, cadastro de pacientes ou WhatsApp real por expansão
  não solicitada do escopo.
- Se fizer commits conforme autorização da sessão, use grupos coerentes e
  inclua somente seus arquivos/trechos. Não faça push ou deploy por consequência.
- Na resposta final, destaque pendências reais. Não use apenas “todos os testes
  passaram” como conclusão sobre atendimento ativo ou equivalência aos prints.
