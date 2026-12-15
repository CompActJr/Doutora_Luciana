# Plano de implementação — status e filtros de consultas

Data: **15/12/2026**. Situação: **implementação solicitada e realizada após este
planejamento**. Comportamento final e evidências em
[AGENDA_GOOGLE.md](AGENDA_GOOGLE.md).

**Revisão posterior de 15/12:** o usuário retirou Concluídas e pediu Cancelados,
com uma cor para cada situação. O comportamento vigente está na seção
“Revisão de situações e cores” de AGENDA_GOOGLE.md: cancelamento preserva o evento,
libera o horário e pode ser filtrado; reativação confere conflitos. As propostas
de conclusão e remoção do evento abaixo são históricas.

Objetivo: permitir que a doutora registre a situação de cada consulta e filtre
a agenda por esse dado, com persistência e proteção contra alterações concorrentes.
As regras de produto abaixo foram a base da implementação solicitada pelo usuário.

## 1. Diagnóstico antes da implementação

Inspeção do código e da documentação do repositório, sem consultar eventos,
credenciais ou dados reais da conta Google.

| Camada | Comportamento encontrado | Consequência |
| --- | --- | --- |
| `/agenda` | `calendar-workspace.tsx` renderiza três checkboxes com `disabled`, contagens fixas `—` e aviso de indisponibilidade. | Os controles são uma representação visual da funcionalidade pendente. |
| Consulta de eventos | O frontend carrega a união do mês do mini calendário com o período principal; a API consulta o Google. | Contagens por status precisam considerar o período principal, não toda a resposta. |
| Contrato | `Appointment` contém título, observações, início/fim, etag e flags; não contém situação da consulta. | Nenhuma tela recebe um status administrativo persistido. |
| Projeção Google | `publicAppointment()` descarta o status técnico e os metadados privados na resposta pública. | Habilitar somente os checkboxes não resolveria. |
| Gravação | POST cria, PATCH edita/reagenda e DELETE cancela no Google. | Já há infraestrutura para persistir e proteger o novo dado. |
| Segurança | Sessão da titular, origem/JSON, revisão/geração da conexão, trava e etag/`If-Match`. | Reutilizar essas proteções nas novas operações. |
| Persistência | O banco local tem conexão OAuth e estado de autorização; não possui tabela de consultas. | Criar tabela de status seria uma nova responsabilidade de sincronização. |
| Interface | `AppointmentItem`, `DayTimeline` e `StatusBadge` já suportam visualmente `confirmed`, `waiting` e `done`. | Reutilizar a base, conectando os dados reais e ampliando os estados. |
| Início | `dashboard-calendar.tsx` usa o mesmo endpoint/cache, mas não passa status aos componentes. | Também precisa apresentar o dado para manter consistência. |
| Cache | Memória por página da aplicação; atualização por atividade em até cinco minutos; mutações invalidam `calendar-`. | Reutilizar a invalidação; outras abas não recebem atualização imediata. |
| Testes | Há testes de API/provedor e navegador; o ensaio atual exige que “Confirmadas” esteja desabilitado. | Atualizar essa expectativa e ampliar a cobertura funcional. |

O rebranding registrou explicitamente essa dependência em
`frontend/REBRANDING.md`: evento passado, flag de edição e confirmação técnica do
Google não podem virar confirmação de presença ou conclusão.

Os exports bloqueados da equipe têm outra convenção: criação escreve
`Status: agendada`, confirmação substitui por `Status: confirmada` e remarcação
por `Status: remarcada` na descrição. O painel não interpreta essas linhas.
O fluxo atual de respostas WhatsApp não fornece ferramentas de agenda à IA.
Portanto, não há confirmação automática integrada da qual os filtros possam depender.

## 2. Regras de produto propostas

### 2.1. Situações exibidas

