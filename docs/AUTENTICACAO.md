# Autenticação e administração de acessos

Localização atual das credenciais locais em 03/12/2026: `backups/local/CREDENCIAIS.txt`, ignorado pelo Git. O nome `ACESSO_LOCAL.txt` nos registros de 01/12 é histórico. Não copiar os valores para este documento.

## Recuperação local realizada — 01/12/2026

A pedido do usuário, a senha da titular existente foi redefinida no desenvolvimento `dra_app`, com hash do Better Auth e revogação das sessões anteriores. Não foi criada outra conta. E-mail e nova senha foram guardados exclusivamente em `backups/local/ACESSO_LOCAL.txt`, ignorado pelo Git, com acesso ao arquivo restrito ao usuário Windows responsável. Não copiar as credenciais para documentação versionada. O registro deve ser atualizado caso a senha seja alterada novamente.

Validação executada: login, consulta autenticada de `/api/v1/me` e logout pelo painel em `http://localhost:8090` retornaram HTTP 200. Comparação SHA-256 antes/depois confirmou preservação da conta, titularidade, conteúdo, versões, simulações e conexões de agenda; somente a credencial e as sessões foram alteradas. Nenhum build, nova conta ou integração externa. Recuperação por SMTP continua pendente de configuração. Uma primeira conferência usou ordenação incompatível com a chave de `CalendarOAuthState`; foi corrigida antes da redefinição, sem alteração de dados nessa tentativa.

## Decisão vigente — uso exclusivo da doutora (23/11/2026)

O painel tem uma única titular: a Dra. Luciana. Não haverá equipe com login, perfil de editor, convites, cadastro de outras pessoas ou gestão de usuários. Login, recuperação de senha e sessões continuam protegidos. A conta original, credenciais e conteúdos devem ser preservados; contas legadas não recebem acesso. A tabela interna `panelOwner` identifica a titular, sem administração dessa titularidade pela interface ou API.

Não implementar uma aprovação/liberação adicional de conteúdo para o n8n separada da ativação de versão já existente. Na etapa 3, a automação deverá consumir a versão ativa do painel, mantendo identificação da versão utilizada. Rascunhos, histórico e restauração continuam disponíveis. Esta decisão não ativa integrações externas nem envio de WhatsApp, que permanecem pendentes.

Referências antigas a admin/editor e administração de acessos são históricas e foram substituídas por esta decisão. Não reintroduzir essas funcionalidades ou a liberação adicional sem nova solicitação explícita do usuário.


Etapa 2 — 11/11/2026: versões, simulador, sugestões de variações, estado de integração e OpenAPI herdam sessão, usuário ativo, origem exata e JSON. Todas as operações exigem a sessão da titular. As conversas são privadas. Não há publicação para WhatsApp nem acesso de serviço n8n neste incremento. Rotas, limites e evidências em [VERSOES_SIMULADOR_IA.md](VERSOES_SIMULADOR_IA.md).

## Implementação

Google Agenda antecipado em 11/11/2026: página `/agenda` e rotas `/api/v1/calendar/*` exigem administradora ativa. Acesso exclusivo à titular do painel. OAuth usa sessão existente, state vinculado à administradora, uso único/expiração e PKCE; refresh token e verificador cifrados com chave exclusiva. Detalhes em [AGENDA_GOOGLE.md](AGENDA_GOOGLE.md). O callback GET não altera as regras de origem/JSON das demais mutações.

Better Auth 1.7.18 processa login, logout, senhas e sessões na API Fastify, usando o adaptador Prisma e o PostgreSQL. O painel é exclusivo da doutora. Toda rota protegida verifica a sessão e a titularidade em `panelOwner`. A criação de contas é permitida somente pelo bootstrap interativo em banco vazio. A doutora gerencia seus rascunhos e versões. Ativação e restauração internas existem; publicação para WhatsApp continua indisponível.

O cadastro público está desabilitado e somente as rotas de autenticação utilizadas pelo painel são expostas. As senhas usam a função de hash do Better Auth, também usada na criação administrativa. Nunca armazenar ou registrar senhas em texto puro.

A doutora também gerencia informações de conhecimento e a configuração única da assistente, sempre em rascunho. Os dois módulos reutilizam a verificação de sessão e bloqueio do mesmo escopo protegido; consultar uma configuração ainda vazia não cria registros. Detalhes em [CONHECIMENTO_ASSISTENTE.md](CONHECIMENTO_ASSISTENTE.md).

