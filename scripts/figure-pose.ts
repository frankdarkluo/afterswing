// Static pose cards of the forehand topspin for the design mockups and the 分解图 view (plan 2.10).
// Run from anywhere: node scripts/figure-pose.ts [style]   (default flat)
// Writes content/figure/<style>/pose-fh-<card>-<theme>.svg for every theme in its style.json, on a transparent
// background, and the 转体不足 comparison at the backswing: cmp-fh-backswing[-turn_short]-<theme>.svg (side view) and
// top-fh-backswing[-turn_short]-<theme>.svg (top view of the turn). The cards of one prefix have the same viewBox
// size, bottom edge on the ground and centred on the pelvis, so they share one scale and floor line and the body stays
// put when cards are swapped. The comparison has its own crop: the short turn's arm reaches far back.
import { writeFileSync, readFileSync } from "node:fs";
import { poseAt, type Anim } from "../packages/core/src/anim/anim.ts";
import { drawFigure, drawTopView, themed, type DrawOptions } from "../packages/core/src/anim/rig.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const style = process.argv[2] ?? "flat";
const base = read(`content/figure/${style}/style.json`);
const anim: Anim = read("content/anim/fh.topspin.json");
const phase = (name: string) => anim.phases.find((p) => p.name === name)!;

// [file prefix, card, phase, variant, options]; the highlighted backswing rings the hand and racket in the theme's accent.
type Card = [string, string, string, string | undefined, DrawOptions];
const cards: Card[] = [
  ["pose", "ready", "ready", undefined, {}], ["pose", "backswing", "backswing", undefined, { highlight: phase("backswing").highlight }],
  ["pose", "backswing-plain", "backswing", undefined, {}], ["pose", "contact", "contact", undefined, {}], ["pose", "follow", "follow", undefined, {}],
  ["cmp", "backswing", "backswing", undefined, {}], ["cmp", "backswing-turn_short", "backswing", "turn_short", {}],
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

const pose = (c: Card) => poseAt(anim, phase(c[2]).t, c[3]).pose;
const draw = (c: Card, theme: string, ball: boolean) => drawFigure(pose(c), ball ? phase(c[2]).ball : null, themed(base, theme), c[4]);
const ext = new Map(cards.map((c) => [c, extent(draw(c, "light", false))])); // themes change colours only
const low = Math.max(...[...ext.values()].map((b) => b[3]));
if (low > 0.05) throw new Error(`figure reaches below the ground: ${low}`);
const rootX = (c: Card) => pose(c).root[0];
const view = (c: Card) => { // the crop shared by the cards of c's prefix
  const group = cards.filter((g) => g[0] === c[0]), m = 2, top = Math.min(...group.map((g) => ext.get(g)![1])) - m;
  const half = Math.max(...group.map((g) => Math.max(rootX(g) - ext.get(g)![0], ext.get(g)![2] - rootX(g)))) + m;
  return [rootX(c) - half, top, 2 * half, -top].map((x) => Math.round(x * 10) / 10);
};
const write = (name: string, box: number[], size: number, body: string) => {
  const file = new URL(`../content/figure/${style}/${name}.svg`, import.meta.url);
  // width/height: a default display size (size px per unit) for images that are not scaled to fit
  const wh = `width="${Math.round(box[2] * size)}" height="${Math.round(box[3] * size)}"`;
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(" ")}" ${wh}>${body}</svg>\n`);
  console.log(file.pathname);
};

for (const theme of Object.keys(base.themes)) {
  for (const c of cards) {
    const v = view(c), ball = phase(c[2]).ball, inView = ball[0] > v[0] && ball[0] < v[0] + v[2]; // only balls inside the card
    write(`${c[0]}-fh-${c[1]}-${theme}`, v, 0.72, draw(c, theme, inView)); // 0.72 px per cm: about 133 px tall
  }
  const t = phase("backswing").t, target = poseAt(anim, t).pose.turn.torso; // the short turn is compared with the correct one
  for (const v of [undefined, "turn_short"])
    write(`top-fh-backswing${v ? `-${v}` : ""}-${theme}`, [-33, -33, 66, 66], 1.5, drawTopView(poseAt(anim, t, v).pose, themed(base, theme), { target }));
}
