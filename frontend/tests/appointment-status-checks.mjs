import assert from "node:assert/strict";
import path from "node:path";

export async function runAppointmentStatusChecks({ page, pass, root }) {
  const base = "http://localhost:3100";
  const connection = await (await page.request.get(`${base}/api/v1/calendar/status`)).json();
  const version = { connectionRevision: connection.revision, connectionGeneration: connection.generation };
  const headers = { origin: base };
  const names = ["Confirmadas", "Aguardando confirmação", "Cancelados", "Não compareceu", "Sem status"];
  const statuses = ["confirmed", "waiting", "cancelled", "no_show", null];
  const titles = ["Situação confirmada fictícia", "Situação aguardando fictícia", "Situação cancelada fictícia", "Situação falta fictícia", "Situação sem status fictícia"];
  const records = [];
  for (let index = 0; index < titles.length; index++) {
    const hour = String(index + 8).padStart(2, "0");
    const result = await page.request.post(`${base}/api/v1/calendar/events`, { headers, data: { ...version, requestId: crypto.randomUUID(), title: titles[index], notes: "Ensaio isolado de status", startLocal: `2020-03-04T${hour}:00`, endLocal: `2020-03-04T${hour}:30`, appointmentStatus: index === 0 ? "confirmed" : "waiting" } });
    assert.equal(result.status(), 201);
    let event = (await result.json()).event;
    if (index >= 2) {
      const changed = await page.request.patch(`${base}/api/v1/calendar/events/${event.id}/status`, { headers, data: { ...version, etag: event.etag, appointmentStatus: statuses[index] } });
      assert.equal(changed.status(), 200); event = (await changed.json()).event;
    }
    records.push(event);
  }
  for (const [title, startLocal, endLocal] of [
    ["Fora do período fictício", "2020-03-18T08:00", "2020-03-18T08:30"],
    ["Virada de mês fictícia", "2020-03-31T23:30", "2020-04-01T00:30"],
  ]) {
    const result = await page.request.post(`${base}/api/v1/calendar/events`, { headers, data: { ...version, requestId: crypto.randomUUID(), title, notes: "Limites de período", startLocal, endLocal } });
    assert.equal(result.status(), 201);
  }
  const eventButton = title => page.getByRole("button", { name: new RegExp(title) }).filter({ visible: true });
  async function chooseDate(day) {
    const details = page.locator("details").filter({ has: page.locator("summary", { hasText: "Opções da agenda" }) });
    if (!await details.evaluate(element => element.open)) await details.locator("summary").click();
    await page.getByLabel("Data da agenda", { exact: true }).fill(day);
  }
  const view = name => page.getByRole("radio", { name, exact: true }).filter({ visible: true }).click();
  const close = async () => { await page.getByRole("button", { name: "Fechar", exact: true }).click(); await page.getByRole("dialog").waitFor({ state: "hidden" }); };
  const save = async () => { if (await page.getByLabel("Situação da consulta", { exact: true }).inputValue() === "cancelled") page.once("dialog", dialog => dialog.accept()); await page.getByRole("button", { name: "Salvar no Google Agenda", exact: true }).click(); await page.getByRole("dialog").waitFor({ state: "hidden" }); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${base}/agenda`); await chooseDate("2020-03-04"); await view("Dia");
  await eventButton(titles[0]).waitFor();
  assert.equal(new Set(await Promise.all(titles.map(title => eventButton(title).evaluate(button => getComputedStyle(button.closest("article")).backgroundColor)))).size, 5, "cada situação tem uma cor própria");
  assert.equal(await page.getByRole("checkbox", { name: "Concluídas", exact: true }).count(), 0);
  for (const name of names) {
    assert.equal(await page.getByRole("checkbox", { name, exact: true }).isChecked(), true);
    assert.equal(await page.getByLabel(`${name}: 1`, { exact: true }).filter({ visible: true }).count(), 1);
  }
  for (const name of names) await page.getByRole("checkbox", { name, exact: true }).uncheck();
  await page.getByRole("status").filter({ hasText: "Nenhum compromisso corresponde aos filtros" }).waitFor();
  for (let index = 0; index < names.length; index++) {
    await page.getByRole("checkbox", { name: names[index], exact: true }).check();
    await eventButton(titles[index]).waitFor();
    for (let other = 0; other < titles.length; other++) if (other !== index) assert.equal(await eventButton(titles[other]).count(), 0);
    await page.getByRole("checkbox", { name: names[index], exact: true }).uncheck();
  }
  await page.getByRole("checkbox", { name: "Cancelados", exact: true }).check();
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const name of ["Dia", "Semana", "Mês"]) {
      await view(name); await eventButton(titles[2]).waitFor();
      assert.equal(await eventButton(titles[0]).count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `filtro sem overflow: ${width}/${name}`);
    }
    if (width < 768) {
      const mobile = page.locator("details").filter({ has: page.locator("summary", { hasText: "Filtrar compromissos" }) });
      if (!await mobile.evaluate(element => element.open)) await mobile.locator("summary").click();
      await page.getByRole("checkbox", { name: "Aguardando confirmação", exact: true }).check();
      await eventButton(titles[1]).waitFor();
      await page.getByRole("checkbox", { name: "Aguardando confirmação", exact: true }).uncheck();
    }
  }
  await page.screenshot({ path: path.join(root, "frontend/.next/rebrand-stage7/agenda-status-320.png"), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 }); await view("Dia");
  await page.getByRole("button", { name: "Mostrar todos", exact: true }).click();
  pass("Cinco estados e contagens reais; filtros dia/semana/mês e celular em 320–1440px, sem ocultar itens antigos por padrão");
  const { collectContrast, contrastSink, assertContrast } = await import("./contrast-browser-checks.mjs");
  const contrast = contrastSink();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await collectContrast(page, `Cinco situações da agenda ${width}px`, contrast);
  }
  await assertContrast(contrast, path.join(root, "frontend/.next/contrast-review/status-contrast-results.json"));
  await page.setViewportSize({ width: 1440, height: 1000 });
  pass("Contraste dos cinco estados medido na grade e lista móvel com dados do provedor fictício");

  // Consulta passada não vira concluída automaticamente. Alterar somente status não altera horário.
  await eventButton(titles[1]).click();
  assert.equal(await page.getByLabel("Situação da consulta", { exact: true }).inputValue(), "waiting");
  await page.getByLabel("Situação da consulta", { exact: true }).selectOption("confirmed");
  await save(); await eventButton(titles[1]).filter({ hasText: "Confirmada" }).waitFor();
  await page.reload(); await chooseDate("2020-03-04"); await view("Dia");
  await eventButton(titles[1]).click();
  assert.equal(await page.getByLabel("Situação da consulta", { exact: true }).inputValue(), "confirmed");
  assert.equal(await page.getByLabel("Início", { exact: true }).inputValue(), "2020-03-04T09:00");
  await page.getByLabel("Situação da consulta", { exact: true }).selectOption("no_show"); await save();
  await eventButton(titles[1]).filter({ hasText: "Não compareceu" }).waitFor();
  await eventButton(titles[1]).click();
  await page.getByLabel("Situação da consulta", { exact: true }).selectOption("cancelled"); await save();
  await eventButton(titles[1]).filter({ hasText: "Cancelada" }).waitFor();
  await eventButton(titles[1]).click();
  await page.getByLabel("Situação da consulta", { exact: true }).selectOption("unclassified"); await save();
  await eventButton(titles[1]).filter({ hasText: "Sem status" }).waitFor();
  await eventButton(titles[1]).click();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Cancelar consulta", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await eventButton(titles[1]).filter({ hasText: "Cancelada" }).waitFor();
  pass("Classificação manual persiste após recarga e permite registrar falta, cancelar e limpar sem editar horário");

  await eventButton(titles[0]).click();
  await page.getByLabel("Início", { exact: true }).fill("2020-03-04T07:00");
  await page.getByLabel("Término", { exact: true }).fill("2020-03-04T07:30");
  assert.equal(await page.getByLabel("Situação da consulta", { exact: true }).inputValue(), "waiting");
  await page.getByText(/O novo horário precisa de confirmação/).waitFor(); await save();
  await eventButton(titles[0]).filter({ hasText: "Aguardando confirmação" }).waitFor();
  await eventButton(titles[0]).click();
  await page.getByLabel("Situação da consulta", { exact: true }).selectOption("confirmed"); await save();

  // Editor antigo é preservado quando outra operação muda o etag.
  await eventButton(titles[0]).click();
  const oldState = await (await page.request.get(`${base}/api/v1/calendar/events?${new URLSearchParams({ from: "2020-03-04", to: "2020-03-05", connectionRevision: String(version.connectionRevision), connectionGeneration: version.connectionGeneration })}`)).json();
  const current = oldState.items.find(item => item.id === records[0].id);
  const external = await page.request.patch(`${base}/api/v1/calendar/events/${current.id}/status`, { headers, data: { ...version, etag: current.etag, appointmentStatus: "waiting" } });
  assert.equal(external.status(), 200);
  await page.getByLabel("Situação da consulta", { exact: true }).selectOption("no_show");
  await page.getByRole("button", { name: "Salvar no Google Agenda", exact: true }).click();
  await page.getByRole("dialog").getByRole("alert").filter({ hasText: "O evento mudou" }).waitFor();
  assert.equal(await page.getByLabel("Situação da consulta", { exact: true }).inputValue(), "no_show");
  page.once("dialog", dialog => dialog.accept()); await close();
  pass("Reagendamento exige rever confirmação; conflito de status preserva seleção local sem sobrescrever outro etag");

  await page.getByRole("button", { name: "Atualizar agenda", exact: true }).click();
  await eventButton(titles[0]).filter({ hasText: "Aguardando confirmação" }).waitFor();
  await eventButton(titles[0]).click();
  let releaseOld;
  let captured;
  const gate = new Promise(resolve => { releaseOld = resolve; });
  const started = new Promise(resolve => { captured = resolve; });
  let hold = true;
  const delayed = async route => {
    if (!hold) return route.continue();
    hold = false;
    const response = await route.fetch();
    captured();
    await gate;
    await route.fulfill({ response });
  };
  await page.route("**/api/v1/calendar/events?**", delayed);
  let timer;
  try {
    // Simula revalidação em andamento enquanto o editor está aberto.
    await page.getByRole("button", { name: "Atualizar", exact: true, includeHidden: true }).evaluate(button => button.click());
    await Promise.race([started, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Revalidação de teste não iniciou")), 15000); })]);
    clearTimeout(timer);
    await page.getByLabel("Situação da consulta", { exact: true }).selectOption("confirmed");
    await save();
    releaseOld();
    await eventButton(titles[0]).filter({ hasText: "Confirmada" }).waitFor();
  } finally { clearTimeout(timer); releaseOld(); await page.unroute("**/api/v1/calendar/events?**", delayed); }
  pass("Resposta GET anterior ao salvamento é descartada: cache revalida sem fazer status salvo regredir");

  await page.goto(`${base}/dashboard`);
  await page.getByRole("button", { name: /^Período dos compromissos:/ }).click();
  await page.getByRole("menuitemradio", { name: "Personalizado", exact: true }).click();
  const range = page.getByRole("form", { name: "Período personalizado" });
  await range.getByLabel("De", { exact: true }).fill("2020-03-04");
  await range.getByLabel("Até", { exact: true }).fill("2020-03-04");
  await range.getByRole("button", { name: "Salvar período", exact: true }).click();
  const dashboardEvent = page.getByRole("button", { name: `Ver compromisso: ${titles[0]}`, exact: true }).filter({ visible: true });
  await dashboardEvent.filter({ hasText: "Confirmada" }).waitFor();
  await page.screenshot({ path: path.join(root, "frontend/.next/rebrand-stage7/inicio-status-1440.png"), fullPage: true });
  pass("Início consulta os mesmos estados persistidos da Agenda e apresenta a classificação nos compromissos");
  await page.goto(`${base}/agenda`);
  await chooseDate("2020-03-31"); await view("Semana");
  await eventButton("Virada de mês fictícia").first().waitFor();
  assert.equal(await page.getByLabel("Aguardando confirmação: 1", { exact: true }).filter({ visible: true }).count(), 1);
  await page.getByRole("checkbox", { name: "Aguardando confirmação", exact: true }).uncheck();
  assert.equal(await eventButton("Virada de mês fictícia").count(), 0);
  await page.getByRole("button", { name: "Mostrar todos", exact: true }).click();
  pass("Semana cruzando mês conta evento noturno uma vez e ignora eventos fora do período carregados pelo mini calendário");
  await chooseDate("2030-03-04"); await view("Dia");
}