Sessões duram até oito horas, com renovação por atividade. O navegador recebe cookies HTTP-only e SameSite=Lax; em produção, os cookies também são Secure. A API consulta o usuário atual no banco para validar a titularidade e o bloqueio, sem cache de autorização no cookie. Revogar sessões encerra os acessos anteriores. Contas legadas não conseguem iniciar sessões nem acessar as rotas protegidas. Não há endpoints de gestão de pessoas ou mudança de titularidade.

Todas as operações HTTP que alteram estado exigem JSON e a origem exata configurada em `APP_ORIGIN`. A URL do Better Auth é canônica; não é construída com o header Host recebido. O Caddy sobrescreve o header do IP do cliente. A API só o utiliza quando `AUTH_TRUST_PROXY=true`; fora do Compose utiliza o endereço da conexão, ignorando headers de IP fornecidos pelo cliente.

O limite de autenticação persiste na tabela `rateLimit`: até cinco tentativas de login por minuto por IP; até três solicitações de recuperação por minuto por IP. Outros endpoints do Better Auth têm limite geral de 60 por minuto. Esses limites não substituem o monitoramento e a manutenção das versões.

## Ambiente local e primeira administradora

1. Executar `pnpm install --frozen-lockfile` e `pnpm run db:generate`.
2. Se ainda não existir `.env`, executar `node scripts/setup-env.mjs`. Na migração de uma instalação existente, acrescentar `BETTER_AUTH_SECRET` com um segredo aleatório exclusivo de 32 bytes, sem substituir as senhas ou a chave do n8n. O utilitário não sobrescreve arquivos existentes.
3. Iniciar PostgreSQL: `docker compose --env-file .env -f compose.yaml -f compose.dev.yaml up -d --no-build --wait postgres`.
4. Aplicar migrations: `pnpm run db:migrate`.
5. Executar `pnpm run admin:create` em um terminal interativo. Informar nome, e-mail e senha de 12 a 128 caracteres. Não há senha padrão, senha em argumentos da linha de comando ou cadastro automático da doutora. O comando recusa a operação caso já existam usuários.
6. Iniciar API com `pnpm run dev:backend` e frontend com `pnpm run dev:frontend`. Abrir **http://localhost:3000/login**, usando `APP_ORIGIN=http://localhost:3000`. O Next.js encaminha `/api` para a API local. Usar exatamente esse endereço, pois a origem `http://127.0.0.1:3000` é diferente.
7. A conta criada é a única titular do painel. Não há tela de usuários, convites ou cadastro de outras pessoas.

No modo completo com Compose, o endereço é **http://localhost:8080** e a origem da API é ajustada pelo override de desenvolvimento. Criar as imagens somente quando um build for expressamente solicitado. A configuração de produção usa `https://PANEL_DOMAIN`, com acesso externo à API somente pelo Caddy.

Na primeira implantação em Docker, a criação inicial pode ser executada com:

```bash
docker compose --env-file .env.production -f compose.yaml -f compose.prod.yaml run --rm --no-deps migrate pnpm run admin:create
```

Executar depois das migrations, em terminal interativo, com a imagem de migrations já disponível. O comando utiliza o banco e não precisa abrir uma rota de cadastro na internet.

## SMTP e recuperação de senha

Preencher as variáveis no `.env` local ou `.env.production` da VPS:

| Variável | Uso |
|---|---|
| `BETTER_AUTH_SECRET` | Segredo exclusivo da autenticação, com pelo menos 32 caracteres |
| `APP_ORIGIN` | Origem exata do painel; HTTPS em produção |
| `SMTP_HOST` | Servidor do provedor de e-mail |
| `SMTP_PORT` | Geralmente 587 com STARTTLS ou 465 com TLS direto |
| `SMTP_SECURE` | `false` para STARTTLS; `true` para TLS direto |
| `SMTP_USER` e `SMTP_PASSWORD` | Credenciais do provedor, quando exigidas |
| `SMTP_FROM` | Remetente autorizado pelo provedor |

