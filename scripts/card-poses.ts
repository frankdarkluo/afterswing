// Static flat-figure poses for the technique cards: other strokes and drills, and the two forehand phases that
// scripts/figure-pose.ts does not draw yet.
// Run from anywhere, after scripts/figure-pose.ts (the forehand frames share its crop): node scripts/card-poses.ts
// Writes content/figure/flat/cards/<card>-<theme>.svg for every theme of the flat style, on a transparent background.
// As in scripts/figure-pose.ts, the cards of one set have the same viewBox size, bottom edge on the ground and the
// pelvis at the same place, so a set shares one scale and floor line and the body stays put when its cards are swapped.
//
// Views. The camera is on the player's right (anim.ts) unless a set is mirrored: then it films a right-hander from
// his left and the image is the mirror of a native drawing whose near side (the rig's "r") is his left side. That
// side carries the racket, so the left hand is the top hand of a two-handed grip and hold_l puts the right hand
// under it. The two-handed backhand is filmed from the backhand side: from the forehand side its backswing turns the
// back to the camera and hides both arms and the racket. The routine between points shares that view because it
// carries the racket in the non-hitting hand. The split step is a true side view (knee bend and hop height); the width
// of its landing shows in a top view, fw-split-top-<theme>.svg. The warm-up lunge steps with the near leg and turns
// the chest toward the camera; an arrow at the waist points the turn at the front knee.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Anim, Pose, Vec } from "../packages/core/src/anim/anim.ts";
import { BONES, drawFigure, themed, type Style } from "../packages/core/src/anim/rig.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const base = JSON.parse(read("content/figure/flat/style.json"));
const fh: Anim = JSON.parse(read("content/anim/fh.topspin.json"));
const phase = (name: string) => fh.phases.find((p) => p.name === name)!;

const RAD = Math.PI / 180;
const r1 = (x: number) => Math.round(x * 10) / 10;
const at = (p: Vec, deg: number, len: number): Vec => [p[0] + len * Math.cos(deg * RAD), p[1] + len * Math.sin(deg * RAD)];
// The rig's racket arm chain (rig.ts drawFigure): the racket face centre, where a contact card puts the ball, and
// the reach check of a two-handed grip.
// shortcut: a copy of the rig's skeleton maths; export joints from rig.ts if its bones or shoulders change.
function joints(p: Pose) {
  const A = p.angles, k = p.racket_view[0], s = BONES.shoulder * Math.sin(p.turn.torso * RAD);
  const neck = at(p.root, A.torso, BONES.torso), shL = at(neck, A.torso - 90, s);
  const grip = at(at(at(at(neck, A.torso - 90, -s), A.upper_arm_r, BONES.upper), A.forearm_r, BONES.fore), A.hand_r, BONES.hand);
  return { shL, face: at(grip, A.racket, BONES.racket * k), hold: at(grip, A.racket, (p.hold_l ?? 0) * k) };
}

// pose(root, [pelvis, torso] turn, angles, racket_view, right foot, left foot, extras); the angles in this order:
const PARTS = ["torso", "head", "upper_arm_r", "forearm_r", "hand_r", "racket", "upper_arm_l", "forearm_l"];
const pose = (root: Vec, [pelvis, torso]: Vec, a: number[], racket_view: Vec, r: number[], l: number[], x: Partial<Pose> = {}): Pose =>
  ({ root, turn: { pelvis, torso }, angles: Object.fromEntries(PARTS.map((k, i) => [k, a[i]])), racket_view, feet: { r, l } as Pose["feet"], ...x });

// Ready position with both hands on the handle (the player hits a two-handed backhand), hands at the waist.
const ready2 = pose([-3, 88], [0, 0], [72, 82, 272, 5, 20, 35, 300, 0], [1, 1], [0, 0], [6, 0], { hold_l: -11 });

// 转体: the unit_turn keyframe of content/anim/fh.topspin.json carries the racket on the non-hitting side (both hands in
// front of the left shoulder). Here the racket goes back on the hitting side: right hand in front of the right chest,
// racket head above the right shoulder, left hand on the throat, in front of the chest (layer l = 1).
// shortcut: corrected for the card only; copy the angles into the keyframe, then take phase("unit_turn").pose as is.
const unitTurn: Pose = { ...phase("unit_turn").pose, angles: { torso: 85, head: 86, upper_arm_r: 329, forearm_r: 225, hand_r: 105, racket: 113, upper_arm_l: 246, forearm_l: 146 }, racket_view: [0.93, 0.7], layer: { l: 1 } };

