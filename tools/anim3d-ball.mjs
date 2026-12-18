// Rewrites the ball of content/motion/anim3d/<id>.json from the ball_spec stored in the file, with one physical model for every
// stroke. Run from anywhere:
//   node tools/anim3d-ball.mjs <id>... | --all
// Prints one line per stroke: the incoming ball (speed off the opponent's racket, at our contact, spin, the opponent's
// strike time, bounce, net clearance), the racket head at contact, the outgoing ball (speed, spin rpm as top/side/rifle,
// the turn from the racket's own direction needed to reach the target, net clearance, landing and its cycle time).
// Writes only the ball of the phases and of the frame samples and, for returns and approaches, "opponent_hit" (rig.js
// header). Reads the motion with the viewer's rig.js. anim3d-check.mjs imports build() to recheck a file.
//
// ball_spec, in cm. A court point [x, z] is measured from the centre of the net: x toward the far baseline (our half is
// negative: baseline -1188.5, service line -640; theirs +640, +1188.5), z to the player's right of the centre line
// (singles sidelines +-411.5). y is the height above the court.
//   toss    serves: { release: cycle time the ball leaves the free hand (omit: the time at which the toss velocity
//           best matches the hand's), hold: [x, y, z] the ball in hand_l's frame (default [0, -7, 6]) }. In the hand
//           until release, except for an optional preparatory bounce: [let go, floor, catch] in cycle time.
//           After the toss release it flies without spin to the first hit.
//   hits    [{ phase, in, out }] in time order, one per contact; phase: the name of the contact phase.
//     in    the incoming ball from the opponent's strike (none on a serve's first hit, which takes the toss):
//           from    [x, y, z] for a new feed. Omit on a reply: t then selects the actual point on our outgoing ball.
//           spin    rpm, + topspin, - backspin;
//           bounce  x of its bounce in our court (its z follows from the line to our contact), or null: hit in the air;
//           and what sets the flight, the first given of: t (cycle time of the opponent's strike), speed (km/h off the
//           opponent's racket), the bounce's x, apex (cm, the top of the flight: a lob). The others only seed the
//           solver; a bounce must still happen once.
//     out   our ball, off the strings with the speed and spin the racket gives it (Physics):
//           spin    the type the stroke should give (anim3d-check.mjs compares): topspin | flat | slice | backspin |
//                   kick | slice_serve | lob;
//           target  [x, z] where it should land: the launch turns from the racket's own direction to reach it (the turn
//                   is printed and limited by anim3d-check.mjs), or null: straight off the racket;
//           after   s it stays drawn after it lands (default 0.4).
// Solved, not set: the toss and incoming velocities, the opponent's strike time (rt.*: opponent_hit) and the launch
// direction. The incoming bounce moves (by up to half a frame) onto a key of the ball track, so the drawn ball, which
// the viewer lerps between keys, touches the court. Shown: from one key before the opponent's strike (at its contact
// point, where main.js flashes opponent_hit) until after the landing; hidden on the last key (past it the viewer holds).
//
// Physics (SI). Ball 57.7 g, radius 3.35 cm (ITF Rules of Tennis, Appendix I); drawn with radius 4.2 cm (stage.js), at
// which its centre meets the court. Flight: gravity, quadratic drag with C_D = 0.507 (new balls in flight: Cross &
// Lindsey 2014, Sports Engineering 17:89-96), Magnus lift with C_L = 1 / (2.022 + 0.981 / S), S = r w / v (Stepanek 1988,
// Am. J. Phys. 56:138-142; within Cross & Lindsey's C_L 0.1-0.3 for S 0.14-0.53), air 1.21 kg/m3; RK4 in 1 ms steps.
// Contacts, the court and the strings alike: the normal relative velocity reverses with restitution e and the contact
// point slides with friction mu until the ball rolls (Brody 1984, Phys. Teach. 22:494-497), moment of inertia 0.55 m r^2
// (Cross 2002, Am. J. Phys. 70:1093-1102); spin about the surface's normal is kept. Court: e = 0.81, mu = 0.6, a
// medium-fast hard court (ITF court pace rating 100 (1 - mu) + 150 (0.81 - e) = 40). Strings: moving at V, the velocity
// of the strings' centre at contact (10 ms central difference); e = the racket's apparent restitution e_A = 0.4, so the
// ball leaves at (1 + e_A) V_n - e_A u_n along the face normal (Brody, Cross & Lindsey 2002, The Physics and Technology
// of Tennis); mu = 0.4 between ball and strings (Cross 2000, Sports Engineering 3:85-97).
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { Quaternion, Vector3 } from "../docs/design/v3/viewer3d/vendor/three.module.min.js";
import { Motion, Rig, strikingSide } from "../docs/design/v3/viewer3d/rig.js";

