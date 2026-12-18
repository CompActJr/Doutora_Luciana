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

  assert.equal(await page.getByRole("link", { name: "Esqueci minha senha" }).count(), 0);
  for (const route of ["recuperar-senha", "redefinir-senha?token=ficticio"]) {
    await page.goto("http://localhost:3100/" + route);
    await page.waitForURL("**/login");
    await page.getByRole("button", { name: "Entrar", exact: true }).waitFor();
  }
  pass("Recuperação desativada e links antigos redirecionados para o login");
}
