// Cartoon figure renderer for the pose contract in anim.ts: pose + ball + style in, SVG markup out.
// Pure and dependency-free; styles (content/media/figure/<style>/style.json) only change sizes and colours.
// Output is in figure units with y flipped (SVG y down); every coordinate is written explicitly, so a
// mirrored (left-handed) figure is the same drawing with x reflected about o.mirror.
import type { Pose, Vec } from "./anim.ts";

type Pair = [string, string]; // two colours, mostly [near, far] of a limb (the far one is drawn a shade darker)
export type Style = {
  line: number; // outline width; 0 draws flat shapes without outlines
  ink: string;
  accent: string | Pair; // default highlight colour: one colour or [ring, glow]
  head: { r: number; neck: number }; // head radius; neck base to head centre
  width: { arm: number; leg: number; neck: number; hand: number; sleeve: number; shorts: number; frame: number; grip: number };
  trunk: { shoulder: number; chest: number; hip: number; hip_depth: number };
  color: {
    skin: Pair; shirt: Pair; chest: string; shorts: Pair; shoe: Pair; sole: string; hair: string; cap: string; brim: string;
    disc: Pair; guide: string; error: string; // top view: disc [fill, edge], square-to-the-net line, a turn off target
    face: string; trim: string; frame: string; strings: string; grip: string; ball: string; seam: string;
  };
};
// style.json may hold themes: { <name>: overrides of ink, accent and colours } for colours that vanish on a background.
export type Theme = { ink?: string; accent?: string | Pair; color?: Partial<Style["color"]> };
export function themed(st: Style & { themes?: Record<string, Theme> }, name: string): Style {
  const t = st.themes?.[name];
  if (!t) throw new Error(`unknown theme: ${name}`);
  return { ...st, ...t, color: { ...st.color, ...t.color } };
}
export type DrawOptions = {
  highlight?: string[]; // part ids, see content/media/figure/README.md
  accent?: string | Pair; // ring colour, or [ring, glow]
  mirror?: number; // x of the vertical mirror axis (left-handed player)
  racketArm?: "l"; // the racket is in the far hand (anim.ts racket_arm)
  ballR?: number; // ball radius, default 3.8 (to scale); cards draw it bigger, as it is a few pixels at their sizes
};

// Bone lengths in cm. The keyframes were tuned to them (the racket meets the ball at contact): styles cannot change them.
export const BONES = { thigh: 44, shin: 44, ankle: 7, torso: 50, shoulder: 18, hip: 10, upper: 29, fore: 26, hand: 8, racket: 43, face: [15, 11.5] };

const RAD = Math.PI / 180;
const dir = (deg: number): Vec => [Math.cos(deg * RAD), Math.sin(deg * RAD)];
const add = (p: Vec, d: Vec, s = 1): Vec => [p[0] + d[0] * s, p[1] + d[1] * s];
const at = (p: Vec, deg: number, len: number): Vec => add(p, dir(deg), len);
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const smooth = (a: number, b: number, x: number) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const angle = (a: Vec, b: Vec) => Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD;

// Middle joint of two equal bones of length l from a to b, counterclockwise of the line a-b (s = 1) or clockwise
// (s = -1): from hip to ankle, s = 1 bends the knee toward the net.
function joint(a: Vec, b: Vec, l: number, s = 1): Vec {
  const d = Math.min(Math.hypot(b[0] - a[0], b[1] - a[1]), 2 * l - 0.01);
  return at(a, angle(a, b) + (s * Math.acos(d / (2 * l))) / RAD, l);
}

