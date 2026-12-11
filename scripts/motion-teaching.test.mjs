import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { Motion, Rig } from "../docs/design/v3/viewer3d/rig.js";
import { Figure, gripOf } from "../docs/design/v3/viewer3d/figure.js";
import { BALL_R } from "./anim3d-ball.mjs";
import { sdf } from "./anim3d-check.mjs";
import { Quaternion, Vector3 } from "../docs/design/v3/viewer3d/vendor/three.module.min.js";

test("the cap brim ends at the sides but still collides at its cut edge", () => {
  const brim = { brim: { c: [0, 0, 0], a: 20.9, b: 15.2, h: 0.8 } };
  assert.ok(sdf(brim, new Vector3(-0.2, 0, 43.75)) > 28);
  assert.ok(sdf(brim, new Vector3(-0.2, 0, 0)) < 0.3);
  assert.ok(sdf(brim, new Vector3(3, 0, 1)) < 0);
});

const take = (id) => JSON.parse(fs.readFileSync(new URL(`../content/anim3d/${id}.json`, import.meta.url)));
// Bounds here describe the illustrated takes, not targets for a player's joint angles or reach.
test("pinpoint serve: carry the bent racket arm up during the gather, drop, then reach to contact", () => {
  const a = take("sv.pinpoint"), m = new Motion(a), rig = new Rig(a);
  const t = Object.fromEntries(m.phases.map(p => [p.name, p.t]));
  const arm = time => {
    rig.pose(m.at(time));
    const s = rig.at("upper_arm_r",0,0,0), e = rig.at("forearm_r",0,0,0), w = rig.at("hand_r",0,0,0);
    const tip = rig.at("racket",0,-rig.bones.racket-rig.bones.face[0],0);
    return { elbow: e.y-s.y, wrist: w.y-s.y, shaft: tip.y-w.y,
      bend: s.clone().sub(e).angleTo(w.clone().sub(e))*180/Math.PI, toss: rig.at("hand_l",0,0,0).y };
  };
  for (let ms=t.slide*a.duration_ms; ms<=t.trophy*a.duration_ms; ms+=10) {
    const f = arm(ms/a.duration_ms);
    assert.ok(f.elbow > -13 && f.wrist > 10 && f.shaft > 40 && f.bend < 110, `low or prematurely straight arm @ ${ms}`);
  }
  const load=arm(t.trophy), drop=arm(t.drop), hit=arm(t.contact);
  assert.ok(drop.shaft < -35 && load.toss > drop.toss + 20);
  assert.ok(hit.wrist > 50 && hit.bend > 165 && hit.bend < 176);
});
test("each serve gathers the ball with a moving racket and lands on the front foot before the rear leg comes through", () => {
  for (const { id } of take("index").filter(({ id }) => id.startsWith("sv."))) {
    const a = take(id), m = new Motion(a), rig = new Rig(a);
    const phase = name => m.phases.find(p => p.name === name).t;
    rig.pose(m.at(phase("catch")));
    const hand = rig.at("hand_r", 0, 0, 0);
    rig.pose(m.at(phase("ready")));
    assert.ok(hand.distanceTo(rig.at("hand_r", 0, 0, 0)) > 2.5, id);
    assert.ok(rig.at("hand_l", ...a.ball_spec.toss.hold).distanceTo(rig.at("racket", 0, -23, 0)) < 18, id);
    rig.pose(m.at(phase("landing")));
    const left = rig.at("foot_l", 4, -6, 0), right = rig.at("foot_r", 4, -6, 0);
    assert.ok(left.x > a.court.baseline && left.y < 9 && right.y > left.y + 32, id);
    assert.ok(right.x < rig.at("shin_r", 0, 0, 0).x - 14, id);
    assert.ok(rig.at("neck", 0, 0, 0).x > rig.at("pelvis", 0, 0, 0).x + 7, id);
  }
});
test("first volley: the body comes forward; the racket settles relative to the forearm", () => {
  const a = take("sv.serve_volley"), m = new Motion(a), rig = new Rig(a);
  const hit = m.phases.find(p => p.name === "volley").t;
  const faceInForearm = ms => {
    rig.pose(m.at(hit + ms / a.duration_ms));
    return rig.j.forearm_r.getWorldQuaternion(new Quaternion()).invert().multiply(rig.racket.getWorldQuaternion(new Quaternion()));
  };
  rig.pose(m.at(hit));
  assert.ok(rig.at("neck", 0, 0, 0).x > rig.at("pelvis", 0, 0, 0).x + 5);
  assert.ok(faceInForearm(160).angleTo(faceInForearm(300)) < 1 * Math.PI / 180);
});
test("both run-around forehands extend without losing their respective lines; slices travel through rather than bounce up", () => {
  for (const id of ["fh.run_around_ii", "fh.run_around_io", "sl.forehand", "sl.backhand"]) {
    const a = take(id), m = new Motion(a), rig = new Rig(a), hit = m.phases.find(p => p.name === "contact").t;
    rig.pose(m.at(hit));
    if (id.startsWith("fh.")) {
      assert.ok(rig.at("hand_r", 0, 0, 0).distanceTo(rig.at("upper_arm_r", 0, 0, 0)) > 47, id);
      assert.equal(Math.sign(a.ball_spec.hits[0].out.target[1]), id.endsWith("_ii") ? -1 : 1);
    } else {
      const start = rig.at("racket", 0, -rig.bones.racket, 0);
      rig.pose(m.at(m.phases.find(p => p.name === "through").t));
      const travel = rig.at("racket", 0, -rig.bones.racket, 0).sub(start);
      assert.ok(travel.x > 40 && travel.y < 3 && travel.y > -20, id);
    }
  }
});
test("topspin forehand: the open wrist follows the forearm and settles in front of the left flank", () => {
  const a = take("fh.topspin");
  for (const variant of [undefined, "turn_short"]) {
    const m = new Motion(a, variant), rig = new Rig(a);
    const times = Object.fromEntries(m.phases.map(p => [p.name, p.t]));
    const wrist = t => { rig.pose(m.at(t)); return rig.j.chest.worldToLocal(rig.at("hand_l", 0, 0, 0)); };
    const reach = wrist(times.backswing), hit = wrist(times.contact), finish = wrist(times.follow);
    // Chest-local centimetres; this take shows a non-catching finish, not a rule for every forehand.
    assert.ok(reach.x > hit.x + 15 && hit.y > finish.y + 15);
    assert.ok(finish.x > 0 && finish.z < -rig.bones.shoulder && finish.y < -10);
    for (let t = times.backswing; t < 1; t += 0.005) {
      rig.pose(m.at(t));
      const w = rig.at("hand_l", 0, 0, 0), e = rig.at("forearm_l", 0, 0, 0);
      assert.ok(w.clone().sub(e).angleTo(rig.at("hand_l", 0, -8, 0).sub(w)) < Math.PI / 8,
        `free palm breaks away from forearm @ ${t}`);
    }
    assert.ok(wrist(0.85).distanceTo(wrist(1)) < 3, "no second swing after the arm has settled");
  }
});
test("the volley support wrist is within 5 cm of the throat hand's heel when letting go or returning", () => {
  const style = JSON.parse(fs.readFileSync(new URL("../content/figure/flat/style.json", import.meta.url)));
  for (const id of ["vo.forehand", "vo.backhand", "vo.drop_volley", "vo.half_volley"]) {
    const a = take(id), m = new Motion(a), rig = new Rig(a);
    const fig = new Figure(rig, style, gripOf(a, id), { color: 0, opacity: 0.5 });
    const keys = [...a.phases.filter((p) => !p.fade_ms), ...a.frames.samples.map((s, i) => ({
      t: (a.frames.t0 ?? 0) + i * 1000 / (a.frames.fps * a.duration_ms), hand_l: s.hand_l,
    }))].filter((k) => k.hand_l).sort((a, b) => a.t - b.t);
    let changes = 0;
    for (let i = 1; i < keys.length; i++) {
      if (keys[i].hand_l === keys[i - 1].hand_l) continue;
      rig.pose(m.at(keys[i].t));
      const heel = fig.holds.throat.heel.clone().applyMatrix4(rig.racket.matrixWorld);
      assert.ok(rig.at("hand_l", 0, 0, 0).distanceTo(heel) < 5, `${id} @ ${keys[i].t}`);
      changes++;
    }
    assert.ok(changes > 0, id);
  }
});
test("the forehand volley settles both hands; the half volley still lifts through the bounce", () => {
  for (const id of ["vo.forehand","vo.half_volley"]) {
    const a=take(id), m=new Motion(a), rig=new Rig(a), hit=m.phases.find(p=>p.name==="contact").t;
    const wrist=(side,ms)=>{
      rig.pose(m.at(hit+ms/a.duration_ms));
      return rig.j.chest.worldToLocal(rig.at(`hand_${side}`,0,0,0));
    };
    if (id==="vo.forehand") {
      assert.ok(wrist("r",80).distanceTo(wrist("r",200))<2.5);
      assert.ok(wrist("l",80).distanceTo(wrist("l",200))<8);
    } else {
      assert.ok(wrist("r",160).y>wrist("r",0).y+1.5);
      assert.ok(wrist("r",0).distanceTo(wrist("r",120))>5);
    }
  }
});
test("each serve dribbles once, catches, then tosses the same ball", () => {
  for (const { id } of take("index").filter(({ id }) => id.startsWith("sv."))) {
    const anim = take(id), m = new Motion(anim), rig = new Rig(anim), toss = anim.ball_spec.toss;
    const [a, b, c] = toss.bounce, y = (t) => m.at(t).ball.y;
    assert.ok(0 < a && a < b && b < c && c < toss.release, id);
    for (const t of [0, a, c, (c + toss.release) / 2]) {
      const p = m.at(t); rig.pose(p);
      assert.ok(p.ball.distanceTo(rig.at("hand_l", ...toss.hold)) < 2, id);
    }
    assert.ok(Math.abs(y(b) - BALL_R) < 0.1);
    for (let i = 1; i <= 25; i++) {
      assert.ok(y(a + (b - a) * (i - 1) / 25) > y(a + (b - a) * i / 25));
      assert.ok(y(b + (c - b) * (i - 1) / 25) < y(b + (c - b) * i / 25));
    }
  }
});

