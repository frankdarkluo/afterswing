// Checks content/motion/anim3d/<id>.json as the viewer plays it. Run from anywhere:
//   node tools/anim3d-check.mjs <id>... | --all [--json <file>]
// Samples every stroke at 200 Hz over the cycle with the viewer's rig.js (forward kinematics, racket, grip) and the part
// sizes of figure.js (content/media/figure/flat/style.json; parts as capsules, spheres and elliptic lathes), and prints one
// line per stroke: "ok", or "FAIL" with what fails, worst first, "@" cycle times (0..1); then in brackets the racket
// head speed at contact / its peak and the loop (how far the root ends from where it starts; information only). Exits 1
// when any stroke fails. --json <file> writes every finding with its times and sizes, and per hit the ball report of
// anim3d-ball.mjs (speeds, spin, turn, landing, opponent strike).
// What fails (tolerances in TOL, set on what the viewer shows):
//   clip    the racket (handle, throat, head as a thin ellipse) in the head and cap brim, neck, torso, pelvis, the free
//           arm (its hand only while it is open) or the legs; an upper arm (outer half) or forearm with its axis inside
//           the torso, or its surface in the head; one leg in the other; soles, hands or racket below the court; the ball
//           in the body or the racket (except on the strings at a contact, and in the tossing hand before the toss).
//   jitter  outside the contact windows (the viewer fades only after playback): spikes in the angular acceleration of a joint's own
//           rotation (or the racket's in the hand) or the linear acceleration of a joint or the racket head, well above
//           the acceleration around it (angular ones sized at the bone's tip, TIP, so both compare in m/s^2); wobble (two
//           sharp reversals of the velocity within a few frames); a motion still moving at its last key (the viewer
//           holds the pose from there: it stops dead). Also test near-coincident source keys, even at contact.
//   racket  the head's speed peak not within 25 ms of the contact; drop shots (dr.*, vo.drop_volley) instead must slow
//           through the contact and stay above a floor speed. Serves and cuts: wrong striking side or a slipping grip.
//   ball    below its radius above the court; off the physics of anim3d-ball.mjs (the file's ball against build() from
//           its ball_spec: stale after a motion change, or edited by hand); jumps; at contact not on the hitting face
//           near the strings' centre; a serve's ball not in the tossing hand before the toss; incoming: the wrong number
//           of bounces, into the net, a return's serve not bouncing in our service box or not 100-200 km/h; outgoing:
//           into the net, missing its target, launched more than TOL.turn off the racket's own direction, spin not of
//           its type (TOL.spin) or above TOL.rpm; a toss leaving the hand faster or slower than the hand moves.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { Matrix4, Quaternion, Vector3 } from "../docs/design/v3/viewer3d/vendor/three.module.min.js";
import { JOINTS, Motion, NECK, Rig, reviewAnchors } from "../docs/design/v3/viewer3d/rig.js";
import { eventWindow, motionMetrics } from "./motion-metrics.mjs";
import { GRIP_Y, gripOf } from "../docs/design/v3/viewer3d/figure.js";
import { BALL_R, COURT, DIR, build, contactNames, courtOf, keyTimes } from "./anim3d-ball.mjs";

export const TOL = {
  hz: 200, // samples per second of real time
  racketBody: 1.5, // cm a racket part may sink into a body part
  armTorso: 2.5, // cm an arm's axis may sink into the torso (the cartoon's hanging arms overlap its sides by about 2)
  armHead: 2, // cm an arm's surface may sink into the head
  legs: 1, // cm one leg may overlap the other
  floor: 1, // cm a sole, hand or racket part may sink into the court
  ball: 1, // cm the ball may sink into the body or the racket
  contactMs: 15, // ms around a contact phase where the ball sits on the strings
  quietMs: 40, // ms around a contact phase without jitter checks (the snap at contact)
  spike: 6, // an acceleration this many times the median within 100 ms around it is a spike ...
  spikeTip: 150, // ... when at least this many m/s^2 at the bone's tip (TIP)
  reverse: 150, // degrees a velocity turns within 30 ms in a sharp reversal
  wobbleMs: 80, // two sharp reversals within this time are a wobble ...
  wobble: 1, // ... when the joint moves at least this many cm (at the bone's tip) between them
  peakMs: 25, // the racket head's speed peak within this of the contact
  dropFloor: 8, // km/h a drop shot's racket head keeps through the contact
  physics: 2, // cm the file's ball may differ from anim3d-ball.mjs
  jump: 70, // m/s the drawn ball may not exceed between samples
  strings: 3, // cm from the strings' centre the ball may sit at contact
  turn: 8, // degrees the launch may turn from the racket's own direction
  target: 50, // cm the landing may miss the target
  toss: 7, // km/h the toss may differ from the hand's velocity at release
  rpm: 4500, // most spin a stroke may give
  // spin types by rpm: top (+ topspin), side (+ curves left), rifle (about the flight direction); r = total
  spin: {
    topspin: (s) => s.top >= 500 && s.top >= 0.5 * s.rpm,
    flat: (s) => s.rpm <= 1500,
    slice: (s) => s.top <= -500 && -s.top >= 0.5 * s.rpm,
    backspin: (s) => s.top <= -800 && -s.top >= 0.6 * s.rpm,
    kick: (s) => s.rpm >= 2000 && s.top >= 0.5 * s.rpm && s.side >= 0.25 * s.rpm,
    slice_serve: (s) => s.rpm >= 1200 && s.side >= 0.5 * s.rpm,
    lob: () => true,
  },
};

