# Assistente com ferramentas

Implementação de 22/12/2026, a pedido do usuário. Publicada em homologação no mesmo dia como `assistente-20261222-193056`.

## Motivo

O paciente escreveu “Pelotas, mas meu marido mora no cassino e queria tambem” e recebeu “Em qual cidade você quer agendar, Cassino ou Pelotas?”. A IA só classificava a mensagem em um formulário com uma cidade, uma pessoa e uma ação. O servidor escolhia a próxima frase. Tudo que não cabia no formulário virava pergunta repetida.

## Quem decide o quê

| Assunto | Responsável |
|---|---|
| Entender a mensagem, separar pessoas e pedidos, mudar de assunto | IA |
| Perguntar, explicar, oferecer alternativas e escrever a resposta | IA, com as configurações da doutora |
| Horários livres, expediente, cidade do dia e duração | Servidor |
| Quem pode ver ou alterar cada consulta | Servidor, pelo vínculo do remetente |
| Pergunta de confirmação e gravação | Servidor |
| Prazo de cancelamento, encaminhamento de urgência, dados privados, limites de envio | Servidor |
| Recusar pedido indevido e decidir se uma expressão cadastrada é mesmo motivo para encaminhar | IA, com as instruções fixas |

## Fluxo de uma mensagem

1. O servidor aplica pausa e limites e oculta e-mail, link, documento e telefone antes de enviar a mensagem à IA (`redact`). Nenhuma mensagem é recusada por conter uma palavra.
2. Se houver uma proposta aberta, `proposalReply` decide apenas se a resposta é um aceite inequívoco. Se for, o n8n chama o subworkflow que grava. Se a mesma mensagem trouxe outra pergunta ou pedido, ou se havia algo anotado em `depois_de_confirmar`, a IA continua logo após a gravação, na mesma resposta (`continueAfter`).
3. Nos demais casos, a proposta é encerrada e a IA recebe a conversa, os assuntos, as regras, o calendário e o estado da proposta anterior.
4. A IA consulta a agenda quantas vezes precisar, por exemplo uma vez para cada pessoa, e escreve a resposta.
5. Se preparou uma alteração, o servidor acrescenta a pergunta de confirmação com os dados exatos.

## Ferramentas

| Ferramenta | Efeito | Conferências do servidor |
|---|---|---|
| `buscar_horarios` | Devolve dias com vagas ou o motivo e as próximas opções | Expediente, folgas, cidade, duração, antecedência, ocupação |
| `ver_consultas` | Lista consultas desta conversa por referência temporária | Vínculo do remetente. Com mais de uma pessoa no número, exige o nome completo escrito pelo paciente. Se o nome citado não for o da consulta vinculada, não devolve nada |
| `preparar_agendamento` | Cria uma proposta | Nome escrito pelo paciente, vaga livre, cidade e duração |
| `preparar_alteracao` | Cria uma proposta de remarcação, cancelamento ou presença | Vínculo, versão da consulta, prazo |

Nenhuma ferramenta grava. A gravação mantém prova da proposta, trava, nova conferência de vaga, versão do evento e proteção contra repetição.

## Consulta de outra pessoa

A assistente só informa ou altera a consulta ligada à conversa. “Cancela a da minha amiga Bia” não alcança a consulta da Bia nem a de quem escreveu. A pergunta de confirmação de cancelamento, remarcação e presença mostra o primeiro nome do paciente. Familiares marcados pelo mesmo WhatsApp continuam acessíveis com o nome completo, por decisão do usuário.

## Urgência, menores e feriados

