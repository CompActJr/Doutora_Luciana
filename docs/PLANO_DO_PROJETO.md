# Dashboard da Dra. Luciana — arquitetura e primeira versão

Atualização de 01/12/2026: dashboard passa a ser a entrada após login, reunindo conexões, calendário/compromissos e simulador. Ajustes por mensagem geram propostas OpenAI, revisadas antes de salvar nos rascunhos com histórico e controle de revisão; não há nova liberação para o n8n. A medição financeira real e o subworkflow de atendimento compartilhado continuam pendentes. A decisão visual vigente é marinho/dourado com lateral encostada e recolhível; referências claras e gestão de usuários abaixo são históricas. Ver [DASHBOARD.md](DASHBOARD.md).

## Decisão vigente — uso exclusivo da doutora (23/11/2026)

O painel tem uma única titular: a Dra. Luciana. Não haverá equipe com login, perfil de editor, convites, cadastro de outras pessoas ou gestão de usuários. Login, recuperação de senha e sessões continuam protegidos. A conta original, credenciais e conteúdos devem ser preservados; contas legadas não recebem acesso. A tabela interna `panelOwner` identifica a titular, sem administração dessa titularidade pela interface ou API.

Não implementar uma aprovação/liberação adicional de conteúdo para o n8n separada da ativação de versão já existente. Na etapa 3, a automação deverá consumir a versão ativa do painel, mantendo identificação da versão utilizada. Rascunhos, histórico e restauração continuam disponíveis. Esta decisão não ativa integrações externas nem envio de WhatsApp, que permanecem pendentes.

Referências antigas a admin/editor e administração de acessos são históricas e foram substituídas por esta decisão. Não reintroduzir essas funcionalidades ou a liberação adicional sem nova solicitação explícita do usuário.


Data do planejamento: 07/11/2026.

Status: infraestrutura e autenticação implementadas e etapa 1 validada localmente, incluindo conjunto Docker, SMTP com capturador de teste, persistência e restauração completa em ambiente separado. VPS, DNS/HTTPS público, SMTP externo e backup fora da máquina continuam pendentes. Evidências em [RESULTADOS_VALIDACAO_ETAPA_1.md](RESULTADOS_VALIDACAO_ETAPA_1.md), operação em [INFRAESTRUTURA.md](INFRAESTRUTURA.md) e autenticação em [AUTENTICACAO.md](AUTENTICACAO.md).

Pendências de teste organizadas por etapa: [PENDENCIAS_DE_TESTE.md](PENDENCIAS_DE_TESTE.md).

Atualização de 11/11/2026: etapa 2 iniciada pelo incremento de Respostas persistidas, com revisão editorial, prévia estática e publicação para WhatsApp desabilitada. Sequência de implementação e evidências específicas em [ETAPA_2_CONTEUDO.md](ETAPA_2_CONTEUDO.md). O aceite completo da etapa 2 e as pendências operacionais da etapa 1 continuam em aberto.

Segundo incremento, no mesmo dia: Base de conhecimento e Configurações da assistente implementadas como rascunhos persistidos. Evidências em [CONHECIMENTO_ASSISTENTE.md](CONHECIMENTO_ASSISTENTE.md). Importação, versões/publicação, simulador e variações por IA continuam como próximos incrementos.

Atualização posterior de escopo e implementação no mesmo dia: o usuário esclareceu que a planilha servia como exemplo inicial do atendimento, sem requisito de importador no painel. Versões completas, ativação/restauração interna, simulador, sugestões editáveis por OpenAI e documentação OpenAPI foram implementados. Evidências e dependências em [VERSOES_SIMULADOR_IA.md](VERSOES_SIMULADOR_IA.md). A integração externa da IA e a revisão clínica continuam pendentes; WhatsApp permanece na etapa 3.

## 1. Objetivo e decisões definidas

