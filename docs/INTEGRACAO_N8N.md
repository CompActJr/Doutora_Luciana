# Integração n8n — base da equipe

## WhatsApp via Evolution API (provisório) — 14/12/2026

Decisão do usuário: para a entrega, o atendimento usará a **Evolution API**,
como já faziam os workflows recebidos da equipe; a migração para a API oficial
da Meta fica para depois. Substitui, enquanto vigorar, as menções abaixo à API
oficial como primeiro transporte. Os exports versionados seguem sem URL,
credenciais e contatos; a chave da instância da equipe não consta nos exports
(estava em credencial do n8n). Testes locais devem usar instância própria da
Evolution e o número de teste do usuário, nunca o número da clínica. Nada foi
ativado por esta decisão.

### Teste local via Evolution — implementado em 14/12/2026

- `compose.evolution.yaml`: Evolution API `evoapicloud/evolution-api:v2.3.8` (imagem baixada, sem build) com banco próprio (`evolution-db`, rede interna). Gerenciador em `http://localhost:8081/manager`, só nesta máquina. Não salva mensagens, contatos nem conversas. Segredos `EVOLUTION_API_KEY`, `EVOLUTION_DB_PASSWORD` e `EVOLUTION_WEBHOOK_ID` ficam no `.env`.
- API: `POST /api/v1/automation/whatsapp/reply` (token do n8n). Recebe número, ID, texto e até 12 mensagens de histórico; usa a versão ativa com o mesmo filtro da leitura n8n (ativos e Revisados) e o mesmo motor e prompt do simulador (único desde 15/12/2026). Só responde aos números de `WHATSAPP_TEST_ALLOWED_NUMBERS` (dígitos com 55 + DDD, aceita com ou sem o 9º dígito); vazio = ninguém (`{"action":"ignore"}`, sem chamar a IA). Não registra texto nem telefone.
- Workflow `n8n/workflows/whatsapp-evolution-teste.json` (`[TESTE LOCAL] WhatsApp via Evolution`): webhook → filtro (ignora grupos, status, mensagens próprias e repetidas) → API → envio pela Evolution. Histórico curto só de números liberados, em dados estáticos do workflow. Export sem caminho de webhook e sem credenciais.
- `pnpm run evolution:setup:local`: cria a instância `dra-teste`, aponta o webhook para o n8n, importa as credenciais (por stdin) e publica o workflow; reinicia o n8n. Os oito fluxos `[BASE BLOQUEADA]` continuam inativos.
- Encaminhamento (15/12/2026): a resposta pode trazer `handoff` (o workflow apaga o histórico curto) e `alert` (número e texto). O workflow envia o aviso antes da resposta ao paciente e confirma em `POST /api/v1/automation/whatsapp/alerts/:id/sent`; falha no aviso não impede a resposta. Conversa pausada devolve `ignore`. Depois de alterar o export, rodar `evolution:setup:local`. Regras em [CONHECIMENTO_ASSISTENTE.md](CONHECIMENTO_ASSISTENTE.md).
- Validação de 15/12/2026: 101 testes de integração aprovados (2 pulados), 0 falhas. Suíte completa de navegador: 61 verificações aprovadas, sem erros. Workflow executado em n8n 2.46.6 descartável com painel e Evolution fictícios: resposta normal, pausa, encaminhamento com aviso confirmado, lembrete e falha do aviso. Publicado no n8n local; evento fictício de número não liberado retornou `ignore`. Ainda não exercitados: IA real decidindo o encaminhamento e aviso real no WhatsApp.
- Para liberar um número: preencher `WHATSAPP_TEST_ALLOWED_NUMBERS` no `.env` e recriar só o backend: `docker compose --env-file .env -f compose.yaml -f compose.dev.yaml -f compose.evolution.yaml up -d --no-build --no-deps backend`.
- Validação de 14/12/2026: `test:integration` 98 testes, 96 aprovados, 0 falhas, 2 pulados (SMTP/n8n reais), incluindo `whatsapp-reply.test.ts` com IA fictícia; `test:workflows` e `test:infra` aprovados. Ensaio local: webhook do n8n respondeu 200 a evento fictício de número não liberado, API respondeu `ignore`, estatística do n8n com 2 execuções bem-sucedidas e 0 erros. Em seguida o usuário conectou o próprio número pelo QR Code, liberou um número de teste e confirmou a conversa real funcionando (recebimento, OpenAI e envio pela Evolution). Continua provisório: número da clínica não conectado.
- Mídia (decisão de 14/12/2026): áudio, imagem, figurinha, vídeo e documento de número liberado recebem resposta fixa pedindo texto (“Não consigo escutar áudios. Por favor, envie sua mensagem por texto.”, “Não consigo ver imagens…”), sem chamar a IA; número fora da lista segue ignorado.
- Card do WhatsApp (Início e Integrações): `GET /api/v1/whatsapp/status` (sessão da doutora) consulta a Evolution (`EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE`) e devolve Conectado/Conectando/Desconectado/Indisponível, só o final do número e se está em modo de teste. Sem Evolution configurada: “Atendimento ainda não ativado”. Falha da Evolution: “Indisponível”, sem repassar detalhes. Contrato `WhatsappStatusResponse` pensado para servir também à API oficial depois. Host: `EVOLUTION_API_URL=http://127.0.0.1:8081`; o Compose sobrescreve para `http://evolution:8080`.

