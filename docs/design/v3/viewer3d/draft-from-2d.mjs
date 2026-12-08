// Stand-in motion: content/anim/<id>.json (2D keyframes) -> content/anim3d/_draft/<id>.json, for the viewer until the
// estimator-based files in content/anim3d/ exist (the viewer prefers those). Each 2D pose becomes a 3D pose that projects
// onto it in the side view (camera at +z): image-plane angles become rotations about z (every limb stays in a plane
// parallel to the image), turn becomes yaw, the racket takes its depth from racket_view (toward the camera of the drawing,
// which is the racket side of a forehand or serve and the backhand side of the backhand set),
// the feet get a stance width per stroke and the ball the depth of the racket face at contact. A mirrored set (the
// one-handed backhand) is mirrored back to a right-hander. So from the front or above the drafts look flat.
// Run from the repo root: node docs/design/v3/viewer3d/draft-from-2d.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { poseAt } from "../../../../packages/core/src/anim/anim.ts";
import { hands } from "../../../../packages/core/src/anim/rig.ts";
import { Matrix4, Quaternion, Vector3 } from "./vendor/three.module.min.js";
import { BONES, JOINTS, PARENT, Rig } from "./rig.js";

const STROKES = {
  "fh.topspin": {
    label: "正手上旋", cues: { ready: "屈膝，拍在身前", unit_turn: "肩和拍一起转", backswing: "拍头高过手腕", forward: "由低往高挥", contact: "在身前击球", follow: "拍收到左肩" },
    feetZ: (s, x) => (s === "r" ? 22 : -22 + 12 * clamp((x - 6) / 34, 0, 1)), // the left foot steps in toward the ball
  },
  "sv.flat": {
    label: "平击发球", cues: { ready: "侧身站好", toss: "球抛在身前", trophy: "拍竖在头后", drop: "拍头落到背后", contact: "拍面正对球", follow: "左脚落进场内" },
    feetZ: (s) => (s === "r" ? 8 : -4), // platform stance: one foot behind the other
  },
  "bh.one_handed": { // native drawing: rig r = the player's left (near), l = his right (racket, steps in)
    label: "单手反拍", cues: { ready: "左手托住拍喉", unit_turn: "左手扶拍一起转", backswing: "下巴贴近右肩", forward: "拍头落到膝高", contact: "直臂，在身前击球", follow: "左手向后打开" },
    feetZ: (s, x) => (s === "r" ? 22 : -22 + 12 * clamp((x - 6) / 40, 0, 1)),
  },
};
const FPS = 30;

const RAD = Math.PI / 180, Z = new Vector3(0, 0, 1), Y = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const rz = (deg) => new Quaternion().setFromAxisAngle(Z, deg * RAD);
const ry = (deg) => new Quaternion().setFromAxisAngle(Y, deg * RAD);
const dir = (deg) => new Vector3(Math.cos(deg * RAD), Math.sin(deg * RAD), 0);
const mirrorQ = (q) => new Quaternion(-q.x, -q.y, q.z, q.w); // reflection z -> -z, conjugated
const swap = (n) => n.replace(/_([lr])$/, (_, s) => (s === "l" ? "_r" : "_l"));
// Shoe tilt about its toe for a heel lift (rig.ts shoeTilt, flat style: sole bottom 6.5 below the ankle).
const shoeTilt = (heel, g = -6.5) => Math.asin(clamp((heel - g) / Math.hypot(17.5, g), -1, 1)) - Math.atan2(-g, 17.5);

// Knee of a two-bone leg from hip to ankle, bent toward hint.
function knee(hip, ankle, hint) {
  const d = ankle.clone().sub(hip), L = Math.min(d.length(), 2 * BONES.thigh - 0.01), u = d.normalize();
  const n = hint.clone().addScaledVector(u, -hint.dot(u)).normalize();
  return hip.clone().addScaledVector(u, L / 2).addScaledVector(n, Math.sqrt(BONES.thigh ** 2 - (L / 2) ** 2));
}

