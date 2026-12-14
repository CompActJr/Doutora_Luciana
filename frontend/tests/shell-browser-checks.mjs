import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export async function navigatePanel(page, pathname) {
  const mobile = page.viewportSize().width < 768;
  const nav = page.getByRole("navigation", { name: mobile ? "Navegação do celular" : "Navegação principal", exact: true });
  if (["/respostas", "/conhecimento", "/assistente"].includes(pathname)) {
    const attendance = page.locator('nav[aria-label="Áreas de atendimento"]');
    if (await attendance.count() && !await attendance.isVisible()) await page.getByRole("button", { name: /Voltar aos modelos|Voltar às informações/ }).click();
    if (!await page.getByRole("navigation", { name: "Áreas de atendimento" }).count()) {
      await nav.getByRole("link", { name: "Atendimento", exact: true }).click();
      await page.waitForURL("**/respostas");
    }
    await page.getByRole("navigation", { name: "Áreas de atendimento" }).locator(`a[href="${pathname}"]`).click();
  } else if (pathname === "/configuracoes/integracoes" && mobile) {
    await nav.getByRole("link", { name: "Mais", exact: true }).click();
    await page.waitForURL("**/mais");
    await page.getByRole("navigation", { name: "Mais opções" }).getByRole("link", { name: "Integrações", exact: true }).click();
  } else if (pathname === "/simulador" && !mobile) {
    // A rota direta continua disponível; no desktop o teste principal fica no Início.
    await page.goto("http://localhost:3100/simulador");
  } else {
    await nav.locator(`a[href="${pathname}"]`).click();
  }
  await page.waitForURL(`**${pathname}`);
}