// Marks drawn with a card from its pose, in SVG units (y down), never mirrored: guide lines in the app's ink-3, shadows
// in its line-2 (docs/design/v3/app.html), arrows and brackets in the style's accent.
const MARK: Record<string, { guide: string; shadow: string }> = { light: { guide: "#5f6e63", shadow: "#bec5b2" }, dark: { guide: "#a9b3ab", shadow: "#3b4a42" } };
type Mark = (m: { guide: string; shadow: string; accent: string }, p: Pose) => string;
const ringOf = (st: Style) => (typeof st.accent === "string" ? st.accent : st.accent[0]);
// A dashed line up from the toe of the front foot (the rig's sole ends 17.6 in front of the ankle): the ball of a good
// forehand contact is in front of it, a late one behind it.
const toeLine: Mark = (m, p) => {
  const x = Math.max(p.feet.r[0], p.feet.l[0]) + 17.6;
  return `<path d="M${x} -1L${x} -168" stroke="${m.guide}" stroke-width="1.6" stroke-dasharray="5 4"/>`;
};
// A soft shadow on the ground under the feet (the middle of the rig's sole is 5.6 in front of the ankle), for a hop.
const shadow: Mark = (m, p) => `<ellipse cx="${r1((p.feet.r[0] + p.feet.l[0]) / 2 + 5.6)}" cy="-2.4" rx="17" ry="2.4" fill="${m.shadow}"/>`;
// The turn toward the front knee: a short curved arrow from the waist front down toward the knee.
const turnArrow: Mark = (m) =>
  `<path d="M14 -66Q38 -70 47 -52" fill="none" stroke="${m.accent}" stroke-width="2.6" stroke-linecap="round"/>`
  + `<path d="M50.3 -45.5L41.6 -51.6L51.1 -55.8Z" fill="${m.accent}" stroke="${m.accent}" stroke-width="1" stroke-linejoin="round"/>`;

// The forehand 转体 and 前挥 frames join the pose-fh-* cards of scripts/figure-pose.ts in the 分解图, so they take their crop.
const fhBox = read("content/figure/flat/pose-fh-ready-light.svg").match(/viewBox="([^"]+)"/)![1].split(" ").map(Number);

