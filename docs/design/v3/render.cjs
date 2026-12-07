// Render v3 design files to PNG and check text contrast in the rendered page.
// Usage: node docs/design/v3/render.cjs a.html [b.html ...]   (paths relative to this folder)
// Each file holds .screen[data-id] elements (390x844) and may hold a #board overview.
// Output: png/<file>-<screen>.png at 3x, png/<file>-board.png at 1x, png/<file>-contrast.json.
const fs = require("fs");
const path = require("path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const here = __dirname;
const outDir = path.join(here, "png");

// Runs inside the page. WCAG 2 contrast: 4.5 for normal text, 3 for large text
// (>= 24px, or >= 18.66px bold). Backgrounds are composited up the ancestor chain;
// elements over images or gradients are reported as "unknown" instead of guessed.
function checkContrast() {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [r, g, b, a];
  };
  const over = (top, under) => {
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
  };
  const lum = (rgb) => {
    const [r, g, b] = rgb.slice(0, 3).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const background = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.backgroundImage !== "none") return null;
      const c = parse(s.backgroundColor);
      if (c && c[3] > 0) {
        layers.push(c);
        if (c[3] >= 1) break;
      }
    }
    let bg = [255, 255, 255, 1];
    for (const c of layers.reverse()) bg = over(c, bg);
    return bg;
  };
  const out = { checked: 0, failures: [], unknown: 0 };
  for (const screen of document.querySelectorAll(".screen")) {
    const walker = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const el = t.parentElement;
      if (!t.textContent.trim() || seen.has(el)) continue;
      seen.add(el);
      if (el.closest("[aria-hidden='true'],[data-decor]")) continue;
      const s = getComputedStyle(el);
      if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) continue;
      const bg = background(el);
      if (!bg) { out.unknown++; continue; }
      const fg = parse(s.color);
      const size = parseFloat(s.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
      const r = ratio(over(fg, bg), bg);
      out.checked++;
      if (size < 12 || r < (large ? 3 : 4.5)) {
        out.failures.push({
          screen: screen.dataset.id, text: t.textContent.trim().slice(0, 24),
          ratio: Math.round(r * 100) / 100, fontSize: size,
        });
      }
    }
  }
  return out;
}

(async () => {
  const files = process.argv.slice(2);
  if (!files.length) throw new Error("usage: render.cjs a.html [b.html ...]");
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const file of files) {
      const name = path.basename(file, ".html");
      const url = "file://" + path.resolve(here, file);
      const shots = await browser.newPage({ viewport: { width: 3000, height: 1200 }, deviceScaleFactor: 3 });
      await shots.goto(url, { waitUntil: "load" });
      await shots.evaluate(() => document.fonts.ready);
      for (const el of await shots.$$(".screen[data-id]")) {
        const id = await el.getAttribute("data-id");
        await el.screenshot({ path: path.join(outDir, `${name}-${id}.png`) });
      }
      const report = await shots.evaluate(checkContrast);
      fs.writeFileSync(path.join(outDir, `${name}-contrast.json`), JSON.stringify(report, null, 2));
      await shots.close();

      const board = await browser.newPage({ viewport: { width: 3000, height: 1200 }, deviceScaleFactor: 1 });
      await board.goto(url, { waitUntil: "load" });
      await board.evaluate(() => document.fonts.ready);
      const el = await board.$("#board");
      if (el) await el.screenshot({ path: path.join(outDir, `${name}-board.png`) });
      await board.close();

      console.log(`${name}: contrast checked ${report.checked}, failures ${report.failures.length}, unknown ${report.unknown}`);
      for (const f of report.failures) console.log(`  ${f.screen} "${f.text}" ratio ${f.ratio} size ${f.fontSize}px`);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