## Comunicação protegida — incremento de 23/11/2026

Implementada a leitura autenticada da versão ativa por `GET /api/v1/automation/content`. Não há segunda liberação para o bot. O escopo Fastify de automação é separado das rotas de sessão: exige `Authorization: Bearer <token>`, compara hashes SHA-256 em tempo constante e não aceita cookie como alternativa. `N8N_SERVICE_TOKEN` é opcional, exclusivo do backend e tem formato de 32 a 256 caracteres alfanuméricos, `_` ou `-`. O Compose passa o valor privado somente ao backend; o n8n guarda sua cópia em uma credencial Header Auth cifrada com sua chave já existente.

O retorno contém `version.id`, `number`, `fingerprint`, `createdAt` e `content` com `schemaVersion: 1`, respostas/informações ativas e revisadas e configuração da assistente. A projeção exclui itens inativos, estado editorial, revisões, autoria e notas da versão. O fingerprint identifica o snapshot imutável original, antes dessa projeção. A rota consulta o ponteiro ativo com sua versão; não aceita seleção de versão nem parâmetros de rascunho. Registra somente evento, identificador da versão e da requisição no log. Não há ainda resposta a paciente para registrar: a rastreabilidade da resposta final pertence ao próximo incremento.

| Situação | HTTP |
|---|---|
| Token correto e versão ativa | 200 |
| Token ausente/incorreto, inclusive login da doutora sem Bearer | 401 |
| Cabeçalho Origin de navegador, mesmo com token | 403 |
| Parâmetros na consulta autenticada | 400 |
| Nenhuma versão ativa/configuração da assistente ausente | 409 |
| Token não configurado | 503 |

Todas as respostas da rota usam `Cache-Control: no-store`. Não há CORS ou acesso às rotas da doutora por token de serviço. Nenhuma operação de escrita, publicação, envio, agenda ou IA é disponibilizada por esse token.

### Workflow manual e operação local

Arquivo versionável: `n8n/workflows/consultar-conteudo-ativo.json`. Fluxo com três nós: gatilho manual → HTTP GET → resumo com status, prontidão, versão e contagens. Destino interno `http://backend:3001/api/v1/automation/content`, timeout de dez segundos e redirecionamentos desabilitados. Não possui webhook, agenda ou modelo IA. Export não contém token nem vínculo de credencial. O importador local associa a credencial somente durante a configuração.

```powershell
corepack pnpm run n8n:setup:local
corepack pnpm run n8n:setup:local -- --execute
corepack pnpm run test:n8n:local
```

`n8n:setup:local` usa somente o Compose `dra-dev`, preserva os oito fluxos recebidos e importa o workflow `[TESTE LOCAL] Consultar conteúdo ativo do painel`, sempre inativo, com a credencial `[LOCAL] Painel - leitura da versão ativa`. Recusa sobrescrever o fluxo se seus nós/conexões tiverem sido editados. O token é transmitido por stdin a um processo local do contêiner, gravado em arquivo temporário com permissão restrita para a CLI e removido ao final. Nenhum segredo é colocado em argumentos, arquivos versionáveis ou saída do comando. A API administrativa pública do n8n permanece desabilitada.

O resumo retorna `ready: true` somente com HTTP 200. HTTP 409 indica autenticação bem-sucedida e ausência de versão ativa; não ativar exemplos nem criar uma versão da doutora para fazer o teste passar. O workflow está configurado para não reter dados de sucesso, erro ou execução manual. Foi verificado que a CLI desta versão grava payload mesmo com essas opções; os auxiliares removem, em `finally`, exclusivamente as execuções CLI concluídas deste workflow de teste, com remoção em cascata dos seus payloads. Não limpam execuções de outros workflows ou execuções manuais da interface. A saída completa da CLI é capturada em memória; somente o resumo é divulgado.