// Bone tips (cm from the joint) at which angular jitter is sized: the far end of each part as figure.js draws it.
const TIP = { pelvis: 30, spine: 30, chest: 30, neck: 25, head: 25, clavicle: 18, upper_arm: 29, forearm: 26, hand: 12, thigh: 44, shin: 44, foot: 17, racket: 58 };
const ST = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../content/media/figure/flat/style.json", import.meta.url)), "utf8"));
const W = ST.width, TR = ST.trunk, HR = ST.head.r;
const WAIST = [[0, -9], [1.04, -9], [1.02, -6], [1, -3], [1, 10], [0.96, 22], [0, 22]];
const SHORTS = [[0, -9], [0.92, -9], [1, -6], [1, 4], [0.95, 7], [0, 7]];

// The figure's parts as figure.js builds them, in the frame of the joint they hang on (cm).
function partsOf(B) {
  const top = 0.36 * B.torso + W.sleeve / 2 - 0.5, hc = B.head[1] - NECK;
  const P = [
    { name: "head", node: "head", sphere: [0, hc, 0], r: HR },
    { name: "brim", node: "head", brim: { c: [0.5 * HR, hc + 0.1 * HR, 0], a: 1.1 * HR, b: 0.8 * HR, h: 0.8 } },
    { name: "neck", node: "neck", cap: [[0, 0, 0], [0, NECK, 0]], r: W.neck / 2 },
    { name: "chest", node: "chest", lathe: [[0, -14], [0.86, -14], [0.92, -4], [0.98, 6], [1, 12], [0.97, top - 5], [0.85, top - 2], [0.55, top - 0.3], [0, top]], a: TR.chest, b: TR.shoulder },
    { name: "waist", node: "spine", lathe: WAIST, a: TR.hip_depth + 1, b: TR.hip + 1.5 },
    { name: "pelvis", node: "pelvis", lathe: SHORTS, a: TR.hip_depth, b: TR.hip },
  ];
  for (const s of ["l", "r"]) P.push(
    { name: "upper_arm_" + s, node: "upper_arm_" + s, cap: [[0, 0, 0], [0, -B.upper, 0]], r: W.arm / 2 },
    { name: "sleeve_" + s, node: "upper_arm_" + s, cap: [[0, 0, 0], [0, -0.5 * B.upper, 0]], r: W.sleeve / 2 },
    { name: "forearm_" + s, node: "forearm_" + s, cap: [[0, 0, 0], [0, -B.fore, 0]], r: W.arm / 2 },
    { name: "thigh_" + s, node: "thigh_" + s, cap: [[0, 0, 0], [0, -B.thigh, 0]], r: W.leg / 2 },
    { name: "shorts_" + s, node: "thigh_" + s, cap: [[0, -3, 0], [0, -18, 0]], r: W.shorts / 2 },
    { name: "shin_" + s, node: "shin_" + s, cap: [[0, 0, 0], [0, -B.shin, 0]], r: W.leg / 2 - 0.5 },
    { name: "foot_" + s, node: "foot_" + s, cap: [[-3, -3, 0], [14, -3.5, 0]], r: 4 },
  );
  P.push({ name: "hand_l", node: "hand_l", cap: [[0, -2, 0], [0, -12, 0]], r: 3.5 }, { name: "hand_r", node: "racket", sphere: [0, GRIP_Y, 0], r: 5 });
  return P;
}
// The racket in its own frame (figure.js): handle and butt, two throat rods, the head as a thin ellipse.
function racketOf(B) {
  const L = B.racket, [fa, fb] = B.face, gr = W.grip / 2, fr = W.frame / 2, th = (s) => [0, -(L + fa * Math.cos((130 * Math.PI) / 180)), s * fb * Math.sin((130 * Math.PI) / 180)];
  const shapes = [{ name: "handle", cap: [[0, 8, 0], [0, -14, 0]], r: gr + 0.3 }, ...[-1, 1].map((s) => ({ name: "throat", cap: [[0, -15, 0.9 * s], th(s)], r: (W.frame * 0.8) / 2 })), { name: "head", disc: { L, fa, fb, h: fr } }];
  const pts = [];
  for (let i = 0; i <= 5; i++) pts.push({ part: "handle", p: [0, 8 - 4.4 * i, 0], r: gr });
  for (const s of [-1, 1]) for (let i = 0; i <= 3; i++) { const e = th(s), u = i / 3; pts.push({ part: "throat", p: [0, -15 + u * (e[1] + 15), 0.9 * s + u * (e[2] - 0.9 * s)], r: (W.frame * 0.8) / 2 }); }
  for (let k = 0; k < 24; k++) { const q = (k * Math.PI) / 12; pts.push({ part: "head", p: [0, -L + fa * Math.cos(q), fb * Math.sin(q)], r: fr }); }
  for (const dy of [-10, -5, 0, 5, 10]) for (const dz of [-7, -3.5, 0, 3.5, 7]) if ((dy / fa) ** 2 + (dz / fb) ** 2 < 0.8) pts.push({ part: "strings", p: [0, -L + dy, dz], r: 0.5 });
  return { shapes, pts };
}

