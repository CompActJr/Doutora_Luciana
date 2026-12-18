# Recebimento do fluxo completo n8n

Levantamento preliminar em 15/12/2026. Referência inspecionada somente em leitura:
`Downloads/Chatbot - Dra.json`, chamado internamente `suposta versão final`.
O pacote definitivo ainda será enviado. Nenhum fluxo foi importado ou ativado.

## O que foi encontrado

- Fluxo principal com 49 nós, agente OpenAI, Gemini desabilitado, Google Sheets,
  memória PostgreSQL e oito nós Redis. Redis não está nos Composes atuais.
- Sete chamadas a subworkflows: agendar, cancelar, confirmar presença, consultar,
  remarcar, encaminhar dúvida e horários livres. Seus conteúdos não estão
  incluídos no JSON principal; precisam ser recebidos separadamente.
- Não foram encontradas referências a nós ausentes nas conexões desse principal.
  Isso não comprova execução, credenciais válidas ou subworkflows disponíveis.
- Agente tem instruções próprias, que precisam ser conciliadas com o prompt único
  do backend. Não executar nem copiar automaticamente esse prompt para produção.

## Ajustes necessários

| Área | Ajuste e critério de aceite |
|---|---|
| Conteúdo | Retirar Google Sheets do atendimento. Consumir assuntos em uso e versão ativa do painel; não manter duas fontes. |
| IA | Usar o motor compartilhado do backend, com `buildInstructions`, no WhatsApp e simulador. Hoje o provedor tem `tools: []`; ferramentas de agenda ainda precisam ser implementadas. |
| Ferramentas | Definir contratos de serviço para consulta e alteração da agenda, sem usar cookies da doutora. O token de automação atual não autoriza as rotas de agenda. |
| Agendar | Confirmar dados e horário, verificar conflitos imediatamente antes de gravar, impedir duplicação e registrar aguardando ou confirmação explícita. Definir duração e expediente com a doutora. |
| Horários livres | Rever fuso, duração, expediente, paginação, eventos de dia inteiro e indisponibilidades; canceladas transparentes não bloqueiam. Não ofertar horários se a consulta Google falhar. |
| Identificar consulta | Definir como vincular paciente e evento e verificar quem pode consultar/alterar. Nome ou telefone informado na mensagem não bastam como autorização. |
| Remarcar | Usar etag/controle de concorrência e rever confirmação após mudança de horário; só confirmar ao paciente após sucesso. |
| Cancelar | Preservar evento, gravar `cancelled` e `transparency: transparent`; não excluir como no legado. Reativação precisa conferir conflito. |
| Confirmar | Usar `draAppointmentState` pelo backend; não escrever `Status:` na descrição. Preservar ocorrência, horários e propriedades de terceiros. |
| Doutora | Integrar com pausa, retomada e avisos já presentes no código de `handoffs` e no workflow de teste atualizado. Conferir implantação e teste real; não criar controle Redis divergente. |
| Redis | Decidir se os oito nós serão mantidos. Se sim, provisionar Redis privado, autenticação, persistência quando necessária, expiração e separação teste/produção. Definir o que ocorre com filas após reinício. |
| Histórico | Isolar por conversa, definir retenção/expiração e limitar contexto. Não levar histórico de teste para pacientes reais. |
| Entrada | Validar evento/origem da Evolution, grupos, mensagens próprias, identificação do remetente, repetição e ordenação. Manter restrição a números de teste durante validação. |
| Mídia | Manter resposta fixa pedindo texto, conforme decisão atual; não ativar transcrição ou interpretação automaticamente. |
| Entrega | Tratar timeout e retentativas sem resposta duplicada; distinguir ação concluída de falha no envio da confirmação. |
| Limites | Rever contadores, agrupamento de mensagens, expiração e concorrência. Assegurar que a mesma ação não rode duas vezes com mensagens simultâneas. |
| Produção | Adaptar Evolution local, URLs/webhooks, HTTPS, domínio OAuth, credenciais cifradas, backups e monitoramento. Não transportar caminhos localhost como destinos públicos. |

## Pedir junto com a entrega

1. Export do principal e dos sete subworkflows da mesma revisão.
2. Versão do n8n, versões dos nós e lista de community nodes, se houver.
3. Lista de serviços necessários: Redis, PostgreSQL, Evolution e outros.
4. Formato esperado das entradas/saídas de cada ferramenta e instruções de instalação.
5. Regras usadas para duração, expediente, feriados, confirmação, cancelamento e pausa.
6. Exemplos fictícios de eventos recebidos e cenários já testados.

Credenciais, senhas, telefones e históricos reais não devem acompanhar os exports.
Credenciais necessárias serão configuradas no ambiente privado apropriado.

## Sequência quando chegar

1. Preservar o original em backup privado e comparar com esta referência.
2. Inventariar dependências e importar uma cópia isolada, inativa e sem ações reais.
3. Ajustar conteúdo/prompt, contratos das ferramentas e controle da doutora.
4. Testar com provedores fictícios e depois agenda e número próprios de teste.
5. Validar conflitos, repetição, reinícios, falhas, pausa e cada operação de agenda.
6. Preparar e validar produção antes de ativar atendimento a pacientes.

Este levantamento descreve ajustes prováveis e diferenças comprovadas no código;
não constitui validação do pacote definitivo, de agendamento por IA ou de produção.