// Racket frame from the 2D angle and racket_view [k, f]: the shaft projects to |k| of its length along the drawn
// direction and leans toward the camera (+z), the face's width axis projects to f across it. prev keeps the free sign
// (which way the face tilts out of the image) continuous. Returns the world rotation of the model (shaft -y, normal +x).
function racketFrame(a, [k, f], prev) {
  const K = Math.min(Math.abs(k), 1), F = Math.min(f, 1), g = Math.sqrt(1 - F * F), c = Math.sqrt(1 - K * K);
  const u = dir(k < 0 ? a + 180 : a), v = dir((k < 0 ? a + 180 : a) + 90);
  const s = u.clone().multiplyScalar(K).add(new Vector3(0, 0, c));
  const ws = [1, -1].map((sw) => u.clone().multiplyScalar(-sw * c * g).addScaledVector(v, F).add(new Vector3(0, 0, sw * K * g)));
  let w = ws[0];
  if (prev) {
    const n = (x) => new Vector3().crossVectors(s, x);
    w = Math.abs(n(ws[0]).dot(prev.n)) >= Math.abs(n(ws[1]).dot(prev.n)) ? ws[0] : ws[1];
    if (w.dot(prev.w) < 0) w.negate(); // the same face turned 180 degrees about the shaft: keep the nearer one
  }
  const n = new Vector3().crossVectors(s, w);
  const m = [n, s.clone().negate(), w.clone().negate()]; // model x, y, z
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(...m));
  return { q, n, w };
}
// World rotations and the racket of one 2D pose, in the native frame of the drawing.
function world(pose, st, prev) {
  const A = pose.angles, W = {}, lean = rz(A.torso - 90);
  W.pelvis = lean.clone().multiply(ry(-pose.turn.pelvis));
  W.chest = lean.clone().multiply(ry(-pose.turn.torso));
  W.spine = W.pelvis.clone().slerp(W.chest, 0.5);
  W.head = rz(A.head - 90); // the face looks toward the net, as in the 2D profile
  W.neck = W.head.clone().multiply(ry(-pose.turn.torso / 2));
  for (const s of ["l", "r"]) {
    W["clavicle_" + s] = W.chest.clone();
    W["upper_arm_" + s] = rz(A["upper_arm_" + s] - 270); // rest points down (270 degrees)
    W["forearm_" + s] = rz(A["forearm_" + s] - 270);
    W["hand_" + s] = rz((A["hand_" + s] ?? A["forearm_" + s]) - 270);
    // legs: hips from the pelvis, ankles where the 2D feet are, knees bent over the toes
    const root = new Vector3(pose.root[0], pose.root[1], 0), k = s === "r" ? 1 : -1;
    const hip = root.clone().add(new Vector3(0, 0, k * BONES.hip).applyQuaternion(W.pelvis));
    const ft = pose.feet[s], ankle = new Vector3(ft[0], BONES.ankle + ft[1] + (ft[2] ?? 0), st.feetZ(s, ft[0]));
    const yaw = -0.5 * pose.turn.pelvis, kn = knee(hip, ankle, new Vector3(1, 0, 0).applyQuaternion(ry(yaw)));
    W["thigh_" + s] = new Quaternion().setFromUnitVectors(DOWN, kn.clone().sub(hip).normalize());
    W["shin_" + s] = new Quaternion().setFromUnitVectors(DOWN, ankle.clone().sub(kn).normalize());
    W["foot_" + s] = ry(yaw).multiply(rz(-shoeTilt(ft[1]) / RAD));
  }
  const R = racketFrame(A.racket, pose.racket_view, prev);
  return { W, R };
}

// Local rotations (parent^-1 * world) of a right-hander: a mirrored set is reflected (z -> -z) and its sides swapped.
function locals(W, Rq, mirrored, racketSide) {
  let w = W, rq = Rq, hand = "hand_" + racketSide;
  if (mirrored) {
    w = Object.fromEntries(Object.entries(W).map(([n, q]) => [swap(n), mirrorQ(q)]));
    rq = mirrorQ(Rq);
    hand = swap(hand);
  }
  if (hand !== "hand_r") throw new Error("the racket must end up in the right hand");
  const rot = {};
  for (const n of JOINTS) rot[n] = PARENT[n] ? w[PARENT[n]].clone().invert().multiply(w[n]) : w[n].clone();
  return { rot, racket: w.hand_r.clone().invert().multiply(rq) };
}

const r4 = (x) => Math.round(x * 1e4) / 1e4, r1 = (x) => Math.round(x * 10) / 10;
const qa = (q) => { const s = q.w < 0 ? -1 : 1; return [q.x, q.y, q.z, q.w].map((x) => r4(s * x)); };

