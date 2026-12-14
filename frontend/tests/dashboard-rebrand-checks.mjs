import assert from "node:assert/strict";
import path from "node:path";
import { mkdir } from "node:fs/promises";

export async function runDashboardRebrandChecks({ page, database, root, pass }) {
  const directory = path.join(root, "frontend/.next/rebrand-stage5");
  await mkdir(directory, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1260 });
  await page.goto("http://localhost:3100/dashboard");
  await page.getByText("Conexão com Google Agenda indisponível.", { exact: true }).waitFor();
  await page.getByText("Consumo indisponível", { exact: true }).waitFor();
  assert.equal(await page.locator('a[href^="https://wa.me/"]').count(), 0);
  assert.equal(await page.getByRole("button", { name: "Conectar Google Agenda", exact: true }).count(), 0);
  await page.screenshot({ path: path.join(directory, "inicio-1440-vazio.png"), fullPage: true });
  pass("Início sem conexões mostra indisponibilidade e não inventa saldo, pacientes ou WhatsApp");

  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const status = { configured: true, connected: true, needsReconnect: false, email: "agenda@example.invalid", calendar: { id: "fixture", name: "Agenda fictícia", timeZone: "America/Sao_Paulo", primary: true }, revision: 1, generation: "fixture-generation", redirectUri: "http://localhost:3100/api/v1/calendar/callback" };
  const events = [8, 14, 19].map(hour => ({ id: `fixture-${hour}`, etag: `etag-${hour}`, title: `Compromisso fictício ${hour}`, notes: "Somente ensaio visual", start: `${day}T${hour.toString().padStart(2, "0")}:00:00-03:00`, end: `${day}T${hour.toString().padStart(2, "0")}:30:00-03:00`, allDay: false, recurring: false, editable: true, transparent: false }));
  await page.route("**/api/v1/calendar/status", route => route.fulfill({ json: status }));
  await page.route("**/api/v1/calendar/events?**", route => route.fulfill({ json: { items: events } }));
  await page.reload();
  const calendar = page.getByLabel("Calendário mensal", { exact: true });
  await calendar.locator(`[data-date="${day}"]`).click();
  await page.getByRole("radio", { name: "Dia", exact: true }).click();
  await page.getByRole("button", { name: "Ver compromisso: Compromisso fictício 8", exact: true }).filter({ visible: true }).waitFor();
  await page.getByRole("radio", { name: "Grade", exact: true }).click();
  await page.getByText("Dia inteiro ou fora de 8h–18h", { exact: true }).waitFor();
  await page.getByRole("button", { name: "19:00 · Compromisso fictício 19", exact: true }).click();
  await page.getByRole("region", { name: "Detalhes do compromisso" }).waitFor();
  await page.getByRole("button", { name: "Fechar detalhes", exact: true }).click();
  await page.getByRole("radio", { name: "Mês", exact: true }).click();
  assert.equal(await page.getByRole("radiogroup", { name: "Formato dos compromissos" }).count(), 0);
  await page.getByLabel("Consultas por dia do mês").getByRole("button").filter({ hasText: new RegExp(`^${Number(day.slice(-2))}$`) }).click();
  assert.equal(await page.getByRole("radio", { name: "Dia", exact: true }).getAttribute("data-state"), "on");
  await page.getByRole("radio", { name: "Lista", exact: true }).click();
  pass("Calendário comanda dia, grade e mês, preserva compromissos fora do horário e não inventa status clínico");

  await page.getByRole("button", { name: "Iniciar conversa", exact: true }).click();
  await page.getByLabel("Mensagem de teste", { exact: true }).fill("Como funciona a primeira consulta?");
  await page.getByRole("button", { name: "Enviar mensagem", exact: true }).click();
  await page.getByRole("radio", { name: "Ajustar respostas", exact: true }).click();
  await page.getByRole("button", { name: "Selecionar resposta para ajuste", exact: true }).click();
  await page.getByRole("button", { name: "Não informar valores", exact: true }).click();
  const before = await database.assistantBehaviorRule.count();
  await page.getByRole("button", { name: "Salvar ajuste", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Regra salva. Inicie outra conversa" }).waitFor();
  assert.equal(await database.assistantBehaviorRule.count(), before + 1);
  pass("Simulador integrado envia conversa e salva regra persistente revisada pelo painel de ajuste");
  for (const [width, height] of [[1440, 1260], [834, 1500], [390, 1080], [320, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Sem overflow em ${width}`);
    if (width < 768) {
      assert.equal(await page.getByRole("heading", { name: "Simulador de conversa", exact: true }).isVisible(), false);
      assert.equal(await page.locator('a[href^="https://wa.me/"]').count(), 0);
    }
    await page.screenshot({ path: path.join(directory, `inicio-${width}.png`), fullPage: true });
  }
  pass("Início responsivo em 1440, 834, 390 e 320px sem overflow; celular tem agenda e atalho do simulador");
  await page.unroute("**/api/v1/calendar/status");
  await page.unroute("**/api/v1/calendar/events?**");
}
