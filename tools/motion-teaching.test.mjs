import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { Motion, Rig } from "../docs/design/v3/viewer3d/rig.js";
import { Figure, gripOf } from "../docs/design/v3/viewer3d/figure.js";
import { BALL_R, COURT, netHeight } from "./anim3d-ball.mjs";
import { sdf } from "./anim3d-check.mjs";
import { Quaternion, Vector3 } from "../docs/design/v3/viewer3d/vendor/three.module.min.js";

test("the cap brim ends at the sides but still collides at its cut edge", () => {
  const brim = { brim: { c: [0, 0, 0], a: 20.9, b: 15.2, h: 0.8 } };
  assert.ok(sdf(brim, new Vector3(-0.2, 0, 43.75)) > 28);
  assert.ok(sdf(brim, new Vector3(-0.2, 0, 0)) < 0.3);
  assert.ok(sdf(brim, new Vector3(3, 0, 1)) < 0);
});

const take = (id) => JSON.parse(fs.readFileSync(new URL(`../content/motion/anim3d/${id}.json`, import.meta.url)));
test("free-hand holds survive scrubbing, matching timestamps, and a variant without frame samples", () => {
  const pose = {root:[0,0,0]}, phases = [{name:"ready",t:0,pose,hand_l:"throat"}, {name:"finish",t:1,pose}];
  const a = {duration_ms:1000, phases, frames:{t0:0,fps:2,samples:[{...pose,hand_l:"handle"},{...pose,hand_l:"relaxed"}]},
    variants:{base:{phases},open:{phases:phases.map(({hand_l,...p})=>p)}}};
  const m = new Motion(a);
  assert.deepEqual([.6,.1,.5,0].map(t=>m.freeHandAt(t)),["relaxed","handle","relaxed","handle"]);
  assert.equal(new Motion(a,"base").freeHandAt(.5),"throat");
  assert.equal(new Motion(a,"open").freeHandAt(.5),"relaxed");
});
test("drop-shot flight marks are on the outgoing net plane and first bounce, not poses of the wrist",()=>{
  const a=take("dr.forehand"), m=new Motion(a), phase=n=>m.phases.find(p=>p.name===n), net=phase("net_cross"), bounce=phase("first_bounce");
  assert.ok(phase("contact").t<net.t && net.t<bounce.t);
  const cross=m.at(net.t).ball.clone(), land=m.at(bounce.t).ball.clone(), netX=a.court.baseline+COURT.half;
  assert.ok(Math.abs(cross.x-netX)<1 && cross.y-BALL_R>netHeight(cross.z-a.court.centre));
  assert.ok(Math.abs(land.y-BALL_R)<.1 && Math.abs(land.x-netX-200)<2);
  for (const dt of [-.04,.04]) assert.ok(m.at(bounce.t+dt*1000/a.duration_ms).ball.y>land.y+5);
});
test("first volley preserves the accepted legs at impact; its next split is a new airborne event",()=>{
  const a=take("vo.first_recovery"), parent=take("vo.forehand"), m=new Motion(a), r=new Rig(a);
  for(const name of ["step","contact","follow","settle"]){
    const orig=parent.phases.find(p=>p.name===name),copy=a.phases.find(p=>p.name===name);
    assert.deepEqual(copy.pose,orig.pose);
    assert.ok(Math.abs(copy.t*a.duration_ms-orig.t*parent.duration_ms)<.01);
  }
  for(const [name,air] of [["guard",false],["hop",true],["land",false]]){
    r.pose(m.at(m.phases.find(k=>k.name===name).t));
    for(const side of ["r","l"]){const y=r.at("foot_"+side,0,-6,0).y;assert.ok(air?y>7:y<2.1,`${name} ${side}`);}
  }
});
test("both lobs rise forward and recover before the ball lands",()=>{
  for (const [id,side] of [["lb.forehand",1],["lb.backhand",-1]]) {
    const a=take(id),m=new Motion(a),r=new Rig(a),time=n=>m.phases.find(k=>k.name===n).t;
    const p=n=>m.at(time(n));
    const head=n=>{r.pose(p(n));return r.at("racket",0,-r.bones.racket,0)};
    const before=head("forward"),hit=head("contact"),finish=head("follow");
    assert.ok(hit.y>before.y+25 && hit.x>before.x+45 && finish.y>hit.y+90 && finish.x>hit.x,id);
    assert.ok(side*(hit.z-p("contact").root.z)>70,id);
    const origin=p("contact").root.clone(), net=p("net_cross").ball.clone(), bounce=p("first_bounce").ball.clone();
    for(const [name,distance] of [["adjust",25],["guard",65]]){
      const pose=p(name);
      assert.ok(pose.root.distanceTo(origin)>distance && pose.ball.y>200,id);
    }
    assert.equal(m.freeHandAt(time("guard")),"throat");
    assert.ok(time("adjust")<time("net_cross") && time("net_cross")<time("guard") && time("guard")<time("first_bounce"),id);
    assert.ok(Math.abs(net.x-a.court.baseline-COURT.half)<1 && net.y>500,id);
    assert.ok(Math.abs(bounce.y-BALL_R)<.1 && Math.abs(bounce.x-net.x-a.ball_spec.hits[0].out.target[0])<1,id);
  }
});
test("adjustment steps shorten on the incoming feed",()=>{
  const f=take("fw.adjust"),r=new Rig(f),motion=new Motion(f);
  const at=(s,t)=>{r.pose(motion.at(t*1000/f.duration_ms));return r.at("foot_"+s,0,0,0);};
  const reach=at("r",1.353).z-at("r",.56).z;
  const steps=[["l",2.08,2.38],["r",2.33,2.63],["l",2.60,2.88],["r",2.85,3.10]].map(([side,a,b])=>at(side,b).z-at(side,a).z);
  assert.ok(reach>steps[0]*2 && steps.every((d,i)=>d>5 && (!i||d<steps[i-1])),String(steps));
  for(let t=2.635;t<2.83;t+=.005)assert.ok(at("r",t).distanceTo(at("r",2.635))<1);
  const end=motion.at(f.phases.find(k=>k.name==="set").t);
  assert.ok(end.ball && end.ball.distanceTo(end.root)<90 && end.ball.z>end.root.z+30);
});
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
test("both slices travel through rather than bounce up", () => {
  for (const id of ["sl.forehand", "sl.backhand"]) {
    const a = take(id), m = new Motion(a), rig = new Rig(a), hit = m.phases.find(p => p.name === "contact").t;
    rig.pose(m.at(hit));
    const start = rig.at("racket", 0, -rig.bones.racket, 0);
    rig.pose(m.at(m.phases.find(p => p.name === "through").t));
    const travel = rig.at("racket", 0, -rig.bones.racket, 0).sub(start);
    assert.ok(travel.x > 40 && travel.y < 3 && travel.y > -20, id);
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
  const style = JSON.parse(fs.readFileSync(new URL("../content/media/figure/flat/style.json", import.meta.url)));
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
      const faceAt = t => { rig.pose(m.at(t)); return rig.j.forearm_r.getWorldQuaternion(new Quaternion()).invert().multiply(rig.racket.getWorldQuaternion(new Quaternion())); };
      assert.ok(faceAt(hit+80/a.duration_ms).angleTo(faceAt(m.phases.find(p=>p.name==="settle").t)) < 5*Math.PI/180);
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

test("the bounce leaves a moving palm, not a bent wrist holding still above the ball", () => {
  for (const { id } of take("index").filter(({ id }) => id.startsWith("sv."))) {
    const a = take(id), m = new Motion(a), rig = new Rig(a);
    const { hold, bounce: [release, floor, caught] } = a.ball_spec.toss;
    const hand = t => { rig.pose(m.at(t)); return rig.at("hand_l", ...hold); };
    const dt = 1 / a.duration_ms, downTime = (floor - release) * a.duration_ms / 1000;
    const leaving = (BALL_R - hand(release).y) / downTime + 490.5 * downTime;
    const pushing = (hand(release + dt).y - hand(release - dt).y) * 500;
    assert.ok(leaving < 0 && Math.abs(leaving - pushing) < 30, `${id}: ball/hand release velocity (cm/s)`);
    for (let t = 0; t <= caught; t += 5 * dt) {
      rig.pose(m.at(t));
      const wrist = rig.at("hand_l", 0, 0, 0);
      assert.ok(wrist.clone().sub(rig.at("forearm_l", 0, 0, 0)).angleTo(rig.at("hand_l", 0, -8, 0).sub(wrist)) < Math.PI / 8, id);
    }
  }
});

test("forehand volley: left hand unfolds progressively; the right shoe rolls off before gathering", () => {
  const a = take("vo.forehand"), m = new Motion(a), rig = new Rig(a);
  const at = ms => {
    rig.pose(m.at(ms / a.duration_ms));
    return { hand: rig.j.chest.worldToLocal(rig.at("hand_l", 0, 0, 0)),
      heel: rig.at("foot_r", -3, -6.5, 0), toe: rig.at("foot_r", 15, -6.5, 0) };
  };
  const plant = at(600), step = at(850), hit = at(1100), finish = at(1300);
  assert.ok(plant.toe.distanceTo(step.toe) < 2 && step.toe.y < 2);
  assert.ok(hit.heel.y > hit.toe.y + 4 && finish.toe.x > hit.toe.x + 15);
  assert.ok(plant.hand.z > step.hand.z && step.hand.z > hit.hand.z && hit.hand.z < -25);
  for (let ms = 500; ms < 1350; ms += 10) assert.ok(at(ms).hand.distanceTo(at(ms + 10).hand) < 4, `support hand jumps @ ${ms}`);
});

test("the forehand volley drives off a bent right knee before the trailing leg folds", () => {
  const a = take("vo.forehand"), m = new Motion(a), rig = new Rig(a);
  const phase = name => m.phases.find(p => p.name === name).t;
  const angle = t => {
    rig.pose(m.at(t));
    const hip = rig.at("thigh_r", 0, 0, 0), knee = rig.at("shin_r", 0, 0, 0), ankle = rig.at("foot_r", 0, 0, 0);
    return hip.sub(knee).angleTo(ankle.sub(knee)) * 180 / Math.PI;
  };
  const step = phase("step"), hit = phase("contact"), follow = phase("follow");
  assert.ok(angle(hit) > angle(step) + 15, "right knee folds before the punch");
  assert.ok(angle(follow) < angle(hit) - 15, "trailing leg does not gather after the punch");
  for (let t = step; t <= follow; t += 5 / a.duration_ms) {
    assert.ok(angle(t) < 170, "right knee locks in extension");
    const offset = rig.at("shin_r", 0, 0, 0).z - rig.at("thigh_r", 0, 0, 0).z;
    assert.ok(Math.abs(offset) < 0.65 * rig.bones.thigh, "right knee sweeps too far sideways");
  }
});

test("the right knee bends toward the toe without flipping between keys", () => {
  for (const [id, start, end] of [
    ["oh.bounce", 0, 500], ["dr.backhand", 0, 800], ["lb.backhand", 0, 740], ["oh.retreat", 360, 980],
  ]) {
    const a = take(id), m = new Motion(a), rig = new Rig(a);
    let previous;
    for (let ms = start; ms <= end; ms += 5) {
      rig.pose(m.at(ms / a.duration_ms));
      const hip = rig.at("thigh_r", 0, 0, 0), ankle = rig.at("foot_r", 0, 0, 0);
      const toe = rig.at("foot_r", 1, 0, 0).sub(ankle);
      const pole = rig.at("shin_r", 0, 0, 0).sub(hip).projectOnPlane(ankle.sub(hip));
      assert.ok(pole.dot(toe) > 0, `${id}: backward knee at ${ms} ms`);
      if (previous) assert.ok(pole.angleTo(previous) < Math.PI / 30, `${id}: knee flip at ${ms} ms`);
      previous = pole;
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