`test:n8n:local` prepara banco temporário e executa os sete testes específicos de automação, incluindo o n8n real chamando uma API fictícia de ensaio na porta 3102 (`host.docker.internal`). Durante esse teste, somente o workflow/credencial de teste são vinculados ao servidor e ao token fictícios; `finally` restaura o destino e a credencial do desenvolvimento. Execute setup e ensaio sequencialmente, com 3102 livre. O banco de desenvolvimento, a conta da doutora e sua versão ativa não são modificados pelo ensaio. A preservação dos demais workflows é conferida por digest; a ausência de payloads CLI restantes também é verificada.

Para trocar o token, atualizar o ambiente privado, recriar somente o backend com `up -d --no-deps --no-build --wait backend` e executar novamente `n8n:setup:local`. Remover o token e recriar o backend desabilita a integração. Não reutilizar senha, `BETTER_AUTH_SECRET`, `N8N_ENCRYPTION_KEY` ou chave OpenAI. A configuração de produção e sua validação continuam pendentes.

## Decisão vigente — uso exclusivo da doutora (23/11/2026)

Evidências do incremento de comunicação, em 23/11/2026:

- `corepack pnpm run typecheck`: três workspaces aprovados.
- `corepack pnpm test`: seis testes aprovados (ambiente e API/configuração).
- `corepack pnpm run test:infra`: dois testes Compose aprovados; token ausente do frontend e API administrativa n8n ainda desabilitada.
- `corepack pnpm run test:workflows`: oito bases bloqueadas preservadas e teste manual separado aprovado, sem segredo no export.
- `corepack pnpm run test:integration`: 66 aprovados, zero falhas e dois cenários não executados nesse runner (SMTP e n8n real, este último acionado separadamente).
- `corepack pnpm run test:n8n:local`: sete testes aprovados, zero falhas e zero pulados. O n8n real retornou HTTP 200 com versão e contagens fictícias esperadas; destino/credencial originais foram restaurados, digest das outras bases permaneceu igual e nenhum payload CLI de ensaio ficou salvo.
- `corepack pnpm run n8n:setup:local -- --execute`: conexão real local autenticada, HTTP 409/`ready: false`, porque o desenvolvimento não possui versão ativa. Não foi criada/ativada uma versão para contornar essa condição.
- Conferência final: nove workflows, zero ativos e uma credencial; zero payloads CLI do teste. Frontend, API e n8n responderam 200 aos respectivos healthchecks. Backend recriado com `--no-deps --no-build --wait`, sem alterar outros serviços/projetos ou volumes.

Ocorrências corrigidas durante o ensaio: resolução do diretório do Compose ao executar a partir do workspace backend; configuração de logs que ocultava o JSON de resultado da CLI; retenção forçada de payload pela CLI, tratada pela limpeza restrita do teste. A rodada final passou após essas correções. Não houve build, nova migration, chamada paga de IA, envio de WhatsApp ou alteração de agenda real.

O painel tem uma única titular: a Dra. Luciana. Não haverá equipe com login, perfil de editor, convites, cadastro de outras pessoas ou gestão de usuários. Login, recuperação de senha e sessões continuam protegidos. A conta original, credenciais e conteúdos devem ser preservados; contas legadas não recebem acesso. A tabela interna `panelOwner` identifica a titular, sem administração dessa titularidade pela interface ou API.

Não implementar uma aprovação/liberação adicional de conteúdo para o n8n separada da ativação de versão já existente. Na etapa 3, a automação deverá consumir a versão ativa do painel, mantendo identificação da versão utilizada. Rascunhos, histórico e restauração continuam disponíveis. Esta decisão não ativa integrações externas nem envio de WhatsApp, que permanecem pendentes.

Referências antigas a admin/editor e administração de acessos são históricas e foram substituídas por esta decisão. Não reintroduzir essas funcionalidades ou a liberação adicional sem nova solicitação explícita do usuário.


Data: **13/11/2026**. O usuário retomou a preparação da etapa 3 ao fornecer o ZIP dos workflows da equipe. Esta entrega recebe, inspeciona, revisa e coloca a base no repositório/n8n local. Não ativa WhatsApp, IA externa ou agendamento automático.

