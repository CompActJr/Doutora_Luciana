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
  assert.equal(await credits.getAttribute("href"), "https://platform.openai.com/settings/organization/billing/overview");
  assert.equal(await credits.getAttribute("target"), "_blank");
  assert.ok((await credits.getAttribute("rel")).includes("noopener"));
  await page.screenshot({ path: path.join(directory, "integracoes-indisponivel.png"), fullPage: true });
  pass("Integrações usa modelo da API, não inventa saldo/gráfico/WhatsApp e omite autorização Google sem configuração");
  await page.getByRole("heading", {name:"Atendimento e agendamento",exact:true}).waitFor();
  await page.getByLabel("Duração da consulta (minutos)",{exact:true}).waitFor();
  assert.equal(await page.getByLabel("Duração da consulta (minutos)",{exact:true}).inputValue(),"60");
  assert.equal(await page.getByLabel("Antecedência para agendar (minutos)",{exact:true}).inputValue(),"480");
  assert.equal(await page.getByRole("checkbox",{name:"Segunda-feira",exact:true}).isChecked(),true);
  assert.equal(await page.getByRole("checkbox",{name:"Sábado",exact:true}).isChecked(),false);
  await page.getByLabel("Duração da consulta (minutos)",{exact:true}).fill("90");
  await page.getByRole("button",{name:"Salvar regras de atendimento",exact:true}).click();
  await page.getByText("Regras salvas. Valem para as próximas mensagens e confirmações.",{exact:true}).waitFor();
  await page.reload();assert.equal(await page.getByLabel("Duração da consulta (minutos)",{exact:true}).inputValue(),"90");
  pass("Regras de agendamento mostram dias, duração e antecedência, salvam e persistem sem alterar a agenda");

  // Estado real do WhatsApp vem da API; simula Evolution conectada, desconectada e falha.
  let whatsappStatus = { provider: "evolution", state: "connected", numberEnding: "5678", testMode: true };
  await page.route("**/api/v1/whatsapp/status", route => route.fulfill(whatsappStatus ? { json: whatsappStatus } : { status: 503, json: {} }));
  for (const [next, badge, detail] of [
    [whatsappStatus, "Conectado", /final 5678\. Modo de teste/],
    [{ provider: "evolution", state: "disconnected", numberEnding: null, testMode: true }, "Desconectado", /não está conectado/],
    [null, "Indisponível", /Não foi possível consultar/],
  ]) {
    whatsappStatus = next;
    await page.reload();
    await whatsapp.getByText(badge, { exact: true }).first().waitFor();
    await whatsapp.getByText(detail).waitFor();
  }
  whatsappStatus = { provider: "evolution", state: "connected", numberEnding: "5678", testMode: true };
  await page.reload();
  await whatsapp.getByText("Final 5678", { exact: true }).waitFor();
  await whatsapp.getByText("Modo de teste", { exact: true }).waitFor();
  await page.goto("http://localhost:3100/dashboard");
  await page.getByTestId("dashboard-whatsapp-state").filter({ hasText: "Conectado" }).waitFor();
  await page.unroute("**/api/v1/whatsapp/status");
  await page.goto("http://localhost:3100/configuracoes/integracoes");
  await whatsapp.getByText("Em preparação", { exact: true }).waitFor();
  pass("Card do WhatsApp mostra conectado/desconectado/indisponível conforme a API, com só o final do número");

  const audience=page.getByLabel("Quem pode receber respostas");
  const ignored=page.getByLabel(/Contatos ignorados nos dois modos/);
  const save=page.getByRole("button",{name:"Salvar regras de atendimento"});
  await audience.waitFor();
  assert.equal(await audience.inputValue(),"test");
  await page.getByLabel("Responder no WhatsApp").check();
  await audience.selectOption("all");
  await ignored.fill("+55 (11) 98765-4321");
  await save.click();
  await page.getByText(/Regras salvas/).waitFor();
  await page.reload();
  await audience.waitFor();
  assert.equal(await audience.inputValue(),"all");
  assert.equal(await ignored.inputValue(),"5511987654321");
  await page.getByLabel("Responder no WhatsApp").uncheck();
  await audience.selectOption("test");
  await save.click();
  await page.getByText(/Regras salvas/).waitFor();
  pass("Modo de teste por padrão, atendimento geral, contatos ignorados e desligamento");

  // Consumo vem da OpenAI pela API do painel; simula disponível e falha.
  let usage = { state: "available", periodStart: "2026-12-01T00:00:00.000Z", costUsd: 1.2345, inputTokens: 12416, outputTokens: 2153, requests: 16, checkedAt: "2026-12-14T15:00:00.000Z" };
  await page.route("**/api/v1/ai/usage", route => route.fulfill(usage ? { json: usage } : { status: 503, json: {} }));
  await page.reload();
  await ai.getByTestId("openai-usage").filter({ hasText: /US\$\s*1,2345/ }).waitFor();
  await ai.getByText("12.416 enviados · 2.153 recebidos", { exact: true }).waitFor();
  await ai.getByText("Só no site da OpenAI", { exact: true }).waitFor();
  await page.goto("http://localhost:3100/dashboard");
  await page.getByTestId("dashboard-openai-usage").filter({ hasText: /US\$\s*1,2345/ }).waitFor();
  usage = null;
  await page.goto("http://localhost:3100/configuracoes/integracoes");
  await ai.getByText("Consumo indisponível", { exact: true }).waitFor();
  await page.unroute("**/api/v1/ai/usage");
  pass("Card do ChatGPT mostra gasto e tokens do mês informados pela OpenAI, sem inventar saldo");

  // Cache: navegar entre Início e Integrações não consulta os estados de novo; "Atualizar" força.
  const statusCalls = { whatsapp: 0, usage: 0, calendar: 0 };
  const countCalls = request => { const url = request.url(); if (url.includes("/api/v1/whatsapp/status")) statusCalls.whatsapp++; else if (url.includes("/api/v1/ai/usage")) statusCalls.usage++; else if (url.includes("/api/v1/calendar/status")) statusCalls.calendar++; };
  await page.goto("http://localhost:3100/dashboard");
  await page.getByTestId("dashboard-whatsapp-state").filter({ hasText: /Desconectado|Conectado|Indisponível/ }).waitFor();
  page.on("request", countCalls);
  await page.getByRole("link", { name: "Integrações", exact: true }).first().click();
  await page.waitForURL("**/configuracoes/integracoes");
  await whatsapp.getByText("Em preparação", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Início", exact: true }).first().click();
  await page.waitForURL("**/dashboard");
  await page.getByTestId("dashboard-whatsapp-state").filter({ hasText: /Desconectado|Conectado|Indisponível/ }).waitFor();
  await page.waitForTimeout(500);
  assert.deepEqual(statusCalls, { whatsapp: 0, usage: 0, calendar: 0 });
  await Promise.all([page.waitForResponse(response => response.url().includes("/api/v1/whatsapp/status")), page.getByRole("button", { name: "Atualizar", exact: true }).click()]);
  assert.ok(statusCalls.whatsapp >= 1);
  page.off("request", countCalls);
  await page.goto("http://localhost:3100/configuracoes/integracoes");
  pass("Estados de conexão ficam em cache entre páginas e só são consultados de novo ao pedir Atualizar");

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
