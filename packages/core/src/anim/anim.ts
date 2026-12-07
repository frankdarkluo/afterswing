// Keyframe engine for figure animations (content/anim/<id>.json). Pure TypeScript, no dependencies.
// Every numeric field of the phase poses is interpolated with a monotone cubic over the phase times:
// motion eases in and out of turning points without overshoot and keeps its speed elsewhere, so the
// phase times alone set the tempo (slow backswing, fast forward swing). A last phase with fade_ms (the recovery,
// which repeats the first pose) is not swung into: the pose before it holds, then figureSvg crossfades into the
// first phase over fade_ms, so the loop does not end in a second swing. It stays in the file for the static cards.
//
// Pose, in figure units (cm): x toward the net, y up, ground at y = 0, camera on the player's right.
//   root         pelvis centre
//   turn         pelvis and torso rotation in degrees: 0 faces the net (profile), 90 shows the chest, < 0 the back
//   angles       absolute image-plane direction of each part in degrees (0 = toward the net, 90 = up)
//   racket_view  [shaft length, face width] factors for a racket pointing at the camera or seen edge-on; a negative
//                shaft factor means the shaft has turned past the camera axis (a swing can pass through it)
//   feet         [ankle x on the ground, heel lift]; legs are solved from these, so planted feet never slide.
//                poseAt adds a third value, the whole-foot lift of a step
//   hold_l       optional two-handed grip: the far hand holds the handle this far from the racket hand (cm along the
//                shaft, < 0 toward the butt); the far arm is solved to reach it, the elbow on the side of upper_arm_l
//   layer        optional arm layers { r, l }: 0 behind the trunk, 1 in front of it, 2 also over the head (racket arm);
//                by default the far arm is behind and the racket arm follows the forehand rule in rig.ts
import { drawFigure, drawTopView, type Style } from "./rig.ts";

export type Vec = [number, number];
type Foot = [x: number, heel: number, lift?: number];
export type Pose = {
  root: Vec;
  turn: { pelvis: number; torso: number };
  angles: Record<string, number>;
  racket_view: Vec;
  feet: { r: Foot; l: Foot };
  hold_l?: number;
  layer?: { r?: number; l?: number };
};
export type Phase = { name: string; label: string; t: number; pose: Pose; ball: Vec; highlight?: string[]; fade_ms?: number };
export type Anim = {
  view: "side";
  duration_ms: number;
  phases: Phase[];
  // highlight: parts to mark in the review GIFs, by phase name; top_view: the comparison is about the turn, so it
  // shows the top view of shoulders and hips (figureSvg's top option)
  variants?: Record<string, { label: string; top_view?: boolean; highlight?: Record<string, string[]>; deltas: Record<string, unknown> }>;
};
type Num = number | Num[] | { [k: string]: Num };

// The phases the figure moves through, which are also the phase bar: a faded phase is only crossfaded into.
const moving = (anim: Anim) => anim.phases.filter((p) => !p.fade_ms);

// Phase whose keyframe is nearest to t (drives the phase bar).
export function phaseAt(anim: Anim, t: number): Phase {
  return moving(anim).reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
}

// Fritsch-Butland slope: zero at both ends and at turning points, harmonic mean elsewhere.
function slope(ts: number[], ys: number[], k: number): number {
  if (k === 0 || k === ts.length - 1) return 0;
  const h0 = ts[k] - ts[k - 1], h1 = ts[k + 1] - ts[k];
  const d0 = (ys[k] - ys[k - 1]) / h0, d1 = (ys[k + 1] - ys[k]) / h1;
  return d0 * d1 <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
}

function hermite(ts: number[], ys: number[], i: number, t: number): number {
  const h = ts[i + 1] - ts[i], u = (t - ts[i]) / h;
  return (2 * u ** 3 - 3 * u ** 2 + 1) * ys[i] + (u ** 3 - 2 * u ** 2 + u) * h * slope(ts, ys, i)
    + (3 * u ** 2 - 2 * u ** 3) * ys[i + 1] + (u ** 3 - u ** 2) * h * slope(ts, ys, i + 1);
}

