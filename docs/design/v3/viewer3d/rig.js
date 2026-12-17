// The afterswing-3d-v1 skeleton and the motion sampler for content/anim3d/<id>.json.
//
// Format (cm; x toward the net, y up, z to the player's right): phases [{ name, label, t (0..1), cue, pose: { root,
// rot: { joint: [qx, qy, qz, qw] local to the parent, rest pose = identity } }, racket: quaternion relative to the racket
// hand, ball: [x, y, z] | null }]. Joints missing from rot are the identity. Optional fields the viewer reads:
//   frames      { fps, t0, samples: [{ root, rot, racket?, ball? }] }: dense samples; sample i is at cycle time
//               t0 + i * 1000 / (fps * duration_ms) (t0 on the 0..1 scale of the phases). Phases are keys of the same
//               timeline (at a phase's t the pose is the phase's); where samples have no racket or ball, the phases
//               supply them.
//   variants    { <name>: { label, phases, frames? } }, the same shapes.
//   fade_ms     on a last phase (like the 2D anims' recover): not a phase chip; the pose holds from the last moving key
//               to the end of the cycle. The value is ignored: the replay is main.js's, the same for every stroke and in
//               real time at any speed: the whole cycle plays, the finish holds 500 ms with its trails, the player (figure,
//               racket, ball, trails and marks) fades out over 250 ms, the cycle restarts unseen, fades in over 250 ms
//               and holds its first pose 300 ms, then plays. It never blends or slides back to the first pose.
//   opponent_hit cycle time (0..1) of the opponent's strike (the returns): main.js flashes a ring at the ball there, so
//               the split step can be timed against it.
//   rest        { joint: [x, y, z] } rest offsets from the parent joint, overriding restOffsets() below.
//   racket_axes { shaft, normal }: the racket's shaft (grip toward head) and string normal in the racket hand's frame
//               when "racket" is the identity. Default shaft [0, -1, 0] (hanging down the hand), normal [1, 0, 0] (net).
//   grip        "continental" | "eastern" | "semi_western" | "western" | "eastern_backhand" | "semi_western_backhand",
//               or a bevel 1..8 (figure.js GRIPS); top level or on a variant. The viewer wraps the racket hand on the
//               handle at that bevel in the racket's frame (a wrist rod joins it to the forearm's end), counting bevels
//               with racket_axes.normal as the forehand face (the face the palm pushes in a forehand; 1 = the edge toward
//               shaft x normal, shaft running grip to head). So "racket" should hold the racket in the hand as that grip does. Default by the id's
//               prefix: fh semi_western, bh eastern_backhand, sv continental (others eastern). "none": no racket (footwork):
//               the racket hand hangs open like the free one, and there is no racket trail.
//   hand_l      "relaxed" | "throat" | "handle" on a phase or a frame sample: the free hand open, or closed on the racket's
//               throat, or on the handle just above the racket hand, palm behind the backhand face (a two-handed
//               backhand) (drawn there when the left wrist is within 16 cm of it); holds until the next key that sets it.
//               Default "relaxed".
//   free_hand_rest_spread 0..1: relaxed finger spread when the free elbow folds, before opening on a reach.
//   throat_release "outward": uncurl around the fork before withdrawing the palm during a two-hand turn.
//   taper_release: shorten the clearance arc once the free fingers have uncurled; no effect on a later catch.
//   side_view   "left" | "right": where the 侧面 preset looks from (main.js; default left for bh.*, right otherwise). A
//               stroke hit on the backhand side takes "left", so that view shows its racket side.
//   court       { baseline, centre }: x of the baseline and z of the centre mark (main.js defaults: a serve 35 and -60,
//               the player just behind the baseline right of the centre mark; other strokes 100 and 0).
// Rest pose: standing tall facing +x, arms hanging, right-handed (racket in hand_r, held at the grip point, BONES.hand
// below the wrist along the hand). Pelvis = root; its rotation is the world rotation.
import { Matrix4, Object3D, Quaternion, Vector3 } from "./vendor/three.module.min.js";

