import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { poseAt, type Anim } from "./anim.ts";
import { BONES, drawFigure, type Style } from "./rig.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../../${p}`, import.meta.url), "utf8"));
const anim: Anim = read("content/anim/fh.topspin.json");
const styles: Record<string, Style> = { line: read("content/figure/line/style.json"), flat: read("content/figure/flat/style.json") };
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

test("every style draws every phase and variant with finite numbers", () => {
  for (const [name, st] of Object.entries(styles))
    for (const variant of [undefined, ...Object.keys(anim.variants ?? {})])
      for (let t = 0; t <= 1; t += 0.02) {
        const { pose, ball } = poseAt(anim, t, variant);
        assert.doesNotMatch(drawFigure(pose, ball, st, { highlight: ["hand_r", "racket", "torso"] }), /NaN|undefined|Infinity/, `${name} ${variant} ${t}`);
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

test("highlight rings the hand and the racket head in the accent colour", () => {
  const svg = (o = {}) => drawFigure(backswing.pose, backswing.ball, styles.line, o);
  assert.doesNotMatch(svg(), /#123456|#abcdef/);
  const marked = svg({ highlight: ["hand_r", "racket"], accent: ["#123456", "#abcdef"] });
  assert.equal(marked.match(/fill="none" stroke="#123456"/g)?.length, 2);
  assert.match(marked, /#abcdef/);
});

test("a racket turned past the camera axis (negative shaft factor) keeps its full ring", () => {
  const contact = anim.phases.find((p) => p.name === "contact")!, k = contact.pose.racket_view[0];
  assert.ok(k < 0);
  const ring = drawFigure(contact.pose, null, styles.line, { highlight: ["racket"], accent: ["#123456", "#abcdef"] }).match(/<path d="([^"]*)" fill="none" stroke="#123456"/)![1];
  const xs = ring.match(/-?[\d.]+/g)!.map(Number).filter((_, i) => i % 2 === 0); // the shaft is near horizontal at contact
  assert.ok(Math.max(...xs) - Math.min(...xs) > 2 * BONES.face[0] * -k, "ring spans the foreshortened face");
});
