import assert from "node:assert/strict";
import path from "node:path";
import { mkdir } from "node:fs/promises";

export async function runMobileRebrandChecks({ page, database, root, pass }) {
  const directory = path.join(root, "frontend/.next/rebrand-stage9");
  await mkdir(directory, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Sem overflow: ${page.url()}`);
  const shot = async name => { await page.evaluate(() => document.fonts.ready); await noOverflow(); await page.screenshot({ path: path.join(directory, `${name}-390.png`), fullPage: true, style: "nextjs-portal { display: none !important; }" }); };
  const guest = await page.context().browser().newContext({ viewport: { width: 390, height: 844 } });
  try {
    const login = await guest.newPage();
    await login.goto("http://localhost:3100/login");
    await login.getByRole("button", { name: "Entrar", exact: true }).waitFor();
    await login.evaluate(() => document.fonts.ready);
    await login.screenshot({ path: path.join(directory, "login-390.png"), fullPage: true, style: "nextjs-portal { display: none !important; }" });
  } finally { await guest.close(); }
  for (const [route, name, ready] of [
    ["/dashboard", "inicio", "Olá, Dra. Luciana"],
    ["/agenda", "agenda", "Agenda"],
    ["/respostas", "atendimento", "Atendimento"],
    ["/assistente", "assistente", "Atendimento"],
    ["/configuracoes/integracoes", "integracoes", "Integrações"],
    ["/mais", "mais", "Mais"],
  ]) {
    await page.goto(`http://localhost:3100${route}`);
    await page.getByRole("heading", { name: ready, exact: true }).waitFor();
    if (route === "/dashboard") await page.getByText("Conexão com Google Agenda indisponível.", { exact: true }).waitFor();
    if (route === "/agenda") await page.getByText("A conexão com o Google Agenda ainda não está disponível.", { exact: true }).waitFor();
    if (route === "/respostas") await page.getByRole("button", { name: /Primeira consulta fictícia|Orientação fictícia sobre valores/ }).first().waitFor();
    if (route === "/assistente") await page.getByRole("button", { name: "Salvar e continuar", exact: true }).waitFor();
    if (route === "/configuracoes/integracoes") await page.getByText("fixture-browser-no-external-ai", { exact: true }).waitFor();
    await page.locator(".app-bottom-nav").waitFor();
    await shot(name);
  }
  pass("Telas móveis em 390px: login, início, agenda, atendimento, assistente, integrações e Mais sem overflow");

  await page.goto("http://localhost:3100/respostas");
  await page.getByRole("button", { name: /Primeira consulta fictícia|Orientação fictícia sobre valores/ }).first().click();
  await page.getByRole("button", { name: "Voltar aos assuntos", exact: true }).waitFor();
  await page.locator(".app-bottom-nav").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".app-bottom-nav").isVisible(), false);
  const save = await page.getByRole("button", { name: "Salvar", exact: true }).boundingBox();
  assert.ok(save.height >= 44 && save.y + save.height <= 844);
  await shot("editar-resposta");
  const answer = page.getByLabel("O que ela deve saber ou responder", { exact: true });
  const original = await answer.inputValue();
  await answer.fill("Alteração móvel não salva.");
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("button", { name: "Voltar aos assuntos", exact: true }).click();
  assert.equal(await answer.inputValue(), "Alteração móvel não salva.");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Descartar", exact: true }).click();
  assert.equal(await answer.inputValue(), original);
  await page.getByRole("button", { name: "Voltar aos assuntos", exact: true }).click();
  await page.locator(".app-bottom-nav").waitFor();
  pass("Editor móvel ocupa a tela, mantém Salvar visível e protege alterações ao voltar");

  await page.goto("http://localhost:3100/simulador");
  await page.getByText("Clique em cima de qualquer mensagem do Bot para alterar o comportamento", { exact: true }).waitFor();
  assert.equal(await page.getByRole("radio", { name: "Ajustar respostas", exact: true }).count(), 0);
  await page.getByRole("button", { name: "Iniciar conversa", exact: true }).click();
  await page.getByLabel("Mensagem de teste", { exact: true }).fill("Como funciona a primeira consulta?");
  await page.getByRole("button", { name: "Enviar mensagem", exact: true }).click();
  const message = page.getByRole("button", { name: "Selecionar resposta para ajuste", exact: true });
  await message.click();
  const sheet = page.getByRole("dialog", { name: "Ajustar resposta", exact: true });
  await sheet.waitFor();
  assert.equal(await sheet.getAttribute("data-side"), "bottom");
  assert.equal(await page.evaluate(() => document.querySelector('[role="dialog"]').contains(document.activeElement)), true);
  await sheet.getByRole("button", { name: "Não informar valores", exact: true }).click();
  // Espera o texto escolhido chegar ao campo antes do Escape (evita corrida intermitente).
  await page.waitForFunction(() => /Não informe preços/.test(document.querySelector('[role="dialog"] textarea')?.value ?? ""));
  page.once("dialog", dialog => dialog.dismiss());
  await page.keyboard.press("Escape");
  assert.equal(await sheet.isVisible(), true);
  assert.match(await sheet.getByLabel("O que deve mudar?", { exact: true }).inputValue(), /Não informe preços/);
  await page.screenshot({ path: path.join(directory, "simulador-ajuste-390.png") });
  const before = await database.assistantBehaviorRule.count();
  await sheet.getByRole("button", { name: "Salvar ajuste", exact: true }).click();
  await sheet.getByRole("status").filter({ hasText: "Regra salva" }).waitFor();
  assert.equal(await database.assistantBehaviorRule.count(), before + 1);
  await sheet.getByRole("button", { name: "Fechar", exact: true }).click();
  await sheet.waitFor({ state: "hidden" });
  await noOverflow();
  await message.click();
  await sheet.getByRole("radio", { name: "Só esta", exact: true }).click();
  await sheet.getByRole("button", { name: "Gerar proposta com IA", exact: true }).waitFor();
  await page.screenshot({ path: path.join(directory, "simulador-so-esta-390.png") });
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  await shot("simulador");
  pass("Sheet inferior acessível: foco, Escape com confirmação, regra persistida e alternativa de proposta sem chamada externa");

  await page.getByRole("button", { name: "Opções e histórico do simulador", exact: true }).click();
  await page.getByText(/^Seus testes \(/).click();
  await page.getByRole("button", { name: /Como funciona a primeira consulta/ }).first().click();
  await page.getByRole("log").getByText("Hoje", { exact: true }).waitFor();
  await page.getByLabel("Mensagem de teste", { exact: true }).fill(`Como funciona a primeira consulta? ${"Contexto fictício. ".repeat(60)}`);
  await page.getByRole("button", { name: "Enviar mensagem", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('input[aria-label="Mensagem de teste"]')?.value === "");
  const log = page.getByRole("log");
  assert.ok(await log.evaluate(element => element.scrollHeight > element.clientHeight), "Conversa longa deve rolar dentro do histórico");
  await page.setViewportSize({ width: 390, height: 500 });
  const composer = await page.getByLabel("Mensagem de teste", { exact: true }).boundingBox();
  assert.ok(composer.y >= 0 && composer.y + composer.height <= 500 - 80, "Campo acessível com viewport reduzida");
  for (const width of [320, 390, 767, 834]) {
    await page.setViewportSize({ width, height: 844 });
    await noOverflow();
  }
  pass("Histórico persistido, conversa longa com rolagem interna, campo em viewport reduzida e layout de 320px a tablet");
  await page.setViewportSize({ width: 390, height: 844 });
  const field = page.getByLabel("Mensagem de teste", { exact: true });
  await page.locator('form[aria-label="Enviar mensagem de teste"][aria-busy="false"]').waitFor();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const requests = [];
  const pathPattern = "**/simulations/*/messages";
  await page.route(pathPattern, async route => {
    requests.push(route.request().postDataJSON().content);
    const response = await route.fetch();
    const json = await response.json();
    json.simulation.messages.at(-1).calendarConfirmation = { name: "Agenda fictícia", timeZone: "America/Sao_Paulo" };
    await gate;
    await route.fulfill({ response, json });
  });
  try {
    for (const content of ["Marcar consulta", "Sim"]) {
      await field.fill(content);
      await field.press("Enter");
      await log.getByText(content, { exact: true }).waitFor();
    }
  } finally { release(); }
  await log.getByText("Confirmar altera o Google Agenda.", { exact: true }).waitFor();
  assert.equal(await field.inputValue(), "Sim");
  assert.deepEqual(requests, ["Marcar consulta"]);
  await page.unroute(pathPattern);
  await field.fill("");
  pass("Mensagem anterior à proposta volta ao campo e não confirma a agenda");
}
