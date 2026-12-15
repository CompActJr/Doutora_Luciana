import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { contrastRatio, hexColor, parseColor, scanContrast } from "./contrast.mjs";

export function contrastSink() { return { failures: [], unknown: [], scanned: [] }; }

export async function collectContrast(page, label, sink) {
  await page.waitForTimeout(150);
  const result = await scanContrast(page);
  sink.scanned.push({ label, combinations: result.results.length });
  for (const item of result.results) if (item.ratio < item.required) sink.failures.push({ label, ...item });
  for (const item of result.unknown) sink.unknown.push({ label, ...item });
  const selection = result.selection;
  if (selection.color && selection.background) {
    const ratio = contrastRatio(parseColor(selection.color), parseColor(selection.background));
    if (ratio < 4.5) sink.failures.push({ label, kind: "seleção", ratio, required: 4.5, fg: selection.color, bg: selection.background, text: "::selection", where: "body" });
  }
}

export async function assertContrast(sink, file) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ generatedAt: new Date().toISOString(), ...sink }, null, 2));
  assert.ok(sink.scanned.every((item) => item.combinations > 0), "a varredura deve encontrar textos em todas as telas");
  assert.deepEqual(sink.failures, [], `Contraste insuficiente:\n${sink.failures.map((item) => `${item.label} · ${item.kind} "${item.text}" ${item.ratio}:1 < ${item.required} · ${item.fg} sobre ${item.bg} · ${item.where}`).join("\n")}`);
  return sink.scanned.reduce((sum, item) => sum + item.combinations, 0);
}

