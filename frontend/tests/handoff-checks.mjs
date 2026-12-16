import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

// Aba "Conversas": aviso geral, devolução e número da doutora. Nada é enviado.
export async function runHandoffChecks({ page, database, root, pass }) {
  const directory = path.join(root, "frontend/.next/handoffs");
  await mkdir(directory, { recursive: true });
  const banner = page.getByTestId("handoff-banner");
  const fits = async (label) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, label);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("http://localhost:3100/conversas");
  await page.getByRole("heading", { name: "Nenhuma conversa esperando você" }).waitFor();
  assert.equal(await banner.count(), 0);
  const hours = page.getByRole("spinbutton", { name: "Horas sem mensagens" });
  assert.equal(await hours.inputValue(), "24");
  await hours.fill("12");
  await page.getByRole("button", { name: "Salvar prazo" }).click();
  await page.getByText("Prazo de retomada atualizado.").waitFor();
  await page.reload();
  assert.equal(await hours.inputValue(), "12");
  pass("Prazo de retomada salvo e mantido ao recarregar Conversas");

  await database.whatsappHandoff.createMany({ data: [
    { phone: "5511900000001", phoneKey: "551100000001", name: "Ana fictícia", reason: "Relata dor, sangramento, inchaço ou outra urgência", lastMessageAt: new Date() },
    { phone: "5511900000002", phoneKey: "551100000002", reason: "Pediu para falar com você" },
  ] });
  await page.goto("http://localhost:3100/dashboard");
  await banner.getByText("2 pacientes estão esperando você no WhatsApp.", { exact: true }).waitFor();
  await page.screenshot({ path: path.join(directory, "inicio-1440.png") });
  await banner.getByRole("link", { name: "Ver conversas" }).click();
  await page.waitForURL("**/conversas");
  await page.getByRole("heading", { name: "Ana fictícia", exact: true }).waitFor();
  assert.equal(await banner.count(), 0, "a própria aba não repete o aviso");
  assert.equal(await page.getByRole("link", { name: /Ana fictícia no WhatsApp/ }).getAttribute("href"), "https://wa.me/5511900000001");
  assert.equal(await page.getByRole("heading", { name: "(11) 90000-0002", exact: true }).count(), 1, "sem nome, mostra o número");
  pass("Aviso aparece nas telas do painel e leva às conversas que esperam a doutora, com motivo e atalho do WhatsApp");

  const form = page.getByRole("form", { name: "Aviso no seu WhatsApp" }), phone = page.getByLabel("Seu número com DDD");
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

  await page.getByRole("button", { name: "Devolver Ana fictícia para a assistente" }).click();
  await page.getByRole("status").filter({ hasText: "A assistente voltou a responder Ana fictícia." }).waitFor();
  await page.getByRole("heading", { name: "Ana fictícia", exact: true }).waitFor({ state: "detached" });
  assert.equal(await database.whatsappHandoff.count(), 1);
  await page.goto("http://localhost:3100/respostas");
  await banner.getByText("Um paciente está esperando você no WhatsApp.", { exact: true }).waitFor(); await fits("aviso 320px");
  await database.whatsappHandoff.deleteMany();
  pass("Devolver retira só aquele paciente da lista e apaga o registro");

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
