# Etapa 2 — Base de conhecimento e Assistente

## Como a IA usa cada aba — 15/12/2026

Estado atual; prevalece sobre os trechos históricos abaixo (cinco etapas, equipe, salvar como rascunho).

| Aba | Papel na resposta | Quando entra |
|---|---|---|
| O que ela sabe (`/respostas`) | Assuntos: perguntas do paciente e o texto que a IA usa | Em cada mensagem, só os que estão em uso |
| Assistente | Comportamento: apresentação, tom, limites, regras, agendamento e encaminhamento | Em toda mensagem |

- Campos de um assunto: título (3–120), perguntas (até 20), texto (até 12000), como usar, **Usar no atendimento** e, em Mais opções, categoria e outras formas de dizer.
- **Como usar:** `knowledge` = usar como informação (a IA responde com as próprias palavras); `response` = responder quase com estas palavras.
- **Usar no atendimento** é o único controle. Salvar ligado coloca em uso na hora, em uma nova versão; desligado, o texto fica guardado. Cópias nascem fora de uso. Um exemplo em uso perde a marca `[EXEMPLO]`.
- "Pacientes costumam perguntar" sugere assuntos que faltam (`frontend/src/components/responses/topics.ts`). Só preenche título e perguntas; não cadastra nada nem traz texto pronto.
- O que vai para a IA (`backend/src/modules/ai/engine.ts`): `assuntos`, com `assunto`, `como_o_paciente_pergunta`, `como_usar`, `texto` e `outras_formas_de_dizer`, e `conversa`, com até 12 mensagens. Enquanto os assuntos em uso somarem até 12 mil caracteres, vão todos, com os mais parecidos primeiro; acima disso, só os cinco mais parecidos. A busca compara palavras, não significado.
- Versões antigas continuam legíveis: nelas, em uso = ativo **e** Revisado.
- Migration `20261215000100_unified_content`: copia `knowledge_entry` para `response_template` com os mesmos IDs, sem apagar a origem. Aplicada no desenvolvimento em 15/12/2026, após cópia de segurança em `backups/local/`.
- Validação local em 15/12/2026, sem chamadas reais de IA: 100 testes de integração aprovados (2 pulados) e 57 verificações de navegador. A suíte de navegador terminou com erro só por uma diferença de `caret-color` criada pela captura de tela do Playwright; o runner passou a ignorar esse caso, ainda sem nova rodada completa.
- Docker de desenvolvimento: ao mudar dependências, atualizar também os volumes `frontend_pnpm_*`; em 15/12/2026 a tela em 8090 respondia 500 por pacotes ausentes.
- Prompt único em `backend/src/modules/ai/instructions.ts`, com seções fixas na mesma ordem. As regras de segurança do sistema não são editáveis e valem acima dos textos da doutora.
- `POST /api/v1/assistant-settings/preview` recebe os campos do formulário e devolve `{ instructions }`, com as regras ativas. Exige sessão da doutora; não grava nem chama IA.
- Tela em quatro etapas: **Apresentação e tom**, **Limites e regras**, **Agendamento e doutora**, **Conferir**. "Usar texto recomendado" e "Preencher com o modelo recomendado" só alteram o formulário; passam a valer ao salvar. Textos `[EXEMPLO]` são sinalizados.
- A doutora atende sozinha. O encaminhamento usa o texto salvo; pedido para falar com uma pessoa ou gatilho de uma palavra (ex.: "urgência") encaminha sem depender da IA. Aviso e pausa: ver "Conversas" abaixo.

## Conversas: aviso e pausa — 15/12/2026

Aba `/conversas`, terceira de Atendimento.