export const DIR = fileURLToPath(new URL("../content/motion/anim3d/", import.meta.url));
export const BALL_R = 4.2; // cm, the ball stage.js draws
export const COURT = { half: 1188.5, service: 640, singles: 411.5, doubles: 548.5 }; // cm (stage.js)
export const netHeight = (z) => 91.4 + (107 - 91.4) * Math.min(Math.abs(z) / 640, 1); // cm; z from the centre, posts 91.4 cm outside the doubles lines
export const courtOf = (anim, id) => anim.court ?? (id.startsWith("sv.") ? { baseline: 35, centre: -60 } : { baseline: 100, centre: 0 }); // main.js defaults
export const contactNames = ["contact", "volley"];

const add = (a, b, s = 1) => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / len(a));

const G = 9.81, R = 0.0335, KA = (1.21 * Math.PI * R * R) / (2 * 0.0577), CD = 0.507, ALPHA = 0.55, E = 0.81, MU = 0.6, EA = 0.4, MU_S = 0.4;
const BR = BALL_R / 100, DT = 0.001, RPM = Math.PI / 30;

function acc(v, w) {
  const s = len(v), c = cross(w, v), cl = len(c), a = add([0, -G, 0], v, -KA * CD * s);
  return cl > 1e-9 ? add(a, c, (KA * s * s) / (cl * (2.022 + (0.981 * s * s) / (R * cl)))) : a;
}
function rk4(p, v, w, h) {
  const a1 = acc(v, w), v2 = add(v, a1, h / 2), a2 = acc(v2, w), v3 = add(v, a2, h / 2), a3 = acc(v3, w), v4 = add(v, a3, h), a4 = acc(v4, w);
  return [add(p, add(add(v, v4), add(v2, v3), 2), h / 6), add(v, add(add(a1, a4), add(a2, a3), 2), h / 6)];
}
// A ball meeting a surface with normal n that moves at V: the normal relative velocity reverses with restitution e; the
// contact point slides with friction mu until the ball rolls on it (Brody 1984), which sets the spin. The court is
// contact(v, w, up, 0, E, MU); the strings are contact(u, w, n, V, EA, MU_S).
function contact(v, w, n, V, e, mu) {
  const rel = add(v, V, -1), vn = dot(rel, n), jn = -(1 + e) * vn, s = add(add(rel, n, -vn), cross(w, n), -R), sl = len(s);
  const j = Math.min(mu * jn, (sl * ALPHA) / (1 + ALPHA)), d = sl > 1e-9 ? mul(s, 1 / sl) : [0, 0, 0];
  return [add(add(v, n, jn), d, -j), add(w, cross(n, d), j / (ALPHA * R))];
}
// Flight from p, v (m, m/s) with spin w (rad/s) for up to tmax s, or until stop(p, t, bounces): { pts: [{ t, p, v, w }]
// every 1 ms (and at each bounce), bounces: [{ t, p }] }.
export function fly(p, v, w, tmax, stop) {
  const pts = [{ t: 0, p, v, w }], bounces = [];
  for (let t = 0; t < tmax - 1e-9 && bounces.length < 4 && !stop?.(p, t, bounces); ) {
    let h = Math.min(DT, tmax - t), [p1, v1] = rk4(p, v, w, h);
    if (p1[1] < BR && v1[1] < 0) { // meets the court in this step: end the step there and bounce
      h *= Math.max(p[1] - BR, 0) / (p[1] - p1[1]);
      [p1, v1] = rk4(p, v, w, h);
      p1[1] = BR;
      [v1, w] = contact(v1, w, [0, 1, 0], [0, 0, 0], E, MU);
      bounces.push({ t: t + h, p: p1 });
    }
    t += h;
    p = p1;
    v = v1;
    pts.push({ t, p, v, w });
  }
  return { pts, bounces };
}
// The state at time t (linear between samples).
export function stateAt(f, t) {
  const P = f.pts;
  let lo = 0, hi = P.length - 1;
  if (t >= P[hi].t) return P[hi];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (P[mid].t <= t) lo = mid; else hi = mid; }
  const u = (t - P[lo].t) / (P[hi].t - P[lo].t || 1);
  return { t, p: add(P[lo].p, add(P[hi].p, P[lo].p, -1), u), v: add(P[lo].v, add(P[hi].v, P[lo].v, -1), u), w: P[lo].w };
}
// Where (time, state) the flight first crosses the plane x = x0.
function crossing(f, x0) {
  const P = f.pts, i = P.findIndex((s, k) => k > 0 && (P[k - 1].p[0] - x0) * (s.p[0] - x0) <= 0);
  if (i < 0) return null;
  const a = P[i - 1], b = P[i], u = (a.p[0] - x0) / (a.p[0] - b.p[0] || 1);
  return stateAt(f, a.t + u * (b.t - a.t));
}