O transporte exige TLS, valida certificados e não registra conteúdo dos e-mails. O formulário apresenta a mesma confirmação para endereços cadastrados e inexistentes. O link expira em 30 minutos, só pode ser utilizado uma vez e a redefinição revoga as sessões anteriores. Os tokens não são exibidos em logs nem em uma tela de desenvolvimento.

Sem servidor e remetente configurados, a recuperação retorna indisponibilidade para qualquer e-mail. Não existe envio simulado apresentado como envio real. O envio e a entrega com o provedor ainda precisam ser validados quando as credenciais estiverem disponíveis. A suíte de autenticação usa transporte em memória; a suíte `test:smtp` valida adicionalmente a transmissão real por STARTTLS ao capturador local, sem mensagens externas.

Desde 23/11/2026, `N8N_SERVICE_TOKEN` autentica exclusivamente `GET /api/v1/automation/content`, em escopo separado da sessão. Retorna somente a projeção dos itens ativos/revisados da versão ativa, com metadados da versão e sem acesso a rascunhos ou operações do painel. Sem token configurado, 503; ausente/incorreto, 401; sem versão ativa, 409; Origin de navegador, 403. A configuração privada é passada apenas ao backend e ao armazenamento cifrado de credenciais do n8n. Operação e rotação em [INTEGRACAO_N8N.md](INTEGRACAO_N8N.md). Não reutilizar senha de usuário, `BETTER_AUTH_SECRET` ou a chave de criptografia do n8n como credencial de serviço.

## Rotas

| Rota | Acesso |
|---|---|
| `/api/v1/auth/sign-in/email` e `/sign-out` | Login e logout via Better Auth |
| `/api/v1/auth/request-password-reset` e `/reset-password` | Recuperação e redefinição |
| `/api/v1/auth/get-session` e `/change-password` | Sessão e alteração autenticada de senha |
| `GET /api/v1/me` | Qualquer pessoa com sessão ativa |
| `/api/v1/responses` e `/api/v1/responses/:id` | Doutora autenticada; listagem, detalhe, criação e edição dos rascunhos |
| `POST /api/v1/responses/:id/duplicate` | Doutora autenticada; duplica como rascunho independente |
| `/api/v1/knowledge` e `/api/v1/knowledge/:id` | Doutora autenticada; consulta, cadastro, revisão e alteração de conhecimento |
| `GET /api/v1/assistant-settings` | Doutora autenticada; configuração da assistente ou valor nulo se ainda não cadastrada |
| `PUT /api/v1/assistant-settings` | Doutora autenticada; cria/altera configuração com controle de revisão |

O link de recuperação também usa `GET /api/v1/auth/reset-password/:token` para redirecionar à página de nova senha. As páginas protegidas verificam a sessão no servidor; a API faz sua própria verificação em todas as operações.

## Verificação

```bash
pnpm run typecheck
pnpm test
pnpm run test:infra
pnpm run test:integration
pnpm run test:smtp
```

A integração cria um banco PostgreSQL temporário e verifica cadastro público bloqueado, hash de senha, login inválido, cookies, sessão persistida, controle de perfil, proteção de origem, revogação, bloqueio de contas, recuperação, token expirado/reutilizado e limite por IP mesmo com headers falsificados. Nenhum usuário de produção é criado pelos testes.

`pnpm run test:smtp` acrescenta um teste com transmissão SMTP real para um capturador Mailpit local, em projeto Docker separado. Requer OpenSSL (o script também encontra a instalação padrão do Git no Windows). O teste gera um certificado local em `backups/validation/smtp-certs`, confia nele somente para os processos de teste e exige STARTTLS. A conexão sem essa confiança deve falhar. A mensagem usa destinatário fictício, e seu link é usado para redefinir a senha e verificar o login. O capturador e o banco temporário são removidos ao final; nenhum e-mail é encaminhado para a internet e nenhuma autoridade certificadora é instalada no sistema operacional.

Builds, entrega real de e-mail, HTTPS com domínio contratado e recuperação completa da VPS continuam sujeitos às validações de implantação descritas em [INFRAESTRUTURA.md](INFRAESTRUTURA.md).

Referências: [integração Fastify](https://better-auth.com/docs/integrations/fastify), [adaptador Prisma](https://better-auth.com/docs/adapters/prisma), [senhas](https://better-auth.com/docs/authentication/email-password) e [limitação de tentativas](https://better-auth.com/docs/concepts/rate-limit).