// Varre as combinações de cor efetivamente renderizadas (cor computada, fundos
// herdados, transparências e opacidade) nas telas principais. Elementos
// desabilitados ficam fora do critério de 4,5:1, como prevê a WCAG.
export async function runContrastChecks({ page, root, pass }) {
  // Calibração do cálculo com valores conhecidos antes de confiar na varredura.
  assert.equal(Math.round(contrastRatio(hexColor("#000000"), hexColor("#FFFFFF")) * 100) / 100, 21);
  assert.equal(Math.round(contrastRatio(hexColor("#6B7783"), hexColor("#FFFFFF")) * 100) / 100, 4.57);
  assert.equal(Math.round(contrastRatio(hexColor("#6B7783"), hexColor("#F7F4EE")) * 100) / 100, 4.17);

  const sink = contrastSink();
  const scan = (label) => collectContrast(page, label, sink);
  const go = async (pathname, heading = true) => { await page.goto(`http://localhost:3100${pathname}`); if (heading) await page.getByRole("heading", { level: 1 }).first().waitFor(); await page.evaluate(() => document.fonts.ready); };

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    const at = (name) => `${name} ${width}px`;
    await go("/dashboard"); await scan(at("Início"));

    await go("/respostas");
    await page.locator('[aria-label="Assuntos cadastrados"] li button').first().waitFor();
    await scan(at("Respostas lista"));
    await page.locator('[aria-label="Assuntos cadastrados"] li button').first().click();
    await page.getByLabel("Assunto", { exact: true }).waitFor();
    await scan(at("Respostas editor"));
    await page.getByRole("button", { name: "Testar no simulador", exact: true }).click();
    await page.getByRole("complementary", { name: "Teste rápido", exact: true }).waitFor();
    await scan(at("Respostas teste rápido"));
    if (width < 768) {
      // Teste rápido em tela cheia no celular: alvos de 44px, foco visível e
      // ordem de teclado começando pelo fechamento.
      const panel = page.getByRole("complementary", { name: "Teste rápido", exact: true });
      const targets = await panel.locator("button:visible").evaluateAll((buttons) => buttons.map((button) => { const rect = button.getBoundingClientRect(); return { name: button.getAttribute("aria-label") || button.textContent.trim(), width: rect.width, height: rect.height }; }));
      assert.ok(targets.length >= 3);
      for (const target of targets) assert.ok(target.width >= 44 && target.height >= 44, `alvo ${target.name}: ${target.width}x${target.height}`);
      // O painel não é um diálogo modal e não move o foco ao abrir
      // (comportamento anterior, registrado como limite). A partir do
      // fechamento, a ordem de teclado segue Fechar → Recomeçar e o foco por
      // teclado fica visível.
      await panel.getByRole("button", { name: "Fechar teste", exact: true }).focus();
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Recomeçar teste");
      await page.keyboard.press("Shift+Tab");
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Fechar teste");
      assert.equal(await page.evaluate(() => document.activeElement.matches(":focus-visible")), true);
      assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), "none");
    }
    await page.getByRole("complementary", { name: "Teste rápido", exact: true }).getByRole("button", { name: "Fechar teste", exact: true }).click();
    if (width === 1440) {
      await page.getByRole("button", { name: "Novo assunto", exact: true }).first().click();
      await page.getByPlaceholder("Ex.: Endereço", { exact: true }).waitFor();
      await scan(at("Respostas novo item (placeholders)"));
    }

    await page.route("**/api/v1/responses?*", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
    await go("/respostas");
    await page.getByRole("alert").first().waitFor();
    await scan(at("Respostas erro da lista"));
    await page.unroute("**/api/v1/responses?*");

    await go("/assistente");
    await page.getByLabel("Nome da assistente", { exact: true }).waitFor();
    for (let step = 0; step < 4; step++) {
      await page.getByRole("navigation", { name: "Etapas da assistente" }).getByRole("button").nth(step).click();
      await scan(at(`Assistente etapa ${step + 1}`));
    }

    await go("/simulador", false); await page.waitForLoadState("networkidle"); await scan(at("Simulador"));
    // Conversa demonstrativa (fundo de conversa) e painel/Sheet de ajuste: no
    // desktop pelo simulador do Início, no celular pela rota do simulador.
    if (width >= 768) { await go("/dashboard"); await page.getByRole("button", { name: "Iniciar conversa", exact: true }).waitFor(); }
    await page.getByRole("button", { name: "Iniciar conversa", exact: true }).click();
    await page.getByLabel("Mensagem de teste", { exact: true }).fill("Como funciona a primeira consulta?");
    await page.getByRole("button", { name: "Enviar mensagem", exact: true }).click();
    await page.waitForFunction(() => { const input = document.querySelector('input[aria-label="Mensagem de teste"]'); return input && input.value === "" && !input.disabled; });
    await scan(at("Simulador conversa"));
    await page.getByRole("button", { name: "Selecionar resposta para ajuste", exact: true }).first().click();
    if (width < 768) { await page.getByRole("dialog", { name: "Ajustar resposta", exact: true }).waitFor(); await scan(at("Simulador ajuste em Sheet")); await page.keyboard.press("Escape"); }
    else { await page.getByRole("button", { name: "Salvar ajuste", exact: true }).waitFor(); await scan(at("Início conversa e ajuste")); }
    await go("/agenda", false); await page.waitForLoadState("networkidle"); await scan(at("Agenda"));
    await go("/configuracoes/integracoes"); await scan(at("Integrações"));
    await go("/mais"); await scan(at("Mais"));
  }

  const anonymous = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const loginPage = await anonymous.newPage();
  try {
    for (const width of [1440, 390]) {
      await loginPage.setViewportSize({ width, height: 900 });
      await loginPage.goto("http://localhost:3100/login");
      await loginPage.getByLabel("E-mail", { exact: true }).waitFor();
      await collectContrast(loginPage, `Login ${width}px`, sink);
    }
  } finally { await anonymous.close(); }

  const total = await assertContrast(sink, path.join(root, "frontend/.next/contrast-review/contrast-results.json"));
  pass(`Contraste ≥ 4,5:1 (3:1 em texto grande) em ${total} combinações renderizadas de ${sink.scanned.length} estados (1440/390px), incluindo placeholders, erro, Teste rápido, Sheet e seleção; alvos de 44px e teclado no Teste rápido móvel; ${sink.unknown.length} sobre degradê registradas para revisão`);
}
