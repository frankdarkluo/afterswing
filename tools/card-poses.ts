// Static flat-figure poses for the technique cards: other strokes and drills, and the two forehand phases that
// tools/figure-pose.ts does not draw yet.
// Run from anywhere, after tools/figure-pose.ts (the forehand frames share its crop): node tools/card-poses.ts
// Writes content/media/figure/flat/cards/<card>-<theme>.svg for every theme of the flat style, on a transparent background.
// As in tools/figure-pose.ts, the cards of one set have the same viewBox size, bottom edge on the ground and the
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
import type { Anim, Pose, Vec } from "./motion/anim.ts";
import { BONES, drawFigure, extent, themed, type Style } from "./motion/rig.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const base = JSON.parse(read("content/media/figure/flat/style.json"));
const fh: Anim = JSON.parse(read("content/motion/anim/fh.topspin.json"));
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

// 转体: the unit_turn keyframe of content/motion/anim/fh.topspin.json carries the racket on the non-hitting side (both hands in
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
// Gym drill, not a tennis ball. The sphere spans the two palms until release; the wall stays fixed.
const medBall = (x: number, y: number): Mark => m =>
  `<path d="M108 -173L108 -2" stroke="${m.guide}" stroke-width="3"/><circle cx="${x}" cy="${y}" r="11.5" fill="#c77749" stroke="${m.guide}" stroke-width="1.5"/>`
  + `<path d="M${x-4} ${y-10}Q${x+5} ${y} ${x-4} ${y+10}" fill="none" stroke="#573d33" stroke-width="1.8"/>`;

// The forehand 转体 and 前挥 frames join the pose-fh-* cards of tools/figure-pose.ts in the 分解图, so they take their crop.
const fhBox = read("content/media/figure/flat/pose-fh-ready-light.svg").match(/viewBox="([^"]+)"/)![1].split(" ").map(Number);