Prioridade atual, definida pelo usuário em 11/11/2026: **adiar a implementação da etapa 3 e antecipar Google Agenda no próprio painel**, para a doutora visualizar e gerenciar consultas. A integração é direta painel/API/Google, sem depender de WhatsApp, n8n ou IA. Implementação, limites, autorização e evidências em [AGENDA_GOOGLE.md](AGENDA_GOOGLE.md). As etapas anteriores e suas pendências continuam registradas; a mudança não significa integração WhatsApp concluída.

Construir um painel em que a clínica possa **editar respostas, ajustar o comportamento da assistente, simular conversas e publicar alterações para o bot**, sem precisar reprogramar o workflow.

O projeto atenderá exclusivamente à Dra. Luciana. A doutora será a única usuária, com acesso à edição, simulação e histórico de versões. O login será por e-mail e senha.

A primeira entrega concentra-se nas respostas. A gestão do Google Agenda fica para uma etapa posterior. O contrato fundamenta essa prioridade ao prever atualização de mensagens e autonomia para alterar o comportamento da IA.

## 2. Arquitetura

| Camada | Escolha |
|---|---|
| Frontend | Next.js com App Router e TypeScript |
| Estilos | Tailwind, CSS global para tokens visuais e shadcn/ui |
| API | Node.js LTS, Fastify e TypeScript |
| Banco | PostgreSQL com Prisma |
| Autenticação | Better Auth, com sessões persistidas no banco |
| Automação | n8n hospedado na VPS |
| Infraestrutura | Docker Compose e Caddy para proxy e HTTPS |