export async function runShellChecks({ page, database, root, login, pass }) {
  const directory = path.join(root, "frontend/.next/rebrand-stage2");
  await mkdir(directory, { recursive: true });
  await page.goto("http://localhost:3100/configuracoes/versoes");
  await page.waitForURL("**/login");
  pass("Rota antiga de versões continua protegida sem sessão");
  await login("admin");
  await page.goto("http://localhost:3100/dashboard");
  await page.getByRole("heading", { name: /^Olá, Dra\. Luciana(?: Conceição)?$/ }).waitFor();
  await page.evaluate(() => localStorage.setItem("dra.sidebar.collapsed", "true"));
  await page.reload();
  assert.equal(await page.locator(".panel-sidebar, .sidebar-toggle, [data-sidebar-collapsed]").count(), 0);
  for (const width of [320, 390, 767, 768, 834, 1024, 1279, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const mobile = width < 768;
    const top = page.getByRole("navigation", { name: "Navegação principal", exact: true });
    const bottom = page.getByRole("navigation", { name: "Navegação do celular", exact: true });
    assert.equal(await top.isVisible(), !mobile);
    assert.equal(await bottom.isVisible(), mobile);
    assert.equal(await page.locator('img[src="/brand/wordmark-marinho.png"]').isVisible(), width >= 1280);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `shell ${width}px`);
    const frame = await page.locator(".app-frame").boundingBox();
    assert.ok(frame.width <= 1400);
    assert.equal(await page.locator(".app-frame").evaluate(e => getComputedStyle(e).backgroundColor), "rgb(247, 244, 238)");
    if (mobile) {
      assert.deepEqual(await bottom.getByRole("link").allTextContents(), ["Início", "Agenda", "Atendimento", "Simulador", "Mais"]);
      const bounds = await bottom.boundingBox();
      assert.equal(bounds.height, 68); assert.equal(bounds.x, 12); assert.equal(bounds.width, width - 24);
      assert.equal(bounds.y + bounds.height, 888);
      for (const link of await bottom.getByRole("link").all()) {
        const hit = await link.boundingBox(); assert.ok(hit.width >= 44 && hit.height >= 44);
      }
    } else {
      assert.deepEqual(await top.getByRole("link").allTextContents(), ["Início", "Agenda", "Atendimento", "Integrações"]);
      assert.equal(await page.locator(".app-frame").evaluate(e => getComputedStyle(e).borderRadius), "32px");
    }
    if ([390, 834, 1440].includes(width)) {
      await page.setViewportSize({ width, height: width === 390 ? 1080 : width === 834 ? 1500 : 1260 });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(directory, `shell-${width}.png`) });
    }
  }
  pass("Shell em 10 larguras: limite 1400px, corte 768px, wordmark só no desktop, barra 68px e alvos de toque acessíveis");

  await page.setViewportSize({ width: 1440, height: 900 });
  const bell = page.getByRole("button", { name: "Notificações", exact: true });
  await bell.focus(); await page.keyboard.press("Enter");
  await page.getByText("Notificações indisponíveis no momento.", { exact: true }).waitFor();
  assert.equal(await bell.getAttribute("aria-expanded"), "true");
  await page.keyboard.press("Escape");
  assert.equal(await bell.getAttribute("aria-expanded"), "false");
  assert.equal(await bell.evaluate(e => e === document.activeElement), true);
  await bell.click(); await page.getByRole("heading", { level: 1 }).click();
  assert.equal(await bell.getAttribute("aria-expanded"), "false");
  await page.goto("http://localhost:3100/dashboard");
  await page.keyboard.press("Tab");
  assert.equal(await page.getByRole("link", { name: "Ir para o conteúdo" }).evaluate(e => e === document.activeElement), true);
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#panel-content").evaluate(e => e === document.activeElement), true);
  pass("Sino informa indisponibilidade sem avisos fictícios; teclado, Escape, clique externo e atalho para o conteúdo funcionam");

  await navigatePanel(page, "/respostas");
  await page.getByRole("button", { name: /Primeira consulta fictícia/ }).click();
  const title = page.getByLabel("Título do modelo", { exact: true });
  await title.fill("Edição fictícia não salva");
  for (const link of [
    page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Agenda", exact: true }),
    page.getByRole("navigation", { name: "Áreas de atendimento" }).getByRole("link", { name: "Base de conhecimento", exact: true }),
    page.getByRole("link", { name: "Conta de Doutora fictícia", exact: true }),
  ]) {
    page.once("dialog", d => d.dismiss()); await link.click();
    assert.equal(new URL(page.url()).pathname, "/respostas");
    assert.equal(await title.inputValue(), "Edição fictícia não salva");
  }
  await title.fill("Primeira consulta fictícia");
  // O editor mantém o sinal de alteração até salvar/descartar, mesmo se o texto volta ao original.
  page.once("dialog", d => d.accept());
  for (const route of ["/conhecimento", "/assistente", "/respostas"]) {
    await navigatePanel(page, route);
    assert.equal(await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Atendimento", exact: true }).getAttribute("aria-current"), "page");
    assert.equal(await page.getByRole("navigation", { name: "Áreas de atendimento" }).locator(`a[href="${route}"]`).getAttribute("aria-current"), "page");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/agenda", "/simulador", "/respostas", "/mais", "/configuracoes/integracoes"]) {
    await navigatePanel(page, route);
    const href = route.startsWith("/configuracoes/") ? "/mais" : route;
    assert.equal(await page.getByRole("navigation", { name: "Navegação do celular" }).locator(`a[href="${href}"]`).getAttribute("aria-current"), "page");
  }
  pass("Rotas agrupadas em Atendimento e item ativo no celular; novos links preservam edições não salvas");

  const versionsBefore = await database.contentVersion.count();
  await page.goto("http://localhost:3100/configuracoes/versoes"); await page.waitForURL("**/dashboard");
  assert.equal(await database.contentVersion.count(), versionsBefore);
  assert.equal(await page.locator('a[href="/configuracoes/versoes"]').count(), 0);
  await navigatePanel(page, "/mais");
  await page.getByRole("link", { name: "Conta", exact: true }).click();
  await page.waitForURL("**/mais#conta");
  assert.equal(new URL(page.url()).hash, "#conta");
  await page.getByText("Doutora fictícia", { exact: true }).waitFor();
  await page.getByText("browser-admin@example.invalid", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Sair", exact: true }).waitFor();
  assert.equal(await page.getByRole("link", { name: /Versões|Usuários e acessos/ }).count(), 0);
  await page.screenshot({ path: path.join(directory, "more-390.png"), fullPage: true });
  pass("Versões redireciona sem alterar dados; Mais mostra Integrações, conta real da sessão e saída");
}
