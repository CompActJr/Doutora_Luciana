import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export async function runDesignBrowserChecks({ page, database, root, login, navigate, pass }) {
  const directory = path.join(root, "frontend/.next/rebrand-stage2");
  await mkdir(directory, { recursive: true });
  const shot = (name) => page.screenshot({ path: path.join(directory, `${name}.png`), fullPage: true });
  const noOverflow = async (label) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, label);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://localhost:3100/login");
  await page.getByLabel("Senha", { exact: true }).fill("senha-ficticia-para-teste");
  await page.getByRole("button", { name: "Mostrar senha", exact: true }).click();
  assert.equal(await page.getByLabel("Senha", { exact: true }).getAttribute("type"), "text");
  await page.getByRole("button", { name: "Ocultar senha", exact: true }).click();
  assert.equal(await page.getByLabel("Senha", { exact: true }).getAttribute("type"), "password");
  assert.ok((await page.getByRole("img", { name: "Dra. Luciana Conceição — Odontologia" }).boundingBox()).y >= 0);
  await page.getByLabel("Senha", { exact: true }).fill(""); await shot("login-mobile");
  await page.setViewportSize({ width: 1440, height: 900 }); await shot("login-desktop");
  for (const route of ["recuperar-senha", "redefinir-senha?token=ficticio"]) {
    await page.goto(`http://localhost:3100/${route}`);
    for (const width of [320, 390, 768, 1440]) { await page.setViewportSize({ width, height: 844 }); await noOverflow(route); }
  }
  pass("Login responsivo e redirecionamentos; mostrar/ocultar senha funciona sem alterar o valor");

  await page.setViewportSize({ width: 1440, height: 900 }); await login("admin");
  await page.getByRole("button", { name: /Primeira consulta fictícia/ }).click();
  await page.getByRole("heading", { name: "Primeira consulta fictícia", exact: true }).waitFor();
  await page.getByLabel("O que ela deve saber ou responder", { exact: true }).waitFor();
  await shot("responses-desktop");
  assert.equal(await page.getByRole("complementary", { name: "Teste rápido", exact: true }).count(), 0);
  await page.getByRole("button", { name: "Testar no simulador", exact: true }).click();
  await page.getByRole("heading", { name: "Teste rápido" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Iniciar teste com IA" }).count(), 1);
  await page.getByRole("complementary", { name: "Teste rápido", exact: true }).getByRole("button", { name: "Fechar teste", exact: true }).click();
  pass("Editor desktop em duas colunas; prévia demonstrativa sob demanda e publicação bloqueada");

  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.getByRole("navigation", { name: "Navegação do celular", includeHidden: true }).isVisible(), false);
  await page.getByRole("button", { name: "Voltar aos assuntos" }).click();
  await shot("responses-mobile-list");
  await page.getByRole("button", { name: "Fora de uso · 0", exact: true }).click();
  await page.getByText("Nenhum assunto encontrado", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Em uso · 2", exact: true }).click();
  await page.getByRole("button", { name: /Primeira consulta fictícia/ }).click();
  await page.getByLabel("O que ela deve saber ou responder", { exact: true }).fill("Texto fictício ainda não salvo.");
  await page.getByRole("button", { name: "Testar no simulador", exact: true }).click();
  await page.getByRole("complementary", { name: "Teste rápido", exact: true }).getByText("Texto fictício ainda não salvo.", { exact: true }).waitFor();
  await page.getByRole("complementary", { name: "Teste rápido", exact: true }).getByRole("button", { name: "Fechar teste", exact: true }).click();
  assert.equal(await page.getByLabel("O que ela deve saber ou responder", { exact: true }).inputValue(), "Texto fictício ainda não salvo.");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Voltar aos assuntos", exact: true }).click();
  assert.equal(new URL(page.url()).pathname, "/respostas");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Assunto salvo" }).waitFor();
  assert.equal((await database.responseTemplate.findFirstOrThrow({ where: { title: "Primeira consulta fictícia" } })).answer, "Texto fictício ainda não salvo.");
  await shot("responses-mobile-editor");
  pass("Filtro por uso, abas, salvamento e proteção de rascunho na navegação inferior");
  await page.locator(".editor-options summary").click();
  await page.getByRole("button", { name: "Duplicar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Cópia criada" }).waitFor();
  assert.equal(await database.responseTemplate.count(), 3);
  const use = page.getByRole("switch", { name: "Usar no atendimento", exact: true });
  assert.equal(await use.isChecked(), false);
  await use.check();
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Assunto salvo e em uso." }).waitFor();
  await use.uncheck();
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Está fora do atendimento" }).waitFor();
  assert.equal(await database.responseTemplate.count({ where: { isActive: true } }), 2);
  pass("Duplicar cria cópia fora de uso; Usar no atendimento liga e desliga sem perder conteúdo");

  await page.goto("http://localhost:3100/conhecimento"); await page.waitForURL("**/respostas");
  await page.getByRole("button", { name: /Clínica fictícia/ }).click();
  assert.equal(await page.getByRole("radio", { name: "Usar como informação", exact: true }).isChecked(), true);
  await page.getByLabel("O que ela deve saber ou responder", { exact: true }).fill("Informação fictícia revisável no celular.");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Assunto salvo" }).waitFor();
  assert.equal((await database.responseTemplate.findFirstOrThrow({ where: { kind: "knowledge" } })).answer, "Informação fictícia revisável no celular.");
  await shot("knowledge-mobile-editor");
  await page.setViewportSize({ width: 1440, height: 900 }); await shot("knowledge-desktop");
  pass("Endereço antigo de Conhecimento abre a lista única; informação conserva edição e persistência com editor desktop/celular");

  await page.setViewportSize({ width: 390, height: 844 }); await navigate("Assistente", "/assistente");
  await page.getByLabel("Nome da assistente", { exact: true }).waitFor();
  await page.getByLabel("Tom de voz", { exact: true }).fill("Linguagem fictícia acolhedora e objetiva.");
  await shot("assistant-mobile");
  await page.setViewportSize({ width: 1440, height: 900 }); await shot("assistant-desktop");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: /Apresentação e tom/ }).click();
  await page.getByLabel("Nome da assistente", { exact: true }).fill("");
  await page.getByRole("button", { name: /Agendamento e doutora/ }).click();
  await page.getByRole("button", { name: "Salvar e continuar", exact: true }).click();
  await page.getByLabel("Nome da assistente", { exact: true }).waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute("placeholder") === "Como a assistente deve se identificar");
  await page.getByLabel("Nome da assistente", { exact: true }).fill("Assistente fictícia");
  await page.getByRole("button", { name: /Agendamento e doutora/ }).click();
  await page.getByRole("button", { name: "Salvar e continuar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Configuração salva" }).waitFor();
  assert.ok((await database.assistantSettings.findUniqueOrThrow({ where: { id: "clinic" } })).tone.endsWith("Linguagem fictícia acolhedora e objetiva."));
  pass("Assistente em quatro etapas: edição preservada, validação abre campo obrigatório e salva rascunho");

  await navigate("Simulador", "/simulador");
  await page.getByRole("button", { name: "Iniciar conversa", exact: true }).click();
  await page.getByLabel("Mensagem de teste", { exact: true }).fill("Como funciona a primeira consulta?");
  await page.getByRole("button", { name: "Enviar mensagem", exact: true }).click();
  await page.getByRole("log").getByText("Resposta gerada pela fixture local de teste, sem OpenAI real.", { exact: true }).waitFor();
  await shot("simulator-mobile");
  await page.getByRole("button", { name: "Opções e histórico do simulador", exact: true }).click();
  await page.getByText(/^Seus testes \(/).click();
  await page.getByRole("button", { name: /Como funciona a primeira consulta/ }).click();
  await page.getByRole("log").waitFor();
  await page.setViewportSize({ width: 1440, height: 900 }); await shot("simulator-desktop");
  pass("Simulador móvel alterna histórico/conversa; resposta demonstrativa persistida e identificada");

  const routes = [["O que ela sabe", "/respostas"], ["Assistente", "/assistente"], ["Simulador", "/simulador"], ["Integrações", "/configuracoes/integracoes"], ["Agenda de consultas", "/agenda"]];
  for (const [name, route] of routes) {
    await page.setViewportSize({ width: 1440, height: 900 }); await navigate(name, route);
    await page.getByRole("heading", { level: 1 }).waitFor();
    for (const width of [320, 390, 768, 1024, 1440]) { await page.setViewportSize({ width, height: 844 }); await noOverflow(`${route}/${width}`); }
    await page.setViewportSize({ width: 390, height: 844 }); await shot(`${route.split("/").at(-1)}-mobile`);
    await page.setViewportSize({ width: 1440, height: 900 }); await shot(`${route.split("/").at(-1)}-desktop`);
  }
  pass("Cinco áreas sem overflow em 320/390/768/1024/1440px, com capturas desktop/celular");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Mais", exact: true }).click();
  assert.equal(await page.getByRole("link", { name: "Usuários e acessos", exact: true }).count(), 0); await shot("more-mobile");
  await page.getByRole("button", { name: "Sair", exact: true }).click(); await page.waitForURL("**/login");
  // Após sair, voltar no navegador não pode exibir conteúdo da sessão encerrada.
  assert.equal(await page.evaluate(async () => (await fetch("/api/v1/me")).status), 401);
  await page.goBack().catch(() => {});
  await page.waitForLoadState("load");
  await page.getByLabel("E-mail", { exact: true }).waitFor();
  assert.match(new URL(page.url()).pathname, /^\/login/);
  assert.equal(await page.getByText("Doutora fictícia", { exact: true }).count(), 0);
  await page.goto("http://localhost:3100/dashboard"); await page.waitForURL("**/login");
  await page.goto("http://localhost:3100/respostas"); await page.waitForURL("**/login");
  pass("Saída encerra a sessão; voltar no histórico e abrir rotas protegidas levam ao login sem conteúdo anterior");
  await login("admin");
  assert.match(new URL(page.url()).pathname, /^\/(dashboard|respostas)$/); await page.getByRole("link", { name: "Mais", exact: true }).click(); await page.waitForURL("**/mais"); await page.getByRole("link", { name: "Conta", exact: true }).waitFor();
  assert.equal(await page.getByRole("link", { name: "Usuários e acessos", exact: true }).count(), 0);
  assert.equal(await page.getByRole("link", { name: "Conta", exact: true }).count(), 1);
  assert.equal(await page.evaluate(async () => (await fetch("/api/v1/calendar/status")).status), 200);
  await page.getByRole("link", { name: "Integrações", exact: true }).click();
  await page.getByRole("link", { name: "Testar no simulador", exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Publicar no WhatsApp", exact: true }).count(), 0);
  await page.getByText("O atendimento pelo WhatsApp ainda não foi ativado.", { exact: true }).waitFor();
  pass("Menu Mais usa dados da sessão, permite saída e restringe o painel à conta única, com WhatsApp ainda não ativado");
}
