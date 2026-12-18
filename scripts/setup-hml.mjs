import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const domain = process.argv[2]?.toLowerCase();
if (!domain || domain.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
  throw new Error("Informe o domínio do painel, sem protocolo nem caminho.");
}
const settings = {
  PANEL_DOMAIN: domain,
  APP_ORIGIN: "https://" + domain,
  APP_VERSION: "hml",
  TZ: "America/Sao_Paulo",
  N8N_DOMAIN: "localhost",
  // Exigido pelo Compose base. O Caddyfile de homologação não usa esse campo.
  ACME_EMAIL: "unused@example.invalid",
  EVOLUTION_INSTANCE: "dra-hml",
  EVOLUTION_API_URL: "http://evolution:8080",
  WHATSAPP_TEST_ALLOWED_NUMBERS: "",
  OPENAI_API_KEY: "",
  OPENAI_MODEL: "",
  GOOGLE_CALENDAR_CLIENT_ID: "",
  GOOGLE_CALENDAR_CLIENT_SECRET: "",
};
for (const key of [
  "POSTGRES_PASSWORD", "APP_DB_PASSWORD", "N8N_DB_PASSWORD", "N8N_ENCRYPTION_KEY",
  "BETTER_AUTH_SECRET", "N8N_SERVICE_TOKEN", "GOOGLE_CALENDAR_TOKEN_KEY",
  "EVOLUTION_API_KEY", "EVOLUTION_DB_PASSWORD", "EVOLUTION_WEBHOOK_ID", "EVOLUTION_WEBHOOK_KEY",
]) settings[key] = randomBytes(32).toString("hex");

writeFileSync(new URL("../.env.hml", import.meta.url),
  Object.entries(settings).map(([key, value]) => key + "=" + value + "\n").join(""),
  { flag: "wx", mode: 0o600 });
console.log("Criado .env.hml sem contatos autorizados. Callback Google:", settings.APP_ORIGIN + "/api/v1/calendar/oauth/callback");
