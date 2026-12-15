import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const calendarMode = process.argv.includes("--calendar");
const fullSuite = !process.argv.some(argument => ["--calendar", "--rules", "--components", "--dashboard", "--attendance", "--handoffs", "--integrations", "--mobile", "--contrast"].includes(argument));
const startedAt = new Date().toISOString();
const dashboardMode = false;

const require = createRequire(process.env.PLAYWRIGHT_PACKAGE_JSON || import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); }
catch { throw new Error("Disponibilize Playwright e Chromium para este ensaio. Opcional: PLAYWRIGHT_PACKAGE_JSON e PLAYWRIGHT_EXECUTABLE_PATH. Nenhuma instalação ou build é executada pelo runner."); }
const { createDatabase } = await import(pathToFileURL(path.join(root, "backend/src/plugins/database.ts")));
const { createUser } = await import(pathToFileURL(path.join(root, "backend/src/modules/users/service.ts")));
process.loadEnvFile(path.join(root, ".env"));
const connection = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(connection.hostname)); assert.equal(connection.pathname, "/dra_app");
const databaseName = `dra_auth_test_ui_${randomUUID().replaceAll("-", "")}`;
connection.pathname = `/${databaseName}`;
const env = { ...process.env, NODE_ENV: "test", DATABASE_URL: connection.toString(), BETTER_AUTH_SECRET: randomBytes(32).toString("hex"), APP_ORIGIN: "http://localhost:3100", API_INTERNAL_URL: "http://127.0.0.1:3101", HOST: "127.0.0.1", PORT: "3101", SMTP_HOST: "", SMTP_FROM: "", SMTP_USER: "", SMTP_PASSWORD: "", OPENAI_API_KEY: "", OPENAI_MODEL: "", OPENAI_ADMIN_KEY: "", EVOLUTION_API_URL: "", EVOLUTION_API_KEY: "", WHATSAPP_TEST_ALLOWED_NUMBERS: "" };
// Configuração fictícia só no servidor de ensaio, nunca no ambiente de desenvolvimento.
Object.assign(env, { TEST_CALENDAR_BROWSER: calendarMode || dashboardMode ? "true" : "false", GOOGLE_CALENDAR_CLIENT_ID: calendarMode || dashboardMode ? "fixture-client" : "", GOOGLE_CALENDAR_CLIENT_SECRET: calendarMode || dashboardMode ? "fixture-secret" : "", GOOGLE_CALENDAR_TOKEN_KEY: calendarMode || dashboardMode ? randomBytes(32).toString("hex") : "" });
const compose = ["compose", "--env-file", ".env", "-f", "compose.yaml", "-f", "compose.dev.yaml"];
const docker = (args) => execFileSync("docker", [...compose, ...args], { cwd: root, stdio: "pipe", windowsHide: true });
let database, backend, frontend, browser, page, created = false;
const checks = [], errors = [], external = [];
const pass = (text) => { checks.push(text); console.log("CHECK:", text); };
function server(args, cwd, environment) {
  const child = spawn(process.execPath, args, { cwd, env: environment, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  let diagnostic = "";
  child.stderr.on("data", chunk => { diagnostic = (diagnostic + chunk.toString()).slice(-6000); });
  child.startupDiagnostic = () => {
    let safe = diagnostic;
    for (const [key, value] of Object.entries(environment)) if (/SECRET|TOKEN|KEY|PASSWORD|DATABASE_URL/i.test(key) && value) safe = safe.split(value).join("[redacted]");
    return safe;
  };
  return child;
}
// Ao capturar a tela, o Playwright esconde o cursor dos campos (caret-color). Se isso
// acontece durante a hidratação, o React acusa diferença que não existe no painel.
function onlyCaptureCaret(text) {
  const changed = text.split("\n").filter((line) => /^[+-]\s{2,}/.test(line));
  return changed.length > 0 && changed.every((line) => line.includes("caret-color"));
}
async function ready(url, child) {
  const until = Date.now() + 120000;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`Servidor de ensaio encerrou (${child.exitCode}): ${child.startupDiagnostic()}`);
    try { if ((await fetch(url, { signal: AbortSignal.timeout(5000) })).ok) return; } catch {} await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Servidor de ensaio indisponível: ${url}. ${child.startupDiagnostic()}`);
}
// Não reutilizar um servidor de outro trabalho nas portas do ensaio.
for (const port of [3100, 3101]) {
  const { createServer } = await import("node:net");
  await new Promise((resolve, reject) => { const probe = createServer(); probe.once("error", () => reject(new Error(`Porta ${port} ocupada; encerre somente o servidor de ensaio responsável.`))); probe.listen(port, "127.0.0.1", () => probe.close(resolve)); });
}
try {
  if (fullSuite || calendarMode) await rm(path.join(root, "frontend/.next/rebrand-stage10", calendarMode ? "calendar-results.json" : "general-results.json"), { force: true });
  docker(["up", "-d", "--no-build", "--wait", "postgres"]);
  docker(["exec", "-T", "postgres", "createdb", "-U", "postgres", "-O", "dra_app", databaseName]); created = true;
  execFileSync(process.execPath, [path.join(root, "backend/node_modules/prisma/build/index.js"), "migrate", "deploy"], { cwd: path.join(root, "backend"), env, stdio: "pipe", windowsHide: true });
  database = createDatabase(env.DATABASE_URL);
  const password = randomBytes(24).toString("hex");
  await createUser(database, { name: "Doutora fictícia", email: "browser-admin@example.invalid", password });
  await database.responseTemplate.create({ data: { title: "Primeira consulta fictícia", category: "Teste", questionExamples: ["Como funciona a primeira consulta?"], answer: "A consulta fictícia começa com uma conversa.", kind: "response" } });
  await database.responseTemplate.create({ data: { title: "Clínica fictícia", category: "Teste", kind: "knowledge", answer: "Dados exclusivamente fictícios." } });
  await database.assistantSettings.create({ data: { id: "clinic", displayName: "Assistente fictícia", introduction: "Olá!", tone: "Acolhedor", boundaries: "Sem diagnósticos", handoffTriggers: ["quero ajuda humana"], handoffMessage: "Procure a equipe fictícia.", schedulingInstructions: "Sem prometer horários." } });
  backend = server(["--import", "tsx", "tests/fixtures/content-browser-server.ts"], path.join(root, "backend"), env);
  await copyFile(path.join(root, "frontend/tsconfig.json"), path.join(root, "frontend/tsconfig.browser-test.json"));
  frontend = server([path.join(root, "frontend/node_modules/next/dist/bin/next"), "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3100"], path.join(root, "frontend"), { ...env, NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", DRA_BROWSER_TEST: "true", PORT: "3100" });
  await ready("http://127.0.0.1:3101/api/v1/ready", backend); await ready("http://localhost:3100/login", frontend);
  browser = await chromium.launch({ ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}), headless: true });
  const context = await browser.newContext({ viewport: { width: 1536, height: 1050 } });
  page = await context.newPage();
  // A primeira navegação compila as rotas do Next em modo de desenvolvimento.
  page.setDefaultNavigationTimeout(120000);
  page.on("pageerror", (e) => errors.push(`[${page.url()}] ${e.message}`));
  page.on("console", (message) => { if (message.type() === "error" && /Encountered two children|hydration|In HTML,|Cannot update a component/i.test(message.text()) && !onlyCaptureCaret(message.text())) errors.push(`[${page.url()}] ${message.text()}`); });
  context.on("request", (request) => { const url = new URL(request.url()); if (["http:", "https:"].includes(url.protocol) && !["localhost", "127.0.0.1"].includes(url.hostname) && !((calendarMode || dashboardMode) && url.hostname === "accounts.google.com")) external.push(url.origin); });
  async function login(role) { await page.goto("http://localhost:3100/login"); await page.getByLabel("E-mail", { exact: true }).fill(`browser-${role}@example.invalid`); await page.getByLabel("Senha", { exact: true }).fill(password); await page.getByRole("button", { name: "Entrar", exact: true }).click(); await page.waitForURL("**/dashboard"); if (!dashboardMode) await page.goto("http://localhost:3100/respostas"); }
  const { navigatePanel, runShellChecks } = await import("./shell-browser-checks.mjs");
  const navigate = (name, pathname) => navigatePanel(page, pathname);
  if (process.argv.includes("--handoffs")) {
    await login("admin");
  } else if (calendarMode) {
    await login("admin");
    const { runCalendarRebrandChecks } = await import("./calendar-rebrand-checks.mjs");
    await runCalendarRebrandChecks({ page, context, database, root, pass });
  } else if (process.argv.includes("--integrations") || process.argv.includes("--mobile") || process.argv.includes("--contrast")) {
    await login("admin");
  } else {
    if (process.argv.includes("--components") || process.argv.includes("--rules") || process.argv.includes("--dashboard") || process.argv.includes("--attendance")) {
      await login("admin");
    } else {
      const { runAuthChecks } = await import("./auth-browser-checks.mjs");
      await runAuthChecks({ page, root, pass });
      await runShellChecks({ page, context, database, root, login, pass });
      const { runDesignBrowserChecks } = await import("./design-browser-checks.mjs");
      await runDesignBrowserChecks({ page, database, root, login, navigate, pass });
    }
    const { runComponentChecks } = await import("./components-browser-checks.mjs");
    if (!process.argv.includes("--components") && !process.argv.includes("--dashboard") && !process.argv.includes("--attendance")) {
      const { runBehaviorRuleChecks } = await import("./behavior-rules-browser-checks.mjs");
      await runBehaviorRuleChecks({ page, database, root, pass });
    }
    if (!process.argv.includes("--rules") && !process.argv.includes("--dashboard") && !process.argv.includes("--attendance")) await runComponentChecks({ page, root, pass });
    if (!process.argv.includes("--rules") && !process.argv.includes("--components") && !process.argv.includes("--attendance")) {
      const { runDashboardRebrandChecks } = await import("./dashboard-rebrand-checks.mjs");
      await runDashboardRebrandChecks({ page, database, root, pass });
    }
    if (!process.argv.includes("--rules") && !process.argv.includes("--components") && !process.argv.includes("--dashboard")) {
      const { runAttendanceRebrandChecks } = await import("./attendance-rebrand-checks.mjs");
      await runAttendanceRebrandChecks({ page, database, root, pass });
      const { runAttendanceCountChecks } = await import("./attendance-counts-checks.mjs");
      await runAttendanceCountChecks({ page, database, pass });
    }
  }
  if (!calendarMode && (fullSuite || process.argv.includes("--handoffs"))) {
    const { runHandoffChecks } = await import("./handoff-checks.mjs");
    await runHandoffChecks({ page, database, root, pass });
  }
  if (!calendarMode && !["--rules", "--components", "--dashboard", "--attendance", "--handoffs", "--mobile", "--contrast"].some(flag => process.argv.includes(flag))) {
    const { runIntegrationsRebrandChecks } = await import("./integrations-rebrand-checks.mjs");
    await runIntegrationsRebrandChecks({ page, root, pass });
  }
  if (!calendarMode && !["--rules", "--components", "--dashboard", "--attendance", "--handoffs", "--integrations", "--contrast"].some(flag => process.argv.includes(flag))) {
    const { runMobileRebrandChecks } = await import("./mobile-rebrand-checks.mjs");
    await runMobileRebrandChecks({ page, database, root, pass });
  }
  if (fullSuite || process.argv.includes("--contrast")) {
    const { runContrastChecks } = await import("./contrast-browser-checks.mjs");
    await runContrastChecks({ page, root, pass });
  }
  if (fullSuite) {
    const { runFinalRebrandChecks } = await import("./final-rebrand-checks.mjs");
    await runFinalRebrandChecks({ page, root, pass });
  }
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  if (fullSuite || calendarMode) {
    const directory = path.join(root, "frontend/.next/rebrand-stage10");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, calendarMode ? "calendar-results.json" : "general-results.json"), JSON.stringify({ startedAt, completedAt: new Date().toISOString(), passed: checks.length, checks, errors, external }, null, 2));
  }
  const screenshotStages = calendarMode ? [7] : process.argv.includes("--integrations") ? [8] : process.argv.includes("--mobile") ? [9] : [2, 3, 4, 5, 6, 8, 9, 10];
  console.log(JSON.stringify({ passed: checks.length, checks, screenshots: screenshotStages.map(stage => `frontend/.next/rebrand-stage${stage}`), provider: "fixture local; sem chamadas externas" }, null, 2));
} catch (error) {
  if (page) { const dir = path.join(root, "frontend/.next/rebrand-stage2"); await mkdir(dir, { recursive: true }); await page.screenshot({ path: path.join(dir, "failure.png"), fullPage: true }).catch(() => {}); }
  console.error(error instanceof Error ? error.stack : "Falha no ensaio de navegador."); process.exitCode = 1;
}
finally {
  if (browser) await browser.close();
  for (const child of [frontend, backend]) if (child) { if (process.platform === "win32") { try { execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }); } catch {} } else child.kill("SIGTERM"); }
  if (database) await database.$disconnect();
  if (created) docker(["exec", "-T", "postgres", "dropdb", "-U", "postgres", "--force", databaseName]);
  if (frontend) await rm(path.join(root, "frontend/tsconfig.browser-test.json"), { force: true });
}