const V = (a) => new Vector3(...a);
function segDist(p, a, b) { // point to segment
  const ab = b.clone().sub(a), u = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1)));
  return p.distanceTo(a.clone().addScaledVector(ab, u));
}
function segSeg(p1, q1, p2, q2) { // segment to segment (closest points, clamped)
  const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2), a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r), c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b;
  let s = den > 1e-9 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0, t = (b * s + f) / e;
  if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
  return p1.clone().addScaledVector(d1, s).distanceTo(p2.clone().addScaledVector(d2, t));
}
const interp = (prof, y) => { // profile radius at height y
  if (y <= prof[0][1] || y >= prof.at(-1)[1]) return 0;
  const i = prof.findIndex(([, py], k) => k > 0 && py >= y), [r0, y0] = prof[i - 1], [r1, y1] = prof[i];
  return y1 === y0 ? Math.max(r0, r1) : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
};
// Signed distance (cm, negative inside, approximate for the lathes and discs) of a local point to a shape.
export function sdf(s, q) {
  if (s.sphere) return q.distanceTo(V(s.sphere)) - s.r;
  if (s.cap) return segDist(q, V(s.cap[0]), V(s.cap[1])) - s.r;
  if (s.lathe) {
    const y0 = s.lathe[0][1], y1 = s.lathe.at(-1)[1], y = Math.min(Math.max(q.y, y0 + 0.5), y1 - 0.5), k = Math.max(interp(s.lathe, y), 0.05);
    const a = s.a * k, b = s.b * k, rho = Math.hypot(q.x / a, q.z / b);
    return Math.max((rho - 1) * Math.min(a, b), y0 - q.y, q.y - y1);
  }
  if (s.disc) { // racket head: the strings' plane x = 0, ellipse fa (y) by fb (z) round (0, -L, 0), frame half thickness h
    const { L, fa, fb, h } = s.disc, rho = Math.hypot((q.y + L) / fa, q.z / fb);
    return rho <= 1 ? Math.abs(q.x) - h : Math.max(Math.abs(q.x) - h, (rho - 1) * fb);
  }
  if (s.brim) { // a flat half ellipse in front of the face, tilted 0.08 down (figure.js)
    const { c, a, b, h } = s.brim, d = q.clone().sub(V(c)).applyAxisAngle(V([0, 0, 1]), 0.08);
    if (d.x < 0) return Math.hypot(d.x, Math.max(Math.abs(d.y) - h, 0), Math.max(Math.abs(d.z) - b, 0)); // finite cut edge, not an infinite strip
    const rho = Math.hypot(d.x / a, d.z / b);
    return rho <= 1 ? Math.abs(d.y) - h : Math.max(Math.abs(d.y) - h, (rho - 1) * Math.min(a, b));
  }
}


const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const r1 = (x) => Math.round(x * 10) / 10, r3 = (t) => Math.round(t * 1000) / 1000;