// ball: a position, or a number for a contact: that far toward the net from the racket face centre, so the ball
// sits on the edge of the frame and stands out against the background.
type Card = { name: string; pose: Pose; ball?: Vec | number; highlight?: string[]; under?: Mark; over?: Mark; eyes?: "closed" };
const sets: { mirror?: boolean; crop?: { half: number; top: number }; cards: Card[] }[] = [
  { cards: [ // 击球点偏后: a good forehand contact in front of the front foot and a late one beside the body, same stance and turn
    { name: "fh-contact-good", pose: phase("contact").pose, ball: phase("contact").ball, highlight: ["racket"], under: toeLine },
    { name: "fh-contact-late", pose: pose([15, 86], [-5, 8], [80, 70, 304.5, 221, 10, 185, 268, 272], [-0.2, 1], [0, 3], [40, 0]), ball: 6.5, highlight: ["racket"], under: toeLine },
  ] },
  { mirror: true, cards: [ // two-handed backhand, the six phases of the phase bar
    { name: "bh2-ready", pose: ready2 },
    { name: "bh2-turn", pose: pose([-6, 85], [30, 70], [86, 84, 300, 190, 130, 105, 255, 0], [0.9, 0.8], [-6, 0], [14, 1], { hold_l: -11, layer: { l: 1 } }) },
    { name: "bh2-backswing", pose: pose([-10, 82], [50, 100], [92, 86, 300, 180, 150, 140, 240, 0], [0.9, 0.85], [-14, 0], [22, 2], { hold_l: -11, layer: { l: 1 } }) },
    { name: "bh2-forward", pose: pose([0, 82], [25, 60], [88, 82, 290, 205, 215, 215, 250, 0], [0.9, 0.7], [-10, 0], [34, 0], { hold_l: -11, layer: { l: 1 } }), ball: [92, 98] },
    { name: "bh2-contact", pose: pose([12, 85], [5, 30], [80, 72, 320, 338, 350, 190, 300, 0], [-0.5, 1], [0, 4], [40, 0], { hold_l: -11 }), ball: 5 },
    { name: "bh2-follow", pose: pose([20, 89], [-20, -20], [86, 80, 280, 131, 131, 225, 0, 0], [0.9, 0.6], [-8, 12], [40, 0], { hold_l: -11, layer: { r: 1 } }) },
  ] },
  { cards: [ // serve from a platform stance
    { name: "sv-ready", pose: pose([-2, 92], [75, 80], [88, 84, 265, 10, 15, 10, 270, 10], [0.9, 0.8], [-24, 0], [20, 0], { hold_l: 19 }), ball: [31, 132] },
    { name: "sv-toss", pose: pose([0, 94], [80, 95], [92, 104, 255, 245, 240, 235, 68, 68], [0.9, 0.35], [-24, 0], [20, 0]), ball: [45, 222] },
    { name: "sv-trophy", pose: pose([12, 80], [75, 105], [104, 110, 212, 98, 105, 98, 74, 76], [0.85, 0.5], [-24, 4], [20, 0]), ball: [47, 245] },
    { name: "sv-drop", pose: pose([16, 98], [45, 55], [96, 104, 135, 268, 262, 262, 300, 285], [0.9, 0.7], [-22, 10], [20, 8], { layer: { r: 0 } }), ball: [46, 236] },
    { name: "sv-contact", pose: pose([18, 110], [30, 45], [75, 100, 80, 78, 78, 80, 250, 20], [0.95, 0.35], [-8, 12, 4], [18, 10, 6], { layer: { r: 2 } }), ball: 5 },
    { name: "sv-follow", pose: pose([36, 80], [-35, -60], [65, 68, 250, 195, 200, 212, 250, 300], [0.8, 0.5], [-16, 15, 26], [55, 0], { layer: { r: 0 } }) },
  ] },
  { cards: [ // split step in true side view (the far foot 6 cm back, so both legs show): the hop off the ground, the landing on the balls of the feet
    { name: "fw-split-hop", pose: pose([0, 99], [0, 0], [80, 84, 282, 18, 30, 45, 300, 0], [1, 1], [0, 3, 9], [-6, 3, 9], { hold_l: 18 }), under: shadow },
    { name: "fw-split-land", pose: pose([0, 80], [0, 0], [72, 80, 282, 18, 30, 45, 300, 0], [1, 1], [0, 6], [-6, 6], { hold_l: 18 }) },
  ] },
  { cards: [ // warm-up lunge with a trunk rotation toward the front leg; hands on the hips, no racket (racket_view [0, 0] folds it under the fist)
    { name: "ft-lunge-1", pose: pose([0, 64], [0, 0], [90, 88, 235, 323, 330, 0, 240, 325], [0, 0], [50, 0], [-42, 12]) },
    { name: "ft-lunge-2", pose: pose([0, 64], [15, 85], [90, 88, 215, 322, 322, 0, 325, 218], [0, 0], [50, 0], [-42, 12]), over: turnArrow },
  ] },
  { mirror: true, cards: [ // routine between points
    { name: "mt-walk", pose: pose([0, 90], [0, 0], [88, 90, 275, 285, 290, 300, 255, 260], [0.9, 0.5], [-20, 12], [16, 0]) },
    { name: "mt-strings", pose: pose([0, 92], [0, 0], [86, 60, 272, 345, 330, 55, 300, 0], [0.9, 0.55], [0, 0], [10, 0], { hold_l: 32 }) },
    { name: "mt-breathe", pose: pose([0, 93], [25, 25], [90, 86, 266, 270, 272, 272, 264, 266], [0.9, 0.4], [0, 0], [8, 0]), eyes: "closed" },
    { name: "mt-ready", pose: ready2 },
  ] },
  { crop: { half: fhBox[2] / 2, top: fhBox[1] }, cards: [
    { name: "fh-turn", pose: unitTurn },
    { name: "fh-forward", pose: phase("forward").pose },
  ] },
];

// shortcut: the rig draws the ball at radius 3.8, a few pixels at card sizes; cards draw it here at BALL (the rig's
// felt, outline and seams, scaled) until rig.ts takes a ball radius in DrawOptions.
const BALL = 6.5;
function ballSvg([x, y]: Vec, st: Style): string {
  const k = BALL / 3.8, p = (dx: number, dy: number) => `${r1(x + k * dx)} ${r1(-(y + k * dy))}`;
  return `<circle cx="${r1(x)}" cy="${r1(-y)}" r="${BALL}" fill="${st.color.ball}" stroke="${st.ink}" stroke-width="${r1(k)}"/>`
    + [-1, 1].map((q) => `<path d="M${p(q * 2.2, 3.1)}Q${p(q * 0.6, 0)} ${p(q * 2.2, -3.1)}" fill="none" stroke="${st.color.seam}" stroke-width="${r1(0.8 * k)}"/>`).join("");
}

// Closed eyes: the rig's eye dot (the only circle in the face colour) becomes a short arc.
function closeEyes(svg: string, st: Style): string {
  const eye = new RegExp(`<circle cx="([-\\d.]+)" cy="([-\\d.]+)" r="[\\d.]+" fill="${st.color.face}"/>`);
  if (!eye.test(svg)) throw new Error("no eye dot in the rig markup");
  return svg.replace(eye, (_, x, y) => `<path d="M${r1(+x - 2.8)} ${r1(+y - 0.5)}Q${x} ${r1(+y + 2)} ${r1(+x + 2.8)} ${r1(+y - 0.5)}" fill="none" stroke="${st.color.face}" stroke-width="1.3" stroke-linecap="round"/>`);
}

