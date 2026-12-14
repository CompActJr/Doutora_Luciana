# Regras de comportamento — 10/12/2026

Complemento funcional autorizado durante a etapa 5 do rebranding. O usuário
solicitou implementar a opção “Sempre”, ampliando o escopo para banco, API e
contratos. O layout final do Início continua sendo uma etapa visual separada
desta validação funcional; esta entrega não declara a etapa 5 visual concluída.

## Como usar

1. No simulador, abra uma resposta da assistente em **Ajustar resposta**.
2. Escolha **Sempre · regra**, escreva a orientação completa e **Salvar regra**.
   Não exige OpenAI para cadastrar e não gera uma proposta automaticamente.
3. Em **Atendimento → Assistente**, consulte **Regras de comportamento** para
   cadastrar, editar, desativar ou reativar regras.
4. Inicie outra conversa com **IA real** e **rascunhos atuais** para testar.
   A demonstração sem IA continua sendo busca de texto; não interpreta regras.

Exemplo: “Não informar preços. Explique que o orçamento é definido na avaliação.”
O texto é uma orientação revisada pela titular, não treinamento/fine-tuning.
Não há promessa de cumprimento determinístico pelo modelo; os ensaios locais
comprovam a transmissão das regras ao provedor, não a qualidade clínica da IA real.

O ajuste de texto existente continua disponível em opção separada, com proposta
IA, revisão humana e aplicação no rascunho. Nenhuma regra é criada a partir da
fala do paciente sem ação explícita da titular.

## Persistência e API

Migration aditiva `20261210000100_assistant_behavior_rules`, tabela
`assistant_behavior_rule`. Não modifica contas, credenciais, textos, versões ou
simulações anteriores. Guarda texto, `origin`, referência histórica de conversa/
mensagem, `revision`, `isActive`, datas, criador e chave/hash de idempotência.
A referência histórica permanece se a conversa de origem for excluída; não
copia mensagens ou dados do paciente. Criador e idempotência não saem na API.

| Rota | Contrato |
|---|---|
| `GET /api/v1/assistant-rules` | Lista até 100 regras da clínica, incluindo desativadas |
| `POST /api/v1/assistant-rules` | `text`, `requestId` UUID; `source: {simulationId, messageIndex}` opcional |
| `PATCH /api/v1/assistant-rules/:id` | `revision` atual e pelo menos um entre `text` e `isActive` |

Texto de 3–1.000 caracteres; até 100 regras cadastradas e 30 habilitadas. Sem
exclusão física pela API: desativação preserva origem e permite reativação.
Origem/datas de criação não são editáveis. Sessão da titular, origem exata e
JSON são exigidos. Token de serviço não autoriza estas rotas. A origem de
simulação precisa ser uma mensagem da assistente em conversa da própria conta.

Criação é idempotente por UUID e hash do corpo normalizado; repetição retorna a
regra atual, mesmo após edição, sem reverter o texto. Outro corpo com o mesmo
UUID retorna 409. Limites e concorrência são serializados pela linha da titular
em transação; revisão obsoleta retorna 409 sem sobrescrever. A interface mantém
texto não salvo, informa o conflito e permite fechar/recarregar explicitamente.

## Consumo pela IA e versões

`readSnapshot` inclui as regras no fingerprint e na cópia fixa das novas
simulações/versões. `behaviorRules` é opcional no schemaVersion 1 para ler
snapshots históricos sem modificar seu conteúdo ou fingerprint: ausente =
nenhuma regra. Não há consulta a regras atuais durante uma conversa já criada.

O motor coloca apenas regras habilitadas nas instruções ao provedor, separadas
das mensagens e conteúdos recuperados. Regras restritivas prevalecem sobre um
texto-base pertinente, dentro dos limites de segurança existentes: não
diagnosticar, prescrever, inventar ou afirmar ações externas. Encaminhamento
humano determinístico e modo demonstrativo existentes são preservados.

Salvar não troca a versão ativa. A ativação/restauração existente inclui o
snapshot completo; não foi adicionada uma segunda aprovação. A projeção
`GET /api/v1/automation/content` devolve `behaviorRules: [{id,text,revision}]`
somente da versão ativa, sem origem privada. Não consulta rascunhos. Versões
antigas retornam lista vazia. A rotina de resposta compartilhada no n8n e o
atendimento WhatsApp continuam pendentes; nenhum workflow foi alterado/ativado.

## Verificação

- Prisma generate/validate aprovados, sem build.
- Typecheck dos três pacotes aprovado.
- Testes básicos: 6 aprovações.
- Integração: 81 aprovações, zero falhas, 2 cenários externos não executados
  (SMTP/n8n reais). Inclui autenticação, origem privada, idempotência concorrente,
  conflito de revisão, limites, desativação, snapshots antigos e projeção ativa.
- Lint dos novos componentes aprovado; lint geral conserva 12 erros e 5 avisos
  preexistentes nos componentes legados, sem desabilitar regras.
- Ensaio completo de navegador: 26 verificações aprovadas, sem erros de
  hidratação nem tráfego externo. Capturas em `frontend/.next/behavior-rules/`.
  A interface funcional ainda usa o layout anterior do simulador/Assistente;
  a composição final do handoff será aplicada nas etapas visuais 5 e 6.
- Após revisar as capturas, acrescentado espaço abaixo das regras no celular
  para preservar os controles acima da barra fixa legada. Reensaio específico:
  3 verificações aprovadas, incluindo posição visível do botão Nova regra.

Banco temporário e provedor fictício nos testes; nenhuma chamada paga ou envio
externo. Docker Desktop estava desligado e foi iniciado para os ensaios. Apenas
a nova migration estava pendente no banco local `dra_app`; aplicada via host
após a aprovação da integração, sem build ou exclusão de volumes.

O complemento integra o commit da etapa 5. A conclusão visual e a validação de 14/12/2026 estão em frontend/REBRANDING.md. As bases anteriores do workspace foram preservadas; não houve commit geral de alterações alheias à etapa.