1. A assistente decide passar a conversa: palavra cadastrada ou pedido por uma pessoa (sem IA), ou situação reconhecida pela IA no campo `passar_para_doutora`. Repetir a mensagem de encaminhamento sem marcar o campo também conta.
2. O paciente recebe a mensagem escrita pela doutora e a assistente para de responder **só esse número** (com ou sem o 9º dígito), inclusive áudio e imagem. Uma resposta que a IA ainda estivesse escrevendo é descartada.
3. A doutora é avisada por uma faixa em todas as telas do painel (atualizada a cada minuto com o painel em uso) e, se cadastrar o número pessoal na aba, por WhatsApp. O aviso leva só nome e final do número; o motivo fica no painel.
4. Se o paciente insistir e ela não tiver devolvido, há um lembrete no máximo a cada 12 horas. Sem confirmação de envio, nova tentativa após 5 minutos, na próxima mensagem dele; o painel mostra que o envio não foi confirmado.
5. **Devolver para a assistente** apaga o registro. A conversa seguinte começa sem o histórico anterior.

Tabelas: `whatsapp_handoff` (nome, número, motivo, horários; nenhum texto de mensagem) e `handoff_alert` (número da doutora), migration `20261215000200_whatsapp_handoff`. API: `GET /api/v1/handoffs`, `POST /api/v1/handoffs/:id/release`, `PUT /api/v1/handoffs/alert`, só com sessão da doutora. O motivo é sempre uma frase cadastrada ou um texto fixo, nunca o que o paciente escreveu. O simulador mostra onde a conversa passaria, sem criar pausa.

Limites: não há retomada automática; a doutora responder direto pelo celular, sem encaminhamento, não pausa a assistente; se a IA falhar, o paciente fica sem resposta e não há aviso.

## Decisão vigente — uso exclusivo da doutora (23/11/2026)

O painel tem uma única titular: a Dra. Luciana. Não haverá equipe com login, perfil de editor, convites, cadastro de outras pessoas ou gestão de usuários. Login, recuperação de senha e sessões continuam protegidos. A conta original, credenciais e conteúdos devem ser preservados; contas legadas não recebem acesso. A tabela interna `panelOwner` identifica a titular, sem administração dessa titularidade pela interface ou API.

Não implementar uma aprovação/liberação adicional de conteúdo para o n8n separada da ativação de versão já existente. Na etapa 3, a automação deverá consumir a versão ativa do painel, mantendo identificação da versão utilizada. Rascunhos, histórico e restauração continuam disponíveis. Esta decisão não ativa integrações externas nem envio de WhatsApp, que permanecem pendentes.

Referências antigas a admin/editor e administração de acessos são históricas e foram substituídas por esta decisão. Não reintroduzir essas funcionalidades ou a liberação adicional sem nova solicitação explícita do usuário.


Data: 11/11/2026. Segundo incremento da sequência em [ETAPA_2_CONTEUDO.md](ETAPA_2_CONTEUDO.md). O aceite integral da etapa 2 e as pendências externas da etapa 1 continuam abertos.

Atualização posterior: versões, simulador e adaptador OpenAI implementados em [VERSOES_SIMULADOR_IA.md](VERSOES_SIMULADOR_IA.md). As referências a funcionalidades futuras abaixo descrevem o estado deste segundo incremento. Importador da planilha foi retirado do escopo por esclarecimento do usuário; a planilha era referência inicial, e não requisito de importação.

## Funcionalidades

### Base de conhecimento — `/conhecimento`

Admin e editor podem criar, consultar, buscar, categorizar, revisar, editar, desativar e reativar informações da clínica. A listagem tem filtros por categoria, atividade e revisão, com paginação de 20 itens. Busca por título, categoria e conteúdo sem distinguir maiúsculas/minúsculas. Categorias são textos dos próprios registros. Nos editores de conhecimento e de respostas, o campo é uma lista (`CategoryPicker`) com as categorias existentes e a opção **Nova categoria**; a categoria criada passa a existir ao salvar o item, e um nome igual a outro (sem distinguir maiúsculas ou acentos) reaproveita o existente.

Campos: título (3–120 caracteres), categoria (1–80), conteúdo (1–12000) e revisão (`draft`, `needs_review`, `reviewed`). Listagem não inclui o corpo completo; o detalhe exige a mesma sessão autenticada. Desativar mantém o texto. Alterações de conteúdo voltam a rascunho, salvo uma escolha explícita de revisão ao salvar.