export function check(anim, id) {
  const m = new Motion(anim), rig = new Rig(anim), B = rig.bones, D = anim.duration_ms / 1000, n = Math.round(D * TOL.hz) + 1;
  const ts = Array.from({ length: n }, (_, i) => i / (n - 1)), dt = D / (n - 1);
  const parts = partsOf(B), { shapes: rshapes, pts: rpts } = racketOf(B), hasRacket = gripOf(anim, id) !== "none";
  const metrics = motionMetrics(anim, rig, ST, dt, m);
  const contacts = m.phases.filter((p) => contactNames.includes(p.name)).map((p) => p.t);
  const near = (t, ms) => contacts.some((c) => Math.abs(c - t) * D * 1000 <= ms);
  const spec = anim.ball_spec;
  let model = null;
  try { model = spec ? build(anim, id) : null; } catch (e) { model = { error: e.message }; }
  const rel = model?.hits?.[0]?.release;
  const prep = spec?.toss?.bounce;
  const dribbling = (t, pad = 0) => prep && t > prep[0] + pad / D && t < prep[2] - pad / D;
  const F = { clip: [], jitter: [], racket: [], ball: [], info: {} }, clip = (kind, what, depth, t) => F.clip.push({ kind, what, depth: r1(depth), t: r3(t) });
  const inv = {}, M = new Matrix4(), tmp = new Vector3();
  const local = (node, p) => tmp.copy(p).applyMatrix4(inv[node]);
  const pos = [], quat = [], rq = [], head = [], balls = [], held = [];
  for (const [i, t] of ts.entries()) {
    const p = m.at(t);
    rig.pose(p);
    for (const j of JOINTS) inv[j] = (inv[j] ?? new Matrix4()).copy(rig.j[j].matrixWorld).invert();
    inv.racket = (inv.racket ?? new Matrix4()).copy(rig.racket.matrixWorld).invert();
    pos.push(JOINTS.map((j) => new Vector3().setFromMatrixPosition(rig.j[j].matrixWorld)));
    quat.push(JOINTS.map((j) => rig.j[j].quaternion.clone())); // includes the head's ball-tracking rotation
    rq.push(p.racket.clone());
    head.push(rig.at("racket", 0, -B.racket, 0));
    balls.push(p.ball && p.ball.clone());
    const holding = metrics.sample(t, pos[i]);
    held.push(holding);
    // racket against the body
    if (hasRacket) {
      const RW = rpts.map((q) => ({ ...q, w: rig.at("racket", ...q.p) }));
      for (const part of parts) {
        if (part.node === "racket" || part.name.endsWith("_r") && (part.name.startsWith("upper") || part.name.startsWith("fore") || part.name.startsWith("sleeve")) || (part.name === "hand_l" && holding)) continue;
        let worst = null;
        for (const q of RW) { const d = q.r - sdf(part, local(part.node, q.w)); if (d > TOL.racketBody && (!worst || d > worst.d)) worst = { d, q }; }
        if (worst) clip("racket", `racket ${worst.q.part} in ${part.name}`, worst.d, t);
      }
      for (const q of RW) if (q.w.y - q.r < -TOL.floor) { clip("floor", `racket ${q.part} in the court`, -(q.w.y - q.r), t); break; }
    }
    // arms against the torso and the head
    for (const s of ["l", "r"]) {
      const pts = [];
      for (let y = 0.45 * B.upper; y <= B.upper + 1e-6; y += 2.5) pts.push(rig.at("upper_arm_" + s, 0, -y, 0));
      for (let y = 0; y <= B.fore + 1e-6; y += 2.5) pts.push(rig.at("forearm_" + s, 0, -y, 0));
      for (const name of ["chest", "waist", "pelvis"]) {
        const part = parts.find((q) => q.name === name), d = Math.max(...pts.map((w) => -sdf(part, local(part.node, w))));
        if (d > TOL.armTorso) clip("arm", `arm_${s} in ${name}`, d, t);
      }
      const hp = parts[0], dh = Math.max(...pts.map((w) => W.arm / 2 - sdf(hp, local("head", w))));
      if (dh > TOL.armHead) clip("arm", `arm_${s} in head`, dh, t);
    }
    // legs against each other
    const seg = (name) => { const q = parts.find((x) => x.name === name); return [rig.at(q.node, ...q.cap[0]), rig.at(q.node, ...q.cap[1]), q.r]; };
    for (const [a, b] of [["thigh_l", "thigh_r"], ["shin_l", "shin_r"], ["thigh_l", "shin_r"], ["shin_l", "thigh_r"], ["foot_l", "foot_r"], ["foot_l", "shin_r"], ["shin_l", "foot_r"]]) {
      const [p1, q1, ra] = seg(a), [p2, q2, rb] = seg(b), d = ra + rb - segSeg(p1, q1, p2, q2);
      if (d > TOL.legs) clip("legs", `${a} in ${b}`, d, t);
    }
    // soles and hands below the court
    for (const s of ["l", "r"]) for (const [x, z] of [[-6.4, -4.25], [-6.4, 4.25], [17.5, -4.25], [17.5, 4.25]]) {
      const y = rig.at("foot_" + s, x, -6.5, z).y;
      if (y < -TOL.floor) { clip("floor", `foot_${s} in the court`, -y, t); break; }
    }
    if (!holding && rig.at("hand_l", 0, -12, 0).y - 3.5 < -TOL.floor) clip("floor", "hand_l in the court", 3.5 - rig.at("hand_l", 0, -12, 0).y, t);
    if (hasRacket && rig.at("racket", 0, GRIP_Y, 0).y - 5 < -TOL.floor) clip("floor", "hand_r in the court", 5 - rig.at("racket", 0, GRIP_Y, 0).y, t);
    // the ball against the body and the racket
    const b = balls[i];
    if (b) {
      if (b.y < BALL_R - 0.5) F.ball.push({ kind: "below", what: `${r1(BALL_R - b.y)}cm in court`, t: r3(t) });
      const tossing = rel != null && t < rel + 0.03 / D && !dribbling(t, 0.03);
      for (const part of parts) {
        if (tossing && (part.name === "hand_l" || part.name === "forearm_l")) continue;
        if (part.node === "racket" && !hasRacket) continue;
        const d = BALL_R - sdf(part, local(part.node, b));
        if (d > TOL.ball) clip("ball", `ball in ${part.name}`, d, t);
      }
      if (hasRacket && !near(t, TOL.contactMs)) for (const s of rshapes) {
        const d = BALL_R - sdf(s, local("racket", b));
        if (d > TOL.ball) clip("ball", `ball through racket ${s.name}`, d, t);
      }
    }
  }
  F.info.motion = metrics.result();
  const anchors = reviewAnchors(id, m.phases);
  F.info.motion.windows = anchors.map(phase => eventWindow(anim, phase, dt, pos, quat, head));
  if (hasRacket) {
    const { grip, striking_face, volley_face } = F.info.motion;
    if (grip.right_cm > 0) clip("grip", "racket hand inside handle", grip.right_cm, 0);
    for (const hand of ["right", "left"]) {
      const depth = grip[`${hand}_wrist_cm`];
      if (depth > 0) clip("grip", `${hand} wrist inside grip`, depth, grip[`${hand}_wrist_ms`] / anim.duration_ms);
    }
    for (const face of [striking_face, volley_face]) {
      if (!face) continue;
      for (const key of ["min_ball_dot", "min_net_dot", "mount_drift_deg"]) {
        const point = face[key];
        if (!(key === "mount_drift_deg" ? point?.value < .01 : point?.value > 0))
          F.racket.push({ kind: "face", what: `${key} ${point?.value ?? "missing"} at ${point?.time_ms ?? face.approach_ms}ms` });
      }
    }
    for (const state of ["closed", "open", "moving"]) {
      const depth = grip[`left_${state}_cm`];
      if (depth > 0)
        clip("grip", `support hand inside grip (${state})`, depth, grip[`${state}_ms`] / anim.duration_ms);
    }
  }
  const clothing = F.info.motion.clothing;
  if (clothing.max_exit_cm > 0)
    clip("clothing", `hand_${clothing.side} inside ${clothing.part} (exit along local x)`, clothing.max_exit_cm, clothing.time_ms / anim.duration_ms);
  // Keep the original probes, and also check the outer bevel and corners of the actual shoe.
  for (const [side, shoe] of Object.entries(F.info.motion.shoes)) {
    if (shoe.min_cm < -TOL.floor) clip("floor", `shoe_${side} mesh in the court`, -shoe.min_cm, shoe.min_ms / anim.duration_ms);
  }
  if (!Number.isFinite(F.info.motion.max_bone_error_cm) || F.info.motion.max_bone_error_cm > .001)
    throw Error(`${id}: invalid or changing bone length`);
  // merge clip findings: one per kind and what, with the worst depth and the time span
  const merged = {};
  for (const c of F.clip) { const k = c.what, g = (merged[k] ??= { ...c, from: c.t, to: c.t, n: 0 }); g.n++; g.to = c.t; if (c.depth > g.depth) Object.assign(g, { depth: c.depth, t: c.t }); }
  F.clip = Object.values(merged).sort((a, b) => b.depth - a.depth);

  // jitter: linear (world positions of every joint and the racket head) and angular (each joint's own rotation, the
  // racket's in the hand), sized at the bone's tip (TIP cm) so both read as what the eye sees; the free hand not while
  // it is drawn on the racket; past the last key the viewer holds the pose: a stop there is one finding
  // A phase can land just off a dense sample. Opposite elbow and wrist jumps
  // can cancel at the racket and occur entirely between two 5 ms observations.
  for (const keys of [m.body, m.rackets]) for (let i = 1; i < keys.length; i++) {
    const a = keys[i-1], b = keys[i];
    if ((b.t - a.t) * anim.duration_ms > 1 + 1e-6) continue;
    const jump = (what, size) => F.jitter.push({ kind: "key_jump", what, size: r3(size), t: r3(b.t) });
    if (keys === m.body && a.v.root.distanceTo(b.v.root) > .25) jump("root cm", a.v.root.distanceTo(b.v.root));
    for (const j of keys === m.body ? JOINTS : ["racket"]) {
      const angle = (j === "racket" ? a.v.angleTo(b.v) : a.v.rot[j].angleTo(b.v.rot[j])) * 180 / Math.PI;
      if (angle > 1) jump(`${j} deg`, angle);
    }
  }
  const quiet = (i) => near(ts[i], TOL.quietMs);
  const lastKey = Math.max(...keyTimes(anim)), atLast = (i) => Math.abs(ts[i] - lastKey) * D <= 0.025;
  const tracks = [...JOINTS.map((j, k) => ({ name: j, lin: pos.map((p) => p[k]), ang: quat.map((q) => q[k]) })), { name: "racket", lin: hasRacket ? head : null, ang: hasRacket ? rq : null }];
  const rotvec = (q0, q1) => { const d = q1.clone().multiply(q0.clone().invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); const s = Math.hypot(d.x, d.y, d.z), a = 2 * Math.atan2(s, d.w); return s > 1e-12 ? new Vector3(d.x, d.y, d.z).multiplyScalar(a / s) : new Vector3(); };
  let stop = null;
  for (const tr of tracks) for (const kind of ["lin", "ang"]) {
    const x = tr[kind], tip = kind === "lin" ? 1 : TIP[tr.name.replace(/_[lr]$/, "")] / 100, skip = (i) => tr.name === "hand_l" && held[i];
    if (!x) continue;
    const vel = x.map((_, i) => (i === 0 || i === n - 1 ? new Vector3() : kind === "lin" ? x[i + 1].clone().sub(x[i - 1]).divideScalar(2 * dt * 100) : rotvec(x[i - 1], x[i + 1]).divideScalar(2 * dt)));
    const acc = vel.map((_, i) => (i < 2 || i > n - 3 ? 0 : (vel[i + 2].clone().sub(vel[i - 2]).length() / (4 * dt)) * tip)); // m/s^2 at the tip
    for (let i = 3; i < n - 3; i++) {
      if (quiet(i) || skip(i) || acc[i] < TOL.spikeTip || acc[i] < Math.max(...acc.slice(i - 3, i + 4))) continue;
      if (atLast(i)) { const v = vel[i - 6].length() * tip; if (!stop || v > stop.v) stop = { v, what: tr.name }; continue; }
      const base = median(acc.slice(Math.max(0, i - 20), i + 21));
      if (acc[i] >= TOL.spike * base) F.jitter.push({ kind: "spike", what: `${tr.name} ${kind}`, size: Math.round(acc[i]), base: Math.round(base), t: r3(ts[i]) });
    }
    // wobble: two sharp reversals (the velocity turns over TOL.reverse degrees within 30 ms) within wobbleMs, the leg
    // between them at least TOL.wobble cm at the tip; a single turnaround or a fast loop is not one
    const vmin = kind === "lin" ? 0.05 : 0.17, k = Math.round(0.03 / dt), rev = [];
    for (let i = k + 1; i < n - 1; i++) {
      const a = vel[i - k], b = vel[i];
      if (a.length() < vmin || b.length() < vmin || a.angleTo(b) < (TOL.reverse * Math.PI) / 180) continue;
      const c = i - (k >> 1), r = rev.at(-1);
      if (r && c - r.to <= 3) r.to = c; else rev.push({ from: c, to: c });
    }
    for (let j = 1; j < rev.length; j++) {
      const i0 = (rev[j - 1].from + rev[j - 1].to) >> 1, i1 = (rev[j].from + rev[j].to) >> 1;
      const leg = kind === "lin" ? x[i1].distanceTo(x[i0]) : rotvec(x[i0], x[i1]).length() * tip * 100;
      if ((i1 - i0) * dt * 1000 <= TOL.wobbleMs && leg >= TOL.wobble && !quiet(i0) && !quiet(i1) && !skip(i0) && !skip(i1)) F.jitter.push({ kind: "wobble", what: `${tr.name} ${kind}`, size: r1(leg), t: r3(ts[i0]), to: r3(ts[i1]) });
    }
  }
  if (stop && stop.v > 0.5) F.jitter.push({ kind: "stop", what: `stops dead at last key (${stop.what} ${r1(stop.v)}m/s)`, size: r1(stop.v), t: r3(lastKey) });
  // racket head speed
  if (hasRacket) {
    const kmh = head.map((_, i) => (i === 0 || i === n - 1 ? 0 : (head[i + 1].distanceTo(head[i - 1]) / (2 * dt * 100)) * 3.6));
    const at = (t) => kmh[Math.min(n - 2, Math.max(1, Math.round(t * (n - 1))))];
    const drop = id.startsWith("dr.") || id === "vo.drop_volley";
    F.info.racket = contacts.map((tc) => {
      const lo = Math.max(1, Math.round((tc - 0.5 / D) * (n - 1))), hi = Math.min(n - 2, Math.round((tc + 0.3 / D) * (n - 1)));
      let ip = lo;
      for (let i = lo; i <= hi; i++) if (kmh[i] > kmh[ip]) ip = i;
      const r = { tc, peak_kmh: Math.round(kmh[ip]), peak_ms: Math.round((ts[ip] - tc) * D * 1000), contact_kmh: Math.round(at(tc)), share: +(at(tc) / kmh[ip]).toFixed(2) };
      if (!drop && Math.abs(r.peak_ms) > TOL.peakMs) F.racket.push({ kind: "peak", what: `peak ${r.peak_ms > 0 ? "+" : ""}${r.peak_ms}ms from contact (${Math.round(r.share * 100)}% there)`, t: r3(tc) });
      if (drop) {
        const after = Math.min(...kmh.slice(Math.round(tc * (n - 1)), Math.round((tc + 0.15 / D) * (n - 1)) + 1)), before = at(tc - 0.05 / D);
        if (!(at(tc) < before)) F.racket.push({ kind: "drop", what: `drop not slowing (${Math.round(before)}>${r.contact_kmh}km/h)`, t: r3(tc) });
        if (Math.min(at(tc), after) < TOL.dropFloor) F.racket.push({ kind: "drop", what: `drop head ${Math.round(Math.min(at(tc), after))}km/h<${TOL.dropFloor}`, t: r3(tc) });
      }
      return r;
    });
  }
  // ball
  if (model?.error) F.ball.push({ kind: "model", what: `anim3d-ball.mjs fails: ${model.error}` });
  else if (model) {
    if (model.hits.length > 1 && anim.opponent_hit !== spec.hits[1].in.t)
      F.ball.push({ kind: "reply", what: "opponent_hit does not match the return flight" });
    const keyT = keyTimes(anim), f = anim.frames, sdt = f ? 1000 / (f.fps * anim.duration_ms) : 0;
    const keys = [...anim.phases.filter((p) => !p.fade_ms).map((p) => [p.t, p.ball]), ...(f?.samples ?? []).map((s, i) => [(f.t0 ?? 0) + i * sdt, s.ball])];
    const last = Math.max(...keyT);
    let worst = { d: 0 };
    for (const [t, b] of keys) {
      const e = t >= last - 1e-9 ? null : model.at(t), d = !b !== !e ? Infinity : b ? Math.hypot(b[0] - e[0], b[1] - e[1], b[2] - e[2]) : 0;
      if (d > worst.d) worst = { d, t };
    }
    if (worst.d > TOL.physics) F.ball.push({ kind: "physics", what: `stale ball ${worst.d === Infinity ? "shown/hidden" : r1(worst.d) + "cm"} off anim3d-ball.mjs`, t: r3(worst.t) });
    const events = [...contacts, ...model.hits.flatMap((h) => [h.opp, h.bounce_t, h.release, h.lands_t].filter((x) => x != null)), ...model.segs.map((s) => s.t1)];
    for (let i = 1; i < n - 1; i++) {
      const [a, b, c] = [balls[i - 1], balls[i], balls[i + 1]];
      if (a && b && a.distanceTo(b) / (dt * 100) > TOL.jump && !events.some((e) => Math.abs(e - ts[i]) * D < 0.03)) { F.ball.push({ kind: "jump", what: `jumps ${Math.round(a.distanceTo(b))}cm/5ms`, t: r3(ts[i]) }); break; }
      if (a && b && c && (rel == null || ts[i] >= rel + 0.03 / D || dribbling(ts[i], 0.03)) && !events.some((e) => Math.abs(e - ts[i]) * D < 0.03) && c.clone().add(a).sub(b).sub(b).length() / (dt * dt * 100) > 200) { F.ball.push({ kind: "jump", what: "kink between events", t: r3(ts[i]) }); break; }
    }
    for (const h of model.hits) {
      const tc = h.tc, b = anim.phases.find((p) => p.name === h.phase).ball;
      rig.pose(m.at(tc));
      const Hc = rig.at("racket", 0, -B.racket, 0), off = b ? V(b).sub(Hc) : null, nrm = V(h.n), along = off && off.dot(nrm), side = off && off.clone().addScaledVector(nrm, -along).length();
      if (!b || side > TOL.strings || Math.abs(along - BALL_R) > 1.5) F.ball.push({ kind: "contact", what: b ? `at contact ${r1(side)}cm from strings centre, ${r1(along)}cm off face` : "no ball at contact", t: r3(tc) });
      if (h.release != null) {
        if (prep) {
          const [a, b, c] = prep, sample = (t) => m.at(t).ball?.y;
          if (Math.abs((sample(b) ?? Infinity) - BALL_R) > 0.5 ||
              !(sample(a) > sample(a + 0.02 / D) && sample(c) > sample(c - 0.02 / D)))
            F.ball.push({ kind: "bounce", what: "prep ball must leave downward, touch court and return upward" });
          const down = (b - a) * D, up = (c - b) * D;
          const impact = (sample(a) - BALL_R) / down + 490.5 * down, rebound = (sample(c) - BALL_R) / up + 490.5 * up;
          if (!(Math.abs(rebound / impact - 0.81) < 0.025))
            F.ball.push({ kind: "bounce", what: "prep rebound inconsistent with hard-court restitution" });
        }
        for (let i = 0; ts[i] < h.release; i++) {
          if (dribbling(ts[i])) continue;
          rig.pose(m.at(ts[i]));
          const d = balls[i] ? balls[i].distanceTo(rig.at("hand_l", ...(spec.toss.hold ?? [0, -7, 6]))) : Infinity;
          if (d > 2) { F.ball.push({ kind: "toss", what: `${d === Infinity ? "missing" : r1(d) + "cm"} from tossing hand`, t: r3(ts[i]) }); break; }
        }
        if (h.toss_vs_hand_kmh > TOL.toss) F.ball.push({ kind: "toss", what: `toss ${h.toss_kmh}km/h vs hand ${h.hand_kmh}`, t: r3(h.release) });
      } else {
        if (h.miss > 1) F.ball.push({ kind: "incoming", what: `in misses contact ${h.miss}cm` });
        if (h.bounces_in !== (h.want_bounce ? 1 : 0)) F.ball.push({ kind: "incoming", what: `in bounces ${h.bounces_in}x (want ${h.want_bounce ? 1 : 0})` });
        if (h.net_in == null || h.net_in < 0) F.ball.push({ kind: "incoming", what: `in ${h.net_in == null ? "never crosses" : "into"} net` });
        if (id.startsWith("rt.") && h.bounce && (h.bounce[0] < -COURT.service || h.bounce[0] > 0 || Math.abs(h.bounce[1]) > COURT.singles || h.in_kmh < 100 || h.in_kmh > 200)) F.ball.push({ kind: "incoming", what: `serve ${Math.round(h.in_kmh)}km/h bounce ${h.bounce} (want box, 100-200km/h)` });
      }
      const sp = { rpm: h.rpm, top: h.top, side: h.side, rifle: h.rifle };
      if (h.net_out == null || h.net_out < 0) F.ball.push({ kind: "outgoing", what: `out ${h.net_out == null ? "never crosses" : "into"} net` });
      if (h.target_miss > TOL.target) F.ball.push({ kind: "outgoing", what: `out ${Math.round(h.out_kmh)}km/h misses ${h.target} by ${h.target_miss}cm` });
      if (h.turn > TOL.turn) F.ball.push({ kind: "aim", what: `aim ${h.turn}deg (face up ${h.turn_up} left ${h.turn_left})` });
      if (!TOL.spin[h.spin_type]?.(sp) || h.rpm > TOL.rpm) F.ball.push({ kind: "spin", what: `spin ${h.rpm}rpm top ${h.top} side ${h.side} not ${h.spin_type}` });
    }
    F.info.ball = model.hits.map((h) => ({ ...h, n: undefined, C: undefined }));
  }
  // loop: where the root ends against where it starts
  const r0 = m.at(0).root.clone(), rEnd = m.at(1).root.clone();
  F.info.loop_cm = Math.round(Math.hypot(rEnd.x - r0.x, rEnd.z - r0.z));
  return F;
}

