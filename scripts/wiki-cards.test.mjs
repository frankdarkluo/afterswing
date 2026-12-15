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
  assert.equal(get("lb-04").anim.id,"lb.defensive_fh");
  assert.equal(media["lb-04"].alternate.id,"lb.topspin_fh");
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
