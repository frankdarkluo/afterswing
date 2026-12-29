import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { publicFiles } from "../deploy/public-files.mjs";

const root = new URL("../", import.meta.url);
const read = file => readFileSync(new URL(file, root), "utf8");
const {categories, media} = JSON.parse(read("content/wiki/wiki.json"));
const cards = Object.values(categories).flat();
const get = id => cards.find(p => p.id === id);

test("the card poster is inside its clip and both mobile themes include every linked video",()=>{
  const native=read("frontend/src/technique/techniqueFilms.ts")
  const expected=new Set()
  for(const card of cards.filter(c=>c.anim)){
    const {id,anim,closeup}=card, meta=media[id]
    const take=JSON.parse(read(`content/motion/anim3d/${anim.id}.json`))
    const phase=take.phases.find(p=>p.name===anim.phase)
    assert.ok(phase && !phase.fade_ms,id)
    const seconds=Number((phase.t*take.duration_ms/1000).toFixed(4))
    assert.ok(seconds>=closeup.seconds[0] && seconds<=closeup.seconds.at(-1),id)
    for(const film of [meta.flatId??anim.id,meta.alternate?.id].filter(Boolean)){
      for(const theme of ["light","dark"])expected.add(`../../../content/media/flat/${film}-${theme}.mp4`)
    }
  }
  assert.deepEqual(new Set([...native.matchAll(/require\('([^']+)'\)/g)].map(m=>m[1])),expected)
  assert.equal(media["bh-23"].alternate.id,"sl.backhand")
  assert.equal(media["dr-04"].flatId,"dr-04")
})

test("13 real lists, one canonical card per ID and no dangling related links", () => {
  const ids = new Set(cards.map(p => p.id));
  assert.equal(ids.size, cards.length);
  assert.equal(ids.size,123);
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

test("every reference has a distinct target on its card and readable link text", () => {
  for (const { id, refs, sections } of cards) {
    assert.equal(refs.length, sections.参考.split("\n").filter(Boolean).length, id);
    assert.equal(new Set(refs.map(r => r.links.at(-1))).size, refs.length, id);
    for (const { title, author, links } of refs) {
      assert.ok(title.trim() && author.trim() && links.length, id);
      assert.doesNotMatch(title + author, /https?:\/\//i, id);
      for (const link of links) {
        const url = new URL(link);
        assert.equal(url.protocol, "https:", id);
        assert.equal(url.username + url.password, "", id);
      }
    }
  }
});

test("teaching clips and their comparisons use only active strokes and training tags", () => {
  const active = new Set(JSON.parse(read("content/motion/anim3d/index.json")).map(a => a.id));
  const tags = new Set(Object.values(JSON.parse(read("content/taxonomy/training-tags.json"))).flatMap(c => Object.keys(c.tags)));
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

test("drop shots and volleys switch sides on each take's own clock, without a fake backhand settle", () => {
  for (const [id,phases,otherPhases = phases] of [
    ["dr-01",["unit_turn","backswing"]],
    ["dr-02",["forward","contact"]],
    ["dr-03",["forward","contact"]],
    ["vo-01",["ready","unit_turn"]],
    ["vo-02",["step","contact"]],
    ["vo-03",["step","contact","follow","settle"],["step","contact","follow"]],
    ["vo-04",["unit_turn","step","contact","settle"],["unit_turn","step","contact","follow"]],
  ]) {
    const card = get(id), other = media[id].alternate;
    assert.equal(card.anim.id,`${id.slice(0,2)}.forehand`);
    assert.equal(other.id,`${id.slice(0,2)}.backhand`);
    assert.ok(other.video && other.poster,id);
    assert.match(other.cue,/^反手：/);
    for (const [stroke,clip,names] of [[card.anim.id,card.closeup,phases],[other.id,other,otherPhases]]) {
      const take = JSON.parse(read(`content/motion/anim3d/${stroke}.json`));
      assert.deepEqual(clip.phases,names,id);
      for (const [i,name] of names.entries()) {
        const phase = take.phases.find(p => p.name === name);
        assert.ok(phase && !phase.fade_ms,`${stroke} ${name}`);
        assert.ok(Math.abs(clip.seconds[i]*1000-phase.t*take.duration_ms) < 0.1,`${stroke} ${name}`);
      }
    }
  }
  for (const id of ["dr-04","vo-05"]) assert.equal(media[id].alternate,undefined,id);
});

test("net touch, half-volley and hand separation retain their distinct unreviewed lessons", () => {
  for (const [id,name,stroke,view,speed,phases] of [
    ["vo-06","截击放小球总是太深","vo.drop_volley","前斜",0.25,["step","contact","follow"]],
    ["vo-07","半截击总打到拍框","vo.half_volley","前斜",0.25,["step","contact","follow"]],
    ["vo-08","反手截击时两手挤在一起","vo.backhand","侧面",0.5,["unit_turn","step","contact","follow"]],
  ]) {
    const card = get(id);
    assert.equal(card.name,name,id);
    assert.deepEqual(card.tags,[stroke],id);
    assert.equal(card.anim.id,stroke,id);
    assert.equal(card.anim.phase,"contact",id);
    assert.equal(card.closeup.view,view,id);
    assert.equal(card.closeup.speed,speed,id);
    assert.deepEqual(card.closeup.phases,phases,id);
    assert.equal(card.review.status,"待审",id);
    assert.equal(media[id].alternate,undefined,id);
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

test("the public export contains only runtime files, not app sources or review proofs", () => {
  const shared = [...publicFiles].filter(f => f.startsWith("core/"));
  assert.deepEqual(shared.sort(), ["core/coaching/notebook.mjs", "core/coaching/skills/afterswing-plan/SKILL.md", "core/feedback/context.mjs", "core/feedback/intent.mjs", "core/feedback/speech.mjs", "core/training/time.mjs"]);
  for (const file of publicFiles) {
    assert.match(file, /^(?:core\/|frontend\/(?:assets|journal)\/|content\/|docs\/design\/v3\/)/);
    assert.doesNotMatch(file, /(?:^|\/)(?:\.|png\/|explore\/)|\.(?:tsx?|sql|py)$/);
    assert.ok(existsSync(new URL(file, root)), file);
  }
  assert.deepEqual([...publicFiles].filter(f => f.startsWith("content/media/stills/phases/")).sort(),
    ["dark","light"].map(t => `content/media/stills/phases/fh.topspin-backswing-${t}.png`));
});

test("every advertised film, poster, stage image and thumbnail ships in both themes", () => {
  const has = (f,id) => assert.ok(publicFiles.has("content/media/"+f),`${id}: ${f}`);
  for (const p of cards) {
    const m=media[p.id], id=m.flatId ?? p.anim?.id;
    for (const t of ["light","dark"]) {
      for (const {asset} of m.sequence ?? []) has(`figure/${asset}-${t}.svg`,p.id);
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
  assert.equal(rows.length,54);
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
        const svg=read(`content/media/figure/${asset}-${theme}.svg`);
        assert.ok(!/NaN|undefined/.test(svg),asset);
      }
    }
  }
});