test("pinpoint rear foot closes the stance; split step clears the floor and lands", () => {
  function feet(id, names) {
    const a = take(id), m = new Motion(a), rig = new Rig(a);
    return names.map((name) => {
      rig.pose(m.at(m.phases.find((p) => p.name === name).t));
      return ["l", "r"].map((s) => rig.at(`foot_${s}`, 5.5, -6.5, 0));
    });
  }
  const [[l, r], [l1, r1]] = feet("sv.pinpoint", ["ready", "trophy"]);
  assert.ok(r1.x - r.x > 30 && Math.abs(l1.x - l.x) < 6);
  assert.ok(l.x - r.x > 40 && l1.x - r1.x < 16);
  const [load, hop, land] = feet("fw.split_step", ["load", "hop", "land"]);
  for (let s = 0; s < 2; s++) assert.ok(hop[s].y > Math.max(load[s].y, land[s].y) + 10);
});

test("gaze stays on contact, releases toward the court, reacquires the volley even when scrubbing backwards", () => {
  const a = take("sv.serve_volley"), m = new Motion(a);
  for (const name of ["volley", "contact"]) {
    const t = m.phases.find((p) => p.name === name).t, dt = 1 / a.duration_ms;
    assert.equal(m.at(t + 300 * dt).courtWeight, 1);
    const held = m.at(t + 50 * dt);
    assert.equal(held.courtWeight, 0);
    assert.ok(held.gaze.distanceTo(m.at(t).ball) < 0.01);
    const before = m.at(t - 20 * dt);
    assert.equal(before.gaze, before.ball);
    assert.equal(before.courtWeight, 0);
  }
  assert.equal(new Motion(take("fw.split_step")).at(0.5).gaze, null);
});
