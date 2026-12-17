import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = file => readFileSync(new URL(file, root), "utf8");
const {categories, media} = JSON.parse(read("content/wiki.json"));
const cards = Object.values(categories).flat();
const get = id => cards.find(p => p.id === id);

test("the card poster is inside its clip and both mobile themes include every linked video",()=>{
  const native=read("apps/app/src/techniqueFilms.ts")
  const expected=new Set()
  for(const card of cards.filter(c=>c.anim)){
    const {id,anim,closeup}=card, meta=media[id]
    const take=JSON.parse(read(`content/anim3d/${anim.id}.json`))
    const phase=take.phases.find(p=>p.name===anim.phase)
    assert.ok(phase && !phase.fade_ms,id)
    const seconds=Number((phase.t*take.duration_ms/1000).toFixed(4))
    assert.ok(seconds>=closeup.seconds[0] && seconds<=closeup.seconds.at(-1),id)
    for(const film of [meta.flatId??anim.id,meta.alternate?.id].filter(Boolean)){
      for(const theme of ["light","dark"])expected.add(`../../../docs/design/v3/flat/${film}-${theme}.mp4`)
    }
  }
  assert.deepEqual(new Set([...native.matchAll(/require\('([^']+)'\)/g)].map(m=>m[1])),expected)
  assert.equal(media["bh-23"].alternate.id,"sl.backhand")
  assert.equal(media["dr-04"].flatId,"dr-04")
})

test("13 real lists, one canonical card per ID and no dangling related links", () => {
  const ids = new Set(cards.map(p => p.id));
  assert.equal(ids.size, cards.length);
  assert.equal(ids.size,120);
  assert.equal(Object.keys(categories).length,13);
  for (const [cat, rows] of Object.entries(categories)) {
    assert.ok(rows.length);
    for (const p of rows) {
      assert.equal(p.id.slice(0,2),cat);
      assert.ok(p.related.every(id => ids.has(id)),p.id);
    }
  }
  assert.deepEqual(["fh","bh","sv"].map(k=>categories[k].length),[23,23,23]);
  assert.ok(get("rt-05").tags.includes("vo.approach"));
});

test("teaching clips and their comparisons use only active strokes and training tags", () => {
  const active = new Set(JSON.parse(read("content/anim3d/index.json")).map(a => a.id));
  const tags = new Set(Object.values(JSON.parse(read("content/training-tags.json"))).flatMap(c => Object.keys(c.tags)));
  assert.equal(active.size,42);
  for (const {id,anim,tags: linked} of cards) {
    assert.ok(linked.every(tag => tags.has(tag)), id);
    if (anim) assert.ok(active.has(anim.id), id);
    if (media[id].alternate) assert.ok(active.has(media[id].alternate.id), id);
  }
});

test("run-around practice isolates spacing and recovery instead of comparing shot directions", () => {
  for (const [id,stroke,phases] of [
    ["fh-19","fw.adjust",["step2","adjust1","adjust2","set"]],
    ["fh-20","fw.recovery",["finish","back","shuffle","land"]],
  ]) {
    assert.equal(get(id).anim.id,stroke);
    assert.deepEqual(get(id).closeup.phases,phases);
    assert.equal(media[id].alternate,undefined);
  }
});

test("lob lessons use two hitting sides, one real flight and a return to guard", () => {
  assert.deepEqual(categories.lb.map(p => p.id),["lb-01","lb-02","lb-03","lb-04","lb-05"]);
  assert.deepEqual(categories.lb.map(p => p.anim.id),[
    "lb.forehand","lb.backhand","lb.backhand","lb.forehand","lb.forehand",
  ]);
  for (const p of categories.lb) {
    assert.ok(p.tags.includes(p.anim.id),p.id);
    assert.equal(media[p.id].alternate,undefined);
  }
  assert.equal(media["lb-04"].flatId,"lb-04");
  assert.equal(get("lb-04").anim.phase,"net_cross");
  assert.ok(get("lb-04").closeup.parts.includes("ball"));
  assert.deepEqual(get("lb-04").closeup.phases,["contact","net_cross","first_bounce"]);
  assert.deepEqual(get("lb-05").closeup.phases,["contact","follow","adjust","guard"]);
});

test("drop shots switch sides on the same teaching interval using each take's own clock", () => {
  for (const [id,phases] of [["dr-01",["unit_turn","backswing"]],["dr-02",["forward","contact"]]]) {
    const card = get(id), other = media[id].alternate;
    assert.equal(card.anim.id,"dr.forehand");
    assert.equal(other.id,"dr.backhand");
    assert.ok(other.video && other.poster,id);
    for (const [stroke,clip] of [[card.anim.id,card.closeup],[other.id,other]]) {
      const take = JSON.parse(read(`content/anim3d/${stroke}.json`));
      assert.deepEqual(clip.phases,phases);
      for (const [i,name] of phases.entries()) {
        const phase = take.phases.find(p => p.name === name);
        assert.ok(Math.abs(clip.seconds[i]*1000-phase.t*take.duration_ms) < 0.1,`${stroke} ${name}`);
      }
    }
  }
});

test("approach clips carry the first volley into its finish, not the hidden loop reset", () => {
  assert.deepEqual(get("sv-22").closeup.phases,["landing","run","split","step","volley"]);
  assert.deepEqual(get("sv-23").closeup.phases,["split","step","volley","volley_settle","net_ready"]);
  assert.deepEqual(get("sl-05").closeup.phases,["contact","step","run","split","volley","volley_settle","guard"]);
  for (const id of ["sv-22","sv-23","sl-05"]) {
    const card = get(id);
    assert.equal(card.anim.id,id === "sl-05" ? "sl.approach" : "sv.serve_volley");
    assert.match(card.closeup.caption,id === "sl-05" ? /反手截击/ : /正手截击/);
  }
});

test("return approach and recovery after the first volley show different split steps", () => {
  assert.deepEqual(get("rt-05").closeup.phases, ["approach","split2"]);
  assert.deepEqual(get("rt-05").closeup.seconds.map(t=>Math.round(t*1000)),[1800,2320]);
  assert.equal(get("vo-05").anim.id,"vo.first_recovery");
  assert.deepEqual(get("vo-05").closeup.phases,["contact","settle","guard","hop","land"]);
  assert.equal(media["mt-04"].state,"不适用");
  assert.equal(get("mt-04").closeup,null);
  for (const id of ["vo-03","fw-01","sl-02"]) assert.ok(media[id].cover && media[id].video && media[id].frames.length >= 3,id);
  assert.ok(media["vo-03"].frames.some(p=>p.name==="settle"));
});

test("every advertised film, poster, stage image and thumbnail exists in both themes", () => {
  const has = (f,id) => assert.ok(existsSync(new URL("docs/design/v3/"+f, root)),`${id}: ${f}`);
  for (const p of cards) {
    const m=media[p.id], id=m.flatId ?? p.anim?.id;
    for (const t of ["light","dark"]) {
      if (m.video) has(`flat/${id}-${t}.mp4`,p.id);
      if (m.poster) has(`flat/${id}-${p.anim.phase}-${t}.png`,p.id);
      for (const f of m.frames) has(`flat/${id}-${f.name}-${t}.png`,p.id);
      if (m.alternate?.video) has(`flat/${m.alternate.id}-${t}.mp4`,p.id);
      if (m.alternate?.poster) has(`flat/${m.alternate.id}-${m.alternate.phases[0]}-${t}.png`,p.id);
      if (m.training) has(`flat/${p.id}-training-${t}.mp4`,p.id);
      if (m.cover) {
        const stem=p.id==="fh-01"?"stills/fh-closeup":`stills/wiki/${p.id}`;
        if(p.id==="fh-07") for (const n of ["reach","fold","loop"]) has(`${stem}-${n}-${t}.${n==="loop"?"mp4":"png"}`,p.id);
        else has(`${stem}-${t}.png`,p.id);
      }
    }
  }
});

test("every new card has its own teaching medium; a tactical choice isn't a single-player stroke",()=>{
  const rows=cards.filter(p=>!["fh","bh","sv"].includes(p.id.slice(0,2)));
  assert.equal(rows.length,51);
  for (const p of rows) {
    const m=media[p.id];
    if (p.anim) {
      assert.ok(m.cover && m.video && m.frames.length >= 2,p.id);
      assert.ok(p.closeup.phases.every(n=>m.frames.some(f=>f.name===n)),p.id);
    } else assert.ok(m.sequence?.length >= 3,p.id);
  }
  assert.equal(media["dr-05"].state,"不适用");
  assert.equal(get("dr-05").anim,null);
  for(const id of ["ft-01","ft-06"]) assert.ok(media[id].training && !get(id).anim,id);
});

test("the five non-stroke lessons have playable steps without inventing motion IDs", () => {
  for (const id of ["tc-03","tc-05","ft-01","ft-06","mt-04"]) {
    assert.equal(get(id).anim,null);
    const steps=media[id].sequence;
    assert.ok(steps.length>=3,id);
    for (const {asset,label,cue} of steps) {
      assert.ok(label && cue,id);
      for (const theme of ["light","dark"]) {
        const svg=read(`content/figure/${asset}-${theme}.svg`);
        assert.ok(!/NaN|undefined/.test(svg),asset);
      }
    }
  }
});
