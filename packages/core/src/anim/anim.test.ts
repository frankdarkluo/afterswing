import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { figureSvg, phaseAt, poseAt, VIEW, type Anim } from "./anim.ts";
import { themed } from "./rig.ts";

const anim: Anim = JSON.parse(readFileSync(new URL("../../../../content/anim/fh.topspin.json", import.meta.url), "utf8"));
const style = themed(JSON.parse(readFileSync(new URL("../../../../content/figure/flat/style.json", import.meta.url), "utf8")), "light");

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