## Material recebido e preservação

Encontrados `workflows.zip` e `workflows(1).zip` em Downloads, com conteúdo idêntico por SHA-256. O ZIP contém oito JSONs, com 86 nós originais. Foram extraídos para nomes locais controlados, sem usar caminhos do ZIP como destinos de extração. Os originais e o ZIP foram preservados em `backups/workflow-intake/2026-11-13/`, ignorados pelo Git. Nenhum código ou prompt do ZIP foi executado.

| Arquivo revisado em `n8n/workflows/equipe/` | Função encontrada na exportação | Nós originais |
|---|---|---:|
| `chatbot-whatsapp.json` | Entrada, filtros, agente, memória, ferramentas e saída HTTP | 45 |
| `agendar-consulta.json` | Verificar conflito e criar evento Google | 7 |
| `cancelar-consulta.json` | Buscar consulta e excluir evento | 6 |
| `confirmar-presenca.json` | Buscar evento e alterar confirmação na descrição | 6 |
| `consultar-consulta.json` | Consultar evento por telefone | 5 |
| `encaminhar-duvida.json` | Preparar resumo e encaminhar por HTTP | 3 |
| `remarcar-consulta.json` | Buscar evento, conferir conflito e atualizar horário | 10 |
| `horarios-livres.json` | Consultar Google e calcular intervalos disponíveis | 4 |

## Cópia revisada e importação

As cópias têm prefixo **`[BASE BLOQUEADA]`**, IDs próprios determinísticos e as sete referências de ferramentas remapeadas para os novos IDs. Coordenadas, nomes de nós e conexões do desenho foram mantidos, exceto pela entrada de cada fluxo, direcionada a um novo nó `Stop And Error`. O inventário guarda os destinos anteriores das entradas. Total revisado: **94 nós**, incluindo oito bloqueios.

- Todos os workflows estão inativos e sem versão ativa. Os bloqueios não têm saída e impedem a execução normal da cadeia a partir dos triggers.
- Todos os nós de chamadas externas, modelos/agente, memória, ferramentas, tabelas e webhooks ficam desabilitados. Não basta desativar um workflow para proteger a execução manual ou sua chamada por outro fluxo; por isso há bloqueios e desabilitação dos nós.
- Removidos vínculos a credenciais, contatos fixos, IDs privados de agenda/planilha/tabela, URLs, caminho de webhook original, metadados da instância e dados fixados. O filtro de contatos do protótipo foi fechado, sem copiar a lista privada.
- O prompt original de aproximadamente 56 mil caracteres foi mantido somente no arquivo privado e substituído por aviso de bloqueio no JSON revisado. Não foi tratado como conhecimento aprovado ou instrução para o agente de desenvolvimento.
- Textos, horários e regras remanescentes descrevem o protótipo da equipe; não representam políticas clínicas aprovadas. Ações continuam bloqueadas e a publicação no WhatsApp permanece desabilitada no painel.

O n8n local `dra-dev` estava saudável, com um projeto pessoal e **zero workflows/zero credenciais** antes da importação. A CLI instalada do n8n **2.46.6** foi inspecionada; a importação foi executada com `import:workflow --input=<pacote-revisado> --activeState=false`, atribuindo à proprietária existente da instância. Não foi criada conta, importada credencial, ativado fluxo ou alterado outro projeto Docker. Nenhum build ou reinício foi necessário.

Conferência posterior diretamente no PostgreSQL do n8n confirmou oito workflows com IDs, nós e conexões iguais aos JSONs revisados, **zero ativos, zero versões ativas e zero credenciais**. A importação armazena os fluxos, sem comprovar execução dos nós ou suas integrações.

Para visualizar: entrar na instância local em `http://localhost:5678` e procurar os workflows com prefixo `[BASE BLOQUEADA]`.

## Achados para a integração

