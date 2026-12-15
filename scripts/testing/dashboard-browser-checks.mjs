import assert from "node:assert/strict";
import path from "node:path";
import { mkdir } from "node:fs/promises";

export async function runDashboardBrowserChecks({ page, context, database, root, login, pass }) {
  const directory = path.join(root, "backups/validation/dashboard"); await mkdir(directory, { recursive: true });
  let statusRequests = 0;
  context.on("request", (request) => { if (new URL(request.url()).pathname === "/api/v1/ai/status") statusRequests++; });
  await context.route(/.*/, async (route) => {
    const url = new URL(route.request().url());
    if (["localhost", "127.0.0.1"].includes(url.hostname)) return route.continue();
    if (url.origin === "https://accounts.google.com" && url.pathname === "/o/oauth2/v2/auth") return route.fulfill({ status: 302, headers: { location: `http://localhost:3100/api/v1/calendar/oauth/callback?${new URLSearchParams({ state: url.searchParams.get("state"), code: "fixture-code" })}` }, body: "" });
    await route.abort(); throw new Error("Requisição externa inesperada.");
  });
  await login("admin"); await page.getByRole("heading", { name: "Olá, Dra. Luciana Conceição" }).waitFor();
  assert.equal(await page.locator(".dashboard-connections > a").count(), 3);
  await page.getByText("Consumo e saldo em R$:").waitFor();
  await page.getByText("API configurada", { exact: true }).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent === 'Iniciar conversa' && !button.disabled));
  assert.match(await page.locator(".dashboard-connections").innerText(), /indisponíveis/);
  assert.match(await page.locator(".dashboard-connections").innerText(), /Desconectado/);
  pass("Dashboard após login com saudação, três cards e saldo indisponível sem valores fictícios");
  const before = statusRequests; await page.waitForTimeout(1500); assert.equal(statusRequests, before);
  await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/ai/status"), page.getByRole("button", { name: "Atualizar conexões" }).click()]);
  assert.equal(statusRequests, before + 1);
  pass("Estado de conexões sem polling; atualização somente por ação explícita");

  await page.getByRole("button", { name: "Iniciar conversa", exact: true }).click();
  await page.getByLabel("Mensagem de teste").fill("Como funciona a primeira consulta?");
  await page.getByRole("button", { name: "Testar resposta", exact: true }).click();
  await page.getByRole("button", { name: "Ajustar resposta 1", exact: true }).waitFor();
  await page.getByRole("button", { name: "Ajustar resposta 1", exact: true }).click();
  await page.getByLabel("Como você quer que a IA responda?").fill("Responda de maneira mais acolhedora e objetiva.");
  await page.getByRole("button", { name: "Gerar proposta com IA", exact: true }).click();
  await page.getByLabel("Proposta editável").waitFor();
  const source = await database.responseTemplate.findFirstOrThrow({ where: { title: "Primeira consulta fictícia" } });
  assert.equal(source.answer, "A consulta fictícia começa com uma conversa.");
  await page.getByLabel("Proposta editável").fill("Olá! Na primeira consulta fictícia, conversamos sobre suas necessidades.");
  await page.getByRole("button", { name: "Salvar ajuste no rascunho", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Ajuste salvo e em uso" }).waitFor();
  const updated = await database.responseTemplate.findUniqueOrThrow({ where: { id: source.id } });
  assert.equal(updated.reviewStatus, source.reviewStatus); assert.match(updated.answer, /Olá!/);
  assert.match(await page.locator(".message-answer").first().innerText(), /A consulta fictícia começa/);
  const stored = await database.simulationAdjustment.findFirstOrThrow({ where: { responseId: source.id } });
  assert.equal(stored.status, "applied"); assert.match(JSON.stringify(stored.context), /primeira consulta/);
  pass("Selecionar mensagem, pedir ajuste com IA fictícia, editar proposta e salvar com histórico privado; conversa anterior preservada");
  await page.reload(); await page.getByRole("heading", { name: "Olá, Dra. Luciana Conceição" }).waitFor();
  await page.getByRole("button", { name: "Conversas", exact: true }).click();
  await page.getByRole("button", { name: /Como funciona a primeira consulta/ }).first().click();
  await page.getByRole("button", { name: "Ajustar resposta 1", exact: true }).click();
  await page.getByText("Histórico de ajustes desta mensagem (1)").waitFor();
  await page.getByRole("button", { name: "Fechar ajuste" }).click();
  await page.getByRole("button", { name: "Conversas", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar conversa", exact: true }).click();
  await page.getByLabel("Mensagem de teste").fill("Como funciona a primeira consulta?");
  await page.getByRole("button", { name: "Testar resposta", exact: true }).click();
  await page.getByText(updated.answer, { exact: true }).waitFor();
  pass("Histórico após recarregar e nova conversa usando o conteúdo ajustado");

  await page.goto("http://localhost:3100/agenda");
  await page.getByRole("button", { name: "Conectar Google Agenda", exact: true }).click();
  await page.getByRole("button", { name: "Escolher agenda", exact: true }).click();
  await page.getByRole("combobox", { name: "Agenda de consultas", exact: true }).selectOption("clinic-fixture@example.invalid");
  await page.getByRole("button", { name: "Usar esta agenda", exact: true }).click();
  await page.getByRole("heading", { name: "Agenda fictícia de consultas", exact: true }).waitFor();
  await page.goto("http://localhost:3100/dashboard");
  await page.getByText("Agenda fictícia de consultas", { exact: true }).waitFor();
  await page.getByLabel("Data da agenda", { exact: true }).fill("2030-03-04");
  await page.waitForFunction(() => document.querySelector('.dashboard-period-controls input')?.value === '2030-03-04');
  await page.getByRole("button", { name: /09:00 Consulta inicial fictícia/ }).waitFor();
  await page.getByRole("button", { name: /09:00 Consulta inicial fictícia/ }).click();
  await page.getByRole("region", { name: "Detalhes do compromisso" }).waitFor();
  await page.getByRole("button", { name: "Fechar detalhes" }).click();
  await page.getByRole("button", { name: "Dia", exact: true }).click();
  await page.getByRole("button", { name: "Grade de horários", exact: true }).click();
  await page.locator(".dashboard-timeline-scroll .calendar-event").first().waitFor();
  await page.getByRole("button", { name: "Semana", exact: true }).click();
  assert.equal(await page.locator(".dashboard-timeline-scroll .calendar-time-column").count(), 7);
  await page.getByRole("button", { name: "Mês", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "Grade de horários", exact: true }).count(), 0);
  assert.equal(await page.locator(".dashboard-appointments .dashboard-month-day").count(), 31);
  pass("Google fictício conectado: calendário mensal, dia/semana em lista ou grade, mês em calendário e detalhes de consultas");
  await page.getByRole("button", { name: "Semana", exact: true }).click();
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await page.getByRole("button", { name: "Conversas", exact: true }).click();
  await page.getByRole("button", { name: /Como funciona a primeira consulta/ }).first().click();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `dashboard/${width}`);
    if ([390, 1440].includes(width)) { await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: path.join(directory, `dashboard-${width}.png`), fullPage: true }); }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Grade de horários", exact: true }).click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "grade móvel contida em rolagem própria");
  pass("Dashboard e grade sem overflow da página em 320/390/768/1024/1440px, com capturas desktop/celular");
}
