# Dashboard e ajustes pelo simulador

## Recorrência e alteração do desenvolvimento Docker — 03/12/2026

O problema de HMR retornou após a renovação de cache registrada em 01/12. Reproduzido sem login: 33 carregamentos de `/login` em aproximadamente oito segundos e mensagens WebSocket `reloadPage` com `HMR hash mismatch`. Saúde de frontend/API retornava 200 apesar do loop; esses endpoints isolados não comprovam estabilidade da interface.

O serviço frontend em `compose.dev.yaml` agora tem comando explícito `pnpm --filter @dra/frontend exec next dev --hostname 0.0.0.0 --webpack`. O parâmetro foi confirmado na documentação e CLI da versão Next instalada. A mudança usa a imagem de desenvolvimento já existente e evita o caminho Turbopack que apresentou a recorrência. Não foram alterados código de autenticação, credenciais, configuração OpenAI, backend, banco ou outros projetos Docker. Nenhum volume foi removido nem cache apagado nesta rodada.

Executados: validação Compose sem imprimir configuração privada; dois testes de infraestrutura aprovados; recriação somente do frontend com `--no-deps --no-build --wait`. Navegador Chromium sem extensões: login HTTP 200, uma carga, nenhum erro de página e texto fictício digitado mantido após 15 segundos. O ensaio não enviou o formulário nem chamou IA. Esta alteração vale para o Docker de desenvolvimento; servidores opcionais do host nas portas 3000/3001 são independentes. Usar `http://localhost:8090/login` para o ambiente Docker.

Conferência adicional após reiniciar novamente o frontend: autenticação usando exclusivamente o arquivo privado atual `backups/local/CREDENCIAIS.txt`, dashboard aberto com uma única navegação/carga, zero erros de página, zero recargas HMR e zero POSTs de IA em 15 segundos. Sessão de diagnóstico encerrada ao final. `/login`, `/health` e `/api/v1/ready` retornaram 200. O auxiliar antigo apontava para `ACESSO_LOCAL.txt`, que já não existe; foi ajustado para o nome atual sem alterar e-mail ou senha.

## Correção local de recarregamento — 01/12/2026

Reproduzido no Docker (`localhost:8090`): 26 carregamentos em aproximadamente 20 segundos, sem operações de geração. Captura do WebSocket de desenvolvimento confirmou mensagens `reloadPage` com `HMR hash mismatch` e reinício de um chunk Turbopack. Reiniciar apenas o frontend não resolveu. A emissão vinha do HMR do Next.js, sem evidência de relação com a chamada OpenAI.

Correção operacional: parar somente o frontend `dra-dev`, preservar/renomear sua pasta gerada `.next/dev` dentro do volume `dra-dev_frontend_next` e iniciar novamente com `--no-build`. O cache anterior permanece nesse mesmo volume com prefixo `dev-hmr-preserved-`; nenhum volume foi apagado. A pasta `dev` foi regenerada pelo servidor de desenvolvimento. Não foi necessário alterar autenticação ou código de IA. Contêiner auxiliar usou a imagem já existente e rede desabilitada para renomear somente esse cache.

Validação autenticada após correção: uma navegação/carregamento, zero mensagens HMR de recarga, zero erros de página e zero POSTs de IA durante observação de 15 segundos em `localhost:8090`. Frontend/backend também estavam rodando no host; a coexistência foi observada, mas não ficou comprovada como causa do loop. Em `localhost:3000` houve um erro transitório `fetch failed` no acesso à API; na revalidação, uma navegação, nenhum erro e nenhuma recarga automática. As sessões criadas pelas conferências foram encerradas ao final. Nenhuma chamada OpenAI, envio WhatsApp ou operação Google foi executada; contas, senhas, chave privada e dados não foram alterados.

