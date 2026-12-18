import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { poseAt, type Anim } from "./anim.ts";
import { BONES, drawFigure, drawTopView, hands, themed, type Style } from "./rig.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
const anim: Anim = read("content/motion/anim/fh.topspin.json");
const flat = read("content/media/figure/flat/style.json");
const styles: Record<string, Style> = Object.fromEntries(Object.keys(flat.themes).map((t) => [t, themed(flat, t)]));
const backswing = anim.phases.find((p) => p.name === "backswing")!;

// Numeric attributes in document order, tagged x, y or other; path data alternates x and y.
function coords(svg: string): [string, number][] {
  const out: [string, number][] = [];
  for (const [, k, v] of svg.matchAll(/([\w-]+)="([^"]*)"/g)) {
    if (k === "d") v.match(/-?[\d.]+/g)!.forEach((x, i) => out.push([i % 2 ? "y" : "x", Number(x)]));
    else if (/^-?[\d.]+$/.test(v)) out.push([/^(x1|x2|cx)$/.test(k) ? "x" : /^(y1|y2|cy)$/.test(k) ? "y" : k, Number(v)]);
  }
  return out;
}

test("every theme draws every phase and variant, and its top view, with finite numbers", () => {
  for (const [name, st] of Object.entries(styles))
    for (const variant of [undefined, ...Object.keys(anim.variants ?? {})])
      for (let t = 0; t <= 1; t += 0.02) {
        const { pose, ball } = poseAt(anim, t, variant);
        const svg = drawFigure(pose, ball, st, { highlight: ["hand_r", "racket", "torso"] }) + drawTopView(pose, st);
        assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${name} ${variant} ${t}`);
      }
});

test("mirror reflects every x coordinate, paths included, and nothing else", () => {
  for (const st of Object.values(styles)) {
    const plain = coords(drawFigure(backswing.pose, backswing.ball, st, { highlight: backswing.highlight }));
    const mirrored = coords(drawFigure(backswing.pose, backswing.ball, st, { highlight: backswing.highlight, mirror: 20 }));
    assert.equal(mirrored.length, plain.length);
    plain.forEach(([k, v], i) => assert.ok(Math.abs(mirrored[i][1] - (k === "x" ? 40 - v : v)) < 0.11, `${k} ${v} -> ${mirrored[i][1]}`));
  }
});

test("highlight rings the hand and the racket head in the accent colour and glows other parts", () => {
  const svg = (o = {}) => drawFigure(backswing.pose, backswing.ball, styles.light, o);
  assert.doesNotMatch(svg(), /#123456|#abcdef/);
  const marked = svg({ highlight: ["hand_r", "racket"], accent: ["#123456", "#abcdef"] });
  assert.equal(marked.match(/fill="none" stroke="#123456"/g)?.length, 2);
  assert.doesNotMatch(marked, /#abcdef/, "a ringed part gets no glow");
  assert.match(svg({ highlight: ["torso"], accent: ["#123456", "#abcdef"] }), /#abcdef/);
});

test("a racket turned past the camera axis (negative shaft factor) keeps its full ring", () => {
  const contact = anim.phases.find((p) => p.name === "contact")!, k = contact.pose.racket_view[0];
  assert.ok(k < 0);
  const ring = drawFigure(contact.pose, null, styles.light, { highlight: ["racket"], accent: ["#123456", "#abcdef"] }).match(/<path d="([^"]*)" fill="none" stroke="#123456"/)![1];
  const xs = ring.match(/-?[\d.]+/g)!.map(Number).filter((_, i) => i % 2 === 0); // the shaft is near horizontal at contact
  assert.ok(Math.max(...xs) - Math.min(...xs) > 2 * BONES.face[0] * -k, "ring spans the foreshortened face");
});

test("a full turn shows the whole chest, a short one a wide flank, profile and back none", () => {
  const st = { ...styles.light, color: { ...styles.light.color, shirt: ["#222222", "#333333"] as [string, string], chest: "#123456" } };
  const width = (svg: string, fill: string) => Math.max(0, ...[...svg.matchAll(new RegExp(`<path d="([^"]*)" fill="${fill}"`, "g"))].map((m) => {
    const xs = m[1].match(/-?[\d.]+/g)!.map(Number).filter((_, i) => i % 2 === 0);
    return Math.max(...xs) - Math.min(...xs);
  }));
  const chest = (name: string, variant?: string) => { // share of the shirt (body: the far shade) the chest covers
    const svg = drawFigure(poseAt(anim, anim.phases.find((p) => p.name === name)!.t, variant).pose, null, st);
    return width(svg, "#123456") / width(svg, "#333333");
  };
  for (const name of ["ready", "contact", "follow"]) assert.equal(chest(name), 0, name);
  assert.ok(chest("backswing") > 0.9, `${chest("backswing")}`);
  assert.ok(chest("backswing", "turn_short") < 0.7, `${chest("backswing", "turn_short")}`);
});

test("themes override colours and the accent; an unknown theme throws", () => {
  assert.equal(styles.light.accent, flat.themes.light.accent);
  assert.equal(styles.light.color.skin, flat.color.skin);
  assert.throws(() => themed(flat, "sepia"), /unknown theme/);
});

test("the top view draws a turn short of the target in the error colour", () => {
  const [ok, short] = [undefined, "turn_short"].map((v) => poseAt(anim, backswing.t, v).pose), st = styles.light;
  const err = new RegExp(st.color.error);
  assert.doesNotMatch(drawTopView(ok, st, { target: ok.turn.torso }), err);
  assert.doesNotMatch(drawTopView(short, st), err, "no target, no verdict");
  assert.match(drawTopView(short, st, { target: ok.turn.torso }), err);
});

test("hands gives the centres of the hand rings, with the racket in either hand", () => {
  for (const racketArm of [undefined, "l" as const]) {
    const h = hands(backswing.pose, racketArm), svg = drawFigure(backswing.pose, null, styles.light, { racketArm, highlight: ["hand_r", "hand_l"], accent: "#123456" });
    const rings = [...svg.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="[\d.]+" fill="none" stroke="#123456"/g)].map((m) => [Number(m[1]), -Number(m[2])]);
    assert.equal(rings.length, 2);
    [h.r, h.l].forEach((p, i) => assert.ok(Math.hypot(p[0] - rings[i][0], p[1] - rings[i][1]) < 0.08, `${racketArm} ${i}`));
  }
});