// Gauss-Newton with a finite-difference Jacobian and step halving (steps at most maxStep long): the x that brings the
// residuals f(x) nearest zero.
function solve(f, x, maxStep = Infinity) {
  let r = f(x), e = dot2(r);
  for (let k = 0; k < 60 && e > 1e-12; k++) {
    const J = x.map((xi, i) => { const d = 1e-6 * Math.max(1, Math.abs(xi)), y = x.slice(); y[i] += d; return f(y).map((ri, j) => (ri - r[j]) / d); });
    const A = J.map((a, i) => J.map((b, j) => dot2(a, b) * (i === j ? 1 + 1e-9 : 1) + (i === j ? 1e-12 : 0)));
    let dx = gauss(A, J.map((a) => -dot2(a, r)));
    const n = Math.sqrt(dot2(dx));
    if (n > maxStep) dx = dx.map((d) => (d * maxStep) / n);
    let s = 1;
    for (; s > 1e-4; s /= 2) {
      const y = x.map((xi, i) => xi + s * dx[i]), ry = f(y), ey = dot2(ry);
      if (ey < e) { x = y; r = ry; e = ey; break; }
    }
    if (s <= 1e-4) break;
  }
  return { x, r, e: Math.sqrt(e) };
}
const dot2 = (a, b = a) => a.reduce((s, ai, i) => s + ai * b[i], 0);
function gauss(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = c + 1; i < n; i++) { const f = M[i][c] / M[c][c]; for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j]; }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}

// Spin in rpm split along the flight: top (+ topspin), side (+ curves left), rifle (about the flight direction).
export function spinParts(v, w) {
  const f = unit([v[0], 0, v[2]]), r = cross(f, [0, 1, 0]), k = 1 / RPM;
  return { rpm: len(w) * k, top: -dot(w, r) * k, side: w[1] * k, rifle: dot(w, f) * k };
}

// Key times of the ball track: the phase chips and the frame samples (rig.js Motion).
export function keyTimes(anim) {
  const f = anim.frames, dt = f ? 1000 / (f.fps * anim.duration_ms) : 0;
  return [...anim.phases.filter((p) => !p.fade_ms).map((p) => p.t), ...(f?.samples ?? []).map((_, i) => (f.t0 ?? 0) + i * dt)].sort((a, b) => a - b);
}

