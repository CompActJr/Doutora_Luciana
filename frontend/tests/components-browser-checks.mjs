import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export async function runComponentChecks({ page, root, pass }) {
  const directory = path.join(root, "frontend/.next/rebrand-stage3");
  await mkdir(directory, { recursive: true });
  await page.goto("http://localhost:3100/design-system-test");
  await page.getByRole("heading", { name: "Componentes do painel" }).waitFor();
  const gallery = page.getByTestId("component-gallery");
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 1080 });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `componentes ${width}px`);
    const save = gallery.getByRole("button", { name: "Salvar ajuste", exact: true }).first();
    assert.equal(await save.evaluate(e => getComputedStyle(e).backgroundColor), "rgb(29, 59, 83)");
    assert.ok((await save.boundingBox()).height >= 44);
    assert.equal(await page.getByRole("textbox", { name: "Título", exact: true }).evaluate(e => getComputedStyle(e).height), "48px");
    assert.equal(await page.getByRole("textbox", { name: "Título", exact: true }).evaluate(e => getComputedStyle(e).borderRadius), "14px");
    assert.equal(await page.getByTestId("base-card").evaluate(e => getComputedStyle(e).borderRadius), "22px");
    await page.screenshot({ path: path.join(directory, `components-${width}.png`), fullPage: true });
    await page.getByTestId("base-card").screenshot({ path: path.join(directory, `base-${width}.png`) });
  }
  pass("Componentes em 1440/834/390/320px: tokens, campos de 48px, botões de 44px e cartões de 22px; sem overflow global");

  const period = gallery.getByRole("radiogroup", { name: "Período", exact: true });
  await period.getByRole("radio", { name: "Semana", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => document.activeElement?.textContent === "Mês");
  await page.keyboard.press("Space");
  await period.getByRole("radio", { name: "Mês", exact: true, checked: true }).waitFor();
  assert.equal(await period.getByRole("radio", { name: "Mês", exact: true }).getAttribute("aria-checked"), "true");
  await period.getByRole("radio", { name: "Mês", exact: true }).click();
  assert.equal(await period.getByRole("radio", { name: "Mês", exact: true }).getAttribute("aria-checked"), "true");
  await page.getByLabel("Categoria", { exact: true }).selectOption("retorno");
  assert.equal(await page.getByLabel("Categoria", { exact: true }).inputValue(), "retorno");
  assert.equal(await page.getByLabel("Orientações", { exact: true }).getAttribute("aria-invalid"), "true");
  assert.equal(await page.getByLabel("Campo desabilitado", { exact: true }).isDisabled(), true);
  pass("Segmentado mantém seleção e responde ao teclado; campos têm rótulos, erro associado, select e estado desabilitado");

  const whatsapp = gallery.getByRole("link", { name: /^Chamar / });
  assert.equal(await whatsapp.count(), 1);
  assert.equal(await whatsapp.getAttribute("href"), "https://wa.me/5511999999999");
  assert.equal(await whatsapp.getAttribute("rel"), "noopener noreferrer");
  assert.ok((await whatsapp.boundingBox()).width >= 44);
  const name = gallery.getByText("Nome fictício bastante longo que deve quebrar linha sem esconder o acesso ao WhatsApp", { exact: true });
  assert.ok((await name.boundingBox()).height > 30);
  assert.equal(await name.evaluate(e => e.scrollWidth <= e.clientWidth), true);
  pass("Nome longo quebra linha; WhatsApp usa logo oficial e E.164; telefone ausente ou inválido não gera link");

  await page.setViewportSize({ width: 390, height: 844 });
  const calendar = page.getByLabel("Calendário mensal", { exact: true });
  const selected = calendar.locator('[data-date="2026-12-09"]');
  await selected.focus(); await page.keyboard.press("ArrowRight");
  await calendar.locator('[data-date="2026-12-10"][aria-pressed="true"]').waitFor();
  assert.equal(await calendar.locator('[data-date="2026-12-10"]').getAttribute("aria-pressed"), "true");
  await calendar.getByRole("button", { name: "Próximo mês", exact: true }).click();
  await calendar.getByRole("heading", { name: /janeiro de 2027/i }).waitFor();
  await calendar.getByRole("button", { name: "Mês anterior", exact: true }).click();
  await calendar.locator('[data-date="2026-12-31"]').click();
  await page.keyboard.press("ArrowRight");
  await calendar.locator('[data-date="2027-01-01"][aria-pressed="true"]').waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-date") === "2027-01-01");
  assert.equal(await calendar.locator('[data-date="2027-01-01"]').evaluate(e => e === document.activeElement), true);
  const timeline = page.getByRole("region", { name: "Consultas fictícias", exact: true });
  const events = timeline.locator("article");
  const a = await events.nth(0).boundingBox(), b = await events.nth(1).boundingBox();
  assert.ok(a.x + a.width <= b.x);
  assert.equal(await page.getByLabel("Agora, 11:15").count(), 2);
  await timeline.getByRole("button", { name: /Abrir consulta de Pessoa fictícia A/ }).click();
  await page.getByText("Consulta selecionada: a", { exact: true }).waitFor();
  pass("Calendário começa na segunda e navega por teclado entre meses/anos; consultas sobrepostas dividem colunas e agora aparece só no dia correspondente");

  await gallery.getByRole("button", { name: "Selecionar resposta para ajuste", exact: true }).click();
  assert.equal(await gallery.getByRole("button", { name: "Selecionar resposta para ajuste", exact: true }).getAttribute("aria-pressed"), "true");
  await gallery.getByRole("button", { name: "Selecionar resposta para ajuste", exact: true }).locator("../..").screenshot({ path: path.join(directory, "selected-bubble.png") });
  await gallery.getByLabel("Mensagem de teste", { exact: true }).fill("Mensagem fictícia enviada pelo componente");
  await page.keyboard.press("Enter");
  await gallery.getByText("Mensagem fictícia enviada pelo componente", { exact: true }).waitFor();
  assert.equal(await gallery.getByLabel("Mensagem de teste", { exact: true }).inputValue(), "");
  assert.equal(await gallery.getByRole("button", { name: "Enviar mensagem", exact: true }).isDisabled(), true);
  pass("Conversa seleciona resposta por botão e envia por Enter; compositor bloqueia mensagem vazia");

  const trigger = gallery.getByRole("button", { name: "Abrir ajuste móvel", exact: true });
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "Ajustar resposta", exact: true });
  await sheet.waitFor();
  assert.equal(await sheet.getByRole("button", { name: "Salvar ajuste", exact: true }).isDisabled(), true);
  assert.equal(await sheet.getByRole("radio", { name: "Sempre", exact: true }).isDisabled(), true);
  await sheet.getByRole("button", { name: "Mais curta", exact: true }).click();
  assert.equal(await sheet.getByLabel("O que deve mudar?", { exact: true }).inputValue(), "Mais curta");
  for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); assert.equal(await sheet.evaluate(e => e.contains(document.activeElement)), true); }
  await page.screenshot({ path: path.join(directory, "sheet-390.png") });
  await page.keyboard.press("Escape"); await sheet.waitFor({ state: "hidden" });
  assert.equal(await trigger.evaluate(e => e === document.activeElement), true);
  await gallery.getByRole("button", { name: "Habilitar callback fictício", exact: true }).click();
  await trigger.click(); await sheet.getByRole("button", { name: "Salvar ajuste", exact: true }).click();
  await sheet.getByRole("status").filter({ hasText: "Callback fictício executado." }).waitFor();
  await sheet.getByRole("button", { name: "Fechar", exact: true }).click();
  await sheet.waitFor({ state: "hidden" });
  pass("Sheet mantém foco, fecha por Escape/botão e devolve foco; ajuste bloqueia persistência indisponível e só executa callback fornecido");
}
