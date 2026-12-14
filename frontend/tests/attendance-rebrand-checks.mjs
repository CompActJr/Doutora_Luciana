import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export async function runAttendanceRebrandChecks({ page, database, root, pass }) {
  const directory = path.join(root, "frontend/.next/rebrand-stage6");
  await mkdir(directory, { recursive: true });
  const title = "[EXEMPLO] Orientação fictícia sobre valores";
  const item = await database.responseTemplate.create({ data: { title, category: "Financeiro", questionExamples: ["Qual o valor da avaliação fictícia?"], answer: "O orçamento fictício depende da avaliação. Procure a clínica.", reviewStatus: "needs_review" } });
  await database.responseTemplate.createMany({ data: Array.from({ length: 21 }, (_, i) => ({ title: `[EXEMPLO] Resposta fictícia ${i + 1}`, category: "Teste", questionExamples: [`Pergunta fictícia ${i + 1}?`], answer: "Conteúdo fictício para validar paginação.", reviewStatus: "needs_review" })) });
  await page.setViewportSize({ width: 1440, height: 1120 });
  await page.goto("http://localhost:3100/respostas");
  await page.getByRole("button", { name: "Exemplos · 22", exact: true }).waitFor();
  await page.getByRole("button", { name: "Exemplos · 22", exact: true }).click();
  await page.getByRole("button", { name: /Orientação fictícia sobre valores/ }).click();
  assert.equal(await page.getByLabel("Título do modelo", { exact: true }).inputValue(), "Orientação fictícia sobre valores");
  assert.equal(await page.getByText(/\[EXEMPLO\]/).count(), 0);
  pass("Origem Exemplo funciona além da primeira página; prefixo fica preservado no dado e oculto na interface");

  await page.getByRole("button", { name: "Testar no simulador", exact: true }).click();
  const test = page.getByRole("complementary", { name: "Teste rápido", exact: true });
  await test.getByText(item.answer, { exact: true }).waitFor();
  await page.getByLabel("A assistente responde", { exact: true }).fill("Texto fictício revisado para a avaliação.");
  await test.getByText("Texto fictício revisado para a avaliação.", { exact: true }).waitFor();
  assert.equal(await test.getByRole("button", { name: "Testar sem IA" }).isDisabled(), true);
  await page.getByLabel("Pergunta 1", { exact: true }).fill("Como funciona a avaliação fictícia?");
  await page.getByRole("button", { name: "+ adicionar pergunta", exact: true }).click();
  await page.getByLabel("Pergunta 2", { exact: true }).fill("Preciso de avaliação fictícia?");
  await page.getByLabel("Revisão do modelo", { exact: true }).selectOption("reviewed");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Rascunho salvo" }).waitFor();
  const stored = await database.responseTemplate.findUniqueOrThrow({ where: { id: item.id } });
  assert.equal(stored.title, title); assert.equal(stored.questionExamples.length, 2);
  assert.equal(stored.reviewStatus, "reviewed");
  // A seleção de um item distante rola a lista. A captura deve mostrar também
  // a busca e os filtros, sem alterar a seleção ou os dados do ensaio.
  await page.getByRole("region", { name: "Seus modelos", exact: true }).evaluate(element => { element.scrollTop = 0; });
  await page.screenshot({ path: path.join(directory, "respostas-1440.png"), fullPage: true });
  await test.getByRole("button", { name: "Testar sem IA" }).click();
  await test.getByLabel("Mensagem de teste", { exact: true }).fill("Como funciona a avaliação fictícia?");
  await test.getByRole("button", { name: "Enviar mensagem", exact: true }).click();
  await test.getByRole("log").getByText(stored.answer, { exact: true }).waitFor();
  await test.getByRole("button", { name: "Fechar teste", exact: true }).click();
  pass("Chips de perguntas e resposta persistem; prévia acompanha formulário, teste demonstrativo usa cópia salva");

  for (const width of [834, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `editor ${width}px`);
    await page.screenshot({ path: path.join(directory, `resposta-editor-${width}.png`), fullPage: true });
  }
  await page.getByRole("button", { name: "Voltar aos modelos", exact: true }).click();
  await page.getByLabel("Buscar respostas", { exact: true }).fill("Orientação fictícia");
  await page.getByRole("button", { name: "Exemplos · 1", exact: true }).waitFor();
  await page.screenshot({ path: path.join(directory, "respostas-390.png"), fullPage: true });
  await page.getByRole("button", { name: /Orientação fictícia sobre valores/ }).click();
  await database.responseTemplate.update({ where: { id: item.id }, data: { revision: { increment: 1 } } });
  await page.getByLabel("A assistente responde", { exact: true }).fill("Edição local preservada em conflito.");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.getByRole("alert").filter({ hasText: "Seu texto foi preservado" }).waitFor();
  assert.equal(await page.getByLabel("A assistente responde", { exact: true }).inputValue(), "Edição local preservada em conflito.");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Descartar", exact: true }).click();
  pass("Atendimento sem overflow em 320/390/834px e conflito de revisão preserva edição local");

  await page.goto("http://localhost:3100/conhecimento");
  await page.getByRole("button", { name: /Clínica fictícia/ }).click();
  await page.setViewportSize({ width: 1440, height: 1120 });
  await page.getByLabel("Revisão da informação", { exact: true }).selectOption("needs_review");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Informação salva" }).waitFor();
  assert.equal((await database.knowledgeEntry.findFirstOrThrow({ where: { title: "Clínica fictícia" } })).reviewStatus, "needs_review");
  await page.getByRole("button", { name: "Testar no simulador", exact: true }).click();
  await page.screenshot({ path: path.join(directory, "conhecimento-1440.png"), fullPage: true });
  await page.goto("http://localhost:3100/assistente");
  await page.getByRole("button", { name: /^Tom de voz/ }).click();
  await page.getByRole("radio", { name: /Objetivo/ }).check();
  await page.getByRole("radio", { name: "Curtas", exact: true }).click();
  await page.getByLabel("Tom de voz", { exact: true }).fill("Português brasileiro, uma pergunta por vez.");
  await page.getByRole("button", { name: "Salvar e continuar", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Configuração salva" }).waitFor();
  const assistant = await database.assistantSettings.findUniqueOrThrow({ where: { id: "clinic" } });
  assert.equal(assistant.tone, "Estilo: Objetivo\nTamanho das mensagens: Curtas\n\nPortuguês brasileiro, uma pergunta por vez.");
  await page.reload();
  await page.getByRole("button", { name: /^Tom de voz/ }).click();
  assert.equal(await page.getByRole("radio", { name: /Objetivo/ }).isChecked(), true);
  assert.equal(await page.getByLabel("Tom de voz", { exact: true }).inputValue(), "Português brasileiro, uma pergunta por vez.");
  await page.screenshot({ path: path.join(directory, "assistente-1440.png"), fullPage: true });
  for (const width of [834, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `assistente ${width}px`);
    if (width === 390) await page.screenshot({ path: path.join(directory, "assistente-390.png"), fullPage: true });
  }
  pass("Estilo e tamanho são serializados no campo de tom existente, sobrevivem ao reload e mantêm layout responsivo");
}