function convertStroke(id) {
  const anim = JSON.parse(readFileSync(`content/anim/${id}.json`, "utf8")), st = STROKES[id];
  const mirrored = !!anim.mirrored, racketSide = anim.racket_arm === "l" ? "l" : "r";
  const rig = new Rig({});
  const moving = anim.phases.filter((p) => !p.fade_ms), ts = moving.map((p) => p.t);
  const tc = moving.find((p) => p.name === "contact").t, tf = moving[moving.length - 1].t;

  // One 3D pose at t: locals, root and the 2D ball; rig is left posed for FK.
  const pose3 = (t, variant, prev) => {
    const { pose, ball } = poseAt(anim, Math.min(t, tf), variant);
    const { W, R } = world(pose, st, prev);
    const L = locals(W, R.q, mirrored, racketSide);
    const root = new Vector3(pose.root[0], pose.root[1], 0);
    rig.pose({ root, rot: L.rot, racket: L.racket });
    const h = hands(pose).l, inHand = !!anim.clock && Math.hypot(ball[0] - h[0], ball[1] - h[1]) < 0.01;
    return { root, L, ball, inHand, R };
  };
  const face = () => rig.at("racket", 0, -BONES.racket, 0); // face centre
  const fist = () => rig.at("hand_l", 0, -3, 0);

  // The ball's depth: the racket face's at contact; a serve's ball sits in the left hand until the toss, then drifts to it.
  pose3(tc);
  const zc = face().z;
  let tRel = 0, zRel = zc;
  if (anim.clock) for (let i = 0, prev; i <= 600 && i / 600 < tc; i++) {
    const p = pose3(i / 600, undefined, prev);
    prev = p.R;
    if (!p.inHand) break;
    tRel = i / 600;
    zRel = fist().z;
  }
  // after the last moving phase the ball keeps the velocity it left the racket with
  const b2 = (t) => {
    if (t <= tf) return null;
    const a = poseAt(anim, tc).ball, b = poseAt(anim, tf).ball, k = (t - tf) / (tf - tc);
    return [b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k];
  };
  const ballAt = (t, p) => {
    if (p.inHand && t < tc) return fist();
    const xy = b2(t) ?? p.ball, z = t >= tc ? zc : zRel + (zc - zRel) * clamp((t - tRel) / (tc - tRel), 0, 1);
    return new Vector3(xy[0], xy[1], z); // zc and zRel come from the posed (mirrored) rig
  };
  const out3 = (p, ball) => ({ root: [r1(p.root.x), r1(p.root.y), 0], rot: Object.fromEntries(JOINTS.map((n) => [n, qa(p.L.rot[n])])), racket: qa(p.L.racket), ...(ball !== undefined && { ball: ball && [r1(ball.x), r1(ball.y), r1(ball.z)] }) });

  // Dense frames over the whole cycle, in time order so the racket's free sign stays continuous; the phases take theirs
  // from the frame before them, so phase keys and frames agree.
  const n = Math.round((anim.duration_ms / 1000) * FPS);
  const track = (variant) => {
    const samples = [], Rs = [];
    let prev;
    for (let i = 0; i < n; i++) {
      const t = i / n, p = pose3(t, variant, prev);
      Rs.push((prev = p.R));
      samples.push(out3(p, variant ? undefined : ballAt(t, p)));
    }
    return { fps: FPS, t0: 0, samples, Rs };
  };
  const phases = (variant, Rs) => {
    return anim.phases.map((ph) => {
      const p = pose3(ph.t, variant, Rs[Math.min(Math.floor(ph.t * n), n - 1)]);
      const o = out3(p, variant || ph.fade_ms ? null : ballAt(ph.t, p));
      return { name: ph.name, label: ph.label, t: ph.t, ...(ph.fade_ms && { fade_ms: ph.fade_ms }), cue: st.cues[ph.name] ?? "", pose: { root: o.root, rot: o.rot }, racket: o.racket, ball: o.ball };
    });
  };
  const both = (variant) => {
    const { Rs, ...frames } = track(variant);
    return { phases: phases(variant, Rs), frames };
  };
  const doc = {
    id, label: st.label, draft: `converted from content/anim/${id}.json by docs/design/v3/viewer3d/draft-from-2d.mjs (2D poses in the side plane); the estimator-based content/anim3d/${id}.json replaces it`,
    duration_ms: anim.duration_ms, units: "cm", axes: "x toward the net, y up, z to the player's right", skeleton: "afterswing-3d-v1",
    bones: Object.fromEntries(Object.entries(BONES).filter(([k]) => k !== "head")),
    racket_axes: { shaft: [0, -1, 0], normal: [1, 0, 0] },
    ...both(),
    ...(anim.variants?.turn_short && { variants: { turn_short: { label: "转体不足", ...both("turn_short") } } }),
    ...(anim.clock && { clock: anim.clock }),
  };
  return doc;
}

// Readable JSON: one phase or frame sample per line.
function fmt(v, ind = "") {
  if (!v || typeof v !== "object" || ind.length >= 4 || (Array.isArray(v) && v.every((x) => typeof x !== "object" || x === null))) return JSON.stringify(v);
  const items = Array.isArray(v) ? v.map((x) => fmt(x, ind + "  ")) : Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${fmt(x, ind + "  ")}`);
  const [a, b] = Array.isArray(v) ? ["[", "]"] : ["{", "}"];
  return `${a}\n${items.map((s) => ind + "  " + s).join(",\n")}\n${ind}${b}`;
}

mkdirSync("content/anim3d/_draft", { recursive: true });
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(STROKES)) {
  const doc = convertStroke(id);
  writeFileSync(`content/anim3d/_draft/${id}.json`, fmt(doc) + "\n");
  console.log(`content/anim3d/_draft/${id}.json: ${doc.phases.length} phases, ${doc.frames.samples.length} frames`);
}