| Valor público | Texto no filtro | Significado |
| --- | --- | --- |
| `waiting` | Aguardando confirmação | Consulta cadastrada, ainda sem confirmação registrada. |
| `confirmed` | Confirmadas | Confirmação registrada manualmente pela doutora. |
| `done` | Concluídas | Atendimento realizado, registrado explicitamente pela doutora. |
| `no_show` | Não compareceu | Falta registrada explicitamente pela doutora. |
| `null` | Sem status | Evento não classificado ou classificação que precisa de revisão. |

“Não compareceu” é uma extensão proposta para que uma falta tenha destino próprio.
“Sem status” é necessário desde o início: a agenda contém eventos externos e
bloqueios que não podem ser tratados automaticamente como consultas pendentes.

Usar um único estado administrativo nesta entrega. Separar confirmação e
comparecimento em dois campos passa a fazer sentido se houver requisito de
histórico analítico, como “faltou apesar de ter confirmado”. Esse histórico não
será recuperável apenas pelo estado atual proposto aqui.

### 2.2. Criação, alteração e correção

- Nova consulta pelo painel: formulário inicia em “Aguardando confirmação”;
  a doutora pode escolher “Confirmada” antes de salvar. A escolha fica visível.
- Eventos existentes e criados diretamente no Google: “Sem status” até uma ação
  explícita no painel. A leitura não grava nem converte os eventos antigos.
- Evento comum editável externo pode ser classificado manualmente; não exigir
  que tenha sido criado pelo painel. Não deduzir paciente, telefone ou procedimento.
- Conclusão e falta dependem de ação explícita. A passagem do tempo nunca altera
  a classificação.
- Proposta de proteção temporal: permitir `done` e `no_show` somente quando o
  início programado já tiver ocorrido, comparando instantes no servidor. Isso
  evita marcar consultas futuras por engano; não define tolerância clínica de falta.
- Permitir corrigir qualquer estado para `waiting`, `confirmed` ou “Sem status”.
  Corrigir para `done`/`no_show` continua sujeito à regra temporal. Alterações só
  persistem no salvamento explícito; não há salvamento ao trocar o seletor.
- Mostrar a última alteração e a origem manual quando disponíveis. “Confirmada”
  significa registro administrativo; não comprova mensagem recebida do paciente.
- Cancelar permanece a operação existente de remoção no Google, com confirmação
  e etag. Não transformar cancelamento em conclusão ou falta. Histórico de
  canceladas exigiria outro escopo, pois a listagem atual exclui eventos removidos.

### 2.3. Reagendamento

| Situação | Resultado proposto |
| --- | --- |
| Só título/observações mudaram | Preservar o status e a data da última mudança de status. |
| Horário mudou no painel; estado era `waiting` | Manter aguardando, vinculando o estado ao novo horário. |
| Horário mudou no painel; estado era `confirmed` | Mostrar “O novo horário precisa de confirmação” e selecionar `waiting`. Permitir confirmação explícita do novo horário no mesmo salvamento. |
| Horário mudou; evento estava sem status | Continuar sem status, salvo classificação explícita da doutora. |
| Evento estava `done`/`no_show` | Exigir corrigir o estado antes de reagendar; permitir a correção e o novo horário na mesma gravação. |
| Horário mudou diretamente no Google | Exibir “Sem status” com aviso de horário alterado; pedir nova classificação. A leitura não escreve no Google. |

Comparar início/fim como instantes normalizados em UTC. Uma mudança de formatação
do offset que mantém os mesmos instantes não deve invalidar a confirmação.

## 3. Persistência: opções e recomendação