// Top view of the split-step landing in drawTopView's style (rig.ts): the net to the right, the camera below, the
// shoulder bar under the cap; the feet (near one below) stand outside the shoulders and a bracket in front spans them.
function splitTop(st: Style, accent: string): string {
  const C = st.color, foot = (y: number, c: string) => // a sole from above, toe toward the net
    `<path d="M-7 ${y}C-7 ${y - 3.2} -3 ${y - 3.4} 2 ${y - 3.8}C8 ${y - 4.3} 12 ${y - 3.6} 12 ${y}C12 ${y + 3.6} 8 ${y + 4.3} 2 ${y + 3.8}C-3 ${y + 3.4} -7 ${y + 3.2} -7 ${y}Z" fill="${c}"/>`;
  return `<circle r="31.5" fill="${C.disc[0]}" stroke="${C.disc[1]}"/>` + foot(-24, C.shoe[1]) + foot(24, C.shoe[0])
    + `<path d="M0 -12V12" stroke="${C.chest}" stroke-width="8" stroke-linecap="round"/>`
    + `<circle r="8.6" fill="${C.disc[0]}"/><path d="M4 -5.6Q12.6 -4.6 12.6 0Q12.6 4.6 4 5.6Z" fill="${C.brim}" stroke="${C.disc[0]}" stroke-width="2.2" stroke-linejoin="round"/><circle r="7" fill="${C.cap}"/>`
    + `<path d="M17 -28.3H22V28.3H17" fill="none" stroke="${accent}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
}

// Extent of rig markup: every coordinate it writes, padded by the stroke half-width or circle radius.
// shortcut: copied from scripts/figure-pose.ts, which runs on import; move both into rig.ts if a third script needs it.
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

const dir = new URL("../content/figure/flat/cards/", import.meta.url);
mkdirSync(dir, { recursive: true });
// size: a default display size in px per unit for unscaled images (0.72 per cm: the forehand cards' scale)
const write = (name: string, box: number[], body: string, size = 0.72) => {
  const file = new URL(`${name}.svg`, dir), wh = `width="${Math.round(box[2] * size)}" height="${Math.round(box[3] * size)}"`;
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(" ")}" ${wh}>${body}</svg>\n`);
  console.log(file.pathname);
};
for (const set of sets) {
  const draw = (c: Card, theme: string) => {
    const st = themed(base, theme), j = joints(c.pose), mx = set.mirror ? c.pose.root[0] : undefined;
    if (c.pose.hold_l !== undefined && Math.hypot(j.hold[0] - j.shL[0], j.hold[1] - j.shL[1]) > 2 * BONES.upper)
      throw new Error(`${c.name}: the far hand cannot reach the handle`);
    const ball: Vec | null = typeof c.ball === "number" ? [j.face[0] + c.ball, j.face[1]] : c.ball ?? null;
    const m = { ...MARK[theme], accent: ringOf(st) };
    let fig = drawFigure(c.pose, null, st, { mirror: mx, highlight: c.highlight });
    if (c.eyes === "closed") fig = closeEyes(fig, st);
    return (c.under?.(m, c.pose) ?? "") + fig + (c.over?.(m, c.pose) ?? "") + (ball ? ballSvg(mx === undefined ? ball : [2 * mx - ball[0], ball[1]], st) : "");
  };
  const ext = set.cards.map((c) => extent(draw(c, "light"))); // themes change colours only
  if (Math.max(...ext.map((b) => b[3])) > 0.05) throw new Error(`${set.cards[0].name}: figure reaches below the ground`);
  // the crop reaches as far left and right of the pelvis as the set's widest cards, so the pelvis keeps its place
  const m = 2, top = set.crop?.top ?? Math.min(...ext.map((b) => b[1])) - m;
  const left = set.crop?.half ?? Math.max(...set.cards.map((c, i) => c.pose.root[0] - ext[i][0])) + m;
  const right = set.crop?.half ?? Math.max(...set.cards.map((c, i) => ext[i][2] - c.pose.root[0])) + m;
  set.cards.forEach((c, i) => {
    if (ext[i][1] < top || c.pose.root[0] - ext[i][0] > left || ext[i][2] - c.pose.root[0] > right) throw new Error(`${c.name}: outside the crop`);
  });
  for (const theme of Object.keys(base.themes))
    set.cards.forEach((c) => write(`${c.name}-${theme}`, [c.pose.root[0] - left, top, left + right, -top].map(r1), draw(c, theme)));
}
for (const theme of Object.keys(base.themes)) {
  const st = themed(base, theme);
  write(`fw-split-top-${theme}`, [-33, -33, 66, 66], splitTop(st, ringOf(st)), 1.5);
}