export const PARENT = {
  pelvis: null, spine: "pelvis", chest: "spine", neck: "chest", head: "neck",
  clavicle_l: "chest", upper_arm_l: "clavicle_l", forearm_l: "upper_arm_l", hand_l: "forearm_l",
  clavicle_r: "chest", upper_arm_r: "clavicle_r", forearm_r: "upper_arm_r", hand_r: "forearm_r",
  thigh_l: "pelvis", shin_l: "thigh_l", foot_l: "shin_l",
  thigh_r: "pelvis", shin_r: "thigh_r", foot_r: "shin_r",
};
export const JOINTS = Object.keys(PARENT);

// Bone lengths (cm) of packages/core/src/anim/rig.ts; head: the 2D style's head radius and neck base to head centre.
export const BONES = { thigh: 44, shin: 44, ankle: 7, torso: 50, shoulder: 18, hip: 10, upper: 29, fore: 26, hand: 8, racket: 43, face: [15, 11.5], head: [19, 21] };
export const NECK = 6; // neck base (joint "neck") to the head joint; the head centre is BONES.head[1] above the neck base

// Rest offsets of each joint from its parent, in the parent's frame. The spine splits the torso 24/40/36; the shoulders
// sit at the neck base, BONES.shoulder to each side, as in the 2D rig (so a side view projects onto the 2D drawing).
export function restOffsets(bones = {}, rest = {}) {
  const b = { ...BONES, ...bones }, t = b.torso, o = { pelvis: [0, 0, 0], spine: [0, 0.24 * t, 0], chest: [0, 0.4 * t, 0], neck: [0, 0.36 * t, 0], head: [0, NECK, 0] };
  for (const [s, k] of [["l", -1], ["r", 1]]) Object.assign(o, {
    ["clavicle_" + s]: [0, 0.36 * t, 2 * k], ["upper_arm_" + s]: [0, 0, (b.shoulder - 2) * k], ["forearm_" + s]: [0, -b.upper, 0], ["hand_" + s]: [0, -b.fore, 0],
    ["thigh_" + s]: [0, 0, b.hip * k], ["shin_" + s]: [0, -b.thigh, 0], ["foot_" + s]: [0, -b.shin, 0],
  });
  return { ...o, ...rest };
}

// Rotation from the default racket axes to the file's racket_axes.
function axesQuat(ax) {
  if (!ax) return new Quaternion();
  const s = new Vector3(...ax.shaft).normalize().negate(), n = new Vector3(...ax.normal).normalize(); // images of +y and +x
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(n, s, new Vector3().crossVectors(n, s)));
}

// A skeleton of Object3Ds: pose() sets it and updates world matrices; figure.js hangs meshes on rig.j and rig.racket.
export class Rig {
  constructor(anim) {
    const off = restOffsets(anim.bones, anim.rest);
    this.bones = { ...BONES, ...anim.bones };
    this.freeHandRestSpread = anim.free_hand_rest_spread ?? 0.65;
    this.outwardRelease = anim.throat_release === "outward";
    this.tossHold = anim.ball_spec?.toss?.hold;
    this.root = new Object3D();
    this.j = {};
    for (const n of JOINTS) {
      const o = new Object3D();
      o.position.fromArray(off[n]);
      (PARENT[n] ? this.j[PARENT[n]] : this.root).add(o);
      this.j[n] = o;
    }
    this.racket = new Object3D(); // origin at the grip point
    this.racket.position.set(0, -this.bones.hand, 0);
    this.j.hand_r.add(this.racket);
    this.axes = axesQuat(anim.racket_axes);
  }
  pose(p) {
    this.ball = p.ball;
    this.support = p.support;
    this.eyeYaw = p.eyeYaw ?? 0; this.eyePitch = p.eyePitch ?? 0;
    this.j.pelvis.position.copy(p.root);
    for (const n of JOINTS) this.j[n].quaternion.copy(p.rot[n]);
    this.racket.quaternion.copy(p.racket).multiply(this.axes);
    this.root.updateMatrixWorld(true);
  }
  // World position of a point given in a joint's (or the racket's) frame.
  at(node, x, y, z, out = new Vector3()) {
    return out.set(x, y, z).applyMatrix4((node === "racket" ? this.racket : this.j[node]).matrixWorld);
  }
}

