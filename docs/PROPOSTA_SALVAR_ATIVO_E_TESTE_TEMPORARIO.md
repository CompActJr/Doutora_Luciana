# Proposta — “Salvar = ativo” e teste temporário do formulário

> **Atualização de 14/12/2026 — ponto 1 aprovado e implementado de forma mais simples.**
> O usuário aprovou “salvar = em uso”. Em vez de endpoints novos por item, as
> rotas de gravação existentes (respostas, conhecimento, Assistente, regras e
> aplicação de ajuste) passaram a publicar, na mesma transação, a base salva
> inteira como nova versão imutável e a mover o ponteiro ativo
> (`saveAndPublish`). Como toda gravação publica, não sobram rascunhos alheios
> para ativar por engano; a automação continua expondo só itens ativos e
> revisados. Gravações são serializadas por trava transacional; repetir uma
> gravação sem mudança não cria versão. Sem migration e sem mudança de contrato.
> Editar não rebaixa mais a revisão para rascunho, e aplicar um ajuste mantém a
> revisão do item. Teste: `backend/tests/integration/save-publishes.test.ts`.
> **Ponto 2 continua aguardando decisão.**

Preparada em 14/12/2026 na rodada de correções do rebranding
([PROMPT_REVISAO_CORRECOES_REBRANDING.md](PROMPT_REVISAO_CORRECOES_REBRANDING.md),
pontos 1 e 2). **Nada desta proposta foi implementado.** As duas mudanças
alteram backend, contratos e o significado do conteúdo ativo; dependem de
aprovação explícita do usuário. Até lá, salvar continua gravando rascunhos e
o teste lateral continua usando a cópia dos rascunhos salvos.

## Estado verificado no código (14/12/2026)

| Operação | Rascunho | Snapshot/versão | Ponteiro ativo (`ContentRelease`) |
|---|---|---|---|
| Salvar Resposta (`POST/PATCH /responses`), duplicar, desativar/reativar | grava | não | não |
| Salvar Conhecimento (`POST/PATCH /knowledge`), desativar/reativar | grava | não | não |
| Salvar Assistente (`PUT /assistant-settings`) | grava | não | não |
| Regras persistentes (criar/editar/desativar) | grava | não | não |
| Aplicar ajuste do simulador (`/simulation-adjustments/:id/apply`) | grava | não | não |
| Iniciar teste (`POST /simulations`) | não | cópia fixa na conversa | não |
| Ativar (`POST /content/versions`) / restaurar | não | cria versão imutável com **todos** os rascunhos | muda |

- A ativação só existe na API. `/configuracoes/versoes` redireciona ao Início
  e nenhuma outra tela chama `POST /content/versions` ou `/restore`
  (`VersionsWorkspace` está sem rota). Ou seja: hoje a doutora **não tem
  caminho acessível** para mudar o conteúdo lido pela automação.
- A ativação exige que **todos** os itens ativos estejam revisados e grava a
  base completa. Ativar “o que acabei de salvar” ativaria junto rascunhos
  alheios à edição.
- `GET /automation/content` (token de serviço) projeta somente a versão ativa.
  Conteúdo ativo no painel/API **não** significa atendimento WhatsApp
  funcionando: n8n, IA compartilhada e WhatsApp continuam desligados.

## Ponto 1 — “Salvar = ativo”

### Opções

1. **Publicar só o item salvo sobre a versão ativa (recomendada).** O servidor
   cria uma nova versão = snapshot ativo + o item editado (ou removido/
   desativado). Outros rascunhos continuam rascunhos.
2. Publicar todos os rascunhos ao salvar. Rejeitada: ativa silenciosamente
   alterações alheias e itens não revisados.
3. Manter rascunhos e devolver um botão “Ativar versão” no Início. Menor
   mudança, mas não atende ao handoff (“Salvar = ativo”).

### Comportamento proposto (opção 1)

- Novo endpoint por tipo, por exemplo
  `POST /api/v1/responses/:id/publish` (e `POST /api/v1/responses/publish`
  para item novo), `POST /api/v1/knowledge/:id/publish`,
  `PUT /api/v1/assistant-settings/publish` e
  `POST /api/v1/assistant-rules/:id/publish`.
- Corpo: os mesmos campos e limites do PATCH/PUT atual, `revision` (exceto
  item novo), `expectedActiveVersionId` e `requestId` (UUID de idempotência).
  Esquemas Zod `strictObject`: o cliente não envia `id`, datas, origem,
  atividade de outros itens nem texto de segurança.
- Uma única transação `Serializable` no servidor:
  1. confere sessão e titularidade (`currentUser`) — token de serviço não
     autoriza;
  2. confere `revision` do item (409 em edição concorrente) e o ponteiro ativo
     (`expectedActiveVersionId`, 409 se mudou);
  3. grava o rascunho do item como hoje;
  4. exige `reviewStatus = reviewed` para publicar (validação editorial
     existente); a interface mantém “Salvar rascunho” para texto não revisado;
  5. base = snapshot da versão ativa; substitui/acrescenta somente esse item
     (desativar publica o item com `isActive = false`, preservando o histórico);
  6. aplica `publicationIssues` à nova base e cria `ContentVersion` imutável
     (`note` automática com tipo/título, `actorId`, `requestId` único) e move
     `ContentRelease`;
  7. qualquer falha desfaz tudo: nem rascunho parcial nem ponteiro alterado.
