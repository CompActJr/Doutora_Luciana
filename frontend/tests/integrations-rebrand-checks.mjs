import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export async function runIntegrationsRebrandChecks({ page, root, pass }) {
  const directory = path.join(root, "frontend/.next/rebrand-stage8");
  await mkdir(directory, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("http://localhost:3100/configuracoes/integracoes");
  const ai = page.getByRole("region", { name: "ChatGPT · OpenAI", exact: true });
  const whatsapp = page.getByRole("region", { name: "WhatsApp", exact: true });
  const google = page.getByRole("region", { name: "Integração Google Agenda", exact: true });
  await ai.getByText("fixture-browser-no-external-ai", { exact: true }).waitFor();
  await ai.getByText("Consumo indisponível", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Publicar no WhatsApp", exact: true }).count(), 0);
  assert.equal(await page.getByRole("link", { name: "Versões", exact: true }).count(), 0);
  assert.ok(!/R\$\s*\d/.test(await ai.innerText()));
  await whatsapp.getByText("Desconectado", { exact: true }).waitFor();
  await whatsapp.getByText("Em preparação", { exact: true }).waitFor();
  assert.equal(await google.getByRole("button", { name: "Conectar com Google", exact: true }).count(), 0);
  const credits = ai.getByRole("link", { name: "Adicionar créditos", exact: false });
  assert.equal(await credits.getAttribute("href"), "https://platform.openai.com/");
  assert.equal(await credits.getAttribute("target"), "_blank");
  assert.ok((await credits.getAttribute("rel")).includes("noopener"));
  await page.screenshot({ path: path.join(directory, "integracoes-indisponivel.png"), fullPage: true });
  pass("Integrações usa modelo da API, não inventa saldo/gráfico/WhatsApp e omite autorização Google sem configuração");

  let aiStatus = { available: false, model: null, whatsappEnabled: false };
  let aiFailure = false;
  await page.route("**/api/v1/ai/status", route => route.fulfill(aiFailure ? { status: 503, json: {} } : { json: aiStatus }));
  await ai.getByRole("button", { name: "Atualizar estado da IA", exact: true }).click();
  await ai.getByText("Não configurada", { exact: true }).waitFor();
  assert.equal(await ai.getByText("fixture-browser-no-external-ai", { exact: true }).count(), 0);
  aiFailure = true;
  await ai.getByRole("button", { name: "Atualizar estado da IA", exact: true }).click();
  await ai.getByRole("alert").filter({ hasText: "Serviço indisponível" }).waitFor();
  aiFailure = false;
  aiStatus = { available: true, model: "modelo-ficticio-para-ensaio", whatsappEnabled: false };
  await ai.getByRole("button", { name: "Atualizar estado da IA", exact: true }).click();
  await ai.getByText(aiStatus.model, { exact: true }).waitFor();
  assert.equal(await ai.getByRole("alert").count(), 0);
  pass("Atualizar IA remove estado antigo, exibe falha recuperável e recupera o modelo sem gerar respostas");

  const choice = { id: "fixture-calendar", name: "Agenda fictícia da clínica", timeZone: "America/Sao_Paulo", primary: true };
  let calendarStatus = { configured: true, connected: false, needsReconnect: false, email: null, calendar: null, revision: 0, generation: null };
  let selections = 0, disconnects = 0, connects = 0;
  await page.route("**/api/v1/calendar/status", route => route.fulfill({ json: calendarStatus }));
  await page.route("**/api/v1/calendar/connect", async route => {
    assert.equal(route.request().method(), "POST"); assert.deepEqual(route.request().postDataJSON(), {}); connects++;
    await route.fulfill({ status: 503, json: { message: "Autorização fictícia indisponível." } });
  });
  await page.route("**/api/v1/calendar/calendars", route => route.fulfill({ json: { items: [choice] } }));
  await page.route("**/api/v1/calendar/selection", async route => {
    assert.equal(route.request().method(), "PUT");
    assert.deepEqual(route.request().postDataJSON(), { calendarId: choice.id, connectionRevision: 1, connectionGeneration: "fixture-generation" });
    calendarStatus = { ...calendarStatus, revision: 2, calendar: choice }; selections++;
    await route.fulfill({ json: {} });
  });
  await page.route("**/api/v1/calendar/disconnect", async route => {
    assert.equal(route.request().method(), "POST");
    assert.deepEqual(route.request().postDataJSON(), { connectionRevision: 2, connectionGeneration: "fixture-generation" });
    calendarStatus = { ...calendarStatus, connected: false, email: null, calendar: null, revision: 3, generation: null }; disconnects++;
    await route.fulfill({ json: { revoked: true } });
  });
  await page.reload();
  await google.getByRole("button", { name: "Conectar com Google", exact: true }).click();
  await google.getByRole("alert").filter({ hasText: "Autorização fictícia indisponível" }).waitFor();
  assert.equal(connects, 1);
  calendarStatus = { ...calendarStatus, connected: true, email: "conta-ficticia-da-clinica@example.invalid", revision: 1, generation: "fixture-generation" };
  await page.reload();
  await google.getByRole("button", { name: "Escolher agenda", exact: true }).click();
  await google.getByLabel("Agenda de consultas", { exact: true }).selectOption(choice.id);
  await google.getByRole("button", { name: "Usar esta agenda", exact: true }).click();
  await google.getByRole("status").filter({ hasText: "Agenda selecionada" }).waitFor();
  assert.equal(selections, 1);
  await page.screenshot({ path: path.join(directory, "integracoes-google-conectado.png"), fullPage: true });
  page.once("dialog", dialog => dialog.dismiss());
  await google.getByRole("button", { name: "Desconectar", exact: true }).click(); assert.equal(disconnects, 0);
  page.once("dialog", dialog => dialog.accept());
  await google.getByRole("button", { name: "Desconectar", exact: true }).click();
  await google.getByRole("status").filter({ hasText: "Conta desconectada" }).waitFor(); assert.equal(disconnects, 1);
  pass("Cartão Google preserva início OAuth, erro, seleção com revisão/geração e confirmação de desconexão");

  await page.reload();
  await google.getByRole("button", { name: "Conectar com Google", exact: true }).waitFor();
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Integrações ${width}px sem overflow`);
    await page.screenshot({ path: path.join(directory, `integracoes-${width}.png`), fullPage: true });
  }
  await whatsapp.getByRole("link", { name: "Testar no simulador", exact: true }).click();
  await page.waitForURL("**/simulador");
  pass("Integrações responsivas em 1440/834/390/320px e atalho abre o simulador sem enviar mensagens externas");
  for (const suffix of ["ai/status", "calendar/status", "calendar/connect", "calendar/calendars", "calendar/selection", "calendar/disconnect"]) await page.unroute(`**/api/v1/${suffix}`);
}