const quat = (a) => (a ? new Quaternion().fromArray(a).normalize() : new Quaternion());
const vec = (a) => new Vector3().fromArray(a);
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const blank = () => ({ root: new Vector3(), rot: Object.fromEntries(JOINTS.map((n) => [n, new Quaternion()])), racket: new Quaternion(), ball: null });

// Keys of one track, sorted by t: [{ t, v }], v as parsed by get (undefined = this key has no value for the track).
function keys(list, get) {
  return list.map((k) => ({ t: k.t, v: get(k.s) })).filter((k) => k.v !== undefined).sort((a, b) => a.t - b.t);
}
// The two keys around t and the fraction between them; before the first or past the last key the value holds.
function around(ks, t) {
  let i = 0;
  while (i < ks.length - 2 && t > ks[i + 1].t) i++;
  if (ks.length < 2) return [ks[0], ks[0], 0];
  return [ks[i], ks[i + 1], clamp((t - ks[i].t) / (ks[i + 1].t - ks[i].t || 1), 0, 1)];
}

// Sample the look correction once per take. Eyes can catch a change of direction quickly;
// the heavier head must not snap at a ball bounce. No playback-history state (scrubbing is reversible).
function lookTrack(motion, rig) {
  const n = Math.ceil(motion.ms / 10);
  const raw = Array.from({ length: n + 1 }, (_, i) => {
    const p = motion.at(i / n);
    if (!p.gaze) return [0, 0, 0, 0];
    rig.pose(p);
    // Share the turn between the head and eyes. Limit the correction relative to the captured
    // pose; never swivel backwards to chase a nearby ball the player has already struck.
    const head = rig.j.head, local = head.worldToLocal(p.gaze.clone());
    local.y -= rig.bones.head[1] - NECK;
    local.normalize();
    const court = new Vector3(1, 0, 0).applyQuaternion(head.getWorldQuaternion(new Quaternion()).invert());
    local.lerp(court, p.courtWeight).normalize();
    const yaw = Math.atan2(-local.z, Math.max(0.25, local.x)), pitch = Math.asin(clamp(local.y, -1, 1));
    // When the racket or either wrist passes the cap, retain the authored neck clearance
    // and use the eyes instead of leaning the head into the swing.
    const centre = rig.at("head", 0, rig.bones.head[1] - NECK, 0);
    const gap = Math.min(...["hand_l", "hand_r", "forearm_l", "forearm_r"].map((n) => rig.at(n, 0, 0, 0).distanceTo(centre)),
      rig.at("racket", 0, -rig.bones.racket, 0).distanceTo(centre));
    const room = clamp((gap - 34) / 26, 0, 1), share = room * room * (3 - 2 * room);
    const hy = share * clamp(yaw * 0.72, -0.62, 0.62), hp = share * clamp(pitch * 0.72, -0.46, 0.55);
    return [hy, hp, yaw, pitch];
  });
  return raw.map((v, i) => v.map((_, k) => {
    let sum = 0, weight = 0;
    for (let j = -6; j <= 6; j++) {
      const w = Math.exp(-0.5 * (j / (k < 2 ? 3 : 1.3)) ** 2);
      sum += w * raw[clamp(i + j, 0, n)][k]; weight += w;
    }
    return sum / weight;
  }));
}
const Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), turn = new Quaternion();

// Material side of the bed in the right-handed takes, not a world direction.
// Both hits in sv.serve_volley use +X, both in sl.approach use −X. A mirrored camera never swaps faces.
export function strikingSide(id) {
  const backhand = id.startsWith("bh.") || id.endsWith(".backhand") || id.endsWith("_bh")
    || ["sl.approach", "vo.drop_volley", "rt.chip", "rt.chip_charge"].includes(id);
  return backhand ? -1 : 1;
}