// The ball over the cycle from ball_spec: { at(t) -> [x, y, z] cm | null, hits: [report per hit], segs }.
export function build(anim, id) {
  const S = anim.ball_spec, m = new Motion(anim), rig = new Rig(anim), D = anim.duration_ms / 1000, L = rig.bones.racket;
  const { baseline, centre } = courtOf(anim, id), xn = (baseline + COURT.half) / 100, keys = keyTimes(anim);
  const world = (x, y, z) => [xn + x / 100, y / 100, (centre + z) / 100]; // court cm -> world m
  const court = (p) => [Math.round((p[0] - xn) * 100), Math.round(p[2] * 100 - centre)];
  const pt = (t, node, x, y, z) => (rig.pose(m.at(t)), rig.at(node, x, y, z).toArray().map((c) => c / 100));
  const vel = (t, node, x, y, z) => mul(add(pt(t + 0.01 / D, node, x, y, z), pt(t - 0.01 / D, node, x, y, z), -1), 50); // 10 ms central difference, m/s
  const net = (f) => { const c = crossing(f, xn); return c ? Math.round(c.p[1] * 100 - BALL_R - netHeight(c.p[2] * 100 - centre)) : null; }; // ball bottom over the net, cm
  const km = (v) => +(len(v) * 3.6).toFixed(1), deg = (a) => +((a * 180) / Math.PI).toFixed(1);
  const segs = [], hits = [];
  for (const [k, h] of S.hits.entries()) {
    const tc = anim.phases.find((p) => p.name === h.phase).t, rep = { phase: h.phase, tc };
    // The intended side belongs to the stroke. Never repair a reversed racket by
    // putting the ball on whichever face happens to look toward the target.
    const H = pt(tc, "racket", 0, -L, 0), N = unit(add(pt(tc, "racket", 1, 0, 0), pt(tc, "racket", 0, 0, 0), -1)), V = vel(tc, "racket", 0, -L, 0);
    const T = h.out.target && world(h.out.target[0], 0, h.out.target[1]), n = mul(N, strikingSide(id));
    if (dot(n, T ? add(T, H, -1) : [1, 0, 0]) <= 0) throw Error(`${id} ${h.phase}: reversed striking face`);
    const C = add(H, n, BR);
    let inc;
    if (k === 0 && S.toss) {
      // the toss: from the hand point at release to the contact; without a release, the time its velocity best matches the hand's
      const hold = S.toss.hold ?? [0, -7, 6];
      const toss = (tr) => {
        const P = pt(tr, "hand_l", ...hold), dur = (tc - tr) * D, go = (v) => fly(P, v, [0, 0, 0], dur);
        const sol = solve((v) => add(go(v).pts.at(-1).p, C, -1), add(mul(add(C, P, -1), 1 / dur), [0, (G * dur) / 2, 0])), hv = vel(tr, "hand_l", ...hold);
        return { tr, sol, go, hv, off: len(add(sol.x, hv, -1)) };
      };
      let best = S.toss.release != null ? toss(S.toss.release) : null;
      for (let tr = 0.05; !best || (S.toss.release == null && tr < tc - 0.4 / D); tr += 0.005 / D) { const c = toss(tr); if (!best || c.off < best.off) best = c; }
      const { tr, sol, go, hv } = best, f = go(sol.x);
      const hand = (t) => pt(t, "hand_l", ...hold).map((c) => c * 100);
      const prep = S.toss.bounce; // release, floor contact and catch, in cycle time
      if (prep) {
        const [a, b, c] = prep;
        if (!(0 < a && a < b && b < c && c < tr)) throw Error("invalid preparatory bounce times");
        const A = hand(a), C = hand(c);
        const flight = (t) => {
          const u = (t - a) / (c - a), h = t <= b ? A[1] : C[1], end = t <= b ? a : c;
          // A short gravity arc on either side of the floor impact. Horizontal drift is continuous.
          const v = (t - b) / (end - b);
          return [A[0] + (C[0] - A[0]) * u, BALL_R + v * (h - BALL_R) + 50 * G * D * D * (t - b) * (end - t), A[2] + (C[2] - A[2]) * u];
        };
        segs.push({ t0: 0, t1: a, at: hand }, { t0: a, t1: b, at: flight }, { t0: b, t1: c, at: flight });
      }
      segs.push({ t0: prep?.[2] ?? 0, t1: tr, at: hand });
      inc = { t0: tr, f, end: f.pts.at(-1) };
      Object.assign(rep, { release: +tr.toFixed(4), toss_kmh: km(sol.x), hand_kmh: km(hv), toss_vs_hand_kmh: km(add(sol.x, hv, -1)), apex: Math.round(Math.max(...f.pts.map((s) => s.p[1])) * 100), miss: +(sol.e * 100).toFixed(1) });
    } else {
      const I = h.in, shot = segs.at(-1);
      if (k && (I.from || !(shot && I.t > shot.t0 && I.t <= shot.t1 && I.t < tc &&
          keys.some(t => Math.abs(t - I.t) < 1e-6) && shot.bounces.filter(t => t < I.t).length === 1)))
        throw Error(`${id} ${h.phase}: reply needs one bounce and a key on the preceding flight`);
      const P = k ? mul(shot.at(I.t), .01) : world(...I.from);
      const w = mul(cross(unit([C[0] - P[0], 0, C[2] - P[2]]), [0, 1, 0]), -(I.spin ?? 0) * RPM);
      const Bx = I.bounce == null ? null : world(I.bounce, 0, 0)[0], Tf = I.t != null ? (tc - I.t) * D : null;
      const go = (v) => fly(P, v, w, 8, (p) => p[0] <= C[0]), toC = (f) => crossing(f, C[0]) ?? f.pts.at(-1);
      const bounceX = (v, f) => (f.bounces[0] ?? fly(P, v, w, 8, (p, t, bs) => bs.length > 0).bounces[0] ?? { p: [99] }).p[0];
      let third = (v, f, c) => (Tf != null ? c.t - Tf : I.speed ? len(v) - I.speed / 3.6 : Bx != null ? bounceX(v, f) - Bx : Math.max(...f.pts.map((s) => s.p[1])) - I.apex / 100);
      const res = (v) => { const f = go(v), c = toC(f); return [c.p[1] - C[1], c.p[2] - C[2], third(v, f, c)]; };
      // seed: a ballistic arc through the bounce point (or at the contact) at the given or a typical speed, or over the
      // apex; with a bounce, first solved onto the bounce point at that speed (drag shortens the arc)
      const tgt = Bx != null ? [Bx, BR, P[2] + ((C[2] - P[2]) * (Bx - P[0])) / (C[0] - P[0])] : C, dx = Math.hypot(tgt[0] - P[0], tgt[2] - P[2]);
      const s0 = Tf ? (1.3 * Math.hypot(C[0] - P[0], C[2] - P[2])) / Tf : I.speed ? I.speed / 3.6 : 20;
      const vy = I.apex ? Math.sqrt(2 * G * Math.max(I.apex / 100 - P[1], 0.5)) : null;
      const tf = vy ? (vy + Math.sqrt(Math.max(vy * vy - 2 * G * (tgt[1] - P[1]), 0))) / G : dx / s0;
      let v0 = [(tgt[0] - P[0]) / tf, vy ?? (tgt[1] - P[1] + (G * tf * tf) / 2) / tf, (tgt[2] - P[2]) / tf];
      if (Bx != null) {
        const sp = len(v0), first = (v) => { const b = fly(P, v, w, 8, (p, t, bs) => bs.length > 0).bounces[0]; return b ? [b.p[0] - tgt[0], b.p[2] - tgt[2], len(v) - sp] : [9, 9, 9]; };
        v0 = solve(first, v0, 5).x;
      }
      let sol = solve(res, v0, 5), f = go(sol.x), c = toC(f);
      if (Bx != null && f.bounces[0] && f.bounces[0].t < c.t) { // snap the bounce onto the nearest key
        const tb = tc + (f.bounces[0].t - c.t) / D, tk = keys.reduce((a, b) => (Math.abs(b - tb) < Math.abs(a - tb) ? b : a));
        if (Math.abs(tk - tb) * D < 0.015 && tk < tc) {
          third = (v, f, c) => (c.t - (f.bounces[0]?.t ?? 0) - (tc - tk) * D) * 10;
          const s2 = solve(res, sol.x, 5);
          if (s2.e < 1e-3) { sol = s2; f = go(sol.x); c = toC(f); }
        }
      }
      const t0 = tc - c.t / D, before = f.bounces.filter((b) => b.t < c.t);
      inc = { t0, f, end: c, P };
      Object.assign(rep, { opp: +t0.toFixed(4), in_kmh: km(sol.x), at_contact_kmh: km(c.v), in_spin: I.spin ?? 0, bounces_in: before.length, want_bounce: Bx != null, bounce: before[0] && court(before[0].p), bounce_t: before[0] && +(tc + (before[0].t - c.t) / D).toFixed(4), net_in: net(f), miss: +(sol.e * 100).toFixed(1) });
    }
    // A new feed appears one key early. A reply has no such hold: use the same ball and clock on both sides.
    const prev = segs.at(-1), start = k ? h.in.t : inc.P ? Math.max(inc.t0 - 0.021 / D, 0) : inc.t0;
    if (prev && prev.t1 > start) prev.t1 = start;
    segs.push({ t0: start, t1: tc, at: (t) => stateAt(inc.f, Math.max((t - inc.t0) * D, 0)).p.map((c) => c * 100) });
    // off the strings (the court's slide-or-roll contact with the strings moving at V), then turned toward the target
    const [ov, ow] = contact(inc.end.v, inc.end.w, n, V, EA, MU_S), sp = len(ov), d0 = unit(ov), el0 = Math.asin(d0[1]), az0 = Math.atan2(d0[2], d0[0]);
    const launch = ([de, da]) => {
      const el = el0 + de, az = az0 + da, d = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
      return { d, v: mul(d, sp), w: new Vector3(...ow).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(...d0), new Vector3(...d))).toArray() };
    };
    const turnOf = (d) => Math.acos(Math.min(1, dot(d0, d)));
    let x = [0, 0];
    if (T) { // of the seeds that reach the target, the one nearest the racket's direction
      const land = (x) => { const l = launch(x), b = fly(C, l.v, l.w, 8, (p, t, bs) => bs.length > 0).bounces[0]; return b ? [b.p[0] - T[0], b.p[2] - T[2]] : [9, 9]; };
      let best = null;
      for (const s of [[0, 0], [0.3, 0], [-0.3, 0]]) {
        const r = solve(land, s, 0.1), turn = turnOf(launch(r.x).d), ok = r.e < 0.05;
        if (!best || (ok && (!best.ok || turn < best.turn)) || (!ok && !best.ok && r.e < best.e)) best = { ...r, turn, ok };
      }
      x = best.x;
      rep.target_miss = Math.round(best.e * 100);
    }
    const l = launch(x), after = h.out.after ?? 0.4, far = (p) => Math.abs(p[2] * 100 - centre) > 1200 || Math.abs(p[0] - xn) * 100 > 2000;
    const f = fly(C, l.v, l.w, 8, (p, t, bs) => (bs.length && t > bs[0].t + after) || far(p)), cl = net(f);
    let end = f.pts.at(-1).t;
    if (cl != null && cl < 0) end = crossing(f, xn).t; // into the net: it stops there
    segs.push({ t0: tc, t1: tc + end / D, bounces: f.bounces.map(b => tc + b.t / D),
      at: (t) => stateAt(f, (t - tc) * D).p.map((c) => c * 100) });
    // the turn as the launch's change in elevation (up) and azimuth (left)
    const b = f.bounces[0], sp2 = spinParts(l.v, l.w), ang = turnOf(l.d), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    Object.assign(rep, {
      head_kmh: km(V), out_kmh: km(ov), rpm: Math.round(sp2.rpm), top: Math.round(sp2.top), side: Math.round(sp2.side), rifle: Math.round(sp2.rifle),
      turn: deg(ang), turn_up: deg(x[0]), turn_left: Math.abs(el0) < 1.2 && Math.abs(el0 + x[0]) < 1.2 ? deg(-wrap(x[1])) : null, net_out: cl, lands: b && court(b.p), lands_t: b && +(tc + b.t / D).toFixed(3),
      spin_type: h.out.spin, target: h.out.target ?? null, face: dot(n, N) > 0 ? "forehand" : "backhand", C: C.map((c) => c * 100), n,
    });
    hits.push(rep);
  }
  const at = (t) => { for (const s of segs) if (t >= s.t0 - 1e-9 && t <= s.t1 + 1e-9) return s.at(t); return null; };
  return { at, hits, segs };
}