Implementação de 01/12/2026, solicitada pelo usuário a partir de uma imagem de referência. Foram aproveitadas somente funcionalidades do projeto; identidade marinho/dourado e navegação lateral recolhível preservadas. Não foram criados cadastros de pacientes, faturamento ou indicadores clínicos fictícios.

## Tela inicial

`/dashboard` é a nova entrada após login e o destino de `/`. `/respostas` e as demais áreas continuam acessíveis. A navegação inclui Início também no celular.

- Saudação: “Olá, Dra. Luciana Conceição”.
- Esquerda: cards WhatsApp, Google Agenda e ChatGPT/OpenAI; simulador logo abaixo.
- Direita: calendário mensal para selecionar datas; compromissos em dia, semana ou mês. Dia/semana alternam lista e grade de horários com rolagem própria; mês usa calendário. O detalhe abre no dashboard; criação, edição e cancelamento continuam na agenda completa, pelo atalho Gerenciar.
- Calendário e cards usam estados reais da aplicação. Google não conectado ou indisponível não mostra consultas de demonstração. WhatsApp continua desconectado porque não há transporte real ativado. Configuração OpenAI não comprova conexão externa ou saldo.
- Estados consultados ao abrir e por ações explícitas, sem polling. Calendário recarrega também ao trocar período. Requisições de eventos são canceladas ao mudar período; consulta conjunta do mês/semana fica dentro do limite de 42 dias da API. Horários respeitam o fuso da agenda selecionada.

## Simulador e ajustes

Reutiliza as conversas existentes, com modos demonstrativo e OpenAI identificados. O provedor real requer chave/modelo privados. O dashboard ainda não torna o simulador equivalente ao workflow n8n: a rotina compartilhada da etapa 3 permanece pendente. Nenhum envio WhatsApp ou operação automática de agenda foi habilitado.

1. Iniciar conversa com rascunhos ou versão salva; escrever como um paciente fictício.
2. Na mensagem da assistente, escolher Ajustar resposta.
3. Escolher uma resposta-base fornecida como contexto ou o comportamento da assistente (campo de limites/orientações).
4. Escrever o pedido e gerar proposta com IA. Essa operação consome a API; não altera rascunhos automaticamente.
5. Revisar e editar o texto proposto; salvar explicitamente no rascunho.
6. Iniciar outra conversa com rascunhos atuais para testar o resultado. A conversa anterior preserva sua cópia fixa.

Não é fine-tuning do modelo. O pedido, a mensagem selecionada, a pergunta anterior, o fingerprint/versão de origem, o texto anterior e a proposta ficam no banco para rastreabilidade privada. Salvar uma resposta-base remove variações antigas para evitar textos contraditórios, volta o item a rascunho e incrementa revisão. Comportamento atualiza `AssistantSettings.boundaries` e sua revisão. Não cria outra etapa de aprovação/liberação: a mudança da versão ativa continua pela ativação existente.

## API, persistência e proteção

Migration aditiva `20261201000100_dashboard_adjustments` cria `simulation_adjustment`, sem alterar registros anteriores. Relações com titular e conversa; exclusão de conversa remove o vínculo, preservando o registro do ajuste. Não há endpoint público de leitura de contexto ou instruções.

| Rota | Operação |
|---|---|
| `GET /api/v1/simulations/:id/adjustments` | Últimos 50 ajustes da conversa própria, sem contexto interno, userId ou requestId |
| `POST /api/v1/simulations/:id/adjustments` | Geração com `requestId`, `messageIndex`, `instruction`, `target` e `responseId` nulo para comportamento |
| `POST /api/v1/simulation-adjustments/:id/apply` | Aplicação transacional de texto revisado, com `confirmDraft: true` |

Sessão/titularidade obrigatórias, origem exata e JSON nas mutações. Token n8n não autoriza esses endpoints. Mensagem precisa pertencer à conversa e ser da assistente; resposta-base deve constar nas fontes dessa mensagem. Todos os alvos são rascunhos atuais, mesmo quando a conversa usa uma versão antiga.

