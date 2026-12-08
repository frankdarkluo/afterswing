// Phase cards (分解图) of an animation: one card per moving phase, the steps of its phase bar. Run from anywhere:
//   node scripts/phase-cards.ts <anim-id>
// Writes content/figure/flat/phases/<id>-<phase>-<theme>.svg for every theme of the flat style, on a transparent
// background. As in scripts/card-poses.ts, the cards of an anim share one crop: the same viewBox size, bottom edge on the
// ground and the pelvis at the same place, reaching as far behind and in front of it as the set's widest cards, so the
// body stays put when cards are swapped. A ball wholly inside the crop is drawn at the cards' size (radius 6.5, as in
// card-poses.ts), and the crop reaches up to it (a serve's toss). A mirrored set (anim.ts) is drawn mirrored. A serve's
// clock goes to its own file, <id>-clock-<theme>.svg (92 px by default, as the 分解图 page shows it under the cards).
// Cards and clock are a right-hander's: the app mirrors them for a left-hander (the clock has no number to keep upright).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Anim, Phase } from "../packages/core/src/anim/anim.ts";
import { drawClock } from "../packages/core/src/anim/clock.ts";
import { drawFigure, extent, themed } from "../packages/core/src/anim/rig.ts";

const id = process.argv[2];
if (!id) throw new Error("usage: node scripts/phase-cards.ts <anim-id>");
const read = (p: string) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const base = read("content/figure/flat/style.json");
const anim: Anim = read(`content/anim/${id}.json`);
const phases = anim.phases.filter((p) => !p.fade_ms && !p.inbetween); // a crossfaded phase (the recovery) and an in-between key have no step

const r1 = (x: number) => Math.round(x * 10) / 10, BALL = 6.5;
const draw = (p: Phase, theme: string, ball: boolean) => drawFigure(p.pose, ball ? p.ball : null, themed(base, theme),
  { mirror: anim.mirrored ? p.pose.root[0] : undefined, racketArm: anim.racket_arm, ballR: BALL });
const ext = phases.map((p) => extent(draw(p, "light", false))); // themes change colours only
if (Math.max(...ext.map((b) => b[3])) > 0.05) throw new Error(`${id}: figure reaches below the ground`);
const m = 2, left = Math.max(...phases.map((p, i) => p.pose.root[0] - ext[i][0])) + m;
const right = Math.max(...phases.map((p, i) => ext[i][2] - p.pose.root[0])) + m;
const inCrop = (p: Phase) => { // as drawn: a mirrored set reflects the ball about the pelvis
  const dx = (anim.mirrored ? -1 : 1) * (p.ball[0] - p.pose.root[0]);
  return dx - BALL > -left && dx + BALL < right;
};
const top = Math.min(...phases.map((p) => extent(draw(p, "light", inCrop(p)))[1])) - m;

const dir = new URL("../content/figure/flat/phases/", import.meta.url);
mkdirSync(dir, { recursive: true });
// width/height: a default display size (size px per unit) for images that are not scaled to fit
const write = (name: string, box: number[], size: number, body: string) => {
  const file = new URL(`${name}.svg`, dir);
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(" ")}" width="${Math.round(box[2] * size)}" `
    + `height="${Math.round(box[3] * size)}">${body}</svg>\n`);
  console.log(file.pathname);
};
for (const theme of Object.keys(base.themes)) {
  for (const p of phases) // 0.72 px per cm: the forehand cards' scale
    write(`${id}-${p.name}-${theme}`, [p.pose.root[0] - left, top, left + right, -top].map(r1), 0.72, draw(p, theme, inCrop(p)));
  if (anim.clock) write(`${id}-clock-${theme}`, [-32, -32, 64, 64], 92 / 64, drawClock(anim.clock, themed(base, theme)));
}
