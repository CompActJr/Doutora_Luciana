import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

// Configuração em Integrações. Nada é enviado.
export async function runHandoffChecks({ page, database, root, pass }) {
  const directory = path.join(root, "frontend/.next/handoffs");
  await mkdir(directory, { recursive: true });
  const banner = page.getByTestId("handoff-banner");
  const fits = async (label) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, label);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://localhost:3100/configuracoes/integracoes");
  await page.getByRole("heading", { name: "Avisos para você" }).waitFor();
  assert.equal(await page.locator('a[href="/conversas"]').count(),0);
  assert.equal(await banner.count(), 0);
  const hours = page.getByRole("spinbutton", { name: "Voltar a responder após (minutos)" });
  assert.equal(await hours.inputValue(), "1440");
  await hours.fill("30");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.getByText("Prazo de retomada atualizado.").first().waitFor();
  await page.reload();
  assert.equal(await hours.inputValue(), "30");
  pass("Prazo de retomada salvo e mantido ao recarregar Integrações");

  await page.getByRole("switch", { name: "Silenciar a assistente ao passar para você" }).click();
  await page.getByText("A assistente vai continuar respondendo quem for passado para você.").first().waitFor();
  assert.equal(await hours.count(), 0, "sem pausa, o prazo de retomada fica oculto");
  assert.equal((await database.handoffSettings.findUniqueOrThrow({ where: { id: "clinic" } })).pauseEnabled, false);
  await page.reload();
  await page.getByRole("switch", { name: "Silenciar a assistente ao passar para você" }).click();
  await page.getByText("A assistente vai parar de responder quem for passado para você.").first().waitFor();
  assert.equal(await hours.inputValue(), "30");
  pass("Pausa após encaminhar desligada e religada em Integrações");

  const form = page.getByRole("form", { name: "Aviso no seu WhatsApp" }), phone = page.getByLabel("Seu número pessoal", { exact: true });
  await phone.fill("98765"); await form.getByRole("button", { name: "Salvar número" }).click();
  await form.getByRole("alert").filter({ hasText: "Informe o DDD" }).waitFor();
  await phone.fill("21 91234-5678"); await form.getByRole("button", { name: "Salvar número" }).click();
  await page.getByRole("status").filter({ hasText: "Os avisos vão para (21) 91234-5678." }).waitFor();
  assert.equal((await database.handoffAlert.findUniqueOrThrow({ where: { id: "clinic" } })).phone, "5521912345678");
  for (const [width, height] of [[1440, 1000], [834, 1000], [390, 844], [320, 800]]) {
    await page.setViewportSize({ width, height }); await fits(`conversas ${width}px`);
    await page.screenshot({ path: path.join(directory, `conversas-${width}.png`), fullPage: true });
  }
  await form.getByRole("button", { name: "Parar avisos no WhatsApp" }).click();
  await page.getByRole("status").filter({ hasText: "Você não recebe mais avisos" }).waitFor();
  assert.equal(await database.handoffAlert.count(), 0);
  pass("Número da doutora é validado, salvo e removido; aba cabe de 320 a 1440 px");

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://localhost:3100/simulador");
  await page.getByRole("button", { name: "Iniciar conversa", exact: true }).first().click();
  await page.getByLabel("Mensagem de teste", { exact: true }).fill("quero ajuda humana");
  await page.getByRole("button", { name: "Enviar mensagem", exact: true }).click();
  await page.getByTestId("handoff-note").first().waitFor();
  await page.screenshot({ path: path.join(directory, "simulador-1440.png") });
  assert.equal(await database.whatsappHandoff.count(), 0, "simulador não pausa paciente real");
  pass("Simulador mostra onde a assistente passaria a conversa, sem criar pausa real");
}