No celular, a lista abre o editor e há um botão para retornar, conforme a atualização visual de 12/11/2026 em [INTERFACE_REFERENCIA.md](INTERFACE_REFERENCIA.md). A interface indica carregamento, vazio, erro, sucesso e edição não salva; pede confirmação antes de descartar o formulário, navegar por link ou sair. Em conflito, mantém o texto local e oferece reabrir a versão atual.

### Assistente — `/assistente`

Configuração única de trabalho para a clínica, editável por admin/editor:

Desde 12/11/2026, o formulário apresenta cinco etapas: identidade, tom de voz, limites, encaminhamento à equipe e agendamento. O progresso indica campos preenchidos; alternar etapas não salva nem publica. Campos obrigatórios continuam validados em conjunto ao salvar.

| Campo | Limite |
|---|---|
| Nome da assistente | 1–80 caracteres |
| Apresentação | 1–2000 |
| Tom de voz | 1–2000 |
| Limites e cuidados | 1–4000 |
| Situações de encaminhamento humano | 1–20 itens, cada um com 1–300 caracteres |
| Mensagem de encaminhamento | 1–3000 |
| Orientações de agendamento | 1–2000 |

Os campos são obrigatórios, com espaços externos removidos. Situações são separadas por linha no formulário. O primeiro acesso não cria configuração nem preenche políticas automaticamente: `GET` retorna `settings: null` até alguém salvar. A interface apresenta uma prévia estática da apresentação e da mensagem de encaminhamento; sem IA, envio ou consulta de agenda.

Salvar continua sendo uma edição de rascunho. Não publica, ativa ou altera o bot. Publicação para WhatsApp permanece desabilitada. As orientações cadastradas precisarão ser integradas e avaliadas nas etapas futuras; sua persistência não comprova que um modelo de IA as cumpre.

## Dados, concorrência e acesso

Migration aditiva `20261111000200_knowledge_assistant`: acrescenta `knowledge_entry` e `assistant_settings`, sem alterar autenticação ou respostas existentes. Conhecimento reutiliza o enum editorial `ResponseReviewStatus`. A configuração usa ID fixo `clinic`, com restrição no banco para impedir outras instâncias.

Mutações usam `revision` para impedir sobrescrita. Conhecimento começa em 1; a criação da assistente exige revisão 0 e gera revisão 1. Duas criações concorrentes da assistente resultam em uma configuração e um conflito HTTP 409. Atualizações conferem revisão e incrementam o valor atomicamente. A escolha entre admin/editor não muda as permissões de publicação futuras: publicar e restaurar continuará sendo responsabilidade exclusiva da administradora.

Os módulos são registrados dentro do escopo protegido da API existente, preservando sessão, consulta de bloqueio/perfil no banco, origem exata, JSON em mutações, `Cache-Control: no-store` e mensagens de erro sem SQL ou credenciais. Campos desconhecidos são rejeitados. O token de serviço reservado ao n8n não dá acesso aos rascunhos.

| Método e rota | Retorno e comportamento |
|---|---|
| `GET /api/v1/knowledge` | `items`, `total`, `page`, `pageSize`, `categories`; queries `search`, `category`, `state`, `reviewStatus`, `page` |
| `GET /api/v1/knowledge/:id` | `{ entry }` ou 404 |
| `POST /api/v1/knowledge` | Cria com os quatro campos; retorna 201 e `{ entry }` |
| `PATCH /api/v1/knowledge/:id` | Campos parciais e/ou `isActive`, mais revisão atual; retorna `{ entry }` |
| `GET /api/v1/assistant-settings` | `{ settings }`; valor nulo enquanto não houver cadastro |
| `PUT /api/v1/assistant-settings` | Todos os sete campos mais revisão; cria com 0 ou atualiza com a revisão atual |

Contratos públicos em `packages/contracts/src/index.ts`. Nenhum endpoint de publicação ou chamada de IA foi criado neste incremento.

