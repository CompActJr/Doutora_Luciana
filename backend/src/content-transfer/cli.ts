import { createDatabase } from "../plugins/database.js";
import { transfer } from "./transfer.js";

async function main() {
  const sourceUrl = process.env.DATABASE_URL;
  const apply = process.argv.includes("--apply");
  const destination = apply ? process.env.CONTENT_TARGET_DATABASE_URL : undefined;
  if (!sourceUrl || (apply && (!destination || sourceUrl === destination))) throw new Error("config");
  const source = createDatabase(sourceUrl);
  const target = destination ? createDatabase(destination) : undefined;
  try {
    console.log(await transfer(source, target));
  } finally {
    await source.$disconnect();
    await target?.$disconnect();
  }
}

main().catch(() => {
  console.error("Transferência interrompida. Confira a origem, a versão ativa e o destino vazio com uma titular.");
  process.exitCode = 1;
});