function line(id, F) {
  const parts = [], more = (a, k) => (a.length > k ? ` +${a.length - k}` : "");
  if (F.clip.length) parts.push("clip " + F.clip.slice(0, 3).map((c) => `${c.what} ${c.depth}cm@${c.from === c.to ? c.t : `${c.from}-${c.to}`}`).join(", ") + more(F.clip, 3));
  if (F.jitter.length) parts.push(`jitter ${F.jitter.length}: ` + [...F.jitter].sort((a, b) => b.size / (b.base || 1) - a.size / (a.base || 1)).slice(0, 2).map((j) => `${j.kind === "stop" ? j.what : `${j.kind} ${j.what}`}@${j.t}`).join(", "));
  if (F.racket.length) parts.push("racket " + F.racket.map((r) => r.what).join(", "));
  if (F.ball.length) parts.push("ball " + F.ball.map((b) => b.what + (b.t != null && b.kind !== "aim" && b.kind !== "spin" ? `@${b.t}` : "")).join("; "));
  const info = [F.info.racket?.length && "head " + F.info.racket.map((r) => `${r.contact_kmh}/${r.peak_kmh}km/h`).join(","), `loop ${F.info.loop_cm}cm`].filter(Boolean).join(", ");
  return `${id}: ${parts.length ? "FAIL " + parts.join(" | ") : "ok"} [${info}]`;
}

