// Cálculo de contraste WCAG 2.x e varredura das combinações renderizadas.
// Usado pelos ensaios de navegador; não constitui auditoria WCAG completa.

export function parseColor(value) {
  const match = /rgba?\(([^)]+)\)/.exec(value ?? "");
  if (!match) return null;
  const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
}

export function hexColor(hex) {
  const value = hex.replace("#", "");
  return { r: parseInt(value.slice(0, 2), 16), g: parseInt(value.slice(2, 4), 16), b: parseInt(value.slice(4, 6), 16), a: 1 };
}

export function blend(top, bottom) {
  const a = top.a + bottom.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (key) => (top[key] * top.a + bottom[key] * bottom.a * (1 - top.a)) / a;
  return { r: mix("r"), g: mix("g"), b: mix("b"), a };
}

export function luminance({ r, g, b }) {
  const channel = (value) => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(foreground, background) {
  const opaqueBackground = background.a < 1 ? blend(background, { r: 255, g: 255, b: 255, a: 1 }) : background;
  const opaqueForeground = foreground.a < 1 ? blend(foreground, opaqueBackground) : foreground;
  const [high, low] = [luminance(opaqueForeground), luminance(opaqueBackground)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

// Executado no navegador. Recebe o código das funções acima como texto para
// usar exatamente o mesmo cálculo testado no Node.
export function scanContrastInPage(helpers) {
  const { parseColor, blend, contrastRatio } = Object.fromEntries(Object.entries(helpers).map(([name, source]) => [name, (0, eval)(`(${source})`)]));
  const results = [];
  const unknown = [];
  const describe = (element) => {
    const parts = [];
    for (let node = element; node && node !== document.body && parts.length < 4; node = node.parentElement) {
      const label = node.getAttribute("aria-label") || node.getAttribute("data-testid");
      parts.unshift(`${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ""}${label ? `[${label}]` : ""}`);
    }
    return parts.join(" > ");
  };
  function background(element) {
    const layers = [];
    let opacity = 1;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      opacity *= Number(style.opacity);
      if (style.backgroundImage && style.backgroundImage !== "none" && !/^url\(/.test(style.backgroundImage)) return { image: true, opacity };
      const color = parseColor(style.backgroundColor);
      if (color && color.a > 0) { layers.push(color); if (color.a >= 1) break; }
    }
    let result = { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of layers.reverse()) result = blend(layer, result);
    return { color: result, opacity };
  }
  function disabled(element) {
    return Boolean(element.closest(":disabled, [aria-disabled='true'], [inert]"));
  }
  function visible(element) {
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return false;
    const style = getComputedStyle(element);
    return !(style.clipPath && style.clipPath !== "none" && /inset\(50%/.test(style.clipPath)) && style.clip !== "rect(0px, 0px, 0px, 0px)";
  }
  function check(element, kind, colorValue, text) {
    const style = getComputedStyle(element);
    const fg = parseColor(colorValue);
    const bg = background(element);
    if (!fg) return;
    if (bg.image) { unknown.push({ text: text.slice(0, 60), where: describe(element) }); return; }
    const size = parseFloat(style.fontSize);
    const bold = Number(style.fontWeight) >= 700;
    const large = size >= 24 || (bold && size >= 18.66);
    const ratio = contrastRatio({ ...fg, a: fg.a * bg.opacity }, bg.color);
    results.push({ kind, text: text.trim().replace(/\s+/g, " ").slice(0, 60), ratio: Math.round(ratio * 100) / 100, required: large ? 3 : 4.5, fg: colorValue, bg: `rgb(${Math.round(bg.color.r)}, ${Math.round(bg.color.g)}, ${Math.round(bg.color.b)})`, where: describe(element) });
  }
  for (const element of document.body.querySelectorAll("*")) {
    if (["SCRIPT", "STYLE", "NOSCRIPT", "svg", "SVG", "TEMPLATE"].includes(element.tagName) || element.closest("svg")) continue;
    const text = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join("").trim();
    if (text && visible(element) && !disabled(element)) check(element, "texto", getComputedStyle(element).color, text);
    if ((element.tagName === "INPUT" || element.tagName === "TEXTAREA") && element.placeholder && !element.value && visible(element) && !disabled(element)) check(element, "placeholder", getComputedStyle(element, "::placeholder").color, element.placeholder);
    if ((element.tagName === "INPUT" || element.tagName === "TEXTAREA" || element.tagName === "SELECT") && element.value && visible(element) && !disabled(element) && element.type !== "checkbox" && element.type !== "radio" && element.type !== "hidden") check(element, "valor", getComputedStyle(element).color, String(element.value));
  }
  const selection = getComputedStyle(document.body, "::selection");
  return { results, unknown, selection: { color: selection.color, background: selection.backgroundColor } };
}

export async function scanContrast(page) {
  const helpers = { parseColor: parseColor.toString(), blend: blend.toString(), luminance: luminance.toString(), contrastRatio: contrastRatio.toString() };
  // contrastRatio depende de luminance/blend: o eval indireto os expõe no escopo global da página.
  await page.evaluate((sources) => { for (const [name, source] of Object.entries(sources)) globalThis[name] = (0, eval)(`(${source})`); }, helpers);
  return page.evaluate(scanContrastInPage, helpers);
}