- Idempotência: `requestId` único em `ContentVersion` (migration aditiva,
  coluna anulável + índice único). Repetir a mesma requisição devolve a mesma
  versão; mesmo `requestId` com outro corpo → 409.
- Sem versão ativa: responder 409 pedindo a primeira ativação completa (ou,
  se aprovado, criar a base inicial a partir da Assistente salva e do item).
- Outros rascunhos: não são publicados; a interface mostra “N alterações não
  publicadas” com acesso a cada item. Itens desativados só mudam quando o
  próprio item é desativado/publicado. Regras e Assistente têm publicação
  própria pela mesma regra.
- Conversas existentes e versões anteriores mantêm suas cópias fixas;
  restauração continua criando nova versão.
- Ajustes do simulador continuam salvando no rascunho; publicar um ajuste
  passa pelo endpoint do item afetado, com revisão humana.

### Arquivos afetados (previsão)

`backend/prisma/schema.prisma` + migration aditiva; `backend/src/modules/
content/versions.ts` (montagem do snapshot por item); rotas de `responses`,
`knowledge`, `assistant` e regras; `content/openapi.ts`;
`packages/contracts/src/index.ts`; editores do frontend (`attendance-editor`,
workspaces, Assistente, regras); testes de integração e de navegador;
`docs/VERSOES_SIMULADOR_IA.md`, `docs/INTEGRACAO_N8N.md`, `AGENTS.md`.

### Aceite

- Salvar e publicar item válido muda exatamente esse item em
  `GET /automation/content` (lido com token de serviço fictício).
- Conteúdo inválido/não revisado, conflito de revisão, ponteiro alterado ou
  falha transacional não mudam a versão ativa nem deixam rascunho parcial.
- Repetir o `requestId` não cria segunda versão.
- Outros rascunhos e itens não revisados continuam fora da versão ativa.
- Conversas e versões anteriores preservam a cópia.
- Sessão inválida e token de serviço recebem 401/403 nas rotas de publicação.
- Nenhum teste envia WhatsApp ou ativa workflows.

## Ponto 2 — teste com o conteúdo do formulário aberto

### Situação atual

`ContentTestPanel` cria `POST /simulations { mode, versionId: null }`; a
conversa usa a cópia de **todos os rascunhos salvos** e alterações locais
bloqueiam o início. Na rodada de 14/12 os textos da interface passaram a dizer
isso explicitamente; o comportamento não mudou.

### Recomendação

Base completa dos rascunhos salvos **com o item aberto substituído pela
edição local** — testa o item no contexto real em vez de isolado. A interface
deve dizer “Teste com sua edição não salva + demais rascunhos salvos”.

### Contrato proposto

`POST /api/v1/simulations` aceita, além de `mode` e `versionId: null`:

```json
{ "mode": "demo", "versionId": null, "requestId": "uuid",
  "transient": { "type": "response", "id": "uuid|null", "revision": 3,
                 "fields": { "title": "…", "category": "…", "questionExamples": ["…"],
                             "answer": "…", "variations": ["…"] } } }
```

- `type`: `response` (campos acima), `knowledge` (`title`, `category`,
  `content`) ou `assistant` (`displayName`, `introduction`, `tone`,
  `boundaries`, `handoffTriggers`, `handoffMessage`,
  `schedulingInstructions`). Esquemas `strictObject` com os mesmos limites
  dos editores; nenhum campo interno (`id`, `isActive`, `reviewStatus`,
  datas, regras, instruções de segurança).
- Item existente: `id` e `revision` obrigatórios; revisão divergente → 409.
  Item novo: `id: null`; recebe id temporário `transient:<uuid>` só na cópia.
- Incompatível com `versionId` (testar sobre versão salva continua sem edição).
- O servidor monta a cópia na transação de criação: `readSnapshot` +
  substituição, `isActive = true` para o item testado. Grava em
  `Simulation.snapshot` com metadado `transientItem` (coluna anulável,
  migration aditiva). Não altera rascunhos, versões nem `ContentRelease`.
- As instruções fixas de segurança ficam no código do motor (`ai/engine.ts`);
  os campos transitórios entram apenas como conteúdo, como já ocorre com os
  rascunhos.
- Preserva limite de 50 conversas, 20 perguntas, quota de IA, revisão,
  trava de processamento e `requestId` das mensagens; `requestId` novo na
  criação evita conversa duplicada por clique repetido.
- Nenhuma chamada de IA ao digitar, abrir a prévia ou trocar estilo: somente
  ao enviar mensagem numa conversa iniciada pela doutora.

### Aceite e testes

- Provedor fictício recebe o texto não salvo no contexto (asserção sobre a
  entrada do provedor, não sobre a resposta fixa).
- Banco de conteúdo e versão ativa idênticos antes/depois.
- Editar o formulário depois de iniciar não muda a conversa criada.
- Item existente, item novo, campo inválido (400), revisão divergente (409),
  sessão de outra conta/inválida (401/403).
- Provedor indisponível (503) e repetição de `requestId` sem duplicar
  mensagens nem conversas.
- Navegador: Respostas e Conhecimento em desktop/celular; Assistente se o
  teste de tom for incluído.

## Decisão pedida

1. Aprovar a opção 1 do ponto 1 (publicar o item salvo sobre a versão ativa,
   com exigência de revisão) ou escolher outra.
2. Aprovar a ampliação de `POST /simulations` com `transient` (base completa +
   item substituído), incluindo Assistente ou não.
3. Autorizar as migrations aditivas e as mudanças de contrato decorrentes.