// Walks the first value's shape and combines the matching leaves of all values.
function zip(values: Num[], f: (leaves: number[]) => number): Num {
  const v = values[0];
  if (typeof v === "number") {
    if (values.some((x) => typeof x !== "number")) throw new Error("phase poses differ in shape");
    return f(values as number[]);
  }
  if (Array.isArray(v)) return v.map((_, i) => zip(values.map((x) => (x as Num[])[i]), f));
  return Object.fromEntries(Object.keys(v).map((k) => [k, zip(values.map((x) => (x as Record<string, Num>)[k]), f)]));
}

function addDelta(v: Num, d: Num | undefined): Num {
  if (d === undefined) return v;
  if (typeof v === "number") return v + (d as number);
  if (Array.isArray(v)) return v.map((x, i) => addDelta(x, (d as Num[])[i]));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, addDelta(x, (d as Record<string, Num>)[k])]));
}

export function poseAt(anim: Anim, t: number, variant?: string): { pose: Pose; ball: Vec } {
  const deltas = variant ? anim.variants?.[variant]?.deltas : undefined;
  if (variant && !deltas) throw new Error(`unknown variant: ${variant}`);
  for (const name in deltas) if (!anim.phases.some((p) => p.name === name)) throw new Error(`unknown phase: ${name}`);
  const phases = moving(anim); // past the last of them the pose holds
  const poses = phases.map((p) => addDelta(p.pose as unknown as Num, deltas?.[p.name] as Num | undefined) as unknown as Pose);
  const ts = phases.map((p) => p.t);
  const tc = Math.min(Math.max(t, ts[0]), ts[ts.length - 1]);
  let i = 0;
  while (i < ts.length - 2 && tc > ts[i + 1]) i++;
  const u = (tc - ts[i]) / (ts[i + 1] - ts[i]);
  const pose = zip(poses as unknown as Num[], (ys) => hermite(ts, ys, i, tc)) as unknown as Pose;
  // A foot that moves between two phases is lifted in an arc instead of sliding along the ground.
  for (const side of ["r", "l"] as const) {
    const a = poses[i].feet[side][0], b = poses[i + 1].feet[side][0], f = (pose.feet[side][0] - a) / (b - a);
    if (f > 0 && f < 1) pose.feet[side][2] = 0.3 * Math.abs(b - a) * Math.sin(Math.PI * f);
  }
  // A ball in flight keeps its speed: linear, not eased.
  const [a, b] = [phases[i].ball, phases[i + 1].ball];
  return { pose, ball: [a[0] * (1 - u) + b[0] * u, a[1] * (1 - u) + b[1] * u] };
}

// Drawing lives in rig.ts. VIEW is the animation frame in figure units (SVG y down); a left-hander is mirrored
// about its middle so it stays in the same box.
export const VIEW = [-130, -235, 300, 245];

// top adds the top view of the turn (drawTopView) in the free top corner in front of the player.
export function figureSvg(anim: Anim, t: number, o: { style: Style; variant?: string; highlight?: string[]; mirror?: boolean; top?: boolean }): string {
  const mid = VIEW[0] + VIEW[2] / 2, x = VIEW[0] + VIEW[2] - 37, y = VIEW[1] + 37;
  const draw = (t: number) => {
    const { pose, ball } = poseAt(anim, t, o.variant);
    const top = !o.top ? "" : `<g transform="translate(${o.mirror ? 2 * mid - x : x} ${y})${o.mirror ? " scale(-1 1)" : ""}">`
      + `${drawTopView(pose, o.style, { target: o.variant ? poseAt(anim, t).pose.turn.torso : undefined })}</g>`; // a variant vs the correct turn
    return drawFigure(pose, ball, o.style, { highlight: o.highlight, mirror: o.mirror ? mid : undefined }) + top;
  };
  const end = anim.phases[anim.phases.length - 1];
  const u = end.fade_ms ? Math.min(1, 1 - ((end.t - t) * anim.duration_ms) / end.fade_ms) : 0; // crossfade progress
  if (u <= 0) return draw(t);
  return `<g opacity="${(1 - u).toFixed(3)}">${draw(t)}</g><g opacity="${u.toFixed(3)}">${draw(0)}</g>`;
}