Geração usa o adaptador Responses existente, sem ferramentas ou armazenamento remoto solicitado, com saída estruturada e validação de limites. A quota persistida de dez solicitações IA por minuto inclui ajustes. Pedido é registrado antes de chamar o provedor: repetição do mesmo identificador não duplica geração; pedidos em andamento retornam 409. Falha fica registrada e não altera conteúdo. Uma interrupção do processo pode deixar um pedido em `generating`; não é reaproveitado para iniciar outra geração, e um novo pedido pode ser criado.

Aplicação usa transação e trava da proposta, conferindo a revisão atual do rascunho. Conflito retorna 409 e preserva a edição mais recente. Repetir aplicação com mesmo texto é idempotente; outro texto após aplicação é recusado. Propostas podem ser reabertas pelo histórico da mensagem. Versões ativas e snapshots de simulações permanecem intactos.

## Consumo e saldo em reais — pendente

O card foi criado, mas mostra indisponibilidade: não há medição financeira ou saldo integrado. Não exibir R$ 0, saldo estimado, assinatura ChatGPT ou limite de tokens como crédito disponível.

A [referência oficial OpenAI de Costs](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs) documenta custos por organização/projeto com chave administrativa e moeda do resultado (exemplo USD). Isso não é, por si só, uma consulta de saldo disponível. Antes de implementar valores em reais, definir fonte de crédito/orçamento, autorização para leitura financeira, projeto abrangido e regra de conversão/câmbio. Nenhuma chave administrativa foi solicitada/configurada e nenhuma consulta financeira externa foi realizada.

## Operação e verificações

O cliente Prisma foi gerado no host e no backend Docker, sem build. Migration aplicada pelo host ao desenvolvimento. Conta/credencial/sessões, titularidade, respostas, conhecimento, assistente, versões, conversas e dados da agenda foram comparados por contagens e SHA-256, sem divergências. Reiniciados somente backend/frontend do projeto, sem alterar volumes. O frontend precisou de reinício para reconhecer a nova rota. Saúde do frontend e prontidão da API retornaram 200; `/dashboard` sem sessão retorna 307 para login. A imagem Docker `migrate` ainda precisa de reconstrução quando houver autorização explícita de build; não usar a imagem antiga para esta migration.

Runner de navegador: `pnpm run test:dashboard:browser`, com Playwright/Chromium previamente disponíveis, portas 3100/3101, banco temporário e provedores fictícios. Reutiliza o isolamento dos demais ensaios e intercepta OAuth Google, sem tráfego externo. Executar runners de navegador sequencialmente. Capturas privadas em `backups/validation/dashboard/`, ignoradas pelo Git.

Os testes e resultados finais desta entrega são registrados também em `PENDENCIAS_DE_TESTE.md`. IA real, agenda Google real, revisão clínica, rotina n8n compartilhada, medição financeira, WhatsApp e produção continuam pendentes.

Resultados de 01/12/2026: `db:generate` (host e Docker) e `db:validate` aprovados; `typecheck` aprovado nos três workspaces; `pnpm test` com seis aprovações; `test:integration` com 73 aprovações, nenhuma falha e dois cenários não executados (SMTP e n8n real, acionados por runners separados); `test:dashboard:browser` com seis verificações e `test:design:browser` com dez verificações aprovadas. Nenhuma chamada OpenAI paga ou evento Google real. As primeiras rodadas do novo runner foram ajustadas para esperar configuração/hidratação e consultar o combobox exato, sem confundi-lo com o link da agenda. As rodadas interrompidas não foram contadas como aprovações.

## Cache dos estados de conexão — 14/12/2026

A pedido do usuário, WhatsApp, Google Agenda (estado da conexão e compromissos do painel inicial), estado da IA e consumo da OpenAI deixaram de ser consultados a cada abertura de página. `frontend/src/lib/cached-resource.ts` guarda os valores **em memória** e os compartilha entre as páginas:

