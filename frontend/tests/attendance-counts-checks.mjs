import assert from "node:assert/strict";

// Contador da aba "O que ela sabe": total global de assuntos em uso, atualizado
// após mutações sem recarregar a página, sem regressão por resposta antiga e
// sem transformar indisponibilidade em zero.
export async function runAttendanceCountChecks({ page, database, pass }) {
  const selector = 'nav[aria-label="Áreas de atendimento"] a[href="/respostas"] [data-attendance-count]';
  const countText = () => page.locator(selector).textContent();
  const expectCount = (expected) => page.waitForFunction(([target, value]) => document.querySelector(target)?.textContent === value, [selector, String(expected)], { timeout: 10000 });
  const inUse = () => database.responseTemplate.count({ where: { isActive: true } });
  const use = page.getByRole("switch", { name: "Usar no atendimento", exact: true });
  async function save(on) {
    await use.setChecked(on);
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await page.getByRole("status").filter({ hasText: on ? "Assunto salvo e em uso." : "Está fora do atendimento" }).waitFor();
  }
  // Mesma referência de função para route/unroute.
  const countRequest = (url) => url.pathname === "/api/v1/responses" && url.search === "?state=active&page=1";

  // Mais de uma página em uso: o total não pode ser o tamanho da página (20).
  await database.responseTemplate.createMany({ data: Array.from({ length: 25 }, (_, i) => ({ title: `Contador fictício ${i + 1}`, category: "Contagem", questionExamples: [], answer: "Resposta fictícia para contagem." })) });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://localhost:3100/respostas");
  const initial = await inUse();
  assert.ok(initial > 20);
  await expectCount(initial);

  await page.getByRole("button", { name: "Novo assunto", exact: true }).first().click();
  await page.getByLabel("Assunto", { exact: true }).fill("Contagem criada pela interface");
  await page.getByLabel("O que ela deve saber ou responder", { exact: true }).fill("Texto fictício criado no ensaio de contagem.");
  await save(true);
  await expectCount(initial + 1);
  await page.locator(".editor-options > summary").click();
  await page.getByRole("button", { name: "Duplicar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Cópia criada" }).waitFor();
  await page.waitForTimeout(400);
  assert.equal(await countText(), String(initial + 1), "cópia nasce fora de uso");
  await save(true); await expectCount(initial + 2);
  await save(false); await expectCount(initial + 1);
  await save(true); await expectCount(initial + 2);
  assert.equal(await inUse(), initial + 2);
  pass("Aba atualiza o total em uso após criar, duplicar, ligar e desligar, sem recarregar; total global acima de uma página");

  await page.getByRole("button", { name: /^Fora de uso/ }).click();
  await page.getByLabel("Buscar assuntos", { exact: true }).fill("termo-inexistente-ficticio");
  await page.getByText("Nenhum assunto encontrado").waitFor();
  assert.equal(await countText(), String(initial + 2));
  await page.getByLabel("Buscar assuntos", { exact: true }).fill("");
  await page.getByRole("button", { name: /^Todos/ }).click();
  pass("Busca e filtros mudam a lista sem alterar o total em uso da aba");

  // Uma leitura anterior retida não pode sobrescrever a mais recente.
  let releaseStale;
  const staleGate = new Promise((resolve) => { releaseStale = resolve; });
  let held = 0;
  await page.route(countRequest, async (route) => {
    if (held++ > 0) return route.continue();
    await staleGate;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], total: 999, page: 1, pageSize: 20, categories: [] }) }).catch(() => {});
  });
  await save(false); await save(true);
  await expectCount(initial + 2);
  releaseStale();
  await page.waitForTimeout(800);
  assert.equal(await countText(), String(initial + 2));
  assert.ok(held >= 2);
  await page.unroute(countRequest);
  pass("Leitura antiga do total, retida e liberada depois, não sobrescreve a mais recente");

  // Indisponibilidade aparece como "—", não como zero.
  await page.route(countRequest, (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  await save(false); await expectCount("—");
  await page.unroute(countRequest);
  await save(true); await expectCount(initial + 2);
  pass("Falha na leitura do total mostra indisponível (—), sem zero fictício, e a contagem volta na próxima gravação");
}
