import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Execute após a suíte completa e --calendar. Não altera as referências.
const root = fileURLToPath(new URL("../../", import.meta.url));
const directory = path.join(root, "frontend/.next/rebrand-stage10");
const results = Object.fromEntries(await Promise.all(["general", "calendar"].map(async mode => [mode, JSON.parse(await readFile(path.join(directory, `${mode}-results.json`), "utf8"))])));
const pairs = [
  ["01-desktop-login.png", "4/login-1440.png"],
  ["02-desktop-inicio.png", "5/inicio-1440.png"],
  ["03-desktop-atendimento-respostas.png", "6/respostas-1440.png"],
  ["04-desktop-atendimento-assistente.png", "6/assistente-1440.png"],
  ["05-desktop-agenda.png", "7/agenda-1440.png"],
  ["06-desktop-integracoes.png", "8/integracoes-1440.png"],
  ["10-tablet-inicio.png", "5/inicio-834.png"],
  ["20-celular-login.png", "9/login-390.png"],
  ["21-celular-inicio.png", "9/inicio-390.png"],
  ["22-celular-agenda.png", "7/agenda-390.png"],
  ["23-celular-atendimento.png", "9/atendimento-390.png"],
  ["24-celular-editar-resposta.png", "9/editar-resposta-390.png"],
  ["25-celular-simulador-ajuste.png", "9/simulador-ajuste-390.png"],
];
const manifest = [];
const sections = [];
for (const [reference, capture] of pairs) {
  const source = `frontend/.next/rebrand-stage${capture}`;
  const mode = capture.startsWith("7/") ? "calendar" : "general";
  const captureStat = await stat(path.join(root, source));
  assert.ok(captureStat.mtimeMs >= Date.parse(results[mode].startedAt), `Captura antiga: ${source}. Execute novamente a suíte ${mode}.`);
  const images = await Promise.all([`docs/design/screens/${reference}`, source].map(async name => {
    const bytes = await readFile(path.join(root, name));
    assert.equal(bytes.subarray(1, 4).toString(), "PNG", name);
    return { name, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), sha256: createHash("sha256").update(bytes).digest("hex"), data: bytes.toString("base64") };
  }));
  assert.equal(images[0].width, images[1].width, `Larguras diferentes: ${reference}`);
  manifest.push({ reference, capturedAt: captureStat.mtime.toISOString(), images: images.map(({ name, width, height, sha256 }) => ({ name, width, height, sha256 })) });
  sections.push(`<section><h2>${reference}</h2><div class="pair">${images.map((image, index) => `<figure><figcaption>${index ? "Implementação · dados de ensaio" : "Referência"} (${image.width} × ${image.height})</figcaption><img alt="${index ? "Implementação" : "Referência"} de ${reference}" src="data:image/png;base64,${image.data}"></figure>`).join("")}</div></section>`);
}
await writeFile(path.join(directory, "comparison.json"), JSON.stringify({ generatedAt: new Date().toISOString(), results, comparisons: manifest }, null, 2));
await writeFile(path.join(directory, "comparison.html"), `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rebranding — comparação final</title><style>body{font-family:system-ui;margin:24px;background:#ece7de;color:#1d3b53}section{margin:40px 0}.pair{display:grid;grid-template-columns:1fr 1fr;gap:20px;align-items:start}figure{margin:0;min-width:0}figcaption{margin-bottom:12px}img{width:100%;height:auto}h2{font-size:18px}@media(max-width:700px){.pair{grid-template-columns:1fr}}</style><h1>Comparação final do rebranding</h1><p>${results.general.passed + results.calendar.passed} verificações aprovadas. 13 pares de capturas. Comparação visual manual, sem nota automática de igualdade de pixels.</p><p>As capturas usam dados fictícios isolados e estados indisponíveis da API. Alturas podem variar por conteúdo e rolagem. Diferenças e dependências estão em frontend/REBRANDING.md.</p>${sections.join("")}</html>`);
console.log(`Relatório: ${directory}/comparison.html (${manifest.length} pares; capturas verificadas contra as datas dos ensaios).`);
