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
  assert.equal(await page.getByRole("heading", { name: "Agenda de consultas", exact: true }).count(), 0);
  await page.getByRole("heading", { name: "Seus compromissos", exact: true }).waitFor();
  // Espera a hidratação (compromissos vêm do cliente) antes de abrir os menus.
  await page.getByRole("button", { name: "Ver compromisso: Compromisso fictício 8", exact: true }).filter({ visible: true }).waitFor();
  const pickPeriod = async name => { await page.getByRole("menu").waitFor({ state: "detached" }); await page.getByRole("button", { name: /^Período dos compromissos:/ }).click(); await page.getByRole("menuitemradio", { name }).click(); };
  const layoutButton = page.getByRole("button", { name: /^Formato dos compromissos:/ });
  assert.equal(await layoutButton.getAttribute("aria-label"), "Formato dos compromissos: lista");
  await page.getByRole("button", { name: /^Período dos compromissos:/ }).click();
  await page.getByRole("menuitemradio", { name: "Semana" }).waitFor();
  await page.screenshot({ path: path.join(directory, "inicio-menu-periodo.png"), clip: { x: 980, y: 90, width: 460, height: 420 } });
  await page.keyboard.press("Escape");
  await pickPeriod("Dia");
  await page.getByRole("button", { name: "Ver compromisso: Compromisso fictício 8", exact: true }).filter({ visible: true }).waitFor();
  await page.getByRole("menu").waitFor({ state: "detached" });
  await layoutButton.click();
  await page.getByRole("menuitemradio", { name: "Grade" }).waitFor();
  await page.screenshot({ path: path.join(directory, "inicio-menu-formato.png"), clip: { x: 980, y: 90, width: 460, height: 420 } });
  await page.getByRole("menuitemradio", { name: "Grade" }).click();
  await page.getByText("Dia inteiro ou fora de 8h–18h", { exact: true }).waitFor();
  await page.getByRole("button", { name: /^19:00 · Compromisso fictício 19/ }).click();
  await page.getByRole("region", { name: "Detalhes do compromisso" }).waitFor();
  await page.getByRole("button", { name: "Fechar detalhes", exact: true }).click();
  await pickPeriod("Mês");
  await page.getByLabel("Consultas por dia do período").getByRole("button").filter({ hasText: new RegExp(`^${Number(day.slice(-2))}$`) }).click();
  assert.equal(await page.getByRole("button", { name: /^Período dos compromissos:/ }).getAttribute("aria-label"), "Período dos compromissos: Dia");
  await page.getByRole("menu").waitFor({ state: "detached" });
  await layoutButton.click();
  await page.getByRole("menuitemradio", { name: "Lista" }).click();
  await pickPeriod("Personalizado");
  const customForm = page.getByRole("dialog", { name: "Período personalizado" }).getByRole("form", { name: "Período personalizado" });
  await customForm.getByLabel("De", { exact: true }).fill(day);
  await customForm.getByLabel("Até", { exact: true }).fill(new Date(Date.parse(`${day}T12:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10));
  await customForm.getByRole("button", { name: "Salvar período", exact: true }).click();
  await customForm.getByRole("alert").filter({ hasText: "até 42 dias" }).waitFor();
  await customForm.getByLabel("Até", { exact: true }).fill(day);
  await customForm.getByTestId("custom-days").filter({ hasText: "1 dia · 42 dias no máximo" }).waitFor();
  await page.screenshot({ path: path.join(directory, "inicio-personalizado.png"), fullPage: false });
  await customForm.getByRole("button", { name: "Salvar período", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(await page.getByRole("button", { name: /^Período dos compromissos:/ }).getAttribute("aria-label"), "Período dos compromissos: Personalizado");
  await page.getByTestId("period-label").filter({ hasText: /^1 dia · / }).waitFor();
  await page.screenshot({ path: path.join(directory, "inicio-personalizado-salvo.png"), clip: { x: 980, y: 90, width: 460, height: 420 } });
  assert.equal(await page.getByRole("form", { name: "Período personalizado" }).count(), 0);
  await page.getByRole("button", { name: "Ver compromisso: Compromisso fictício 14", exact: true }).filter({ visible: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("dra.inicio.periodo-personalizado") ?? "null")), { from: day, to: day });
  await page.reload();
  await page.getByRole("button", { name: "Ver compromisso: Compromisso fictício 8", exact: true }).filter({ visible: true }).waitFor();
  await pickPeriod("Personalizado");
  assert.equal(await page.getByRole("form", { name: "Período personalizado" }).getByLabel("De", { exact: true }).inputValue(), day);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: /^Período dos compromissos:/ }).getAttribute("aria-label"), "Período dos compromissos: Semana");
  assert.equal(await page.getByText("Nenhuma consulta neste dia", { exact: true }).count(), 0);
  pass("Seus compromissos: dia, semana (somente dias com compromisso), mês e período personalizado salvo; lista por padrão e grade no menu do ícone, sem inventar status clínico");

  await page.getByTestId("whatsapp-iphone-mockup").waitFor();
  await page.getByText("Clique em cima de qualquer mensagem do Bot para alterar o comportamento", { exact: true }).waitFor();
  assert.equal(await page.getByRole("radio", { name: "Ajustar respostas", exact: true }).count(), 0);
  await page.getByRole("button", { name: "Opções e histórico do simulador", exact: true }).click();
  assert.equal(await page.getByLabel("Tipo de simulação", { exact: true }).count(), 0);
  await page.getByRole("button", { name: "Opções e histórico do simulador", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar conversa", exact: true }).click();
  const composer = page.getByLabel("Mensagem de teste", { exact: true });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route("**/simulations/*/messages", async route => { await gate; await route.continue(); }, { times: 1 });
  try {
    for (const message of ["Como funciona a primeira consulta?", "E quanto custa?"]) {
      await composer.fill(message);
      await page.getByRole("button", { name: "Enviar mensagem", exact: true }).click();
      await page.getByRole("log").getByText(message, { exact: true }).waitFor({ timeout: 3000 });
      assert.equal(await composer.inputValue(), "");
    }
    await composer.fill("Rascunho preservado");
  } finally { release(); }
  const replies = page.getByRole("button", { name: "Selecionar resposta para ajuste", exact: true });
  await replies.nth(1).waitFor();
  assert.equal(await composer.inputValue(), "Rascunho preservado");
  await composer.fill("");
  pass("Duas mensagens aparecem antes da primeira resposta e preservam a próxima digitação");
  const inert = '<script type="text/plain">QA-LITERAL</script> <b data-qa="literal">teste</b> https://fatura.example.invalid';
  let outbound=0;
  await page.route("https://fatura.example.invalid/**", route=>{outbound++;return route.abort()});
  await composer.fill(inert);
  await page.getByRole("button", {name:"Enviar mensagem", exact:true}).click();
  await replies.nth(2).waitFor();
  const log=page.getByRole("log");
  await log.getByText(inert,{exact:true}).waitFor();
  assert.equal(await log.locator('script, [data-qa=literal], a[href*="fatura.example.invalid"]').count(),0);
  assert.equal(outbound,0);
  pass("Texto do paciente permanece literal sem criar script, tag ou link nem solicitar a URL");
  await replies.first().click();
  const adjustment = page.getByTestId("adjustment-slot").getByRole("region", { name: "Ajustar resposta", exact: true });
  await adjustment.waitFor();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 1260 });
    const [agendaBox, adjustBox] = await Promise.all([page.getByRole("complementary", { name: "Seus compromissos", exact: true }).boundingBox(), adjustment.boundingBox()]);
    await page.screenshot({ path: path.join(directory, `inicio-ajuste-${width}.png`), fullPage: true });
    assert.ok(Math.abs(agendaBox.y - adjustBox.y) < 2 && Math.abs(agendaBox.width - adjustBox.width) < 2 && adjustBox.x > agendaBox.x, `Ajuste ao lado dos compromissos, meio a meio, em ${width}`);
    assert.equal(await adjustment.evaluate(card => [...card.querySelectorAll("*")].some(node => node.getBoundingClientRect().right > card.getBoundingClientRect().right + 1)), false, `Ajuste sem conteúdo cortado em ${width}`);
  }
  await page.setViewportSize({ width: 1440, height: 1260 });
  await page.getByRole("button", { name: "Não informar valores", exact: true }).click();
  const before = await database.assistantBehaviorRule.count();
  await page.getByRole("button", { name: "Salvar ajuste", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Regra salva e em uso. Teste na próxima mensagem" }).waitFor();
  assert.equal(await database.assistantBehaviorRule.count(), before + 1);
  pass("Simulador integrado com mockup iPhone envia conversa com IA e salva regra clicando direto na resposta do bot");
  const simulatorCard = page.getByRole("region", { name: "Simulador de atendimento" });
  assert.equal(await simulatorCard.getByText("Converse como um paciente. Usa créditos da IA.").count(), 0);
  await simulatorCard.getByRole("button", { name: "Sobre o simulador", exact: true }).hover();
  await page.getByText("Converse como um paciente. Usa créditos da IA.", { exact: true }).waitFor();
  const [titleBox, addBox] = await Promise.all([simulatorCard.getByRole("heading", { name: "Simulador", exact: true }).boundingBox(), simulatorCard.getByRole("button", { name: "Nova conversa", exact: true }).first().boundingBox()]);
  assert.ok(Math.abs((titleBox.y + titleBox.height / 2) - (addBox.y + addBox.height / 2)) < 12, "Botões na mesma linha do título");
  await page.mouse.move(5, 5);
  pass("Simulador à direita: título com ícone de informação e ações na mesma linha");
  for (const [width, height] of [[1440, 1260], [834, 1500], [390, 1080], [320, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Sem overflow em ${width}`);
    if (width < 768) {
      assert.equal(await page.getByRole("heading", { name: "Simulador", exact: true }).isVisible(), false);
      assert.equal(await page.locator('a[href^="https://wa.me/"]').count(), 0);
    }
    await page.screenshot({ path: path.join(directory, `inicio-${width}.png`), fullPage: true });
  }
  pass("Início responsivo em 1440, 834, 390 e 320px sem overflow; celular tem agenda e atalho do simulador");
  await page.unroute("**/api/v1/calendar/status");
  await page.unroute("**/api/v1/calendar/events?**");
}