O `status` nativo do Google descreve o evento (`confirmed`, `tentative`,
`cancelled`); a aceitação de um convite pertence a `attendees[].responseStatus`.
Nenhum deles representa diretamente a situação administrativa deste painel.
Não mapear esses campos para presença ou atendimento realizado.
[Referência oficial de eventos](https://developers.google.com/workspace/calendar/api/v3/reference/events).

| Opção | Benefício | Custo ou limite | Avaliação |
| --- | --- | --- | --- |
| Propriedades privadas do evento Google | Um único lugar para evento e estado; a API já usa `extendedProperties.private.draPayloadHash`. | Depende da disponibilidade Google, não é histórico imutável e acompanha a cópia do evento naquela agenda. | **Recomendada para esta entrega.** |
| Tabela local de estado ligada a agenda/evento | Facilita trilha de auditoria e histórico independente do Google. | Exige migration, identidade estável da agenda, reconciliação de exclusões/remarcações e tratamento da escrita em dois sistemas. | Reservar para histórico/auditoria ou gestão de consultas mais ampla. |
| Texto na descrição, título ou cor | Fácil de enxergar no Google. | Ambíguo, editável livremente e frágil para automação e filtros. | Não usar como fonte do status. |

O Google oferece metadados ocultos por evento. As propriedades privadas pertencem
à combinação `calendarId`/`eventId`; não são compartilhadas automaticamente entre
cópias de convidados. São metadados da agenda, não um cofre exclusivo da aplicação.
[Guia oficial de propriedades estendidas](https://developers.google.com/workspace/calendar/api/guides/extended-properties).

**Consequência da recomendação:** sem nova tabela, migration ou variável de
ambiente nesta entrega. Os escopos de eventos já solicitados atendem à gravação
proposta. Não criar nova autorização Google somente por esse recurso.
[Escopos aceitos pelo PATCH](https://developers.google.com/workspace/calendar/api/v3/reference/events/patch).

### 3.1. Formato interno proposto

Uma chave privada `draAppointmentState` contém JSON versionado. Exemplo fictício:

```json
{
  "v": 1,
  "eventKey": "sha256_do_id_da_ocorrencia",
  "status": "confirmed",
  "start": "2026-12-16T12:00:00.000Z",
  "end": "2026-12-16T13:00:00.000Z",
  "updatedAt": "2026-12-15T15:00:00.000Z",
  "source": "panel"
}
```

Este objeto é serializado como **string** dentro de `extendedProperties.private`.
O servidor gera horário de alteração e origem. O navegador envia somente o estado
desejado e os controles de concorrência.

- `eventKey` é o SHA-256 hexadecimal do ID real da ocorrência. O exemplo usa um
  marcador didático; a implementação deve validar os 64 caracteres hexadecimais.
  Usar o hash mantém tamanho fixo mesmo com IDs longos aceitos pelo contrato atual.
- Validar versão, enum, datas e tamanho antes de gravar e ao ler.
- Manter o JSON abaixo de 1024 caracteres; a chave fica abaixo de 44 caracteres,
  limites documentados pelo Google. Não adicionar nome, telefone ou dados clínicos.
  [Limites de propriedades estendidas](https://developers.google.com/workspace/calendar/api/guides/extended-properties#limits).
- Validar vínculo com o ID da ocorrência e início/fim atuais. Dados de outro
  evento ou horário não devem ser aceitos como confirmação atual.
- Ausência, formato inválido ou versão desconhecida resultam em `null`, com
  indicação segura de revisão; não quebrar toda a listagem nem usar um padrão confirmado.
- Limpar o status significa remover apenas essa chave privada via PATCH com
  valor `null`. Preservar `draPayloadHash` e todas as propriedades de terceiros.
- Esse registro guarda somente a última situação. Não apresentá-lo como auditoria
  completa e não assumir que haverá recuperação do status após excluir o evento.

### 3.2. Recorrência, reconexão e edição externa

- Classificar somente a ocorrência expandida retornada pelo fluxo atual com
  `singleEvents=true`; não escrever no evento mestre.
- O vínculo `eventKey` evita aceitar como status individual metadados de outra
  ocorrência ou herdados/copiados da série. Corrigir explicitamente a ocorrência
  quando o vínculo não corresponder.
- A documentação Google diferencia série e instância; gravar em uma instância
  cria uma exceção. Não atualizar todas as ocorrências para inicializar estados.
  [Guia oficial de recorrências](https://developers.google.com/workspace/calendar/api/guides/recurringevents).
- Reconectar à mesma agenda permite ler os metadados ali existentes. A geração da
  conexão é proteção contra formulário antigo, não identidade persistente do status.
- Outra agenda não herda estados por coincidência de título ou horário. Cópias
  ou movimentos de eventos entre agendas precisam de revisão/validação específica;
  não prometer transporte automático das propriedades privadas.
- Alteração externa do horário torna o vínculo obsoleto. Não persistir correções
  durante GET; uma nova ação manual grava o estado para o horário atual.

## 4. Contratos e API

### 4.1. Contratos públicos

Adicionar em `packages/contracts/src/index.ts`:

```ts
type AppointmentStatus = "waiting" | "confirmed" | "done" | "no_show";
type AppointmentStatusIssue =
  | "missing" | "invalid" | "schedule_changed" | "event_mismatch";
```

Ampliar `Appointment` com:

- `appointmentStatus: AppointmentStatus | null`;
- `statusUpdatedAt: string | null`;
- `statusSource: "panel" | null`;
- `statusIssue: AppointmentStatusIssue | null`.

Quando o estado estiver inválido/obsoleto, não expor a data como prova de uma
classificação vigente. Não retornar o mapa bruto de propriedades privadas.
Unificar o tipo visual hoje declarado em `appointment-item.tsx` com o contrato.
Não confundir o nome público `appointmentStatus` com o status nativo Google.

### 4.2. Operações

| Operação | Mudança |
| --- | --- |
| `GET /api/v1/calendar/events` | Projetar os campos novos para todos os itens; sem escrita, sem filtro remoto nesta primeira entrega. |
| `POST /api/v1/calendar/events` | Aceitar estado inicial opcional (`waiting`/`confirmed`), com padrão `waiting` para clientes antigos; gravar evento e metadado na mesma chamada Google. |
| `PATCH /api/v1/calendar/events/:id` | Aceitar estado opcional, inclusive `null` para limpeza; preservar quando omitido, respeitando as regras de reagendamento. Horário e status são gravados juntos. |
| `PATCH /api/v1/calendar/events/:id/status` | Alterar só o estado, sem exigir editar título/horário e sem executar a checagem de sobreposição. |
| `DELETE /api/v1/calendar/events/:id` | Preservar a operação existente. Excluir não cria um estado administrativo “concluída”. |

Corpo da alteração isolada de status:

```ts
{
  appointmentStatus: AppointmentStatus | null;
  etag: string;
  connectionRevision: number;
  connectionGeneration: string;
}
```

Resposta: `{ event: Appointment }`, com o novo etag. Atualizar a OpenAPI autenticada,
incluindo enums, nulabilidade, padrões, regras de reagendamento e erros.

### 4.3. Serviço compartilhado e escrita Google

Criar um módulo de estado, por exemplo
`backend/src/modules/calendar/appointment-status.ts`, responsável por leitura,
validação, transições, comparação de horário e construção do metadado.
As rotas de edição completa e de status usam a mesma regra.

Sequência para alteração:

1. Validar titularidade, origem/JSON e corpo estrito.
2. Reutilizar `withConnection` com revisão/geração, acesso Google e trava existentes.
3. Buscar a versão atual do evento; rejeitar removido/cancelado e eventos que o
   painel já considera somente leitura. Não ampliar permissões nesta entrega.
4. Comparar etag; validar o estado contra o evento/horário **resultante** da edição.
5. Se só o estado mudou, enviar PATCH Google apenas com a propriedade privada.
   Na edição conjunta, enviar campos administrativos e metadado na mesma chamada.
6. Usar `If-Match` e `sendUpdates=none`, como no adaptador atual. Não enviar
   convidados, lembretes, campos de cancelamento ou status nativo Google.
7. Retornar a projeção do evento devolvido pelo Google, com etag atualizado.

O adaptador já usa PATCH Google no método denominado `update`; ampliar seus tipos
para comportar uma alteração só de metadados, sem tornar início/fim obrigatórios.
Separar o tipo completo de criação do tipo restrito de PATCH. Usar PATCH preserva
os campos omitidos da requisição.
[Semântica oficial do PATCH](https://developers.google.com/workspace/calendar/api/v3/reference/events/patch).

Manter `If-Match`: o Google rejeita gravação sobre versão alterada com 412;
o adaptador atual traduz esse conflito para 409 no painel.
[Controle de versão por etag](https://developers.google.com/workspace/calendar/api/guides/version-resources).

### 4.4. Idempotência, compatibilidade e falhas

- Criação: incluir o estado inicial no hash do conteúdo semântico, mas excluir
  `updatedAt`, gerado no servidor. A retentativa do mesmo pedido precisa continuar
  recuperando o mesmo evento, mesmo se seu estado tiver mudado depois da criação.
- Preservar o hash original de criação durante edições e mudanças de status.
  Não recalculá-lo a partir da situação atual do evento.
- Compatibilidade na implantação: pedidos antigos sem `appointmentStatus` podem
  corresponder a eventos com o hash antigo. Aceitar a recuperação pelo hash legado
  somente nesse caso, sem reclassificar retroativamente o evento recuperado.
- PATCH omitindo status não pode limpar a propriedade. `null` é uma ação explícita.
- Se o estado solicitado já for o atual, com etag válido e sem outros campos
  alterados, retornar o evento sem nova gravação nem novo `updatedAt`.
- Timeout não comprova falha de gravação. Preservar o formulário, informar que é
  necessário atualizar e reler o evento antes de repetir. Não fazer retry cego.
- Conflito em outra aba preserva a seleção local e exige reabrir o evento atual.
- Não ampliar a transação local para prometer atomicidade entre Google e banco.
  A proposta usa uma gravação externa por alteração, sem novo estado local a reconciliar.
- Tratar também resposta de evento cancelado reduzido a tombstone, que pode não
  trazer início/fim: classificar como indisponível/removido antes de exigir schema
  completo, em vez de permitir mudança de status ou anunciar sucesso.

## 5. Interface e filtros

### 5.1. Editor da consulta

- Campo “Situação da consulta” com rótulo e opções apropriadas ao contexto.
  Em criação oferecer aguardando/confirmada; após criação permitir os demais
  estados e a limpeza, observando a regra temporal.
- Incluir a situação na detecção de alterações não salvas, descarte, carregamento
  e preservação do formulário em erro.
- Usar a rota de status quando só esse campo mudar; usar o PATCH completo quando
  houver outros campos alterados, em uma única operação.
- Mostrar aviso de status obsoleto e, ao reagendar, explicar o estado resultante
  antes de salvar. Não usar duas gravações independentes para o mesmo formulário.
- Eventos somente leitura continuam sem seletor editável. Dia inteiro e eventos
  especiais permanecem visíveis e neutros, sem assumir que sejam pacientes.
- Um estado definido pode ser exibido em evento que posteriormente ficou somente
  leitura, mas a edição continua bloqueada; horário divergente invalida o vínculo.

### 5.2. Filtros e contagens

- Habilitar as três opções existentes e acrescentar “Não compareceu” e “Sem status”.
  Todas começam selecionadas para preservar a exibição completa da agenda.
- Desktop: reutilizar a seção “Mostrar”. Celular: oferecer botão “Filtrar” com
  painel acessível contendo as mesmas opções; o bloco atual fica oculto no celular.
- Opções combinam por união: marcar confirmadas e aguardando mostra os dois grupos.
  Nenhuma selecionada significa nenhum item, com ação “Mostrar todos”.
- Preservar a seleção ao navegar entre dias/semanas/meses durante a visita à página.
  Não adicionar persistência de dados de consultas no navegador.
- Aplicar a mesma seleção à grade diária/semanal, mês e lista móvel. Não filtrar
  somente a visualização que estiver visível no desktop.
- Contagens dos filtros: eventos únicos por ID que intersectam o período principal,
  antes de aplicar os filtros. Não usar o mês adicional carregado para o mini calendário.
- Cabeçalho: “X de Y compromissos” quando houver filtro; não dar a entender que o
  total filtrado é o total da agenda.
- Mini calendário: manter marcadores com o total de todos os eventos e indicar
  “Total por dia”. Sua função continua sendo navegar, inclusive a dias com itens ocultos.
- Mostrar “Nenhum compromisso corresponde aos filtros” quando houver eventos
  ocultos, diferenciando de “Nenhum compromisso neste período”.
- Listagem sem status continua sendo a lista completa do período consultado.
  O filtro é local, sem outra chamada Google a cada checkbox e sem afetar a
  verificação de sobreposição, que sempre considera todos os bloqueios relevantes.
- Loading/erro: não converter contagens indisponíveis em zero nem mostrar dados de
  uma consulta antiga como recém-confirmados. Permitir “Atualizar agenda”.

### 5.3. Apresentação, Início e cache

- Reutilizar tokens, selos e superfícies do tema claro atual. Acrescentar “Não
  compareceu” e “Sem status” aos componentes compartilhados; texto acompanha cor.
- Exibir estado nos eventos em lista, grade, mês e detalhes. Garantir nome completo,
  leitura por teclado e contraste inclusive em estado concluído.
- No Início, passar o mesmo estado aos itens/grades e mostrar nos detalhes;
  filtros novos ficam na `/agenda`, sem criar outro conjunto de regras no dashboard.
- Depois de sucesso, invalidar os recursos `calendar-`, atualizar o evento/etag
  aberto e as contagens. Navegar ao Início deve consultar os dados invalidados.
- Outras abas e mudanças externas seguem a política atual de atualização por
  atividade ou ação manual; não prometer sincronização instantânea nem adicionar
  polling agressivo. Deixar o horário da última consulta visível.
- Testar a disputa entre GET já em andamento e invalidação após PATCH; se o cache
  puder aceitar uma resposta antiga, acrescentar geração de requisição/revalidação
  direcionada. Não deixar uma classificação salva regredir visualmente.

## 6. Legado e futura integração WhatsApp

O fluxo da equipe que escreve `Status:` na descrição permanece como referência
legada. Não inferir estados automaticamente dessas linhas e não executar uma
migração em massa: descrições são livres e “remarcada” não informa se o novo
horário está confirmado.

Primeira entrega: gestão manual pela doutora e filtros funcionais. Pode haver
uso do painel sem qualquer dependência de confirmação pelo WhatsApp.

Uma evolução separada poderá fazer a confirmação recebida pelo WhatsApp chamar
o mesmo serviço de domínio. Antes disso, precisa de:

1. Vínculo estruturado paciente/consulta; não escolher simplesmente o primeiro
   evento encontrado por telefone na descrição.
2. Seleção inequívoca de ocorrência e contexto do horário que está sendo confirmado.
3. Autorização de serviço específica para agenda. O token atual não concede
   escrita nas rotas da doutora; não ampliar silenciosamente sua abrangência.
4. Idempotência por mensagem e contexto, etag e proteção contra confirmação de
   um horário antigo após reagendamento.
5. Origem de alteração nova, como `whatsapp`, definida pelo servidor, e validação
   própria em ambiente de teste. O simulador continua sem executar ações reais.

Esta evolução não é pré-requisito dos filtros. Não remover os bloqueios dos
exports da equipe como parte da implementação manual.

## 7. Sequência de implementação e arquivos

| Etapa | Trabalho | Arquivos principais | Condição para avançar |
| --- | --- | --- | --- |
| 1 — Domínio e contratos | Enum, leitura/validação de metadado, transições e vínculo de horário/ocorrência. | `packages/contracts/src/index.ts`, novo módulo em `backend/src/modules/calendar/`, `google.ts`. | Regras testadas com casos válidos, legados e obsoletos. |
| 2 — Persistência e API | PATCH parcial, rota de status, edição conjunta, criação idempotente e OpenAPI. | `calendar/google.ts`, `routes.ts`, `openapi.ts`. | Integração comprova persistência, conflitos, isolamento da ocorrência e preservação dos metadados. |
| 3 — Editor e filtros | Situação, alterações não salvas, filtros/contagens compartilhados e estados vazios. | `calendar-workspace.tsx`, `agenda-views.tsx`, `frontend/src/lib/calendar.ts` ou módulo específico de seletores. | Dia/semana/mês e celular exibem o mesmo conjunto filtrado. |
| 4 — Componentes e Início | Tipos/selos novos, status nas apresentações e invalidação consistente. | `appointment-item.tsx`, `status-badge.tsx`, `day-timeline.tsx`, `dashboard-calendar.tsx`, cache se necessário. | Início e Agenda mostram o mesmo estado após salvar e navegar. |
| 5 — Validação e documentação | Regressões, acessibilidade, capturas e roteiro com agenda de teste. | Testes abaixo, `docs/AGENDA_GOOGLE.md`, `frontend/REBRANDING.md`, `docs/PENDENCIAS_DE_TESTE.md`, `AGENTS.md`. | Evidências locais e limites registrados; aceite Google real separado. |

Ler os guias Next.js locais pertinentes antes das alterações do frontend.
Preservar as mudanças já existentes no workspace; não limpar a árvore nem criar
commits misturando alterações anteriores. Este trabalho funcional abrange backend,
contratos e frontend, além do escopo histórico limitado ao rebranding visual.

## 8. Plano de testes

### 8.1. Domínio e adaptador

- Projeção de todos os estados, ausência, JSON inválido, enum/versão desconhecidos
  e valor acima do limite. Nenhum dado inesperado pode confirmar uma consulta.
- `status: confirmed` nativo e convite aceito não determinam `appointmentStatus`.
- Vínculos de horário/ID, mesma data em offsets equivalentes, recorrência com
  metadado de outra ocorrência e mudança externa de início ou fim.
- Permissões de leitura/edição, validação temporal com relógio controlável e
  transições/correções sem gravação automática por passagem do tempo.
- PATCH realista preserva campos omitidos, outras propriedades e `draPayloadHash`;
  teste de limpeza com `null` e inspeção de `If-Match`/`sendUpdates`.

### 8.2. API com banco temporário e provedor fictício

Ampliar `backend/tests/integration/calendar.test.ts` e
`backend/tests/fixtures/calendar-provider.ts`:

- Persistência após GET e depois de nova sessão/instância de frontend.
- Criação aguardando/confirmada; recuperação após timeout; mesmo pedido com estado
  inicial diferente rejeitado; compatibilidade do hash legado.
- Alteração só de estado em evento sobreposto sem falso conflito de horário;
  edição conjunta e regra de reagendamento no servidor.
- Duas abas com o mesmo etag; alteração externa entre leitura e PATCH; seleção de
  agenda/conexão alterada enquanto o formulário está aberto.
- Anônimo, conta legada, origem incorreta, corpo inválido, propriedade inesperada,
  evento com convidados, especial, bloqueado, dia inteiro e removido/tombstone.
- Uma ocorrência muda; outras ocorrências e a série permanecem iguais.
- Falhas de autenticação, permissão, limite Google e timeout depois de gravar:
  sem sucesso fictício e sem repetição automática da escrita.
- A fixture atual faz merge superficial: ajustá-la para reproduzir o PATCH parcial
  de propriedades, inclusive remoção por `null`, sem perder campos omitidos.

### 8.3. Navegador

Atualizar `frontend/tests/calendar-rebrand-checks.mjs`; incluir cobertura do
Início em `dashboard-rebrand-checks.mjs` ou teste dedicado com a agenda fictícia.
O modo `--dashboard` atual não configura automaticamente o provedor Google
(`dashboardMode` está fixo em `false` no runner). Preparar o cenário no modo
`--calendar` ou ajustar explicitamente o runner, sem confundir ausência de conexão
com regressão do recurso.

- Checkbox habilitado; criação e alteração com persistência após recarga.
- As cinco categorias, combinações, nenhuma/todas selecionadas e contagens no
  período visível, inclusive semana que cruza o mês.
- Evento que cruza meia-noite aparece nos dias corretos e conta uma vez no total
  do período; fim exclusivo dos eventos de dia inteiro preservado.
- Lista/grade/mês/celular consistentes, filtros acessíveis no celular e nomes sem
  truncamento indevido. Verificar 320, 390, 768, 1024 e 1440 px.
- Descarte e erro preservando status/horário; evento desaparece do conjunto
  filtrado após sucesso, com mensagem compreensível.
- Data passada continua aguardando/confirmada até classificação explícita;
  ausência de status não se transforma em confirmação.
- Início e Agenda coerentes após invalidar cache, inclusive resposta GET antiga
  chegando depois da gravação e mudança concorrente em outra aba.
- Teclado, rótulos, estados de carregamento/erro e contraste dos novos selos.

### 8.4. Comandos previstos para a implementação

```powershell
corepack pnpm run typecheck
corepack pnpm --filter @dra/frontend run lint
corepack pnpm test
corepack pnpm run test:integration
corepack pnpm --filter @dra/frontend test -- --calendar
corepack pnpm --filter @dra/frontend test -- --dashboard
corepack pnpm --filter @dra/frontend test -- --contrast
```

Executar pelo runner de integração para obter banco temporário; teste pulado por
falta de infraestrutura não conta como validação. O ensaio `--calendar` acima é
o fluxo atual do rebranding; o runner histórico `test:calendar:browser` também
existe e pode precisar apenas de ajustes compatíveis de contrato.

As verificações usam dados fictícios e o ambiente isolado já existente. **Nenhum
build automático.** Não executar build Next/Docker, excluir volumes ou alterar
o comando `next dev --webpack`. Os comandos são planejados; não foram executados
para redigir este documento.

## 9. Aceite, implantação e limites

Critérios de conclusão:

1. Os filtros funcionam em desktop e celular com números reais do período.
2. O status salvo persiste após recarga e aparece também no Início.
3. A doutora consegue registrar confirmação, conclusão e falta e corrigir enganos.
4. Eventos antigos continuam visíveis sem classificação inventada.
5. Reagendar não reaproveita silenciosamente confirmação de outro horário.
6. Alterar uma ocorrência não altera a série nem perde propriedades existentes.
7. Conflitos/erros preservam a edição e não comunicam gravação sem confirmação.
8. Validações locais passam com evidências registradas, sem build automático.

Implantar primeiro o backend com contrato aditivo e depois o frontend. Não há
migração em lote dos eventos. Em desenvolvimento usar os mecanismos atuais de
recarregamento; artefatos de produção dependem de pedido explícito de build.

Após a validação fictícia, realizar aceite com uma agenda de teste: criar,
classificar, recarregar, editar diretamente no Google, reagendar no painel,
alterar uma ocorrência recorrente e reconectar à mesma agenda. Registrar o que
foi comprovado no Google real, separadamente dos testes automatizados. Esta
etapa envolve escrita externa e fica para a implementação/validação autorizada.

Rollback de código não apaga os eventos nem os metadados. A versão anterior pode
ignorar as propriedades novas, mantendo os filtros antigos indisponíveis. Antes
de reativar o recurso após rollback, revisar eventos reagendados durante esse
intervalo; o vínculo de horário ajuda a detectar estados obsoletos.

Limites assumidos da entrega: estado atual sem histórico imutável, dependência do
Google, atualização entre abas pela política existente e eventos com restrições
mantidos somente para leitura. Confirmar pelo WhatsApp e manter histórico de
cancelamentos são evoluções separadas. Na rodada inicial de análise, este plano
não alterou a aplicação. A implementação posterior foi solicitada pelo usuário;
a validação local e o aceite operacional Google continuam sendo evidências distintas.