// These takes have a defined preparation-to-contact review window.
export function trackedFace(id) {
  return /^(sv|sl|dr|lb)\./.test(id) || ["rt.chip", "rt.chip_charge", "vo.forehand", "vo.first_recovery"].includes(id) ? strikingSide(id) : 0;
}

// Keep the numerical windows and the review camera on the same events.
export function reviewAnchors(id, phases) {
  return phases.filter(p => ["contact", "volley", "land", "landing"].includes(p.name) ||
    (id.startsWith("fw.") && ["step", "cross", "step2", "adjust1", "go"].includes(p.name)));
}

// A film frame represents a time interval. Expose the whole pose at impact
// inside its own interval, not just the ball, and keep the 30 Hz clock intact.
export const FILM_FPS = 30;
export function filmFrameAt(ms, duration) {
  return clamp(Math.floor(ms * FILM_FPS / 1000 + 1e-7), 0, Math.ceil(duration * FILM_FPS / 1000) - 1);
}

export function filmSamples(duration, phases) {
  const frames = duration * FILM_FPS / 1000;
  const times = Array.from({ length: Math.ceil(frames) }, (_, i) => i / frames);
  for (const p of phases) {
    if (p.name !== "contact" && p.name !== "volley") continue;
    const hit = filmFrameAt(p.t * duration, duration);
    // Hold the shutter offset constant for ±100 ms. Ease it out over the
    // surrounding 20 frames, avoiding a single long step followed by a short one.
    const delay = p.t - hit / frames, fade = 20, span = 3 + fade;
    for (let i = Math.max(0, hit - span); i < times.length && i <= hit + span; i++) {
      const u = Math.min(1, (span - Math.abs(i - hit)) / fade);
      times[i] = i === hit ? p.t : i / frames + delay * u * u * (3 - 2 * u);
    }
  }
  return times;
}