// The part of polygon pts between the lines s = lo and s = hi, s measured from o along the unit vector v
// (Sutherland-Hodgman against both lines).
function band(pts: Vec[], o: Vec, v: Vec, lo: number, hi: number): Vec[] {
  const s = (p: Vec) => (p[0] - o[0]) * v[0] + (p[1] - o[1]) * v[1];
  const cut = (pts: Vec[], at: number, keep: (x: number) => boolean) => pts.flatMap((p, i): Vec[] => {
    const q = pts[(i + 1) % pts.length], a = s(p), b = s(q), out: Vec[] = keep(a) ? [p] : [];
    if (keep(a) !== keep(b)) out.push(add(p, [q[0] - p[0], q[1] - p[1]], (at - a) / (b - a)));
    return out;
  });
  return cut(cut(pts, lo, (x) => x >= lo), hi, (x) => x <= hi);
}

// Arm chain of a pose: shoulders, elbows, wrists, grip (where the near hand holds the racket), hold (the far hand on the
// handle of a two-handed grip) and the hand centres handR and gripL, where the hand rings go.
function arms(pose: Pose, racketArm?: "l") {
  const A = pose.angles, v = dir(A.torso - 90), neck = at(pose.root, A.torso, BONES.torso), tS = Math.sin(pose.turn.torso * RAD);
  const shR = add(neck, v, -BONES.shoulder * tS), shL = add(neck, v, BONES.shoulder * tS);
  const elR = at(shR, A.upper_arm_r, BONES.upper), wrR = at(elR, A.forearm_r, BONES.fore), grip = at(wrR, A.hand_r, BONES.hand);
  // A two-handed grip solves the far arm onto the handle (wrist to fist centre, 26 + 3, equals the upper arm).
  const rl = racketArm === "l";
  if (rl && pose.hold_l !== undefined) throw new Error("hold_l needs the racket in the near hand");
  const hold = pose.hold_l === undefined ? undefined : add(grip, dir(A.racket), pose.hold_l * pose.racket_view[0]);
  const elL = hold ? joint(shL, hold, BONES.upper, Math.sin((A.upper_arm_l - angle(shL, hold)) * RAD) < 0 ? -1 : 1) : at(shL, A.upper_arm_l, BONES.upper);
  const fl = hold ? angle(elL, hold) : A.forearm_l, wrL = at(elL, fl, BONES.fore), handL = at(wrL, fl, 3);
  // With the racket in the far hand, that hand gets the racket hand's bone and the near hand is a fist.
  const gripL = rl ? at(wrL, A.hand_l ?? fl, BONES.hand) : handL, handR = rl ? at(wrR, A.forearm_r, 3) : grip;
  return { shR, shL, elR, wrR, grip, hold, elL, wrL, handL, gripL, handR };
}

// Hand centres of a pose (figure units, y up): anim.ts keeps a serve's ball in the far one until the toss.
export function hands(pose: Pose, racketArm?: "l"): { r: Vec; l: Vec } {
  const a = arms(pose, racketArm);
  return { r: a.handR, l: a.gripL };
}

// Tilt (radians) of a shoe whose heel is lifted by heel: it pivots on the sole's front corner (17.5, g), g being the sole
// bottom relative to the ankle, so the toe stays down until the shoe stands on it; a higher heel lifts the whole foot.
const shoeTilt = (heel: number, g: number) => Math.asin(clamp((heel - g) / Math.hypot(17.5, g), -1, 1)) - Math.atan2(-g, 17.5);

// x of a foot's toe (the sole's front corner) in a style without outlines; foot is [ankle x, heel lift] (anim.ts).
export function toeX(foot: number[]): number {
  const g = 0.5 - BONES.ankle, b = shoeTilt(foot[1], g);
  return foot[0] + 17.5 * Math.cos(b) + g * Math.sin(b);
}

const RINGED = new Set(["hand_r", "hand_l", "head", "racket"]); // highlighted by a ring on top instead of a glow

// A shape is drawn twice in outlined styles: grown by the line width in ink, then in its own colour,
// so a group of overlapping shapes reads as one outlined silhouette with clean joints.
type Shape = { seg?: [Vec, Vec]; butt?: boolean; dot?: Vec; poly?: Vec[]; w: number; fill: string; part?: string };
const seg = (a: Vec, b: Vec, w: number, fill: string, part?: string, butt?: boolean): Shape => ({ seg: [a, b], w, fill, part, butt });
const dot = (c: Vec, d: number, fill: string, part?: string): Shape => ({ dot: c, w: d, fill, part });
const poly = (pts: Vec[], round: number, fill: string, part?: string): Shape => ({ poly: pts, w: 2 * round, fill, part });

