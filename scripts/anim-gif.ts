// Render an animation for owner review (plan 2.10). Run from anywhere:
//   node scripts/anim-gif.ts <anim-id> [--variant v] [--style line|flat]
// Writes to .review/ (git-ignored): <id>-<style>.gif and <id>-phases-<style>.png; with --variant,
// <id>-<variant>-<style>.gif and <id>-compare-<style>.gif (correct vs variant side by side).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { figureSvg, phaseAt, VIEW, type Anim } from "../packages/core/src/anim/anim.ts";

const { positionals: [id], values } = parseArgs({
  allowPositionals: true,
  options: { variant: { type: "string" }, style: { type: "string", default: "line" } },
});
if (!id) throw new Error("usage: node scripts/anim-gif.ts <anim-id> [--variant v] [--style line|flat]");
const style = values.style!;
const variant = values.variant;
const anim: Anim = JSON.parse(readFileSync(new URL(`../content/anim/${id}.json`, import.meta.url), "utf8"));
const look = JSON.parse(readFileSync(new URL(`../content/figure/${style}/style.json`, import.meta.url), "utf8"));
const review = new URL("../.review/", import.meta.url).pathname;
const frames = `${review}frames-${id}-${style}/`;
// Dev tools (fonts, node, browsers) live in a "tools" folder next to the repo unless OT_TOOLS says otherwise.
process.env.FONTCONFIG_FILE ??= `${process.env.OT_TOOLS ?? new URL("../../tools", import.meta.url).pathname}/fonts/fonts.conf`;

// Page colours: line style sits on direction A's paper, flat style on direction C's dark background.
const PAGE = {
  line: { bg: "#fbfaf4", text: "#1e3228", ground: "#c9cbbd", good: "#2e5c45", bad: "#9a3b2e" },
  flat: { bg: "#0d1210", text: "#f2f5ef", ground: "#3a4540", good: "#c8f03c", bad: "#ff8a65" },
}[style];
if (!PAGE) throw new Error(`unknown style: ${style}`);
const FPS = 20, SCALE = 2, TOP = 34, BOTTOM = 34; // px per figure unit; caption bands in px
const [vx, vy, vw, vh] = VIEW;
const pw = vw * SCALE, ph = vh * SCALE + TOP + BOTTOM;
const text = (x: number, y: number, s: string, size: number, weight: number, fill: string) =>
  `<text x="${x}" y="${y}" font-family="Noto Sans SC" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="middle">${s}</text>`;

// One panel: optional title above (good = correct version), ground line and figure, caption below.
function panel(i: number, body: string, title: string, good: boolean, caption: string): string {
  return `<g transform="translate(${i * pw} 0)">${text(pw / 2, 25, title, 22, 700, good ? PAGE.good : PAGE.bad)}` +
    `<svg x="0" y="${TOP}" width="${pw}" height="${vh * SCALE}" viewBox="${VIEW.join(" ")}">` +
    `<line x1="${vx}" y1="0" x2="${vx + vw}" y2="0" stroke="${PAGE.ground}" stroke-width="1"/>${body}</svg>` +
    `${text(pw / 2, ph - 9, caption, 22, 400, PAGE.text)}</g>`;
}
const page = (panels: string[]) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${panels.length * pw}" height="${ph}">` +
  `<rect width="100%" height="100%" fill="${PAGE.bg}"/>${panels.join("")}</svg>`;

const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" });

function gif(name: string, render: (t: number) => string[]) {
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const n = Math.round((anim.duration_ms / 1000) * FPS);
  for (let f = 0; f < n; f++) writeFileSync(`${frames}f${String(f).padStart(4, "0")}.svg`, page(render(f / n)));
  ffmpeg("-framerate", String(FPS), "-i", `${frames}f%04d.svg`, "-filter_complex",
    "split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none", "-loop", "0", `${review}${name}.gif`);
  rmSync(frames, { recursive: true });
  console.log(`${review}${name}.gif`);
}

mkdirSync(review, { recursive: true });
const fig = (t: number, v?: string, highlight?: string[]) => figureSvg(anim, t, { style: look, variant: v, highlight });
if (!variant) {
  gif(`${id}-${style}`, (t) => [panel(0, fig(t), "", true, phaseAt(anim, t).label)]);
  const svg = `${review}${id}-phases-${style}.svg`;
  // the phase bar's steps: a crossfaded phase (the recovery) has no step
  writeFileSync(svg, page(anim.phases.filter((p) => !p.fade_ms).map((p, i) =>
    panel(i, figureSvg(anim, p.t, { style: look, highlight: p.highlight }), "", true, p.label))));
  ffmpeg("-i", svg, `${review}${id}-phases-${style}.png`);
  rmSync(svg);
  console.log(`${review}${id}-phases-${style}.png`);
} else {
  const v = anim.variants?.[variant];
  if (!v) throw new Error(`unknown variant: ${variant}`);
  const hl = (t: number) => v.highlight?.[phaseAt(anim, t).name]; // the same parts on both sides of the comparison
  gif(`${id}-${variant}-${style}`, (t) => [panel(0, fig(t, variant, hl(t)), v.label, false, phaseAt(anim, t).label)]);
  gif(`${id}-compare-${style}`, (t) => {
    const c = phaseAt(anim, t).label;
    return [panel(0, fig(t, undefined, hl(t)), "正确", true, c), panel(1, fig(t, variant, hl(t)), v.label, false, c)];
  });
}
