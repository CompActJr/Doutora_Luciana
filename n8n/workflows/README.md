# Workflows

## Pacote completo adaptado — 15/12/2026

Dez exports em [completo/](completo/), com principal, limpeza, aviso e sete
subfluxos. Regras, conteúdo, vínculo do paciente e agenda selecionada vêm da API.
Instalação: `pnpm run n8n:setup:complete`; troca do webhook local de teste:
`pnpm run n8n:setup:complete -- --activate-test`. Não executar o instalador antigo
da Evolution para atualizar esse pacote. O principal, a limpeza e o aviso estão
publicados no ambiente local, restritos aos números autorizados de teste.
Subfluxos não têm gatilhos externos e os oito legados bloqueados são preservados.
Detalhes e evidências: [N8N_COMPLETO_AGENDAMENTO.md](../../docs/N8N_COMPLETO_AGENDAMENTO.md).

Desde 23/11/2026 há também um teste manual separado em [consultar-conteudo-ativo.json](consultar-conteudo-ativo.json): gatilho manual → leitura protegida da versão ativa no backend → resumo de status/versão/contagens. Configurar localmente com `pnpm run n8n:setup:local`; executar o ensaio isolado com `pnpm run test:n8n:local`. Token e associação de credencial não constam no export. O teste permanece inativo e não executa atendimento. Instruções e limites em [INTEGRACAO_N8N.md](../../docs/INTEGRACAO_N8N.md).

Base da equipe recebida em **13/11/2026**, revisada e importada no n8n local como **oito workflows inativos e bloqueados**. Arquivos individuais em [equipe/](equipe/); inventário e IDs locais em [equipe.manifest.json](equipe.manifest.json). Diagnóstico, evidências e sequência de integração em [../../docs/INTEGRACAO_N8N.md](../../docs/INTEGRACAO_N8N.md).

Os fluxos preservam o desenho e as sete referências internas, mas não executam atendimento: cada entrada termina em um nó de bloqueio; HTTP, Google, modelos de IA, memória e chamadas de ferramentas estão desabilitados. URLs/contatos/IDs privados, vínculos a credenciais e dados fixados foram removidos. O prompt original não foi versionado; deverá ser substituído pelos conteúdos revisados do painel.

Os originais permanecem em `backups/workflow-intake/2026-11-13/`, ignorados pelo Git. Não importar o ZIP original diretamente sobre a instância existente nem remover os bloqueios para testar com pacientes.

Para validar a cópia revisada, execute `pnpm run test:workflows`. Para refazer a preparação a partir dos JSONs originais privados: `node scripts/prepare-team-workflows.mjs <diretorio-privado>`. Esse comando sobrescreve apenas as cópias revisadas e o inventário; não importa nem ativa nada no n8n. Não é executado na instalação/inicialização.

O futuro subworkflow compartilhado entre simulador e WhatsApp ainda será implementado. Importação não comprova conexão externa, uso do painel pelo bot ou autorização de agendamento automático.

Antes de versionar uma exportação, remover dados de pacientes, amostras de execução, URLs privadas e credenciais embutidas. As credenciais do n8n não devem ser exportadas para este repositório.