// Writes the ball of the phases and frame samples (0.1 cm) and the returns' opponent_hit into anim; returns build().
export function apply(anim, id) {
  const b = build(anim, id), f = anim.frames, dt = f ? 1000 / (f.fps * anim.duration_ms) : 0;
  const set = (o, t) => { const p = b.at(t); o.ball = p && p.map((c) => Math.round(c * 10) / 10); };
  for (const p of anim.phases) if (p.fade_ms) p.ball = null; else set(p, p.t);
  (f?.samples ?? []).forEach((s, i) => set(s, (f.t0 ?? 0) + i * dt));
  const ks = [...anim.phases.filter((p) => !p.fade_ms).map((p) => [p.t, p]), ...(f?.samples ?? []).map((s, i) => [(f.t0 ?? 0) + i * dt, s])];
  ks.reduce((a, k) => (k[0] >= a[0] ? k : a))[1].ball = null; // past the last key the viewer holds the ball
  if (b.hits.length > 1) anim.opponent_hit = anim.ball_spec.hits[1].in.t;
  else if (id.startsWith("rt.")) anim.opponent_hit = b.hits[0].opp;
  return b;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const ids = args.includes("--all") ? JSON.parse(fs.readFileSync(DIR + "index.json", "utf8")).map((r) => r.id) : args;
  if (!ids.length) throw new Error("usage: node tools/anim3d-ball.mjs <id>... | --all");
  for (const id of ids) {
    const file = DIR + id + ".json", anim = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!anim.ball_spec) { console.log(`${id}: no ball_spec, skipped`); continue; }
    const b = apply(anim, id);
    fs.writeFileSync(file, JSON.stringify(anim));
    console.log(`${id}: ` + b.hits.map((h) => [
      h.release != null ? `toss ${h.toss_kmh} km/h (hand ${h.hand_kmh}, off by ${h.toss_vs_hand_kmh}) apex ${h.apex}` : `in ${h.in_kmh}>${h.at_contact_kmh} km/h ${h.in_spin} rpm from t ${h.opp}${h.bounce ? ` bounce ${h.bounce} t ${h.bounce_t}` : ""} net +${h.net_in}`,
      `${h.phase} ${h.tc} head ${h.head_kmh} km/h ${h.face}`,
      `out ${h.out_kmh} km/h ${h.rpm} rpm (top ${h.top} side ${h.side} rifle ${h.rifle}) turn ${h.turn} (up ${h.turn_up} left ${h.turn_left}) net +${h.net_out} lands ${h.lands} t ${h.lands_t}${h.target_miss ? ` miss ${h.target_miss}` : ""}${h.miss > 0.5 ? ` IN-MISS ${h.miss}` : ""}`,
    ].join(" | ")).join(" || "));
  }
}