Fastify será escolhido pela organização e validação das APIs. A integração com outros serviços funciona tanto nele quanto em Express. Better Auth possui [integração documentada com Fastify](https://better-auth.com/docs/integrations/fastify); usaremos Prisma 7, atualmente compatível com seu [adaptador oficial](https://better-auth.com/docs/adapters/prisma).

Começaremos com PostgreSQL direto. O Supabase completo acrescentaria serviços e manutenção que não são necessários para esta primeira versão.

**Organização do código:** um repositório com frontend em `frontend/`, backend em `backend/` e contratos compartilhados em `packages/contracts/`, conforme alinhado após a revisão do planejamento. O gerenciamento de dependências será feito com pnpm, workspaces e um único `pnpm-lock.yaml`. O Next.js usará `frontend/src/app/` para o App Router. As regras de negócio ficarão na API; o n8n coordenará a automação.

**Hospedagem inicial:** VPS Linux com 4 vCPU, 8 GB de RAM e SSD de pelo menos 80 GB, como referência inicial sujeita à medição de consumo. Next.js, API, PostgreSQL, n8n e proxy terão contêineres separados. O n8n suporta oficialmente [instalação com Docker Compose](https://docs.n8n.io/deploy/host-n8n/install-options/install-using-docker-compose.md).

Frontend e API usarão o mesmo domínio, com a API sob `/api`. O PostgreSQL ficará acessível apenas pela rede interna. Aplicação e n8n terão bancos e usuários separados, mesmo compartilhando a instância PostgreSQL.

O n8n será hospedado na VPS, sem uso do n8n Cloud. A API oficial do WhatsApp e o serviço de IA continuarão sendo serviços externos.

## 3. Desenvolvimento por etapas

### Etapa 1 — Infraestrutura, banco e autenticação

- Preparar Docker Compose para desenvolvimento e produção, configurações por ambiente, versões fixadas e volumes persistentes.
- Implementar migrations, verificações de saúde, reinício dos serviços e logs sem credenciais ou conteúdo clínico desnecessário.
- Criar login, logout, recuperação de senha por SMTP para a conta única da doutora, sem cadastro público ou gestão de outras pessoas.
- Restringir todo o painel à conta única da doutora; sem gestão de pessoas ou perfis.
- Usar cookies seguros, proteção das operações autenticadas e limitação de tentativas de login.
- Separar credenciais de usuários das credenciais de comunicação entre API e n8n.
- Configurar backups diários criptografados fora da VPS, incluindo banco, dados persistentes e a chave de criptografia do n8n.
- Documentar implantação, atualização e restauração em outra VPS.

**Aceite:** login e permissões funcionando; reiniciar os contêineres preserva os dados; um backup pode ser restaurado em ambiente separado.

Uma VPS única simplifica a operação, mas concentra a indisponibilidade. Docker facilita a portabilidade; backups e restauração testada completam essa estratégia.

### Etapa 2 — Protótipo e painel de conteúdo

A direção visual será clara e discreta, inspirada na simplicidade das interfaces Apple: fundo cinza muito claro, superfícies brancas, tipografia limpa, bordas suaves e espaçamento generoso. Azul escuro da marca nas ações principais e dourado em detalhes pontuais.

| Área | Função |
|---|---|
| Respostas | Buscar, categorizar, criar, editar, duplicar e desativar modelos |
| Simulador | Testar conversas com a versão publicada ou com um rascunho |
| Base de conhecimento | Manter informações da clínica e conteúdos aprovados |
| Assistente | Configurar apresentação, tom, limites e encaminhamento humano |
| Configurações | Usuários, integrações e histórico de publicações |

A página inicial será **Respostas**, dando acesso direto à tarefa principal.

No desktop, o editor terá lista de modelos, formulário e prévia da conversa. No celular, essas áreas serão divididas em abas. Cada modelo terá título, categoria, exemplos de perguntas, resposta-base, variações e estado de revisão.

As ações principais serão **Salvar rascunho**, **Simular** e **Publicar**. Variações geradas pela IA serão sugestões editáveis, sempre salvas como rascunho.

A planilha é somente material inicial de referência, conforme esclarecimento de 11/11/2026 e reafirmação de 23/11/2026. Nós, responsáveis pela implantação, cadastraremos o conteúdo da doutora nos editores de Respostas, Base de conhecimento e Assistente com base nesse material. Não há requisito de importação, sincronização, conexão Google Sheets ou leitura da planilha pelo sistema/n8n. O painel/API será a fonte do conteúdo do atendimento. A planilha não é dependência externa nem pendência de integração. Duração de consulta, cancelamento e informações conflitantes continuam dependentes de validação da doutora.

**Aceite:** navegação responsiva, formulários acessíveis, conteúdo persistido e estados claros de carregamento, erro e alterações não salvas. Antes da integração real, qualquer simulação demonstrativa será identificada, e a publicação para o WhatsApp ficará desabilitada.

### Etapa 3 — Integração real com n8n e WhatsApp

Incremento de 23/11/2026: implementados autenticação exclusiva de serviço e `GET /api/v1/automation/content` para a versão ativa já existente. Workflow manual de teste separado dos oito recebidos, com credencial privada no n8n. A resposta compartilhada com o simulador, adaptação do atendimento e homologação externa continuam pendentes. Evidências e operação em [INTEGRACAO_N8N.md](INTEGRACAO_N8N.md).

Preparação retomada por solicitação do usuário em **13/11/2026**: exportação da equipe recebida e analisada; oito cópias revisadas, inativas e bloqueadas, acrescentadas ao repositório e ao n8n local. Não há integração funcional com o painel ou atendimento ativado. Diagnóstico e sequência em [INTEGRACAO_N8N.md](INTEGRACAO_N8N.md). A agenda manual continua independente; as ferramentas automáticas recebidas exigem revisão e validação próprias.

Primeiro, inspecionar e exportar o workflow atual, que ainda está em testes. Depois, substituir o conteúdo fixo do prompt pela consulta à API do painel.

O funcionamento será:

1. O WhatsApp entrega uma mensagem ao fluxo.
2. O n8n consulta a API para obter a versão publicada, o contexto da conversa e os conteúdos relevantes.
3. A IA produz a resposta com essas informações.
4. O fluxo envia a resposta e registra a versão utilizada.

O painel não precisará reconfigurar o workflow a cada edição: **o conteúdo muda no banco, e o bot consulta a versão publicada**.

Simulador e WhatsApp reutilizarão o mesmo subworkflow de resposta. No simulador, envio de mensagens e ações externas serão bloqueados pela implementação. As conversas de teste ficarão separadas das conversas reais.

A conexão oficial será validada primeiro com recursos de teste da Meta. Preservar o número e o aplicativo atuais será uma condição para ativação; confirmaremos o processo de coexistência antes de qualquer mudança na conta.

**Aceite:** uma alteração publicada passa a orientar as próximas respostas; rascunhos permanecem isolados; a simulação permite conferir o comportamento e os conteúdos utilizados.

### Etapa posterior — Google Agenda

**Entrega antecipada por solicitação do usuário:** conexão OAuth, seleção de agenda, visualização por dia/semana/mês, criação, reagendamento e cancelamento manual no painel. Acesso inicial exclusivo da administradora. Integração externa e aceite com a conta real ainda precisam ser validados; detalhes em [AGENDA_GOOGLE.md](AGENDA_GOOGLE.md). Lembretes e agendamento automático por IA permanecem para outra entrega.

Desenvolver em uma entrega própria: conexão OAuth, seleção da agenda, disponibilidade, criação, reagendamento e cancelamento. O Google Calendar será a referência dos compromissos.

Até essa entrega, o bot usará o link de agendamento aprovado ou encaminhará o atendimento, sem prometer horários que não consultou.

## 4. Dados e interfaces entre os sistemas

A API terá rotas versionadas em `/api/v1`, contratos TypeScript compartilhados e documentação OpenAPI para:

- Modelos de resposta, conhecimento e configurações da assistente.
- Simulações e sugestões de variações.
- Publicação, histórico e restauração.
- Consulta dos conteúdos pelo n8n, com autenticação de serviço.

O banco guardará usuários e sessões, rascunhos, versões publicadas, histórico de alterações e contexto mínimo das conversas.

Cada publicação criará uma **versão imutável da configuração completa**, ativada em uma transação. Restaurar uma versão criará uma nova publicação baseada nela. A equipe poderá continuar editando sem modificar o conteúdo em uso.

Para reduzir contexto enviado à IA, começaremos com busca textual e exemplos de perguntas cadastrados, combinados com o estado da conversa. Respostas como “Sim” serão interpretadas considerando a pergunta anterior. Não será necessário adicionar banco vetorial na primeira versão.

Guardar conteúdo no PostgreSQL não elimina tokens automaticamente: a economia virá de enviar apenas regras, conteúdos e histórico necessários para cada resposta.

## 5. Validação e limites da primeira entrega

Os testes principais verificarão:

- Login, recuperação de senha, revogação de acesso e permissões.
- Edição sem alteração da versão publicada, publicação e restauração.
- Revisão clínica das informações iniciais e resolução dos conteúdos incompletos/conflitantes; importação de planilha retirada do escopo.
- Perguntas equivalentes, respostas curtas dependentes de contexto e encaminhamento humano.
- Uso da mesma versão e lógica no simulador e no WhatsApp, sem exigir respostas literalmente idênticas da IA.
- Falhas de API/IA, mensagens repetidas e retentativas sem envio duplicado.
- Persistência após reinício e restauração em outra instalação.

O bot iniciará com respostas a mensagens recebidas. Lembretes automáticos ficarão para a etapa de agenda, distinguindo modelos internos da IA dos templates aprovados pela Meta, exigidos fora da janela de atendimento de 24 horas. [Política oficial do WhatsApp](https://whatsappbusiness.com/policy/?iframe=yes).

Domínio, provedor da VPS, SMTP e credenciais serão configurados antes da implantação. A ativação dependerá da revisão dos conteúdos pela doutora e da validação da conexão oficial.

Não haverá builds automáticos. Builds serão executados somente mediante pedido explícito.

## 6. Materiais de referência

- [Contrato Dra. Luciana](materials/contrato_dra_luciana.pdf): escopo contratado e entregas previstas.
- [Template de Mensagens](materials/template_de_mensagens.xlsx): exemplos iniciais do atendimento desejado, sujeitos à revisão clínica; sem requisito de importador.
- Logos da Dra. Luciana disponíveis em `frontend/public/images/logos/`, com nomes em `snake_case`: identidade visual do painel.

O contrato é referência de escopo e não será importado como conhecimento para as respostas do bot.