export function drawFigure(pose: Pose, ball: Vec | null, st: Style, o: DrawOptions = {}): string {
  const A = pose.angles, C = st.color, W = st.width, lw = st.line;
  const n = (x: number) => (Math.round(x * 10) / 10).toString();
  const X = (p: Vec) => n(o.mirror === undefined ? p[0] : 2 * o.mirror - p[0]);
  const Y = (p: Vec) => n(-p[1]);
  const d = (pts: Vec[], close = false) => pts.map((p, i) => `${i ? "L" : "M"}${X(p)} ${Y(p)}`).join("") + (close ? "Z" : "");
  const hl = new Set(o.highlight);
  const a = o.accent ?? st.accent, [ring, glow] = typeof a === "string" ? [a, a] : a;

  const emit = (s: Shape, color: string, grow: number, extra = ""): string => {
    if (s.dot) return `<circle cx="${X(s.dot)}" cy="${Y(s.dot)}" r="${n(s.w / 2 + grow)}" fill="${color}"${extra}/>`;
    if (s.seg) {
      let [a, b] = s.seg;
      if (s.butt && grow) { // a butt end gets its outline too
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u: Vec = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        [a, b] = [add(a, u, -grow), add(b, u, grow)];
      }
      return `<line x1="${X(a)}" y1="${Y(a)}" x2="${X(b)}" y2="${Y(b)}" stroke="${color}" stroke-width="${n(s.w + 2 * grow)}" stroke-linecap="${s.butt ? "butt" : "round"}"${extra}/>`;
    }
    return `<path d="${d(s.poly!, true)}" fill="${color}" stroke="${color}" stroke-width="${n(s.w + 2 * grow)}" stroke-linejoin="round"${extra}/>`;
  };
  // Outlined group: all inks first, then all fills; highlighted parts get a glow underneath, except those marked by a
  // ring on top (a glow there only tints the hand and the racket face).
  const group = (...shapes: Shape[]): string => {
    const glows = shapes.filter((s) => s.part && hl.has(s.part) && !RINGED.has(s.part)).map((s) => emit(s, glow, lw + 4.5, ` opacity="0.45"`));
    return [...glows, ...(lw ? shapes.map((s) => emit(s, st.ink, lw)) : []), ...shapes.map((s) => emit(s, s.fill, 0))].join("");
  };
  const stroke = (pts: Vec[], color: string, w: number, extra = "") =>
    `<path d="${d(pts)}" fill="none" stroke="${color}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;

  // Skeleton (figure units, y up). u runs up the spine, v across it toward the net; T() places points in that frame.
  const u = dir(A.torso), v = dir(A.torso - 90);
  const T = (s: number, t: number): Vec => add(add(pose.root, v, s), u, t);
  const pa = 90 + 0.4 * (A.torso - 90), pu = dir(pa), pv = dir(pa - 90); // the pelvis leans less than the spine
  const Pv = (s: number, t: number): Vec => add(add(pose.root, pv, s), pu, t);
  const neck = T(0, BONES.torso);
  const tS = Math.sin(pose.turn.torso * RAD), tC = Math.cos(pose.turn.torso * RAD);
  const pS = Math.sin(pose.turn.pelvis * RAD), pC = Math.cos(pose.turn.pelvis * RAD);
  const hipR = T(-BONES.hip * pS, 0), hipL = T(BONES.hip * pS, 0);
  const { shR, shL, elR, wrR, grip, hold, elL, wrL, handL, gripL, handR } = arms(pose, o.racketArm), rl = o.racketArm === "l";
  const rg = rl ? gripL : grip; // where the racket is held
  const ankle = (side: "r" | "l"): Vec => [pose.feet[side][0], BONES.ankle + pose.feet[side][1] + (pose.feet[side][2] ?? 0)];
  const kneeR = joint(hipR, ankle("r"), BONES.thigh), kneeL = joint(hipL, ankle("l"), BONES.thigh);
  const head = at(neck, A.head, st.head.neck), R = st.head.r;

  // Arms: limb, then a sleeve with a round shoulder and a slightly narrower straight hem (its outline marks the hem).
  const sleeve = (side: "r" | "l", sh: Vec, el: Vec, i: 0 | 1) => {
    const a = angle(sh, el), rs = W.sleeve / 2, hem = at(sh, a, 0.5 * BONES.upper);
    const pts = [at(hem, a - 90, rs * 0.86), ...Array.from({ length: 9 }, (_, j) => at(sh, a - 90 - 22.5 * j, rs)), at(hem, a + 90, rs * 0.86)];
    return group(poly(pts, 0.3, C.shirt[i], `upper_arm_${side}`));
  };
  const skin = C.skin[0];
  const arm = (side: "r" | "l", sh: Vec, el: Vec, wr: Vec, hand: Vec, i: 0 | 1) =>
    group(seg(sh, el, W.arm, skin, `upper_arm_${side}`), seg(el, wr, W.arm, skin, `forearm_${side}`),
      seg(wr, hand, W.arm * 0.8, skin, `hand_${side}`))
    + sleeve(side, sh, el, i);
  const open = (wr: Vec, angle: number) => {
    const tip = (along: number, across: number) => add(at(wr, angle, along), dir(angle + 90), across);
    return group(poly([tip(0,-2.4),tip(1,2.7),tip(6.7,3.8),tip(7.5,-2.8),tip(4,-3.6)],0.6,skin),
      seg(tip(2.4,2),tip(5.1,5),2.9,skin), seg(tip(5.1,5),tip(8,5.7),2.4,skin),
      ...[10.6,12.4,13.4,12.8].flatMap((len,j) => {
        const k=j-1.5, knuckle=tip(6.5,k*1.9), bend=tip(len-2,k*2.7);
        return [seg(knuckle,bend,2.3,skin),seg(bend,tip(len,k*2.7-0.8),1.9,skin)];
      }));
  };
  // An oblique palm with a thumb crossing the shaft, rather than a ball on the wrist.
  const fist = (g: Vec, side: number) => {
    const axis = dir(A.racket + (pose.racket_view[0] < 0 ? 180 : 0)), cross = dir(angle([0, 0], axis) + 90);
    const pt = (a: number, b: number) => add(add(g, axis, a), cross, b * side);
    return group(seg(pt(-3,-.8),pt(3,1),6.2,skin),
      ...[-2.9,-1,1,3].map(a=>seg(pt(a,2.1),pt(a+.9,-1.7),2.4,skin)),
      seg(pt(3.6,-2.8),pt(.5,2.8),2.9,skin));
  };

  // Racket in its own frame: k shortens the shaft (negative once it has turned past the camera axis), f narrows the face.
  const [k, f] = pose.racket_view, ru = dir(A.racket), rv = dir(A.racket + 90);
  const P = (a: number, b: number): Vec => add(add(rg, ru, a * k), rv, b * f);
  // The butt end lies in the heel of the hand, under the arm: its cap shows only where it sticks out past the hand.
  const butt = () => stroke([P(-8, 0), P(-3, 0)], C.grip, W.grip) + `<circle cx="${X(P(-8, 0))}" cy="${Y(P(-8, 0))}" r="${n(W.grip / 2 + 0.6)}" fill="${C.grip}"/>`;
  // Racket: handle under the fist, throat, frame with a light face and strings.
  const racket = () => {
    const [ha, hb] = BONES.face, c = BONES.racket;
    const rim = Array.from({ length: 49 }, (_, j) => P(c + ha * Math.cos((j / 48) * 2 * Math.PI), hb * Math.sin((j / 48) * 2 * Math.PI)));
    const th = (s: number) => P(c + ha * Math.cos(130 * RAD), s * hb * Math.sin(130 * RAD));
    const out = [stroke([P(-3, 0), P(14, 0)], C.grip, W.grip), stroke([th(1), P(15, 0.9), P(15, -0.9), th(-1)], C.frame, W.frame * 0.8),
      `<path d="${d(rim, true)}" fill="${C.strings}" fill-opacity="0.16"/>`];
    const sv = smooth(0.3, 0.5, Math.min(Math.abs(k), f)), op = sv < 1 ? ` opacity="${n(sv)}"` : ""; // strings clump in a narrow hoop
    if (sv > 0) for (const q of [-0.5, 0, 0.5]) {
      const ex = Math.sqrt(1 - q * q);
      out.push(stroke([P(c - ha * ex, hb * q), P(c + ha * ex, hb * q)], C.strings, W.frame * 0.3, op),
        stroke([P(c + ha * q, -hb * ex), P(c + ha * q, hb * ex)], C.strings, W.frame * 0.3, op));
    }
    out.push(stroke(rim, C.frame, W.frame));
    return out.join("");
  };
  const armR = () => rl || (!k && !f) ? arm("r", shR, elR, wrR, handR, 0) + open(wrR, A.forearm_r) : butt() + arm("r", shR, elR, wrR, grip, 0) + racket()
    + (hold ? fist(handL, -1) : "") + fist(grip, 1);
  const armL = () => !rl ? arm("l", shL, elL, wrL, handL, 1) + (hold ? "" : open(wrL, A.hand_l ?? A.forearm_l))
    : butt() + arm("l", shL, elL, wrL, gripL, 1) + racket() + fist(gripL, -1);

  // Legs: thigh and shin (the thigh's butt end at the hip stays inside the shorts, the shin's round cap closes the knee);
  // the sneaker pivots on its toe as the heel lifts.
  const leg = (side: "r" | "l", hip: Vec, kn: Vec, i: 0 | 1) => {
    // Sole bottom below the ankle: its outline (rounding 0.5 + line) stands on the ground; a lifted heel tips the
    // shoe about the sole's front corner (17.5, g).
    const a = ankle(side), g = 0.5 + lw - BONES.ankle, beta = shoeTilt(pose.feet[side][1], g);
    const S = (x: number, y: number): Vec => add(add(a, dir(-beta / RAD), x), dir(90 - beta / RAD), y);
    return group(seg(hip, kn, W.leg, skin, `thigh_${side}`, true), seg(kn, a, W.leg, skin, `shin_${side}`))
      + group(poly([S(-5, g + 1.1), S(-5.6, 1.2), S(1.5, 2.4), S(7, -1.4), S(13, -2.6), S(16.4, g + 2.1), S(16, g + 1.1)], 1.6, C.shoe[i], `foot_${side}`))
      + group(poly([S(-6.4, g), S(17.5, g), S(17.6, g + 1.2), S(-6.6, g + 1.4)], 0.5, C.sole));
  };

  // Shorts: pelvis block plus a leg down each thigh, one silhouette.
  const wP = Math.hypot(st.trunk.hip * pS, st.trunk.hip_depth * pC);
  const shorts = () => group(
    seg(hipL, at(hipL, angle(hipL, kneeL), 23), W.shorts, C.shorts[1], undefined, true),
    poly([Pv(3 - wP, 7), Pv(wP - 3, 7), Pv(wP - 4, -9), Pv(4 - wP, -9)], 3, C.shorts[0], "pelvis"),
    seg(hipR, at(hipR, angle(hipR, kneeR), 23), W.shorts, C.shorts[0], undefined, true));

  // Trunk: shoulder and hip widths follow their own turn (an ellipse seen from the camera), so a coil shows as
  // broad shoulders over narrower hips. The collar sits on the chest centre and slides with the turn.
  const trunk = () => {
    const r = 2, top = BONES.torso + W.sleeve / 2 - 0.5 - r, hem = 3 + r;
    const a = Math.hypot(st.trunk.shoulder * tS, st.trunk.chest * tC) - r, b = wP + 1.5 - r, rho = Math.min(9, a * 0.75);
    const corner = (s: number) => Array.from({ length: 7 }, (_, j) => {
      const q = (s < 0 ? 180 - 15 * j : 90 - 15 * j) * RAD;
      return T(s * (a - rho) + rho * Math.cos(q), top - rho + rho * Math.sin(q));
    });
    const pit = (s: number) => T(s * (0.97 * a + 0.03 * b), top - 17); // the shirt narrows a little below the arms
    const shirt = [Pv(-b, hem), pit(-1), ...corner(-1), ...corner(1), pit(1), Pv(b, hem)];
    let out = group(poly(shirt, r, C.shirt[1], "torso"));
    // Chest: the front face of a box-shaped torso, as a lighter panel centred chest * cos(turn) across the spine and
    // shoulder * sin(turn) wide each way, clipped to the shirt. The shirt's width alone hardly changes between a short
    // and a full turn (a side view squeezes it); the panel does: a full turn shows the whole chest, a short one leaves
    // a wide flank in the shirt colour on the back side. It fades in as it opens.
    const c = st.trunk.chest * tC, h = st.trunk.shoulder * tS, chest = band(shirt, pose.root, v, c - h + r, c + h - r);
    if (h > r && chest.length > 2) out += emit(poly(chest, r, C.chest), C.chest, 0, ` opacity="${n(smooth(r, 3 * r, h))}"`);
    const vis = smooth(0.4, 0.6, tS); // the chest clearly faces the camera
    if (vis > 0) {
      const cx = Math.max(0, st.trunk.chest * 0.8 * tC), hw = 4.2 * tS, t0 = top + r - 1.5; // past a full turn it stays under the neck
      out += stroke([T(cx - hw, t0), T(cx, t0 - 7), T(cx + hw, t0)], C.trim, Math.max(lw, 1.6), ` opacity="${n(vis)}"`);
    }
    return out;
  };

  // Head: profile facing the net; cap brim, eye and nose show where the player looks.
  const tilt = A.head - 90;
  const hp = (x: number, y: number): Vec => add(add(head, dir(tilt), R * x), dir(tilt + 90), R * y);
  const ha = (deg: number, s = 1) => hp(s * Math.cos(deg * RAD), s * Math.sin(deg * RAD));
  const arc = (a0: number, a1: number, s = 1, m = 16) => Array.from({ length: m + 1 }, (_, j) => ha(a0 + ((a1 - a0) * j) / m, s));
  const ear = hp(-0.2, -0.14), earArc = Array.from({ length: 9 }, (_, j) => add(ear, dir(tilt + 60 + 30 * j), 0.19 * R));
  const eye = hp(0.62, -0.12), gaze = ball ? angle(eye, ball) : tilt;
  const iris = at(eye, gaze, R * 0.052);
  const drawHead = () =>
    group(dot(head, 2 * R, C.skin[0], "head"), dot(hp(0.96, -0.18), 0.3 * R, C.skin[0]))
    + group(poly([...arc(194, 242, 0.99, 8), hp(-0.5, -0.52), hp(-0.68, -0.14)], 0.5, C.hair))
    + (lw ? stroke(earArc, st.ink, lw * 0.8) : `<circle cx="${X(ear)}" cy="${Y(ear)}" r="${n(0.17 * R)}" fill="${C.skin[1]}"/>`)
    + group(poly([...arc(8, 196, 1.04), hp(0.1, 0.1)], 0.6, C.cap), poly([ha(14, 1.0), hp(1.6, 0.1), hp(1.58, -0.03), ha(3, 0.98)], 0.8, C.brim))
    + group(dot(eye, R * 0.30, C.trim), dot(iris, R * 0.18, C.face));

  // Depth: the racket arm is in front of the body except when the follow-through wraps it over the left shoulder
  // (shoulders turned past the net and the forearm pointing back). It switches while the forearm is upright or
  // hanging in front, where it overlaps nothing, with a short crossfade. The near shoulder stays in front of the
  // trunk throughout, so the sleeve never fades. The head goes over the racket arm: the face stays clear while the
  // hands carry the racket through the unit turn, and the follow-through wraps behind the chin.
  // Other strokes give pose.layer explicitly (anim.ts): a two-handed backswing brings the far arm across the chest
  // (l = 1), a serve reaches past the head (r = 2); between two layers the arm crossfades.
  // shortcut: the default rule is tuned on the forehand keyframes only; set layer.r in any new stroke's keyframes.
  const front = pose.layer?.r ?? 1 - (1 - smooth(-25, -15, pose.turn.torso)) * (1 - smooth(-0.25, 0.1, Math.cos(A.forearm_r * RAD)));
  const frontL = pose.layer?.l ?? 0;
  const fade = (s: string, o: number) => (o < 1 ? `<g opacity="${n(o)}">${s}</g>` : s);
  const out = frontL < 1 ? [armL()] : [];
  if (front < 1) out.push(armR());
  out.push(leg("l", hipL, kneeL, 1), leg("r", hipR, kneeR, 0), shorts(), group(seg(neck, head, W.neck, C.skin[0])), trunk());
  if (frontL > 0) out.push(fade(armL(), frontL));
  if (front < 1) out.push(sleeve("r", shR, elR, 0));
  if (front > 0 && front < 2) out.push(fade(armR(), Math.min(front, 1)));
  out.push(drawHead());
  if (front > 1) out.push(fade(armR(), front - 1));

  // Rings on top mark the highlighted hand and racket head even where they overlap other parts.
  const ringAt = (c: Vec, rr: number) => `<circle cx="${X(c)}" cy="${Y(c)}" r="${n(rr)}" fill="none" stroke="${ring}" stroke-width="1.6"/>`;
  if (hl.has("hand_r")) out.push(ringAt(handR, W.hand / 2 + 4.5));
  if (hl.has("hand_l")) out.push(ringAt(gripL, W.hand / 2 + 4.5));
  if (hl.has("head")) out.push(ringAt(head, R + 4));
  if (hl.has("racket")) {
    const c = P(BONES.racket, 0);
    const pts = Array.from({ length: 48 }, (_, j) => add(add(c, ru, (BONES.face[0] * Math.abs(k) + 5) * Math.cos((j / 48) * 2 * Math.PI)), rv, (BONES.face[1] * f + 5) * Math.sin((j / 48) * 2 * Math.PI)));
    out.push(`<path d="${d(pts, true)}" fill="none" stroke="${ring}" stroke-width="1.6"/>`);
  }

  // The ball goes last with a thin ink outline, so a ring or glow in a ball-like accent colour never hides it.
  if (ball) { // a tennis ball: felt with two curved seams, all scaled with its radius
    const [x, y] = ball, k = (o.ballR ?? 3.8) / 3.8, xy = (p: Vec) => `${X(p)} ${Y(p)}`;
    out.push(`<circle cx="${X(ball)}" cy="${Y(ball)}" r="${n(3.8 * k)}" fill="${C.ball}" stroke="${st.ink}" stroke-width="${n(k)}"/>`,
      ...[-1, 1].map((q) => `<path d="M${xy([x + q * 2.2 * k, y + 3.1 * k])}Q${xy([x + q * 0.6 * k, y])} ${xy([x + q * 2.2 * k, y - 3.1 * k])}" fill="none" stroke="${C.seam}" stroke-width="${n(0.8 * k)}"/>`));
  }
  return out.join("");
}

// Extent [left, top, right, bottom] of rig markup (scripts crop cards with it): every coordinate it writes, padded by
// the stroke half-width or circle radius.
export function extent(svg: string): number[] {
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

// Top view of the turn, for turn comparisons: the shoulder bar (chest colour) under the cap with its brim toward the
// ball, on a disc of radius 32 centred on (0, 0). Same axes as the side view: the ball and the net to the right, the
// camera below. The dashed line is square to the net (no turn); an arrow sweeps the front (left) shoulder from it to
// where it points now, over a wedge. With o.target (the correct shoulder turn), a turn more than 10 degrees off it is
// drawn in the error colour and a dashed arc with a tick on the rim shows the missing part. A hip bar was tried and
// left out: shoulders, hips and brim crossing at the centre read as a windmill.
export function drawTopView(pose: Pose, st: Style, o: { target?: number } = {}): string {
  const C = st.color, n = (x: number) => (Math.round(x * 10) / 10).toString();
  const pt = (deg: number, len: number): Vec => [len * Math.cos(deg * RAD), len * Math.sin(deg * RAD)];
  const p = (deg: number, len: number) => pt(deg, len).map(n).join(" ");
  const { torso } = pose.turn, R = 24, sg = torso < 0 ? -1 : 1, end = 270 + torso;
  const off = o.target !== undefined && Math.abs(torso - o.target) > 10;
  const acc = off ? C.error : typeof st.accent === "string" ? st.accent : st.accent[0];
  const arc = (b: number) => `A${R} ${R} 0 0 ${sg > 0 ? 1 : 0} ${p(b, R)}`;
  let out = `<circle r="31.5" fill="${C.disc[0]}" stroke="${C.disc[1]}"/><path d="M0 0L${p(270, R)}${arc(end)}Z" fill="${acc}" fill-opacity="0.2"/>`
    + `<path d="M0 -29V29" stroke="${C.guide}" stroke-width="1.2" stroke-dasharray="3 2.5"/>`;
  if (off) {
    const t = 270 + o.target!, big = Math.abs(t - end) > 180 ? 1 : 0, cw = t > end ? 1 : 0;
    out += `<path d="M${p(end, R)}A${R} ${R} 0 ${big} ${cw} ${p(t, R)}" fill="none" stroke="${C.guide}" stroke-width="1.6" stroke-dasharray="2.6 2.4"/>`
      + `<path d="M${p(t, R - 4)}L${p(t, R + 4)}" stroke="${C.guide}" stroke-width="2.4" stroke-linecap="round"/>`;
  }
  if (Math.abs(torso) > 12) { // arrow along the rim; its head is a triangle tangent to it
    const tip = pt(end, R), d: Vec = [-Math.sin(end * RAD) * sg, Math.cos(end * RAD) * sg], r = pt(end, 1);
    const head = [add(tip, d, 1.5), add(add(tip, d, -5), r, 3.6), add(add(tip, d, -5), r, -3.6)].map((q) => q.map(n).join(" "));
    out += `<path d="M${p(270, R)}${arc(end - sg * 9)}" fill="none" stroke="${acc}" stroke-width="2.6" stroke-linecap="round"/>`
      + `<path d="M${head.join("L")}Z" fill="${acc}" stroke="${acc}" stroke-width="1" stroke-linejoin="round"/>`;
  }
  return out + `<circle cx="28.6" r="2.4" fill="${C.ball}" stroke="${st.ink}" stroke-width="0.6"/>` // the ball comes from here
    + `<path d="M${p(90 + torso, 23)}L${p(270 + torso, 23)}" stroke="${C.chest}" stroke-width="8" stroke-linecap="round"/>` // shoulders
    // the cap and its brim, cut out of the shoulder bar by a ring in the disc colour
    + `<circle r="8.6" fill="${C.disc[0]}"/><path d="M4 -5.6Q12.6 -4.6 12.6 0Q12.6 4.6 4 5.6Z" fill="${C.brim}" stroke="${C.disc[0]}" stroke-width="2.2" stroke-linejoin="round"/>`
    + `<circle r="7" fill="${C.cap}"/>`;
}