// ball: a position, or a number for a contact: that far toward the net from the racket face centre, so the ball
// sits on the edge of the frame and stands out against the background.
type Card = { name: string; pose: Pose; ball?: Vec | number; highlight?: string[]; under?: Mark; over?: Mark; eyes?: "closed" };
const sets: { mirror?: boolean; fixed?: boolean; crop?: { half: number; top: number }; cards: Card[] }[] = [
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
  { cards: [ // split step in true side view (the far foot 6 cm back, so both legs show): the hop off the ground, the landing on the balls of the feet
    { name: "fw-split-hop", pose: pose([0, 99], [0, 0], [80, 84, 282, 18, 30, 45, 300, 0], [1, 1], [0, 3, 9], [-6, 3, 9], { hold_l: 18 }), under: shadow },
    { name: "fw-split-land", pose: pose([0, 80], [0, 0], [72, 80, 282, 18, 30, 45, 300, 0], [1, 1], [0, 6], [-6, 6], { hold_l: 18 }) },
  ] },
  { cards: [ // warm-up lunge with a trunk rotation toward the front leg; hands on the hips, no racket (racket_view [0, 0] folds it under the fist)
    { name: "ft-lunge-1", pose: pose([0, 64], [0, 0], [90, 88, 235, 323, 330, 0, 240, 325], [0, 0], [50, 0], [-42, 12]) },
    { name: "ft-lunge-2", pose: pose([0, 64], [15, 85], [90, 88, 215, 322, 322, 0, 325, 218], [0, 0], [50, 0], [-42, 12]), over: turnArrow },
  ] },
  { fixed: true, cards: [
    { name:"ft-med-load", pose:pose([-8,77],[46,70],[91,86,201,304,304,0,283,204],[0,0],[-36,0],[36,0],{layer:{l:1}}), over:medBall(-23,-90) },
    { name:"ft-med-turn", pose:pose([2,81],[8,34],[86,85,232,338,338,0,330,242],[0,0],[-36,5],[36,0],{layer:{l:1}}), over:medBall(20,-98) },
    { name:"ft-med-release", pose:pose([10,85],[-18,2],[85,84,282,11,11,0,311,16],[0,0],[-36,13],[36,0],{layer:{l:1}}), over:medBall(88,-117) },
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

// The rig draws the ball at radius 3.8, a few pixels at card sizes; cards draw it at BALL.
const BALL = 6.5;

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

// The cone is a fixed reference across a movement, not an instruction to touch the line.
const cone: Mark = m => `<path d="M63 -2L70 -19L77 -2Z" fill="${m.accent}" stroke="${m.guide}" stroke-width="1.6"/><path d="M61 -2L80 -2" fill="none" stroke="${m.guide}" stroke-width="2"/>`;
const origin: Mark = m => `<path d="M-60 -2L-30 -2" stroke="${m.guide}" stroke-width="3" stroke-linecap="round"/>`;
const lane: Mark = (m,p) => origin(m,p) + cone(m,p);
// Short ground ticks mark the braking area; progressively shorter gaps cue earlier braking.
const brakeZone: Mark = (m,p) => cone(m,p) + `<path d="M-61 -3L-47 -3M-28 -3L-17 -3M-4 -3L5 -3M16 -8L16 -2L59 -2L59 -8" fill="none" stroke="${m.guide}" stroke-width="2" stroke-linecap="round"/>`;
const runner = (root: Vec, turn: Vec, lean: number, arms: number[], r: number[], l: number[]) =>
  pose(root, turn, [lean, 83, arms[0], arms[1], arms[1], 0, arms[2], arms[3]], [0,0], r, l);
sets.push(
  { fixed: true, cards: [
    { name: "ft-rally-arrive", pose: {...ready2, feet:{r:[-44,3],l:[-13,2]}, root:[-26,83]}, under: origin },
    { name: "ft-rally-play", pose: phase("contact").pose, ball: phase("contact").ball, under: origin },
    { name: "ft-rally-back", pose: {...ready2, root:[-26,83], feet:{r:[-43,2],l:[-13,3]}}, under: origin },
  ] },
  { fixed: true, cards: [
    { name: "ft-start-push", pose: runner([-36,78], [7,15], 63, [243,304,312,45], [-60,10], [-7,6,6]), under: lane },
    { name: "ft-start-set", pose: runner([18,73], [8,14], 83, [281,11,245,296], [32,0], [-4,6]), under: lane },
    { name: "ft-start-return", pose: runner([-10,79], [17,23], 103, [282,18,229,296], [13,10], [-29,1,7]), under: lane },
  ] },
  { fixed: true, cards: [
    { name: "ft-brake-in", pose: runner([-26,85], [4,8], 70, [225,307,314,53], [-54,8], [-7,4,9]), under: brakeZone },
    { name: "ft-brake-load", pose: runner([18,68], [10,21], 79, [285,23,248,298], [40,0], [-6,7]), under: brakeZone },
    { name: "ft-brake-out", pose: runner([3,78], [14,22], 101, [286,21,222,286], [28,11], [-24,1,5]), under: brakeZone },
  ] },
);

const dir = new URL("../content/media/figure/flat/cards/", import.meta.url);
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
    let fig = drawFigure(c.pose, ball, st, { mirror: mx, highlight: c.highlight, ballR: BALL });
    if (c.eyes === "closed") fig = closeEyes(fig, st);
    return (c.under?.(m, c.pose) ?? "") + fig + (c.over?.(m, c.pose) ?? "");
  };
  const ext = set.cards.map((c) => extent(draw(c, "light"))); // themes change colours only
  if (Math.max(...ext.map((b) => b[3])) > 0.05) throw new Error(`${set.cards[0].name}: figure reaches below the ground`);
  // the crop reaches as far left and right of the pelvis as the set's widest cards, so the pelvis keeps its place
  const m = 2, top = set.crop?.top ?? Math.min(...ext.map((b) => b[1])) - m;
  const anchor = (c: Card) => set.fixed ? 0 : c.pose.root[0];
  const left = set.crop?.half ?? Math.max(...set.cards.map((c, i) => anchor(c) - ext[i][0])) + m;
  const right = set.crop?.half ?? Math.max(...set.cards.map((c, i) => ext[i][2] - anchor(c))) + m;
  set.cards.forEach((c, i) => {
    if (ext[i][1] < top || anchor(c) - ext[i][0] > left || ext[i][2] - anchor(c) > right) throw new Error(`${c.name}: outside the crop`);
  });
  for (const theme of Object.keys(base.themes))
    set.cards.forEach((c) => write(`${c.name}-${theme}`, [anchor(c) - left, top, left + right, -top].map(r1), draw(c, theme)));
}
for (const theme of Object.keys(base.themes)) {
  const st = themed(base, theme);
  write(`fw-split-top-${theme}`, [-33, -33, 66, 66], splitTop(st, ringOf(st)), 1.5);
}

// A score or a chosen landing zone (not a diagnosis) next to the player. Keep the two
// in separate columns, so the picture stays legible at the width of a phone.
const serve: Anim = JSON.parse(read("content/motion/anim/sv.kick.json"));
const routine = sets.flatMap(s => s.cards).filter(c => c.name.startsWith("mt-"));
const routinePose = (id: string) => routine.find(c => c.name === id)!.pose;
const court = (type: "deep" | "cross" | "serve", ink: string, accent: string) => {
  const [x,y,w,h] = type === "serve" ? [61,8,19,12] : type === "deep" ? [82,15,19,21] : [82,8,19,15];
  return `<rect x="3" y="4" width="100" height="46" fill="none" stroke="${ink}" stroke-width="2"/>`
    + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${accent}" fill-opacity=".36" stroke="${ink}" stroke-dasharray="3 2"/>`
    + `<path d="M3 9H103M3 45H103M24 9V45M81 9V45M24 27H81M53 1V53" fill="none" stroke="${ink}" stroke-width="1.6"/>`
    + `<circle cx="3" cy="39" r="3" fill="${ink}"/>`;
};
const lessons: [string, Pose, string, string, Vec?][] = [
  ["mt-down-score",routinePose("mt-walk"),"0–30","连丢两分"],
  ["mt-reset-target",routinePose("mt-ready"),"deep","下一分 · 深区"],
  ["mt-pressure-score",routinePose("mt-ready"),"30–30","关键分"],
  ["mt-pressure-target",phase("unit_turn").pose,"cross","熟悉的斜线"],
  ["mt-pressure-finish",phase("follow").pose,"cross","执行了计划？"],
  ["mt-second-target",routinePose("mt-strings"),"serve","二发大目标"],
  ["mt-second-set",serve.phases[0].pose,"二发","按平时节奏准备",serve.phases[0].ball ?? undefined],
  ["mt-second-finish",serve.phases.find(p => p.name === "follow")!.pose,"serve","二发 · 完整收拍"],
  ["mt-plan-serve",serve.phases[0].pose,"serve","发球 · 先选区",serve.phases[0].ball ?? undefined],
  ["mt-plan-return",routinePose("mt-ready"),"deep","接发 · 深中路"],
  ["mt-plan-ready",routinePose("mt-ready"),"1","只留一个目标"],
];
const label = (x: number,y: number,text: string,color: string,size = 15) => `<text x="${x}" y="${y}" fill="${color}" font-family="system-ui, sans-serif" font-size="${size}" text-anchor="middle">${text}</text>`;
for (const theme of Object.keys(base.themes)) {
  const st = themed(base,theme), ink = MARK[theme].guide, accent = ringOf(st);
  for (const [id,p,visual,title,ball] of lessons) {
    const fig = drawFigure(p,ball ?? null,st), [xmin,ymin,xmax] = extent(fig);
    const scale = Math.min(140 / (xmax-xmin), 157 / -ymin);
    const meta = visual === "serve" || visual === "deep" || visual === "cross" ? court(visual,ink,accent) : label(53,38,visual,ink,29);
    write(`${id}-${theme}`, [0,0,295,177],
      `<path d="M8 164H165" stroke="${MARK[theme].shadow}" stroke-width="1.3"/>` +
      `<g transform="translate(${r1(84 - (xmin+xmax)*scale/2)} 164) scale(${scale})">${fig}</g>` +
      `<g transform="translate(175 53)">${meta}${label(53,79,title,ink,14)}</g>`,1);
  }
  // The load lesson is a practice log, not a physical movement or a prescribed weekly dose.
  for (const [i,name] of ["record","change","check"].entries()) {
    const baseline = [0,1,0,1,0,1,0], color = MARK[theme].guide;
    const cells = baseline.map((active,j) => {
      const x = 30+j*38, h = active ? 28 : 0;
      return label(x,48,"一二三四五六日"[j],color) + `<path d="M${x-12} 107H${x+12}" stroke="${color}" stroke-width="1.2"/>`
        + (h ? `<rect x="${x-9}" y="${105-h}" width="18" height="${h}" rx="2" fill="${color}"/>` : "")
        + (j===5 && i>0 ? `<rect x="${x-9}" y="63" width="18" height="12" rx="2" fill="none" stroke="${color}" stroke-width="1.8" stroke-dasharray="3 2"/>` : "")
        + (j===6 && i===2 ? `<circle cx="${x}" cy="84" r="11" fill="none" stroke="${color}" stroke-width="1.6"/>` + label(x,89,"?",color) : "");
    }).join("");
    const caption = ["这一周 · 三次上场","场次不变 · 只延长一次","下次开练前 · 恢复了吗？"][i];
    write(`ft-load-${name}-${theme}`, [0,0,290,170],cells + label(145,138,caption,color,16) + label(145,160,"时长示意，不是训练处方",color,12),1);
  }
}