- Primeira consulta ao entrar (ou recarregar) o painel; navegar entre páginas reaproveita o valor.
- Nova consulta no máximo a cada 5 minutos (falha: nova tentativa após 1 minuto), **somente com a aba visível e interação nos últimos 5 minutos**. Sem uso, nada é consultado em segundo plano; o valor vencido é atualizado na próxima interação.
- Nada fica gravado no navegador: sair, fechar ou recarregar começa do zero.
- Botões "Atualizar"/"Tentar novamente" forçam a consulta. Qualquer alteração pela agenda (conectar, escolher agenda, criar/editar/cancelar consulta) invalida o cache da agenda. A página `/agenda` continua consultando os compromissos diretamente, por ser a tela de edição.
- No backend, a consulta de consumo à OpenAI também fica em cache por 5 minutos.

## Seus compromissos no Início — 15/12/2026

Pedido do usuário: o cartão "Agenda de consultas" (calendário mensal) saiu do
Início. Fica um único cartão **Seus compromissos**, no topo da coluna da direita.
Para não poluir a tela, os filtros ficam em menus suspensos ao lado do título:
**período** (Dia, Semana, Mês, Personalizado) e, a partir de 768px, **formato**
num ícone (Lista ou Grade). O formato abre sempre em Lista. Setas e "Hoje" mudam
o período. Em Mês e Personalizado, a lista mostra só os dias com compromissos e a
grade mostra os dias do período; tocar num dia abre a vista Dia. Menus usam
`components/ui/dropdown-menu.tsx` (Radix, já instalado).

Personalizado abre um modal com "De", "Até", "X dias · 42 dias no máximo",
Cancelar e **Salvar período**. Depois de salvar, o modal fecha e ficam só os
menus; abaixo deles aparece "X dias · início – fim" com o botão "Alterar datas". O limite de 42 dias é o mesmo da API. Só as datas
ficam salvas no navegador (`localStorage`, chave `dra.inicio.periodo-personalizado`);
os compromissos continuam vindo do Google, com o cache de 5 minutos. A página
`/agenda` não mudou. Validação: lint, typecheck e `test:browser --dashboard`
(4 verificações), com agenda fictícia.

Posições trocadas no mesmo dia, a pedido do usuário: no desktop largo (xl),
**Seus compromissos** ocupa a coluna principal, abaixo dos cartões de conexão, e
o **Simulador** fica na coluna lateral direita. No simulador embutido, o texto
"Converse como um paciente. Usa créditos da IA." aparece num ícone de informação
ao lado do título (`components/app/info-hint.tsx`, ao passar o mouse ou tocar), e
os botões + e … ficam na mesma linha do título. O painel "Ajustar resposta"
aparece abaixo do iPhone (prop `stacked`), sem cobrir a conversa. Celular e
tablet não mudaram. Validação: `test:browser --dashboard` (5 verificações).

Ajuste no mesmo dia: em telas a partir de 1280px, clicar numa resposta do bot no
Início abre "Ajustar resposta" na linha de **Seus compromissos**, cada um com
metade da largura (prop `docked`, via portal em `adjustment-slot`). Ao fechar,
Seus compromissos volta à largura total. Entre 768 e 1279px o painel continua
abaixo do iPhone. Validação: lint, typecheck e
`test:browser --dashboard` (5 verificações), com capturas em 1440 e 1280px.

Página `/simulador` no mesmo padrão (15/12/2026, pedido do usuário): iPhone na
coluna direita e **Seus testes** na esquerda; ao clicar numa resposta do bot,
"Ajustar resposta" divide a linha com Seus testes (a partir de 1280px) ou abre
abaixo do iPhone (768 a 1279px). Usa os mesmos componentes do Início; a versão
antiga da página foi removida. No celular nada mudou. Verificações em
`test:browser --rules`, `--dashboard` e `--mobile`.
