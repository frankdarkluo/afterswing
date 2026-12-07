// Static pose cards of the forehand topspin for the design mockups and the 分解图 view (plan 2.10).
// Run from anywhere: node scripts/figure-pose.ts
// Writes content/figure/<style>/pose-fh-<phase>.svg on a transparent background. Every card has the same viewBox size,
// bottom edge on the ground and centred on the pelvis, so all poses share one scale and floor line and the body stays
// put when cards are swapped.
import { writeFileSync, readFileSync } from "node:fs";
import { poseAt, type Anim } from "../packages/core/src/anim/anim.ts";
import { drawFigure, type DrawOptions, type Style } from "../packages/core/src/anim/rig.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const anim: Anim = read("content/anim/fh.topspin.json");
const phase = (name: string) => anim.phases.find((p) => p.name === name)!;
const hl = phase("backswing").highlight;

// [style, file suffix, phase, options]; the lettered backswings use each design direction's marker colours.
const cards: [string, string, string, DrawOptions][] = [
  ...["line", "flat"].flatMap((s): [string, string, string, DrawOptions][] => [
    [s, "ready", "ready", {}], [s, "backswing", "backswing", { highlight: hl }], [s, "backswing-plain", "backswing", {}],
    [s, "contact", "contact", {}], [s, "follow", "follow", {}],
  ]),
  ["line", "backswing-a", "backswing", { highlight: hl, accent: ["#8f6b1e", "#e6cf8f"] }],
  ["line", "backswing-b", "backswing", { highlight: hl, accent: "#0b7a53" }],
  ["flat", "backswing-c", "backswing", { highlight: hl, accent: "#c8f03c" }],
];

// Extent of rig markup: every coordinate it writes, padded by the stroke half-width or circle radius.
function extent(svg: string): number[] {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const el of svg.match(/<(line|circle|path)\b[^>]*>/g) ?? []) {
    const num = (k: string) => Number(el.match(new RegExp(` ${k}="([-\\d.]+)"`))?.[1] ?? 0);
    const pad = el.startsWith("<circle") ? num("r") : num("stroke-width") / 2;
    const xs = el.startsWith("<line") ? [num("x1"), num("y1"), num("x2"), num("y2")]
      : el.startsWith("<circle") ? [num("cx"), num("cy")] : el.match(/ d="([^"]*)"/)![1].match(/-?[\d.]+/g)!.map(Number);
    for (let i = 0; i < xs.length; i += 2) {
      b[0] = Math.min(b[0], xs[i] - pad), b[1] = Math.min(b[1], xs[i + 1] - pad);
      b[2] = Math.max(b[2], xs[i] + pad), b[3] = Math.max(b[3], xs[i + 1] + pad);
    }
  }
  return b;
}

const styles: Record<string, Style> = { line: read("content/figure/line/style.json"), flat: read("content/figure/flat/style.json") };
const draw = ([s, , name, o]: (typeof cards)[number], ball: boolean) => {
  const p = phase(name), pose = poseAt(anim, p.t).pose;
  return drawFigure(pose, ball ? p.ball : null, styles[s], o);
};
const ext = cards.map((c) => extent(draw(c, false)));
const low = Math.max(...ext.map((b) => b[3]));
if (low > 0.05) throw new Error(`figure reaches below the ground: ${low}`);
const rootX = (c: (typeof cards)[number]) => phase(c[2]).pose.root[0];
const m = 2, top = Math.min(...ext.map((b) => b[1])) - m;
const half = Math.max(...cards.map((c, i) => Math.max(rootX(c) - ext[i][0], ext[i][2] - rootX(c)))) + m;

for (const c of cards) {
  const view = [rootX(c) - half, top, 2 * half, -top].map((x) => Math.round(x * 10) / 10);
  const ball = phase(c[2]).ball, inView = ball[0] > view[0] && ball[0] < view[0] + view[2]; // only balls inside the card
  const file = new URL(`../content/figure/${c[0]}/pose-fh-${c[1]}.svg`, import.meta.url);
  // width/height: a default display size of 0.72 px per cm (about 133 px tall) for images that are not scaled to fit
  const size = `width="${Math.round(view[2] * 0.72)}" height="${Math.round(view[3] * 0.72)}"`;
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view.join(" ")}" ${size}>${draw(c, inView)}</svg>\n`);
  console.log(file.pathname);
}
