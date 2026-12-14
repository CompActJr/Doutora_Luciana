import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

// Complementa os fluxos de cada área com uma passagem transversal no tablet.
export async function runFinalRebrandChecks({ page, root, pass }) {
  const directory = path.join(root, "frontend/.next/rebrand-stage10");
  await mkdir(directory, { recursive: true });
  await page.setViewportSize({ width: 834, height: 1112 });
  const routes = [
    ["dashboard", "Olá, Dra. Luciana Conceição", "Conexão com Google Agenda indisponível."],
    ["agenda", "Agenda", "A conexão com o Google Agenda ainda não está disponível."],
    ["respostas", "Atendimento", null],
    ["conhecimento", "Atendimento", null],
    ["assistente", "Atendimento", null],
    ["configuracoes/integracoes", "Integrações", "fixture-browser-no-external-ai"],
  ];
  for (const [route, title, ready] of routes) {
    await page.goto(`http://localhost:3100/${route}`);
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    if (ready) await page.getByText(ready, { exact: true }).waitFor();
    if (route === "respostas") await page.getByRole("button", { name: /Orientação fictícia sobre valores/ }).waitFor();
    if (route === "conhecimento") await page.getByRole("button", { name: /Clínica fictícia/ }).waitFor();
    if (route === "assistente") await page.getByRole("button", { name: "Salvar e continuar", exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.getByRole("main").count(), 1, `${route}: região principal única`);
    assert.equal(await page.locator(".app-bottom-nav").isVisible(), false, `${route}: tablet usa navegação superior`);
    assert.equal(await page.getByRole("navigation", { name: "Navegação principal", exact: true }).isVisible(), true, `${route}: menu superior acessível`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${route}: sem overflow`);
    const assets = await page.locator("img:visible").evaluateAll(async images => {
      await Promise.all(images.map(image => image.decode().catch(() => {})));
      return images.filter(image => !image.naturalWidth || !image.hasAttribute("alt")).map(image => image.getAttribute("src"));
    });
    assert.deepEqual(assets, [], `${route}: imagens carregadas e atributo alt presente (vazio para decoração)`);
    const font = await page.getByRole("main").evaluate(element => getComputedStyle(element).fontFamily);
    assert.match(font, /Manrope/i, `${route}: fonte da marca`);
    await page.screenshot({ path: path.join(directory, `${route.replaceAll("/", "-")}-834.png`), fullPage: true, animations: "disabled", style: "nextjs-portal { display: none !important; }" });
  }
  pass("Revisão final de seis áreas no tablet: conteúdo carregado, Manrope, imagens com alt e sem overflow");
}