export class Motion {
  // Phases and frames are keys of one timeline (at a phase's t the pose is exactly the phase's), split into three
  // tracks so frames without racket or ball take those from the phases: the body (slerp per joint, the shorter way, so
  // keys must be dense where a limb turns far), the racket (slerp) and the ball (lerp; a null key hides it).
  constructor(anim, variant) {
    const src = variant ? anim.variants[variant] : anim;
    this.phases = src.phases.filter((p) => !p.fade_ms).sort((a, b) => a.t - b.t); // the phase chips
    if (this.phases.length < 2) throw new Error("an animation needs two phases");
    const f = src.frames;
    const dt = f ? 1000 / (f.fps * anim.duration_ms) : 0;
    const samples = (f?.samples ?? []).map((s, i) => ({ t: (f.t0 ?? 0) + i * dt, s }));
    const phases = src.phases.map(s => ({ t: s.t, s }));
    // At a shared timestamp the sample may change just the free-hand hold; the phase still owns the body pose.
    this.handModes = keys([...phases, ...samples], s => s.hand_l || undefined);
    // Coalesce repeated commands, including a sample that overrides a phase at the same instant.
    this.handModes = this.handModes.filter((k,i,a) => !a[i+1] || a[i+1].t-k.t > 1e-6)
      .filter((k,i,a) => !i || k.v !== a[i-1].v);
    const all = [...phases.filter(k => !k.s.fade_ms), ...samples.filter(k => !this.phases.some(p => Math.abs(p.t - k.t) < 1e-6))];
    this.body = keys(all, (s) => { const p = s.pose ?? s; return { root: vec(p.root), rot: Object.fromEntries(JOINTS.map((n) => [n, quat(p.rot?.[n])])) }; });
    this.rackets = keys(all, (s) => s.racket && quat(s.racket));
    this.balls = keys(all, (s) => (s.ball === undefined ? undefined : s.ball && vec(s.ball)));
    this.firstBall = this.balls.find((k) => k.v);
    this.hits = (anim.ball_spec?.hits ?? []).flatMap((h) => {
      const p = this.phases.find((p) => p.name === h.phase);
      return p?.ball ? [{ t: p.t, point: vec(p.ball), incoming: h.in?.t }] : [];
    });
    this.ms = anim.duration_ms;
    this.taperRelease = anim.taper_release === true;
    this.out = blank();
    // Fix the quaternion hemisphere at each switch, not at the previous playback frame.
    if (this.handModes.length > 1) {
      const rig = new Rig(anim);
      for (const key of this.handModes.slice(1)) {
        rig.pose(this.at(key.t));
        key.anchor = rig.j.hand_l.getWorldQuaternion(new Quaternion()).invert().multiply(rig.racket.getWorldQuaternion(new Quaternion()));
      }
    }
    if (this.firstBall) this.look = lookTrack(this, new Rig(anim));
  }
  // Phase chip nearest to t.
  phaseAt(t) {
    return this.phases.reduce((a, b, i) => (Math.abs(b.t - t) < Math.abs(this.phases[a].t - t) ? i : a), 0);
  }
  freeHandAt(t) {
    return this.handModes.findLast(k => k.t <= t + 1e-6)?.v ?? this.handModes[0]?.v ?? "relaxed";
  }
  // Author a catch/release once; both renderers can scrub either way through the same transition.
  supportAt(t) {
    const keys = this.handModes;
    for (let i = 1; i < keys.length; i++) {
      const releasing = keys[i].v === "relaxed";
      const dt = (t - keys[i].t) * this.ms;
      const half = Math.min(75, (keys[i].t - keys[i-1].t) * this.ms / 2,
        ((keys[i+1]?.t ?? 1) - keys[i].t) * this.ms / 2);
      if (half <= 0 || Math.abs(dt) >= half) continue;
      const u = 0.5 + (releasing ? -dt : dt) / (2 * half);
      return { anchor: keys[i].anchor, mode: releasing ? keys[i-1].v : keys[i].v, weight: u * u * (3 - 2 * u),
        taper: releasing && this.taperRelease };
    }
    const mode = this.freeHandAt(t);
    return { mode, weight: mode === "relaxed" ? 0 : 1 };
  }
  // Pose at cycle time t in [0, 1]; past the last key it holds.
  at(t, out = this.out) {
    const [a, b, u] = around(this.body, t);
    out.support = this.supportAt(t);
    out.root.lerpVectors(a.v.root, b.v.root, u);
    for (const n of JOINTS) out.rot[n].slerpQuaternions(a.v.rot[n], b.v.rot[n], u);
    if (this.rackets.length) { const [p, q, w] = around(this.rackets, t); out.racket.slerpQuaternions(p.v, q.v, w); }
    const [p, q, w] = this.balls.length ? around(this.balls, t) : [{}, {}, 0];
    out.ball = p.v && q.v ? (out.ball ?? new Vector3()).lerpVectors(p.v, q.v, w) : null;
    const hit = this.hits.findLast((h, i) => t >= h.t && !(this.hits[i + 1]?.incoming <= t));
    out.gaze = hit?.point ?? out.ball ?? (this.firstBall && t <= this.firstBall.t + 1e-8 ? this.firstBall.v : null);
    const u1 = hit ? clamp(((t - hit.t) * this.ms - 70) / 180, 0, 1) : 0;
    out.courtWeight = u1 * u1 * (3 - 2 * u1);
    if (this.look) {
      const x = clamp(t, 0, 1) * (this.look.length - 1), i = Math.min(Math.floor(x), this.look.length - 2);
      const [hy, hp, yaw, pitch] = this.look[i].map((v, k) => v + (this.look[i + 1][k] - v) * (x - i));
      out.rot.head.multiply(turn.setFromAxisAngle(Y, hy)).multiply(turn.setFromAxisAngle(Z, hp));
      out.eyeYaw = clamp(yaw - hy, -0.70, 0.70); out.eyePitch = clamp(pitch - hp, -0.55, 0.55);
    }
    return out;
  }
}