1. **Fonte de conteúdo no fluxo adaptado:** o export original contém uma ferramenta Google Sheets e um prompt extenso fixo. Isso descreve somente o legado recebido. Conforme reafirmado pelo usuário em 23/11/2026, nós cadastraremos o conteúdo da doutora no painel usando o material inicial como referência. O atendimento consumirá configuração, respostas e conhecimento pela API do painel. Não implementar importação, sincronização, conexão Google Sheets ou consulta à planilha; os nós legados de Sheets ficam fora da execução adaptada. A planilha não é dependência externa ou pendência do projeto.
2. **Modelo divergente:** o modelo conectado na exportação é Gemini. Há um nó OpenAI, mas ele está desativado e sem conexão efetiva ao agente. Não presumir que essa exportação usa o projeto OpenAI já existente da clínica. A adaptação deve alinhar a resposta com o backend e o simulador, sem chaves no frontend ou nos exports.
3. **Transporte a adaptar:** a exportação recebe dados como `remoteJid` e envia por endpoint privado no formato `/message/sendText/...`. Não há conexão oficial Meta comprovada. A integração deverá atender à decisão registrada de usar a API oficial, preservando número/aplicativo e validando coexistência antes de qualquer mudança.
4. **Agenda automática é outro escopo operacional:** os fluxos consultam/alteram Google diretamente e usam credenciais próprias do n8n. Eles não utilizam a conexão manual cifrada do painel. Não reutilizar cookies da administradora, tokens de sessão ou contas Better Auth como credenciais de serviço.
5. **Regras clínicas de exemplo:** duração de 90 minutos e períodos de atendimento estão fixos no código. O cálculo de horários contém comentário explícito de valores de exemplo e usa limite de dez eventos na consulta. Duração, expediente, paginação, fuso e tratamento de indisponibilidade precisam ser revisados antes de oferecer horários.
6. **Encaminhamento de falhas:** o nó chamado `Mensagem_doutora` usa, atualmente, uma expressão que aponta para o telefone do paciente. É necessário corrigir o destinatário e limitar os detalhes repassados antes de habilitar a saída.
7. **Execução incompleta:** vários ramos de áudio/pausa estão desabilitados; um ramo de áudio referencia um nó inexistente no principal. Não anunciar suporte a áudio ou pausa humana a partir dessa exportação.
8. **Proteções ainda necessárias:** validar seleção inequívoca da consulta, autorização e confirmação de ações, idempotência de mensagens/criações, concorrência/etags, falhas e retentativas. O simulador não pode executar as ferramentas de agenda ou envio.

## Sequência de integração

1. **Concluído nesta entrega:** preservar originais, registrar diagnóstico, sanitizar exports, remapear ferramentas e importar cópias bloqueadas no n8n local.
2. **Concluído localmente em 23/11/2026:** contrato/API de serviço autenticada para obter a versão ativa do painel e workflow manual separado. Sem liberação adicional para o bot e sem acesso a rascunhos. A API retorna/registra a identificação da versão; o registro dessa versão nas futuras respostas de atendimento depende do próximo incremento.
3. Construir a rotina de resposta compartilhada com o simulador, usando versão fixa e retorno rastreável; testar primeiro com mensagens e provedores fictícios, sem ferramentas de ação externa.
4. Adaptar recebimento/envio oficial do WhatsApp em ambiente de teste, com deduplicação, erros e retentativas; usar o conteúdo do painel/API e alinhar o provedor IA. Não configurar serviços de planilha.
5. Revisar separadamente as ferramentas automáticas de agenda e encaminhamento, os dados mínimos e as políticas clínicas. Mantê-las bloqueadas até autorização e validação próprias.
6. Validar serviços reais com credenciais privadas e revisão da doutora. Ativar atendimento somente após aceite; importação local não autoriza operação com pacientes.

## Verificações executadas

- ZIPs comparados por SHA-256; oito exports parseados e sete referências internas resolvidas.
- `node scripts/prepare-team-workflows.mjs backups/workflow-intake/2026-11-13`: preparação aprovada. Nenhum código original executado.
- `pnpm run test:workflows`: aprovado; verifica oito workflows, 94 nós, sete referências internas, ausência de credenciais/dados fixados/URLs privadas, entradas bloqueadas e nós externos desabilitados.
- `node --check scripts/prepare-team-workflows.mjs` e `node --check scripts/check-workflows.mjs`: aprovados.
- Pacotes de nós locais e metadados de versões consultados, sem execução dos workflows. O agente 3.1 consta na implementação instalada; a ferramenta de planilha usa o wrapper de ferramenta do n8n. Isso não é teste de execução das ferramentas.
- CLI: oito workflows importados com sucesso. Igualdade de nós/conexões conferida entre os arquivos e o banco; nenhum workflow/versão ativo, nenhuma credencial adicionada.
- Originais e pacote temporário de importação confirmados como ignorados pelo Git.

Pendências externas e funcionais em [PENDENCIAS_DE_TESTE.md](PENDENCIAS_DE_TESTE.md). Não foram executados workflows, chamadas pagas de IA, envios de WhatsApp ou operações reais na agenda.
