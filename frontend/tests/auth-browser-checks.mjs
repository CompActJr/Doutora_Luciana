import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export async function runAuthChecks({ page, root, pass }) {
  const directory = path.join(root, "frontend/.next/rebrand-stage4");
  await mkdir(directory, { recursive: true });
  await page.goto("http://localhost:3100/login");
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[1440, 900], [834, 1112], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const submit = await page.getByRole("button", { name: "Entrar", exact: true }).boundingBox();
    assert.ok(submit.height >= 52);
    if (width === 390) assert.ok(submit.y > 700 && submit.y + submit.height < height);
    const email = await page.getByLabel("E-mail", { exact: true }).boundingBox();
    assert.equal(email.height, 50);
    await page.screenshot({ path: path.join(directory, `login-${width}.png`), fullPage: true });
  }
  pass("Login em 1440/834/390/320px, campos de 50px e ação fixa no celular sem overflow");

  // Failure fixture exercises pending/error UI without attempting a real account.
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route("**/api/v1/auth/sign-in/email", async (route) => {
    await gate;
    await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ message: "E-mail ou senha inválidos." }) });
  });
  await page.getByLabel("E-mail", { exact: true }).fill("auth-test@example.invalid");
  await page.getByLabel("Senha", { exact: true }).fill("senha-ficticia");
  await page.getByLabel("Senha", { exact: true }).press("Enter");
  await page.getByRole("button", { name: "Aguarde…", exact: true }).waitFor();
  assert.equal(await page.getByLabel("E-mail", { exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: "Mostrar senha" }).isDisabled(), true);
  release();
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByLabel("Senha", { exact: true }).inputValue(), "senha-ficticia");
  await page.unroute("**/api/v1/auth/sign-in/email");
  pass("Enter envia o formulário; processamento bloqueia controles e erro preserva os campos");

  await page.getByRole("link", { name: "Esqueci minha senha" }).click();
  await page.getByLabel("E-mail", { exact: true }).fill("auth-test@example.invalid");
  await page.getByRole("button", { name: "Enviar instruções" }).click();
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByRole("status").count(), 0);
  await page.goto("http://localhost:3100/redefinir-senha");
  await page.getByRole("alert").filter({ hasText: "Link inválido" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Salvar nova senha" }).count(), 0);
  await page.goto("http://localhost:3100/redefinir-senha?token=ficticio");
  await page.getByLabel("Nova senha", { exact: true }).fill("senha-ficticia-123");
  await page.getByLabel("Confirme a nova senha", { exact: true }).fill("senha-diferente-456");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await page.getByRole("alert").filter({ hasText: "As senhas não conferem" }).waitFor();
  pass("Recuperação sem SMTP não simula sucesso; redefinição valida token ausente e confirmação");
}
