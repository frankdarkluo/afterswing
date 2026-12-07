// Render an animation for owner review (plan 2.10). Run from anywhere:
//   node scripts/anim-gif.ts <anim-id> [--variant v] [--style flat]
// Writes to .review/ (git-ignored), once per app theme: <id>-<style>-<theme>.gif and <id>-phases-<style>-<theme>.png;
// with --variant, <id>-compare-<style>-<theme>.gif (correct vs variant side by side, with the top view of the turn
// when the variant sets top_view).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { figureSvg, phaseAt, VIEW, type Anim } from "../packages/core/src/anim/anim.ts";
import { themed } from "../packages/core/src/anim/rig.ts";

const { positionals: [id], values } = parseArgs({
  allowPositionals: true,
  options: { variant: { type: "string" }, style: { type: "string", default: "flat" } },
});
if (!id) throw new Error("usage: node scripts/anim-gif.ts <anim-id> [--variant v] [--style flat]");
const style = values.style!;
const variant = values.variant;
const anim: Anim = JSON.parse(readFileSync(new URL(`../content/anim/${id}.json`, import.meta.url), "utf8"));
const base = JSON.parse(readFileSync(new URL(`../content/figure/${style}/style.json`, import.meta.url), "utf8"));
const review = new URL("../.review/", import.meta.url).pathname;
const frames = `${review}frames-${id}-${style}/`;
// Dev tools (fonts, node, browsers) live in a "tools" folder next to the repo unless OT_TOOLS says otherwise.
process.env.FONTCONFIG_FILE ??= `${process.env.OT_TOOLS ?? new URL("../../tools", import.meta.url).pathname}/fonts/fonts.conf`;

// Page colours of the two app themes (docs/design/v3/spec.md); titles take the theme's accent and error colours.
const PAGES = {
  light: { bg: "#f3f2ea", text: "#1e3228", ground: "#bec5b2" }, // direction A paper
  dark: { bg: "#0d1210", text: "#f2f5ef", ground: "#2a352f" },
};
const FPS = 20, SCALE = 2, TOP = 34, BOTTOM = 34; // px per figure unit; caption bands in px
const [vx, , vw, vh] = VIEW;
const pw = vw * SCALE, ph = vh * SCALE + TOP + BOTTOM;
const text = (x: number, y: number, s: string, size: number, weight: number, fill: string) =>
  `<text x="${x}" y="${y}" font-family="Noto Sans SC" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="middle">${s}</text>`;
const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" });
mkdirSync(review, { recursive: true });

for (const [theme, PAGE] of Object.entries(PAGES)) {
  const look = themed(base, theme), tag = `${style}-${theme}`;
  const good = typeof look.accent === "string" ? look.accent : look.accent[0], bad = look.color.error;
  // One panel: optional title above (ok = correct version), ground line and figure, caption below.
  const panel = (i: number, body: string, title: string, ok: boolean, caption: string) =>
    `<g transform="translate(${i * pw} 0)">${text(pw / 2, 25, title, 22, 700, ok ? good : bad)}` +
    `<svg x="0" y="${TOP}" width="${pw}" height="${vh * SCALE}" viewBox="${VIEW.join(" ")}">` +
    `<line x1="${vx}" y1="0" x2="${vx + vw}" y2="0" stroke="${PAGE.ground}" stroke-width="1"/>${body}</svg>` +
    `${text(pw / 2, ph - 9, caption, 22, 400, PAGE.text)}</g>`;
  const page = (panels: string[]) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${panels.length * pw}" height="${ph}">` +
    `<rect width="100%" height="100%" fill="${PAGE.bg}"/>${panels.join("")}</svg>`;
  const gif = (name: string, render: (t: number) => string[]) => {
    rmSync(frames, { recursive: true, force: true });
    mkdirSync(frames, { recursive: true });
    const n = Math.round((anim.duration_ms / 1000) * FPS);
    for (let f = 0; f < n; f++) writeFileSync(`${frames}f${String(f).padStart(4, "0")}.svg`, page(render(f / n)));
    ffmpeg("-framerate", String(FPS), "-i", `${frames}f%04d.svg`, "-filter_complex",
      "split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none", "-loop", "0", `${review}${name}.gif`);
    rmSync(frames, { recursive: true });
    console.log(`${review}${name}.gif`);
  };

  if (!variant) {
    gif(`${id}-${tag}`, (t) => [panel(0, figureSvg(anim, t, { style: look }), "", true, phaseAt(anim, t).label)]);
    const svg = `${review}${id}-phases-${tag}.svg`;
    // the phase bar's steps: a crossfaded phase (the recovery) has no step
    writeFileSync(svg, page(anim.phases.filter((p) => !p.fade_ms).map((p, i) =>
      panel(i, figureSvg(anim, p.t, { style: look, highlight: p.highlight }), "", true, p.label))));
    ffmpeg("-i", svg, `${review}${id}-phases-${tag}.png`);
    rmSync(svg);
    console.log(`${review}${id}-phases-${tag}.png`);
  } else {
    const v = anim.variants?.[variant];
    if (!v) throw new Error(`unknown variant: ${variant}`);
    const fig = (t: number, v2?: string) => // the same highlighted parts on both sides of the comparison
      figureSvg(anim, t, { style: look, variant: v2, highlight: v.highlight?.[phaseAt(anim, t).name], top: v.top_view });
    gif(`${id}-compare-${tag}`, (t) => {
      const c = phaseAt(anim, t).label;
      return [panel(0, fig(t), "正确", true, c), panel(1, fig(t, variant), v.label, false, c)];
    });
  }
}
