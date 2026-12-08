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
//                by default the far arm is behind and the racket arm follows the forehand rule in rig.ts. Between two
//                phases a layer changes over the middle fifth of the interval only (rig.ts crossfades the arm meanwhile)
//
// Optional field of a phase:
//   inbetween    true: an extra key for the motion only (an elbow-led upswing, say). poseAt moves through it like any
//                phase, but it is not a step of the phase bar: phaseAt, the phase strip of scripts/anim-gif.ts and the
//                cards of scripts/phase-cards.ts skip it
//
// Optional fields of the animation (see Anim):
//   mirrored     the set is filmed from the non-racket side, like the two-handed backhand cards in scripts/card-poses.ts:
//                the keyframes are a native drawing (net to the right) whose near side, the rig's "r", is the player's
//                non-racket side, and the engine mirrors it, so the net is on the left. A left-hander's mirror composes
//                with it (XOR) and undoes it.
//   clock        a serve's toss clock { "toss": hour, "brush": "flat" | "slice" | "kick" } (clock.ts), for a right-hander
//                seen from behind: 12 straight above the head, kick 11, flat 12, slice 1. figureSvg's clock option draws it
//                as an inset (the review GIFs; the app lays it over the stage at a fixed size, docs/design/v3/spec.md);
//                only a left-hander's mirror turns it (hour h becomes 12 - h), a mirrored set does not.
//                scripts/phase-cards.ts writes it to a file of its own next to the phase cards.
//                A serve's ball sits in the far hand (rig.ts hands) from the first phase on and is tossed on a gravity arc
//                (x linear in time, y quadratic) through the ball keyframes of the toss phase (the release) and of contact,
//                as high as the highest ball keyframe between them; it leaves the hand where that arc, run back in time,
//                rises out of it, a frame or so before the toss phase. The ball keyframes before the toss are for the cards.
//   frame        the animation frame [x, y, w, h] in figure units (SVG y down), default VIEW. A serve reaches about
//                280 cm at contact, above VIEW: give it a taller frame. scripts/anim-gif.ts warns when a figure leaves it.
//   racket_arm   "l" puts the racket in the far hand (the rig's l arm, with hand_l as its hand angle): a one-handed
//                backhand filmed from the backhand side (mirrored) holds it in the far arm. The far arm then follows
//                layer.l and the near arm is a free arm with a fist; hold_l is not allowed with it.
import { drawClock, type Clock } from "./clock.ts";
import { drawFigure, drawTopView, hands, toeX, type Style } from "./rig.ts";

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
export type Phase = { name: string; label: string; t: number; pose: Pose; ball: Vec; highlight?: string[]; fade_ms?: number; inbetween?: true };
export type Anim = {
  view: "side";
  mirrored?: boolean; // filmed from the non-racket side: drawn mirrored (header)
  frame?: [number, number, number, number]; // animation frame, default VIEW (header)
  racket_arm?: "l"; // the racket is in the far hand (header)
  clock?: Clock; // a serve's toss clock (header)
  duration_ms: number;
  phases: Phase[];
  // highlight: parts to mark in the review GIFs, by phase name; top_view: the comparison is about the turn, so it
  // shows the top view of shoulders and hips (figureSvg's top option)
  variants?: Record<string, { label: string; top_view?: boolean; highlight?: Record<string, string[]>; deltas: Record<string, unknown> }>;
};
type Num = number | Num[] | { [k: string]: Num };

// The phases the figure moves through, which are also the phase bar but for in-between keys: a faded phase is only crossfaded into.
const moving = (anim: Anim) => anim.phases.filter((p) => !p.fade_ms);