## IA OpenAI e contas ChatGPT

A autorização do usuário para utilizar OpenAI foi registrada, mas a assinatura não fica automaticamente disponível ao painel. Na inspeção desta rodada, `OPENAI_API_KEY`, `OPENAI_MODEL` e `OPENAI_PROJECT_ID` não estavam configurados no ambiente examinado. Apenas a presença foi verificada; nenhum segredo foi exibido. Nenhuma requisição de inferência ou consumo pago foi executado.

Documentação oficial consultada em 11/11/2026:

- [Credenciais de aplicações e contas de serviço](https://developers.openai.com/api/docs/guides/api-keys): aplicações automatizadas podem ter identidade e chave próprias, mantidas no servidor.
- [Sign in with ChatGPT](https://developers.openai.com/siwc/quickstart): uso do plano em aplicações exige integração própria, elegibilidade e autorização; acesso não é concedido apenas por a pessoa já usar ChatGPT/Codex.
- [Créditos de API para assinantes elegíveis](https://developers.openai.com/api/docs/guides/chatgpt-api-credits): alguns planos podem ter benefícios a serem vinculados à organização de API. A elegibilidade e o saldo destas contas não foram verificados.

OpenAI Developers foi localizado como integração disponível, mas sem instalação/conexão confirmada nesta rodada. Isso não bloqueia Base de conhecimento ou Assistente. Quando houver acesso configurado, validar a integração real e suas limitações com conteúdo fictício antes de qualquer atendimento a pacientes. Não utilizar credenciais locais do editor como credenciais implícitas do bot, nem inserir chaves na interface ou no repositório.

## Verificações executadas

Ambiente local: Windows, Node.js 24.18.0, pnpm 12.18.0 e PostgreSQL 17.11 do projeto. Sem builds de aplicação/imagem e sem modificações em `.env` privados.

| Verificação | Evidência |
|---|---|
| Geração Prisma | Cliente atualizado com os dois novos modelos |
| Tipagem | Três workspaces aprovados |
| `pnpm run test:integration` | 30 testes aprovados, incluindo 3 agrupamentos; 1 cenário SMTP pulado por não iniciar o capturador nesta rodada; nenhuma falha |
| Nova suíte de conhecimento/assistente | 8 cenários com sessões e PostgreSQL reais: acesso/origem/JSON, busca/paginação, limites, concorrência, atividade, criação única sem efeitos em GET, persistência e bloqueio |
| Regressões | Suítes de autenticação e Respostas existentes aprovadas |
| `pnpm test` | 1 teste de ambiente e 4 de API/configuração aprovados |
| `pnpm run db:validate` | Schema válido |
| Migration no desenvolvimento | Aplicada pelo host, sem executar a imagem antiga do migrador |
| Comparação banco/schema | `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`: sem diferenças |
| Navegador | 12 verificações aprovadas com Chromium/Playwright local, incluindo uso pela equipe, conflitos, persistência e responsividade |

Os testes usam banco temporário `dra_auth_test_*` e contas fictícias. SMTP, HTTPS público, backup externo e demais testes operacionais não foram reexecutados por este incremento.

### Navegador e preservação

- Ensaio isolado com frontend `next dev` em 3100, API em 3101, banco temporário próprio e contas admin/editor fictícias. O auxiliar ficou fora do repositório e utilizou Playwright/Chromium já disponíveis no computador, sem acrescentar dependências ao projeto.
- Foram exercitados cadastro e recarga de conhecimento, busca/vazio, revisão invalidada na edição, desativação/reativação, abas móveis, cancelamento da navegação/logout com formulário alterado e conflito preservando o texto local. Na assistente: consulta inicial sem criação, formulário completo, recarga, conflito/reabertura, edição pela equipe e navegação inicial por teclado.
- Responsividade da assistente conferida em 320, 390, 768 e 1024px, sem overflow horizontal; capturas da base e assistente em desktop/celular foram inspecionadas. Isso não representa auditoria completa de acessibilidade.
- A prévia e a publicação desabilitada foram verificadas. Nenhum erro JavaScript de página ou requisição externa do navegador foi capturado.
- Capturas somente com dados fictícios ficaram em `backups/validation/knowledge-assistant/`, ignoradas pelo Git. A suíte de API reproduzível está em `backend/tests/integration/knowledge-assistant.test.ts`; o ensaio de navegador foi um auxiliar temporário, não um novo comando de teste do projeto.
- Usuários e contas existentes foram comparados antes/depois por SHA-256 dos registros completos: uma usuária e uma conta, com hashes de senha e demais campos inalterados. Sessões em uso não foram apagadas nem invalidadas.
- Ao final dos testes, o desenvolvimento tinha zero entradas de conhecimento, zero configurações de assistente e zero respostas; nenhum conteúdo fictício foi cadastrado nesse banco. Todos os bancos temporários foram removidos.

Os serviços Docker de desenvolvimento estavam em execução e foram preservados. Backend e frontend foram reiniciados sem build para carregar cliente Prisma e rotas atuais; banco, volumes e n8n não foram recriados. As novas páginas exigem login. Publicação, integração real de IA, demais incrementos da etapa 2 e validações externas continuam pendentes.

Para repetir os testes automatizados da API: `pnpm run db:generate`, `pnpm run typecheck` e `pnpm run test:integration`, conforme os requisitos de ambiente do README. O migrador Docker continua exigindo reconstrução explícita para incorporar as migrations novas; esta rodada usa aplicação pelo host e não executa build.

## Exemplos preenchidos a pedido do usuário — 11/11/2026

Após a validação do segundo incremento, o usuário solicitou exemplos no painel de desenvolvimento. Foram cadastrados explicitamente:

- **7 respostas:** boas-vindas, interesse na primeira consulta, valores a confirmar, solicitação de agendamento, cancelamento/reagendamento, atendimento humano e encaminhamento de dúvida clínica individual.
- **5 informações de conhecimento:** papel da assistente, dados da clínica ainda a confirmar, agendamento sem agenda integrada, encaminhamento humano e cuidados com conteúdo/dados de pacientes.
- **1 configuração da assistente:** nome e textos identificados como exemplo, tom acolhedor, limites, situações de encaminhamento e orientações de agendamento.

Respostas e conhecimento usam títulos `[EXEMPLO]`, categorias de exemplos e estado `needs_review`. Os textos da assistente indicam revisão necessária. Não foram definidos valores, horários disponíveis, prazos de cancelamento ou políticas clínicas como se estivessem aprovados. Nenhum conteúdo foi publicado ou enviado a pacientes.

O comando manual é `pnpm run demo:seed`. A implementação fica em `backend/src/demo/seed.ts`, com IDs fixos para exemplos e inserção sem sobrescrita dentro de transação. Preserva inclusive exemplos editados depois da primeira execução e qualquer configuração da assistente já existente. Aceita somente o banco local `dra_app` e rejeita `NODE_ENV=production`. Não é um seed automático. Importador não faz parte do escopo atual.

Verificações executadas nesta rodada:

- Primeira execução: 7 respostas, 5 informações e 1 configuração criadas; o banco estava sem conteúdo antes do preenchimento.
- Segunda execução: zero registros criados. Comparação SHA-256 de todos os conteúdos confirmou igualdade, incluindo revisões e datas; não houve duplicação nem atualização silenciosa.
- Usuários, contas e conteúdos anteriores conferidos por comparação SHA-256: preservados, sem redefinição de senha ou alteração da administradora.
- Rejeição de execução em produção e mensagem segura para URL inválida conferidas. Nenhuma conexão de produção foi utilizada.
- `pnpm --filter @dra/backend run typecheck`: aprovado.

O painel Docker continua disponível em `http://localhost:8080`; recarregar as páginas exibe os exemplos. Não houve build, nova migration, alteração de volumes, chamada de IA ou execução de workflows. As evidências anteriores de banco vazio descrevem o estado antes desta solicitação, e não o estado após o preenchimento.
