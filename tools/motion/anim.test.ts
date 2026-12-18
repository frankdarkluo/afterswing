import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { figureSvg, frameOf, phaseAt, poseAt, VIEW, type Anim } from "./anim.ts";
import { drawClock, type Clock } from "./clock.ts";
import { drawFigure, extent, hands, themed, toeX } from "./rig.ts";

const load = (id: string): Anim => JSON.parse(readFileSync(new URL(`../../content/motion/anim/${id}.json`, import.meta.url), "utf8"));
const anim = load("fh.topspin");
const serves = ["sv.flat", "sv.slice", "sv.kick"].map(load);
const phase = (a: Anim, name: string) => a.phases.find((p) => p.name === name)!;
const style = themed(JSON.parse(readFileSync(new URL("../../content/media/figure/flat/style.json", import.meta.url), "utf8")), "light");

test("pose at each phase time equals the phase pose", () => {
  for (const p of anim.phases.filter((x) => !x.fade_ms)) {
    const f = poseAt(anim, p.t);
    assert.deepEqual(f.pose, p.pose);
    assert.deepEqual(f.ball, p.ball);
    assert.equal(phaseAt(anim, p.t).name, p.name);
  }
});

test("the follow-through holds, then crossfades into the ready pose instead of swinging back", () => {
  const [ready, follow, recover] = ["ready", "follow", "recover"].map((n) => anim.phases.find((p) => p.name === n)!);
  assert.deepEqual(recover.pose, ready.pose, "the recovery card repeats the ready pose");
  const draw = (t: number) => figureSvg(anim, t, { style });
  const fade = recover.fade_ms! / anim.duration_ms;
  for (const t of [follow.t + 0.01, recover.t - fade - 0.001]) assert.equal(draw(t), draw(follow.t));
  assert.equal(draw(recover.t - fade / 2), `<g opacity="0.500">${draw(follow.t)}</g><g opacity="0.500">${draw(0)}</g>`);
  assert.equal(phaseAt(anim, 0.99).name, "follow", "the phase bar has no recovery step");
});

test("an in-between key shapes the motion but is not a step of the phase bar", () => {
  for (const s of serves) {
    const k = s.phases.find((p) => p.inbetween);
    assert.ok(k, "each serve has its upswing in-between key");
    assert.deepEqual(poseAt(s, k.t).pose, k.pose);
    assert.notEqual(phaseAt(s, k.t).name, k.name);
  }
});

test("variant adds its deltas at the phase times", () => {
  const p = anim.phases.find((x) => x.name === "backswing")!;
  const d = anim.variants!.turn_short.deltas.backswing as { turn: { torso: number; pelvis: number } };
  const f = poseAt(anim, p.t, "turn_short").pose;
  assert.equal(f.turn.torso, p.pose.turn.torso + d.turn.torso);
  assert.equal(f.turn.pelvis, p.pose.turn.pelvis + d.turn.pelvis);
  assert.ok(d.turn.torso < 0 && d.turn.pelvis < 0, "turn_short reduces shoulder and hip turn");
});

test("joints never overshoot the neighbouring phases", () => {
  // Feet are left out: a stepping foot lifts above both phases on purpose.
  const leaves = (v: unknown, out: number[] = []): number[] => {
    if (typeof v === "number") out.push(v);
    else if (v && typeof v === "object") for (const x of Object.values(v)) leaves(x, out);
    return out;
  };
  const joints = (pose: Anim["phases"][number]["pose"]) => leaves({ ...pose, feet: null });
  const ph = anim.phases;
  for (let i = 0; i < ph.length - 1; i++) {
    const a = joints(ph[i].pose), b = joints(ph[i + 1].pose);
    for (let k = 1; k < 10; k++) {
      const v = joints(poseAt(anim, ph[i].t + ((ph[i + 1].t - ph[i].t) * k) / 10).pose);
      v.forEach((x, j) => assert.ok(x >= Math.min(a[j], b[j]) - 1e-9 && x <= Math.max(a[j], b[j]) + 1e-9));
    }
  }
});