// The viewer overlays the error demonstration on the main take, with only one ball.
// Keep its findings under the parent ID so consumers still see 48 independent strokes.
export function checkStroke(anim, id) {
  const report = check(anim, id);
  if (anim.variants?.turn_short) {
    report.variants = { turn_short: check({ ...anim, ...anim.variants.turn_short, ball_spec: undefined }, id) };
  }
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), j = args.indexOf("--json"), out = j >= 0 ? args[j + 1] : null;
  const ids = args.includes("--all") ? JSON.parse(fs.readFileSync(DIR + "index.json", "utf8")).map((r) => r.id) : args.filter((a, i) => !a.startsWith("--") && (j < 0 || i !== j + 1));
  if (!ids.length) throw new Error("usage: node tools/anim3d-check.mjs <id>... | --all [--json <file>]");
  const all = {};
  let fail = 0;
  for (const id of ids) {
    const F = checkStroke(JSON.parse(fs.readFileSync(DIR + id + ".json", "utf8")), id);
    all[id] = F;
    const takes = [[id, F], ...Object.entries(F.variants ?? {}).map(([name, take]) => [`${id}/${name}`, take])];
    for (const [name, take] of takes) console.log(line(name, take));
    if (takes.some(([, take]) => take.clip.length || take.jitter.length || take.racket.length || take.ball.length)) fail++;
  }
  if (out) fs.writeFileSync(out, JSON.stringify(all, null, 1));
  console.log(`${ids.length - fail}/${ids.length} ok`);
  process.exitCode = fail ? 1 : 0;
}
