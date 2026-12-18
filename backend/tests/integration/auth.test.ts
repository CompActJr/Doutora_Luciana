import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { createApp } from "../../src/app.js";
import { readEnvironment } from "../../src/config/env.js";
import { createDatabase } from "../../src/plugins/database.js";
import { createAuth } from "../../src/modules/auth/auth.js";
import { createUser } from "../../src/modules/users/service.js";

const databaseURL = process.env.TEST_DATABASE_URL;
if (!databaseURL) throw new Error("Execute pnpm run test:integration na raiz para criar um banco isolado.");

test("autenticação com PostgreSQL isolado", { skip: !databaseURL }, async (t) => {
  assert.match(new URL(databaseURL!).pathname, /^\/dra_auth_test_[a-z0-9_]+$/);
  const database = createDatabase(databaseURL!);
  const env = readEnvironment({ DATABASE_URL: databaseURL, NODE_ENV: "test", BETTER_AUTH_SECRET: randomBytes(32).toString("hex") });
  const emails: { email: string; url: string }[] = [];
  const sendMail = async (message: { email: string; url: string }) => { emails.push(message); };
  const auth = createAuth(database, env, sendMail);
  const app = createApp({ logger: false, checkDatabase: async () => { await database.$queryRaw`SELECT 1`; },
    authServices: { auth, database, env, resetEmailEnabled: true } });
  t.after(async () => { await app.close(); await database.$disconnect(); });
  const password = "Senha-local-de-teste-2026!";
  const admin = await createUser(database, { name: "Doutora de teste", email: "admin@example.invalid", password });
  let address = 1;
  const post = (path: string, body: object, cookie = "", extra: Record<string, string> = {}, ip?: string) => app.inject({
    method: "POST", url: path, payload: body, remoteAddress: ip ?? `198.51.100.${address++}`,
    headers: { origin: env.APP_ORIGIN, "content-type": "application/json", cookie, ...extra },
  });
  const get = (path: string, cookie = "") => app.inject({ url: path, headers: { cookie } });
  function cookie(response: Awaited<ReturnType<typeof post>>) {
    const raw = response.headers["set-cookie"];
    return (Array.isArray(raw) ? raw : raw ? [raw] : []).map((value) => value.split(";")[0]).join("; ");
  }
  async function login(email: string, pass = password) {
    const response = await post("/api/v1/auth/sign-in/email", { email, password: pass });
    assert.equal(response.statusCode, 200, response.body);
    return cookie(response);
  }
  const adminCookie = await login(admin.email);

  await t.test("não permite cadastro público, nem entrada com senha errada", async () => {
    const signup = await post("/api/v1/auth/sign-up/email", { name: "Invasor", email: "intruso@example.invalid", password, role: "admin" });
    assert.equal(signup.statusCode, 404);
    const bad = await post("/api/v1/auth/sign-in/email", { email: admin.email, password: "senha-incorreta" });
    assert.equal(bad.statusCode, 401);
    assert.equal(await database.user.count(), 1);
    assert.notEqual((await database.account.findFirstOrThrow({ where: { userId: admin.id } })).password, password);
  });
  await t.test("cookies protegidos, sessão persistida e permissões na API", async () => {
    const signedIn = await post("/api/v1/auth/sign-in/email", { email: admin.email, password });
    assert.match(String(signedIn.headers["set-cookie"]), /HttpOnly/i);
    assert.match(String(signedIn.headers["set-cookie"]), /SameSite=Lax/i);
    assert.equal((await get("/api/v1/me")).statusCode, 401);
    assert.equal((await get("/api/v1/users", adminCookie)).statusCode, 404);
    const me = await get("/api/v1/me", adminCookie);
    assert.equal(me.statusCode, 200);
    assert.ok(!/password|role|accessToken/.test(me.body));
    const recreated = createApp({ logger: false, checkDatabase: async () => {}, authServices: {
      auth: createAuth(database, env, sendMail), database, env, resetEmailEnabled: true,
    } });
    try { assert.equal((await recreated.inject({ url: "/api/v1/me", headers: { cookie: adminCookie } })).statusCode, 200); }
    finally { await recreated.close(); }
  });
  await t.test("não há gestão de pessoas e bootstrap não cria outra conta", async () => {
    for (const method of ["GET", "POST", "PATCH"] as const) {
      const response = await app.inject({ method, url: method === "PATCH" ? `/api/v1/users/${admin.id}` : "/api/v1/users", headers: { cookie: adminCookie, origin: env.APP_ORIGIN }, ...(method === "GET" ? {} : { payload: {} }) });
      assert.equal(response.statusCode, 404);
    }
    await assert.rejects(createUser(database, { name: "Outra pessoa", email: "outra@example.invalid", password }));
    assert.equal(await database.user.count(), 1);
  });
  await t.test("conta legada e sessão antiga não recebem acesso nem novo login", async () => {
    const { randomUUID } = await import("node:crypto");
    const { hashPassword } = await import("better-auth/crypto");
    const id = randomUUID();
    await database.user.create({ data: { id, name: "Conta legada", email: "legado@example.invalid", accounts: { create: { id: randomUUID(), accountId: id, providerId: "credential", password: await hashPassword(password) } } } });
    assert.notEqual((await post("/api/v1/auth/sign-in/email", { email: "legado@example.invalid", password })).statusCode, 200);
    // O hook do Better Auth nega novas sessões; uma sessão antiga também não passa em /me.
    const token = randomUUID();
    await database.session.create({ data: { id: randomUUID(), token, userId: id, expiresAt: new Date(Date.now() + 60000) } });
    const { createHmac } = await import("node:crypto");
    const signed = `${token}.${createHmac("sha256", env.BETTER_AUTH_SECRET).update(token).digest("base64")}`;
    const legacyCookie = `better-auth.session_token=${encodeURIComponent(signed)}`;
    assert.equal((await auth.api.getSession({ headers: new Headers({ cookie: legacyCookie }) }))?.user.id, id);
    for (const path of ["/me", "/responses", "/content/draft", "/simulations", "/calendar/status"]) {
      assert.equal((await get(`/api/v1${path}`, legacyCookie)).statusCode, 401);
    }
    assert.equal(await database.user.count(), 2);
  });
  await t.test("bloqueia alterações de estado vindas de outra origem", async () => {
    const rejected = await post("/api/v1/auth/sign-out", {}, adminCookie, { origin: "https://hostil.invalid" });
    assert.equal(rejected.statusCode, 403);
    assert.equal((await get("/api/v1/me", adminCookie)).statusCode, 200);
    const reset = await post("/api/v1/auth/request-password-reset", { email: admin.email, redirectTo: "https://hostil.invalid" });
    assert.equal(reset.statusCode, 403);
  });
  await t.test("recupera senha com token único e revoga as sessões anteriores", async () => {
    const previous = await login(admin.email);
    const known = await post("/api/v1/auth/request-password-reset", { email: admin.email, redirectTo: `${env.APP_ORIGIN}/redefinir-senha` });
    const unknown = await post("/api/v1/auth/request-password-reset", { email: "ausente@example.invalid", redirectTo: `${env.APP_ORIGIN}/redefinir-senha` });
    assert.equal(known.statusCode, 200);
    assert.equal(unknown.statusCode, 200);
    assert.equal(known.body, unknown.body);
    assert.equal(emails.length, 1);
    const link = new URL(emails[0].url);
    const redirect = await get(`${link.pathname}${link.search}`);
    assert.equal(redirect.statusCode, 302);
    const token = new URL(String(redirect.headers.location)).searchParams.get("token");
    assert.ok(token);
    const newPassword = "Nova-senha-local-de-teste-2026!";
    const changed = await post("/api/v1/auth/reset-password", { token, newPassword });
    assert.equal(changed.statusCode, 200, changed.body);
    assert.equal((await get("/api/v1/me", previous)).statusCode, 401);
    assert.equal((await post("/api/v1/auth/reset-password", { token, newPassword })).statusCode, 400);
    await login(admin.email, newPassword);
    assert.equal((await post("/api/v1/auth/sign-in/email", { email: admin.email, password })).statusCode, 401);
    await post("/api/v1/auth/request-password-reset", { email: admin.email, redirectTo: `${env.APP_ORIGIN}/redefinir-senha` });
    const expiredToken = new URL(emails.at(-1)!.url).pathname.split("/").at(-1);
    await database.verification.updateMany({ data: { expiresAt: new Date(0) } });
    assert.equal((await post("/api/v1/auth/reset-password", { token: expiredToken, newPassword })).statusCode, 400);
  });
  await t.test("limita tentativas por IP mesmo com headers falsificados", async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const failed = await post("/api/v1/auth/sign-in/email", { email: "ausente@example.invalid", password }, "", {
        "x-forwarded-for": `203.0.113.${attempt + 1}`, "x-dra-client-ip": `203.0.113.${attempt + 10}`,
      }, "198.51.100.200");
      assert.equal(failed.statusCode, 401);
    }
    const blocked = await post("/api/v1/auth/sign-in/email", { email: "ausente@example.invalid", password }, "", {}, "198.51.100.200");
    assert.equal(blocked.statusCode, 429);
    assert.ok(await database.rateLimit.count() > 0);
  });
  await t.test("produção usa cookies Secure e origem HTTPS", async () => {
    const production = { ...env, NODE_ENV: "production" as const, APP_ORIGIN: "https://painel.example.invalid" };
    const prod = createApp({ logger: false, checkDatabase: async () => {}, authServices: {
      auth: createAuth(database, production, sendMail), database, env: production, resetEmailEnabled: true,
    } });
    try {
      const response = await prod.inject({ method: "POST", url: "/api/v1/auth/sign-in/email", payload: { email: admin.email, password: "Nova-senha-local-de-teste-2026!" },
        headers: { origin: production.APP_ORIGIN }, remoteAddress: "198.51.100.250" });
      assert.equal(response.statusCode, 200, response.body);
      assert.match(String(response.headers["set-cookie"]), /; Secure/i);
    } finally { await prod.close(); }
  });
  await t.test("com recuperação desativada, pedidos, links e tokens ficam indisponíveis", async () => {
    const offline = createApp({ logger: false, checkDatabase: async () => {}, authServices: {
      auth: createAuth(database, env), database, env, resetEmailEnabled: false,
    } });
    try {
      for (const email of [admin.email, "ausente@example.invalid"]) {
        const response = await offline.inject({ method: "POST", url: "/api/v1/auth/request-password-reset", payload: { email }, headers: { origin: env.APP_ORIGIN } });
        assert.equal(response.statusCode, 404);
      }
      assert.equal((await offline.inject({ method: "GET", url: "/api/v1/auth/reset-password/test" })).statusCode, 404);
      assert.equal((await offline.inject({ method: "POST", url: "/api/v1/auth/reset-password", payload: { token: "test" }, headers: { origin: env.APP_ORIGIN } })).statusCode, 404);
    } finally { await offline.close(); }
  });
  await t.test("logout invalida a sessão no banco", async () => {
    const fresh = await login(admin.email, "Nova-senha-local-de-teste-2026!");
    assert.equal((await post("/api/v1/auth/sign-out", {}, fresh)).statusCode, 200);
    assert.equal((await get("/api/v1/me", fresh)).statusCode, 401);
  });
});