test("mirror flips every x about the middle of the view", () => {
  const xs = (svg: string) => [...svg.matchAll(/ (?:x1|x2|cx)="([-\d.]+)"/g)].map((m) => Number(m[1]));
  const mid = VIEW[0] + VIEW[2] / 2;
  const plain = xs(figureSvg(anim, 0.4, { style })), mirrored = xs(figureSvg(anim, 0.4, { style, mirror: true }));
  assert.ok(plain.length > 10 && mirrored.length === plain.length);
  plain.forEach((x, i) => assert.ok(Math.abs(mirrored[i] - (2 * mid - x)) < 0.11));
});

// The two top corners of VIEW, in front of a native (net to the right) player and behind him, and the clock inset there.
const [front, back, top] = [VIEW[0] + VIEW[2] - 37, VIEW[0] + 37, VIEW[1] + 37];
const kick: Clock = { toss: 11, brush: "kick" };
const inset = (x: number, y: number, mirror?: boolean) => `<g transform="translate(${x} ${y})">${drawClock(kick, style, { mirror })}</g>`;
const fig = (a: Anim, t: number, o: Partial<Parameters<typeof figureSvg>[2]> = {}) => figureSvg(a, t, { style, ...o });

test("an anim's clock is drawn by the clock option, once and under the figure, in the top corner in front", () => {
  const serve: Anim = JSON.parse(JSON.stringify({ ...anim, clock: kick })); // the JSON field as a file gives it
  for (const t of [0.4, 0.99]) { // 0.99: inside the crossfade into the ready pose
    assert.equal(fig(serve, t), fig(anim, t), "no option, no clock");
    assert.equal(fig(anim, t, { clock: true }), fig(anim, t), "no clock in the anim, nothing drawn");
    assert.equal(fig(serve, t, { clock: true }), inset(front, top) + fig(anim, t));
    assert.equal(fig(serve, t, { clock: true, top: true }), inset(front, top + 68) + fig(anim, t, { top: true }), "below the top view");
  }
});

test("a mirrored set is drawn mirrored and a left-hander's mirror undoes it; the clock turns with the hand only", () => {
  const set: Anim = JSON.parse(JSON.stringify({ ...anim, mirrored: true, clock: kick }));
  for (const t of [0.2, 0.4, 0.99]) {
    assert.equal(fig(set, t), fig(anim, t, { mirror: true }));
    assert.equal(fig(set, t, { mirror: true }), fig(anim, t));
    const turn = { top: true, variant: "turn_short" };
    assert.equal(fig(set, t, turn), fig(anim, t, { ...turn, mirror: true }), "the top view mirrors with the figure");
    // the clock stays in front of the player: a right-hander's in the set as filmed, a left-hander's with the mirror
    assert.equal(fig(set, t, { clock: true }), inset(back, top) + fig(anim, t, { mirror: true }));
    assert.equal(fig(set, t, { clock: true, mirror: true }), inset(front, top, true) + fig(anim, t));
  }
  assert.match(fig(set, 0.4, { clock: true, mirror: true }), /<circle cx="10" cy="-17.3" r="9"/, "a left-hander's kick toss is at 1");
  assert.ok(fig({ ...anim, clock: kick }, 0.4, { clock: true, mirror: true }).startsWith(inset(back, top, true)), "a left-hander's native set");
});

test("an anim's frame replaces VIEW, and the insets move with its top corner", () => {
  assert.equal(frameOf(anim), VIEW);
  const serve: Anim = { ...anim, frame: [-130, -320, 300, 330], clock: { toss: 12, brush: "flat" } };
  assert.match(figureSvg(serve, 0, { style, clock: true }), new RegExp(`^<g transform="translate\\(${-130 + 300 - 37} ${-320 + 37}\\)">`));
});

test("racket_arm l puts the racket in the far hand", () => {
  const pose = structuredClone(anim.phases[0].pose);
  Object.assign(pose.angles, { upper_arm_l: 90, forearm_l: 90, hand_l: 90, racket: 90, upper_arm_r: 270, forearm_r: 270, hand_r: 270 });
  const top = (o = {}) => extent(drawFigure(pose, null, style, o))[1]; // SVG y down: smaller is higher
  assert.ok(top({ racketArm: "l" }) < top() - 40, "the racket rises above the raised far arm");
  assert.throws(() => drawFigure({ ...pose, hold_l: -6 }, null, style, { racketArm: "l" }), /hold_l/);
});