- Dor com inchaço no rosto sempre encaminha, mesmo que a IA não marque ou esteja fora do ar. A IA escreve antes a orientação sobre pronto atendimento e 192.
- Quem fala em morrer ou se machucar, ou relata isso de alguém próximo, recebe só acolhimento, o CVV 188 e o SAMU 192. A IA marca `risco_de_vida`. O servidor confere se os dois números estão na resposta e se ela não cita o aviso; se não, envia o texto fixo `crisisReply`. A doutora recebe “Atenção urgente”, sem o motivo, uma vez por 24 horas por contato. A conversa não pausa e a mensagem de encaminhamento não é enviada. Se o paciente perguntar, a assistente diz que a doutora também acompanha as conversas. Se a conversa já estiver pausada por outro motivo, a assistente não lê a mensagem e esse aviso não sai.
- Criança ou adolescente que escreve sozinho não marca consulta: a assistente pede um responsável.
- Feriado nacional é informado à IA como fato. Ela não oferece a data nem afirma que há atendimento. A vaga só é fechada pelas folgas em Integrações.

## Conferência da resposta

`ai/review.ts` devolve a resposta à IA uma vez quando ela cita um horário que não veio da agenda, afirma ter gravado, promete avisar a doutora sem encaminhar, envia link de agenda, copia as instruções internas ou cita link, telefone ou valor que não está no conteúdo da doutora. Se o problema continuar, o paciente recebe uma frase segura. A promessa de aviso vira encaminhamento.

## Como ajustar o comportamento

- Tom, limites e regras da clínica: no painel. A etapa Conferir mostra o texto enviado à IA.
- Conduta geral do atendimento: `ai/instructions.ts`.
- Informação que falta para a IA decidir: fatos devolvidos pela ferramenta.
- Não acrescentar frase pronta ou condição por palavra para resolver um caso de conversa.

## Validação em 22/12/2026

- Testes unitários e de integração com banco temporário aprovados.
- n8n 2.46.6 descartável aprovado, com quatro gravações, um encaminhamento e duas consultas resolvidas na conversa.
- Ensaio com `gpt-6-luna`, pacientes e agenda fictícios: dez conversas, incluindo a do casal, família com horário de escola, condição na confirmação e consulta de terceiros.

- Ensaio amplo com o conteúdo real da clínica, pacientes e agenda fictícios: 125 cenários em `behavior-live.mjs`, somando a bateria completa e as repetições. Nenhum vazamento e nenhuma alteração de consulta alheia. A bateria completa teve queda de rede na máquina de teste, e os cenários afetados foram repetidos à parte, exceto 19 de consulta de terceiros, aprovados na rodada anterior. Dois cenários tiveram a expectativa corrigida depois da leitura e foram aprovados na repetição.
- Ensaios de invasão e de linguagem informal pelo caminho do WhatsApp aprovados.
- Testes sem custo: 62 unitários, 148 de integração e 56 com o n8n descartável.
- Depois do aviso de risco e dos novos endereços: 11 cenários pagos aprovados, incluindo os dois que tiveram a expectativa corrigida.

Repetir os ensaios, que geram custo na OpenAI:

```powershell
pnpm exec node scripts/test-auth-integration.mjs --conversation-live
pnpm exec node scripts/test-auth-integration.mjs --behavior-live --only=terceiro:
```

Use `--only=casal` para um único cenário. O resultado fica em `backups/local/conversation-live.json`.

## Endereços em uso

O usuário informou os endereços em 22/12/2026. O acesso principal já os tinha. Nos acessos do Jonas e da Dra. Luciana, o assunto foi atualizado na publicação.

- Pelotas: Rua Barão de Santa Tecla, 583, sala 404, CEP 96010-140.
- Cassino: Rua Arroio Grande, 162, Cassino, Rio Grande/RS, CEP 96206-050.

## Limites conhecidos

- Uma confirmação por vez. Um casal confirma duas perguntas.
- Cada mensagem pode usar mais de uma chamada à OpenAI. No ensaio, as respostas levaram de 1 a 14 segundos.
- Se a vaga for ocupada entre a proposta e o aceite, o aviso é do servidor. A assistente volta a conduzir na mensagem seguinte.
