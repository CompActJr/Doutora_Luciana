import assert from "node:assert/strict";
import path from "node:path";
import { mkdir } from "node:fs/promises";

export async function runCalendarRebrandChecks({ page, context, database, root, pass }) {
  const dir = path.join(root, "frontend/.next/rebrand-stage7");
  await mkdir(dir, { recursive: true });
  let redirects = 0;
  await context.route("https://accounts.google.com/**", async route => {
    const url = new URL(route.request().url());
    assert.equal(url.searchParams.get("client_id"), "fixture-client");
    assert.ok(url.searchParams.get("code_challenge")); redirects++;
    await route.fulfill({ status: 302, headers: { location: `http://localhost:3100/api/v1/calendar/oauth/callback?${new URLSearchParams({ state: url.searchParams.get("state"), code: "fixture-code" })}` }, body: "" });
  });
  const chooseView = async (value, target = page) => { await target.getByRole("radio", { name: value, exact: true }).filter({ visible: true }).click(); };
  async function chooseDate(value, target = page) {
    const options = target.locator("details").filter({ has: target.locator("summary", { hasText: "Opções da agenda" }) });
    if (!await options.evaluate(element => element.open)) await options.locator("summary").click();
    await target.getByLabel("Data da agenda", { exact: true }).fill(value);
  }
  const eventButton = (name, target = page) => target.getByRole("button", { name: new RegExp(name) }).filter({ visible: true });
  const fill = async (title, start, end) => {
    await page.getByLabel("Título da consulta", { exact: true }).fill(title);
    await page.getByLabel("Início", { exact: true }).fill(`2030-03-04T${start}`);
    await page.getByLabel("Término", { exact: true }).fill(`2030-03-04T${end}`);
  };
  const save = () => page.getByRole("button", { name: "Salvar no Google Agenda", exact: true }).click();
  const notice = text => page.getByRole("status").filter({ hasText: text }).waitFor();
  const collapseOptions = async () => {
    const options = page.locator("details").filter({ has: page.locator("summary", { hasText: "Opções da agenda" }) });
    if (await options.evaluate(element => element.open)) await options.locator("summary").click();
  };

  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto("http://localhost:3100/agenda");
  await page.getByRole("button", { name: "Conectar Google Agenda", exact: true }).waitFor();
  await page.screenshot({ path: path.join(dir, "agenda-desconectada.png"), fullPage: true });
  await page.getByRole("button", { name: "Conectar Google Agenda", exact: true }).click();
  await page.getByText("calendar-admin@example.invalid", { exact: true }).waitFor();
  assert.equal(redirects, 1);
  assert.ok(!(await page.locator("body").innerText()).includes("fixture-refresh-token"));
  await page.getByRole("button", { name: "Escolher agenda", exact: true }).click();
  await page.getByLabel("Agenda de consultas", { exact: true }).selectOption("clinic-fixture@example.invalid");
  await page.getByRole("button", { name: "Usar esta agenda", exact: true }).click();
  await chooseDate("2030-03-04");
  await chooseView("Dia");
  await eventButton("Consulta inicial fictícia").waitFor();
  assert.ok((await eventButton("Consulta inicial fictícia").innerText()).includes("09:00"));
  assert.equal(await page.locator('a[href^="https://wa.me/"]').count(), 0);
  assert.equal(await page.getByRole("checkbox", { name: "Confirmadas", exact: true }).isDisabled(), false);
  assert.ok((await eventButton("Consulta inicial fictícia").innerText()).includes("Sem status"));
  pass("Agenda conecta com PKCE, respeita fuso e oferece filtros reais sem inferir confirmação de eventos antigos");

  if (process.env.TEST_APPOINTMENT_STATUS_ONLY !== "true") {
  await page.getByRole("button", { name: "Nova consulta", exact: true }).click();
  await fill("Consulta criada no ensaio", "11:00", "12:00");
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  assert.equal(await page.getByLabel("Título da consulta", { exact: true }).inputValue(), "Consulta criada no ensaio");
  await save(); await notice("Consulta criada");
  await eventButton("Consulta criada no ensaio").waitFor();
  pass("Editor da Agenda protege descarte e cria consulta diretamente no provedor fictício");

  await page.getByRole("button", { name: "Nova consulta", exact: true }).click();
  await fill("Consulta com conflito no ensaio", "09:30", "10:30");
  await save();
  await page.getByRole("dialog").getByRole("alert").filter({ hasText: "Já existe um compromisso" }).waitFor();
  const toast = page.locator('[data-toast="error"]');
  await toast.filter({ hasText: "Já existe um compromisso" }).waitFor();
  const visibleToast = () => toast.evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth &&
      node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  });
  assert.ok(await visibleToast());
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 375, height: 667 });
  await page.getByRole("dialog").evaluate(node => { node.scrollTop = node.scrollHeight; });
  assert.ok(await visibleToast());
  await toast.getByRole("button", { name: "Dispensar aviso" }).click();
  await toast.waitFor({ state: "detached" });
  await page.setViewportSize(desktop);
  pass("Toast de conflito visível acima do editor no desktop e no celular");
  assert.equal(await page.getByLabel("Título da consulta", { exact: true }).inputValue(), "Consulta com conflito no ensaio");
  await fill("Consulta com conflito no ensaio", "13:00", "14:00");
  assert.equal(await page.getByRole("dialog").getByRole("alert").count(), 0);
  await save(); await notice("Consulta criada");
  await eventButton("Consulta criada no ensaio").click();
  await page.getByLabel("Início", { exact: true }).fill("2030-03-04T12:00");
  await page.getByLabel("Término", { exact: true }).fill("2030-03-04T13:00");
  await save(); await notice("Consulta atualizada");
  assert.ok((await eventButton("Consulta criada no ensaio").innerText()).includes("12:00"));
  pass("Sobreposição preserva formulário, permite corrigir horário e reagendar evento existente");

  await eventButton("Consulta criada no ensaio").click();
  await page.getByLabel("Título da consulta", { exact: true }).fill("Edição local preservada");
  const other = await context.newPage();
  await other.goto("http://localhost:3100/agenda");
  await chooseDate("2030-03-04", other); await chooseView("Dia", other);
  await eventButton("Consulta criada no ensaio", other).click();
  await other.getByLabel("Título da consulta", { exact: true }).fill("Consulta alterada em outra aba");
  await other.getByRole("button", { name: "Salvar no Google Agenda", exact: true }).click();
  await other.getByRole("status").filter({ hasText: "Consulta atualizada" }).waitFor();
  await other.close();
  await page.bringToFront();
  assert.equal(await page.getByLabel("Título da consulta", { exact: true }).inputValue(), "Edição local preservada");
  await save();
  await page.getByRole("dialog").getByRole("alert").filter({ hasText: "O evento mudou" }).waitFor();
  assert.equal(await page.getByLabel("Título da consulta", { exact: true }).inputValue(), "Edição local preservada");
  page.once("dialog", dialog => dialog.accept()); await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("button", { name: "Atualizar agenda", exact: true }).click();
  await eventButton("Consulta alterada em outra aba").click();
  page.once("dialog", dialog => dialog.accept()); await page.getByRole("button", { name: "Cancelar consulta", exact: true }).click();
  await notice("Consulta cancelada"); await eventButton("Consulta alterada em outra aba").filter({ hasText: "Cancelada" }).waitFor();
  pass("Etag impede sobrescrita concorrente; cancelamento confirmado preserva o evento no histórico");

  await eventButton("Consulta alterada em outra aba").click();
  const removeCancelled = page.getByRole("button", { name:"Excluir consulta cancelada", exact:true });
  page.once("dialog", dialog => dialog.dismiss());
  await removeCancelled.click();
  await removeCancelled.waitFor();
  page.once("dialog", dialog => dialog.accept());
  await removeCancelled.click();
  await notice("Consulta excluída");
  await eventButton("Consulta alterada em outra aba").waitFor({state:"hidden"});
  pass("Excluir cancelada exige confirmação e retira a consulta da agenda");

  await eventButton("Consulta inicial fictícia").click();
  await page.getByText("As alterações afetam somente esta ocorrência.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await chooseView("Semana");
  await eventButton("Bloqueio de dia inteiro fictício").click();
  await page.getByRole("heading", { name: "Detalhes do evento", exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Salvar no Google Agenda" }).count(), 0);
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.locator('[data-slot="sheet-content"]').waitFor({ state: "hidden" });
  await collapseOptions();
  await page.screenshot({ path: path.join(dir, "agenda-1440.png"), fullPage: true });
  await chooseView("Mês");
  await eventButton("Consulta inicial fictícia").waitFor();
  await page.getByRole("button", { name: "Ver dia 2030-03-04", exact: true }).click();
  assert.equal(await page.getByRole("radio", { name: "Dia", exact: true }).filter({ visible: true }).getAttribute("data-state"), "on");
  pass("Semana, mês, recorrência individual e eventos de dia inteiro somente leitura preservados");

  await chooseDate("2030-03-11");
  await eventButton("Horário cedo fictício").waitFor();
  await eventButton("Horário tarde fictício").waitFor();
  const early = await eventButton("Horário cedo fictício").boundingBox();
  const late = await eventButton("Horário tarde fictício").boundingBox();
  assert.ok(late.y > early.y + 1200);
  const a = await eventButton("Sobreposição visual A").boundingBox();
  const b = await eventButton("Sobreposição visual B").boundingBox();
  assert.ok(a.x + a.width <= b.x + 1);
  await eventButton("Sobreposição visual A").click();
  assert.equal(await page.getByRole("button", { name: "Salvar no Google Agenda" }).count(), 0);
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  pass("Grade amplia 00h–24h sem ocultar eventos; sobreposições em colunas e convidados somente leitura");

  for (const width of [834, 390, 320]) {
    await page.setViewportSize({ width, height: width === 834 ? 1100 : 844 });
    for (const view of ["Dia", "Semana", "Mês"]) {
      await chooseView(view);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px/${view}: sem overflow`);
    }
    await eventButton("Horário cedo fictício").filter({ visible: true }).waitFor();
    await collapseOptions();
    await page.screenshot({ path: path.join(dir, `agenda-${width}.png`), fullPage: true });
    if (width < 768) {
      await page.getByLabel("Calendário mensal", { exact: true }).locator('[data-date="2030-03-12"]').click();
      await page.getByText("Nenhuma consulta neste dia", { exact: true }).filter({ visible: true }).waitFor();
      await page.getByLabel("Calendário mensal", { exact: true }).locator('[data-date="2030-03-11"]').click();
      await eventButton("Horário tarde fictício").waitFor();
    }
  }
  await eventButton("Horário cedo fictício").click();
  await page.locator('[data-slot="sheet-content"]').waitFor({ state: "visible" });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByLabel("Título da consulta", { exact: true }).focus();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "appointment-start");
  await page.screenshot({ path: path.join(dir, "editor-320.png"), fullPage: true });
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  pass("Agenda e editor responsivos em 834/390/320px, seleção móvel, vazios honestos e teclado preservados");
  }

  const { runAppointmentStatusChecks } = await import("./appointment-status-checks.mjs");
  await runAppointmentStatusChecks({ page, pass, root });

  // Contraste das combinações renderizadas com agenda conectada e eventos fictícios.
  const { collectContrast, contrastSink, assertContrast } = await import("./contrast-browser-checks.mjs");
  const sink = contrastSink();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 940 : 844 });
    await chooseDate("2030-03-04"); await collapseOptions();
    for (const view of ["Dia", "Semana", "Mês"]) { await chooseView(view); await collectContrast(page, `Agenda ${view} ${width}px`, sink); }
  }
  await page.getByLabel("Calendário mensal", { exact: true }).locator('[data-date="2030-03-11"]').click();
  await eventButton("Horário cedo fictício").click();
  await page.locator('[data-slot="sheet-content"]').waitFor({ state: "visible" });
  await collectContrast(page, "Agenda editor em Sheet 390px", sink);
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.goto("http://localhost:3100/dashboard"); await page.getByRole("heading", { level: 1 }).first().waitFor();
  await collectContrast(page, "Início com agenda conectada 390px", sink);
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.reload(); await page.getByRole("heading", { level: 1 }).first().waitFor();
  await collectContrast(page, "Início com agenda conectada 1440px", sink);
  const total = await assertContrast(sink, path.join(root, "frontend/.next/contrast-review/calendar-contrast-results.json"));
  pass(`Contraste da agenda conectada (dia/semana/mês, Sheet e Início) em ${total} combinações renderizadas`);
  await page.goto("http://localhost:3100/agenda");

  await page.setViewportSize({ width: 1440, height: 940 });
  await page.reload();
  await page.getByRole("button", { name: "Conexão Google", exact: true }).filter({ visible: true }).click();
  assert.equal(await database.calendarConnection.count(), 1);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Desconectar", exact: true }).click();
  await notice("Conta desconectada");
  assert.equal(await database.calendarConnection.count(), 0);
  await page.getByRole("button", { name: "Conectar Google Agenda", exact: true }).waitFor();
  pass("Conexão persiste após recarga e desconexão remove credencial do banco isolado");
}