// Phase whose keyframe is nearest to t (drives the phase bar), an in-between key aside.
export function phaseAt(anim: Anim, t: number): Phase {
  return moving(anim).filter((p) => !p.inbetween).reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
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
  // A foot that moves between two phases is lifted in an arc instead of sliding along the ground, by the shorter of its
  // ankle's and its toe's travel: a heel lifting about a planted toe moves the ankle only, so the foot does not hop.
  for (const side of ["r", "l"] as const) {
    const p = poses[i].feet[side], q = poses[i + 1].feet[side], a = p[0], b = q[0], f = (pose.feet[side][0] - a) / (b - a);
    if (f > 0 && f < 1) pose.feet[side][2] = 0.3 * Math.min(Math.abs(b - a), Math.abs(toeX(q) - toeX(p))) * Math.sin(Math.PI * f);
  }
  // A layer switch crossfades in the middle fifth of its interval only: a half-transparent arm reads as a ghost.
  const mix = Math.min(Math.max((u - 0.4) / 0.2, 0), 1);
  if (pose.layer) pose.layer = zip(poses.map((p) => p.layer) as unknown as Num[], (ys) => ys[i] + (ys[i + 1] - ys[i]) * mix) as Pose["layer"];
  // A ball in flight keeps its speed: linear, not eased.
  const [a, b] = [phases[i].ball, phases[i + 1].ball];
  const ball: Vec = [a[0] * (1 - u) + b[0] * u, a[1] * (1 - u) + b[1] * u];
  // A serve's ball (header) sits in the far hand, then flies on a gravity arc through the toss and contact keyframes.
  const k = phases.findIndex((p) => p.name === "toss"), c = phases.findIndex((p) => p.name === "contact");
  if (!anim.clock || k < 0 || c < k || tc >= ts[c]) return { pose, ball };
  const [p0, p1] = [phases[k].ball, phases[c].ball], top = Math.max(...phases.slice(k, c + 1).map((p) => p.ball[1]));
  const s0 = Math.sqrt(top - p0[1]), s1 = Math.sqrt(top - p1[1]), w = (tc - ts[k]) / (ts[c] - ts[k]);
  const arc: Vec = [p0[0] + (p1[0] - p0[0]) * w, top - (s0 - (s0 + s1) * w) ** 2]; // y = top where w = s0 / (s0 + s1)
  const hand = hands(pose).l; // the hand lets go where the arc, run back from the toss, rises past it
  return { pose, ball: tc < ts[k] && arc[1] < hand[1] ? hand : arc };
}

// Drawing lives in rig.ts. VIEW is the animation frame in figure units (SVG y down); a left-hander is mirrored
// about its middle so it stays in the same box.
export const VIEW = [-130, -235, 300, 245];
export const frameOf = (anim: Anim): number[] => anim.frame ?? VIEW;

// mirror is a left-hander's mirror. top adds the top view of the turn (drawTopView) in the free top corner in front of
// the player; clock adds anim.clock, if any, in the same corner (below the top view when both are drawn) and under the
// figure, so a passing ball or racket stays in sight. A serve leaves that corner free: its racket swings up behind.
export function figureSvg(anim: Anim, t: number, o: { style: Style; variant?: string; highlight?: string[]; mirror?: boolean; top?: boolean; clock?: boolean }): string {
  const flip = !!anim.mirrored !== !!o.mirror; // a mirrored set drawn for a left-hander is native again
  const V = frameOf(anim), mid = V[0] + V[2] / 2, x = V[0] + V[2] - 37, y = V[1] + 37;
  const draw = (t: number) => {
    const { pose, ball } = poseAt(anim, t, o.variant);
    const top = !o.top ? "" : `<g transform="translate(${flip ? 2 * mid - x : x} ${y})${flip ? " scale(-1 1)" : ""}">`
      + `${drawTopView(pose, o.style, { target: o.variant ? poseAt(anim, t).pose.turn.torso : undefined })}</g>`; // a variant vs the correct turn
    return drawFigure(pose, ball, o.style, { highlight: o.highlight, mirror: flip ? mid : undefined, racketArm: anim.racket_arm }) + top;
  };
  const clock = !(o.clock && anim.clock) ? "" // seen from behind the server, so only the hand turns it
    : `<g transform="translate(${flip ? 2 * mid - x : x} ${o.top ? y + 68 : y})">${drawClock(anim.clock, o.style, { mirror: o.mirror })}</g>`;
  const end = anim.phases[anim.phases.length - 1];
  const u = end.fade_ms ? Math.min(1, 1 - ((end.t - t) * anim.duration_ms) / end.fade_ms) : 0; // crossfade progress
  if (u <= 0) return clock + draw(t);
  return `${clock}<g opacity="${(1 - u).toFixed(3)}">${draw(t)}</g><g opacity="${u.toFixed(3)}">${draw(0)}</g>`;
}