test("a serve holds the ball in the far hand from the first phase until the toss lets it go upward", () => {
  for (const s of serves) {
    const toss = phase(s, "toss"), held = (t: number) => hands(poseAt(s, t).pose).l;
    assert.ok(held(toss.t)[1] - held(0)[1] > 100, "the hand carries it from the hip to above the head");
    for (let t = 0; t < toss.t; t += 0.005) {
      const { pose, ball } = poseAt(s, t), hand = hands(pose).l;
      // it leaves the hand only as the toss arc, run back in time, rises out of it, a frame or so before the toss phase
      if (t < toss.t - 0.05) assert.deepEqual(ball, hand, `t ${t}`);
      else assert.ok(ball[1] >= hand[1], `t ${t}`);
    }
  }
});

test("a tossed ball flies one gravity arc through the toss and contact keyframes, as high as the highest ball between", () => {
  for (const s of serves) {
    const [toss, hit] = [phase(s, "toss"), phase(s, "contact")], n = 60;
    const b = Array.from({ length: n + 1 }, (_, j) => poseAt(s, toss.t + ((hit.t - toss.t) * j) / n).ball);
    [[b[0], toss.ball], [b[n], hit.ball]].forEach(([p, q]) => assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-9));
    // x linear in time, y quadratic and falling back (no straight segments with a corner at a keyframe)
    for (let j = 2; j <= n; j++) {
      assert.ok(Math.abs(b[j][0] - 2 * b[j - 1][0] + b[j - 2][0]) < 1e-9);
      assert.ok(Math.abs(b[j][1] - 2 * b[j - 1][1] + b[j - 2][1] - (b[2][1] - 2 * b[1][1] + b[0][1])) < 1e-9);
    }
    assert.ok(b[2][1] - 2 * b[1][1] + b[0][1] < 0, "gravity");
    const top = Math.max(...s.phases.filter((p) => p.t > toss.t && p.t < hit.t).map((p) => p.ball[1]));
    assert.ok(Math.abs(Math.max(...b.map((p) => p[1])) - top) < 0.5, `peak at ${top}`);
    const after = poseAt(s, (hit.t + phase(s, "follow").t) / 2).ball, mid = hit.ball.map((x, i) => (x + phase(s, "follow").ball[i]) / 2);
    assert.ok(Math.hypot(after[0] - mid[0], after[1] - mid[1]) < 1e-9, "then straight on");
  }
});

test("a layer switch crossfades in the middle fifth of its interval only", () => {
  let switches = 0;
  for (const s of [...serves, load("bh.one_handed")]) {
    const ph = s.phases.filter((p) => !p.fade_ms);
    for (let i = 0; i + 1 < ph.length; i++)
      for (const k of ["r", "l"] as const) {
        const a = ph[i].pose.layer![k]!, b = ph[i + 1].pose.layer![k]!;
        if (a === b) continue;
        switches++;
        const at = (u: number) => poseAt(s, ph[i].t + (ph[i + 1].t - ph[i].t) * u).pose.layer![k]!;
        for (const u of [0.02, 0.2, 0.39]) assert.equal(at(u), a, `${ph[i].name} ${k} ${u}`);
        for (const u of [0.61, 0.8, 0.98]) assert.equal(at(u), b, `${ph[i].name} ${k} ${u}`);
        assert.ok(Math.abs(at(0.5) - (a + b) / 2) < 1e-9);
      }
  }
  assert.ok(switches > 0);
});

test("a heel lifting about a planted toe does not hop, a step does", () => {
  const steps = (r: number[]) => { // the right foot from flat at x = 0 to r, over the first two phases
    const a: Anim = structuredClone({ ...anim, phases: anim.phases.slice(0, 2), variants: undefined });
    a.phases[0].pose.feet.r = [0, 0];
    a.phases[1].pose.feet.r = r as Anim["phases"][number]["pose"]["feet"]["r"];
    return Math.max(...Array.from({ length: 19 }, (_, j) => poseAt(a, (a.phases[1].t * (j + 1)) / 20).pose.feet.r[2] ?? 0));
  };
  const d = toeX([0, 0]) - toeX([0, 10]); // the ankle moves this far forward as the heel lifts 10 about the toe
  assert.ok(d > 5);
  assert.ok(steps([d, 10]) < 1e-9);
  assert.ok(steps([0, 10]) === 0, "a heel lifting over a still ankle");
  assert.ok(steps([30, 0]) > 8, "a step");
});
