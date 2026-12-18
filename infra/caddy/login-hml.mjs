// Only the staging sign-in request passes through this service.
// The selected API authenticates the password and owns the session.
import { createServer } from "node:http";

const path = "/api/v1/auth/sign-in/email";
const testers = new Map(["gustavo", "leticia", "jonas"].map(id => [id + "@teste.invalid", id]));
const origin = new URL(process.env.APP_ORIGIN).origin;

createServer({ requestTimeout: 15000 }, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  const fail = status => res.writeHead(status).end("{}");
  if (req.method !== "POST" || req.url.split("?")[0] !== path) return fail(404);
  if (req.headers.origin !== origin) return fail(403);
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") return fail(415);

  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 16384) return fail(413);
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString()); }
    catch { return fail(400); }
    if (typeof body?.email !== "string" || typeof body.password !== "string") return fail(400);
    const email = body.email.trim().toLowerCase();
    const tester = testers.get(email);
    const host = tester ? "api-" + tester : "backend";
    const response = await fetch("http://" + host + ":3001" + path, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
      headers: {
        origin, "content-type": "application/json",
        "user-agent": req.headers["user-agent"] ?? "",
        "x-dra-proxy-client-ip": req.headers["x-dra-proxy-client-ip"] ?? "",
      },
      body: JSON.stringify({ email, password: body.password, rememberMe: false }),
    });
    const result = await response.text();
    if (response.ok) {
      const cookies = response.headers.getSetCookie();
      if (!cookies.length) return fail(502);
      // Browser session cookie. Failed logins leave any existing session intact.
      const route = tester ?? "; Max-Age=0";
      res.setHeader("Set-Cookie", [...cookies, "__Host-hml=" + route + "; Path=/; Secure; HttpOnly; SameSite=Lax"]);
    }
    const retry = response.headers.get("retry-after");
    if (retry) res.setHeader("Retry-After", retry);
    res.writeHead(response.status).end(result);
  } catch {
    if (!res.headersSent) fail(502);
  }
}).listen(3010, "0.0.0.0");
