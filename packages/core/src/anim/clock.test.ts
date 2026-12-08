import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { drawClock, hourAngle, type Clock } from "./clock.ts";
import { themed, type Style } from "./rig.ts";

const flat = JSON.parse(readFileSync(new URL("../../../../content/figure/flat/style.json", import.meta.url), "utf8"));
const styles: Record<string, Style> = Object.fromEntries(Object.keys(flat.themes).map((t) => [t, themed(flat, t)]));
const st = styles.light, ink = st.color.face;
const PILOT: Clock[] = [{ toss: 11, brush: "kick" }, { toss: 12, brush: "flat" }, { toss: 1, brush: "slice" }];
const RAD = Math.PI / 180;

// Numeric attributes in document order, tagged x, y or other; path data alternates x and y.
function coords(svg: string): [string, number][] {
  const out: [string, number][] = [];
  for (const [, k, v] of svg.matchAll(/([\w-]+)="([^"]*)"/g)) {
    if (k === "d") v.match(/-?[\d.]+/g)!.forEach((x, i) => out.push([i % 2 ? "y" : "x", Number(x)]));
    else if (/^-?[\d.]+$/.test(v)) out.push([/^(x1|x2|cx|x)$/.test(k) ? "x" : /^(y1|y2|cy|y)$/.test(k) ? "y" : k, Number(v)]);
  }
  return out;
}
const ball = (svg: string) => svg.match(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="9"/)!.slice(1).map(Number);
// The brush mark's paths in the dark ink (shaft, then arrowhead from its tip), as points relative to the ball's centre.
function mark(svg: string): [number, number][][] {
  const [bx, by] = ball(svg);
  return [...svg.matchAll(new RegExp(`<path d="([^"]*)"[^>]* stroke="${ink}"`, "g"))].map(([, d]) => {
    const v = d.match(/-?[\d.]+/g)!.map(Number);
    return v.filter((_, i) => i % 2 === 0).map((x, i): [number, number] => [x - bx, v[2 * i + 1] - by]);
  });
}

test("hours turn clockwise from 12, a left-hander's hour h is 12 - h", () => {
  for (const [h, a] of [[12, 0], [3, 90], [6, 180], [9, 270], [11, 330], [1, 30], [1.5, 45], [0, 0], [13, 30]]) assert.equal(hourAngle(h), a, `${h}`);
  for (const [h, a] of [[11, 30], [1, 330], [12, 0], [3, 270], [1.5, 315]]) assert.equal(hourAngle(h, true), a, `${h} mirrored`);
});

test("the ball sits at the toss hour, 20 out from the head at the centre, and the clock has no number", () => {
  for (const c of [...PILOT, { toss: 11.5, brush: "kick" } as Clock]) for (const mirror of [false, true]) {
    const svg = drawClock(c, st, { mirror }), a = hourAngle(c.toss, mirror) * RAD, [x, y] = ball(svg);
    assert.ok(Math.abs(x - 20 * Math.sin(a)) < 0.06 && Math.abs(y + 20 * Math.cos(a)) < 0.06, `${c.toss}${mirror ? " mirrored" : ""}: ${x} ${y}`);
    assert.doesNotMatch(svg, /<text/);
  }
  assert.ok(ball(drawClock(PILOT[0], st))[0] < 0 && ball(drawClock(PILOT[2], st))[0] > 0, "kick 11 left of 12, slice 1 right of it");
});

test("a left-hander's clock reflects every x coordinate, brush marks included", () => {
  for (const c of PILOT) {
    const plain = coords(drawClock(c, st)), mirrored = coords(drawClock(c, st, { mirror: true }));
    assert.equal(mirrored.length, plain.length);
    plain.forEach(([k, v], i) => assert.ok(Math.abs(mirrored[i][1] - (k === "x" ? -v : v)) < 0.11, `${c.brush} ${k} ${v} -> ${mirrored[i][1]}`));
  }
});

test("brush marks in dark ink inside the ball: flat a target, slice along the right edge, kick from 7 up to 1", () => {
  const flatSvg = drawClock(PILOT[1], st), [bx, by] = ball(flatSvg);
  assert.equal(mark(flatSvg).length, 0, "flat: no arrow");
  assert.ok(flatSvg.includes(`<circle cx="${bx}" cy="${by}" r="4.4" fill="none" stroke="${ink}"`) && flatSvg.includes(`<circle cx="${bx}" cy="${by}" r="1.7" fill="${ink}"/>`), "flat: a ring and a dot at the ball's centre");
  for (const c of [PILOT[0], PILOT[2]]) for (const mirror of [false, true]) {
    const paths = mark(drawClock(c, st, { mirror })), s = mirror ? -1 : 1, [shaft, [tip]] = paths, tag = `${c.brush}${mirror ? " mirrored" : ""}`;
    assert.equal(paths.length, 2, `${tag}: a shaft and its head`);
    assert.ok(paths.flat().every(([x, y]) => Math.hypot(x, y) <= 9.05), `${tag}: inside the ball (radius 9)`);
    if (c.brush === "slice") {
      assert.ok(shaft[0][1] > 5 && shaft.every(([x]) => s * x > -0.1), `${tag}: from the bottom along the outer side`);
      assert.ok(s * tip[0] > 5 && Math.abs(tip[1]) < 2.5, `${tag}: ends at the outer edge`);
    } else {
      assert.ok(s * shaft[0][0] < 0 && shaft[0][1] > 0, `${tag}: from the lower ${mirror ? "right" : "left"}`);
      assert.ok(s * tip[0] > 0 && tip[1] < 0 && Math.abs(Math.hypot(...tip) - 9) < 0.1, `${tag}: to the outline at the upper ${mirror ? "left" : "right"}`);
    }
  }
});

test("a clock with an unknown brush or no toss hour throws", () => {
  assert.throws(() => drawClock({ toss: 11, brush: "topspin" } as unknown as Clock, st), /bad clock/);
  assert.throws(() => drawClock({ brush: "kick" } as unknown as Clock, st), /bad clock/);
});

test("every theme draws every brush with finite numbers in its disc, guide, ball and ink colours", () => {
  for (const [name, s] of Object.entries(styles))
    for (const c of PILOT) for (const mirror of [false, true]) {
      const svg = drawClock(c, s, { mirror });
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${name} ${c.brush}`);
      for (const color of [s.color.disc[0], s.color.disc[1], s.color.guide, s.color.ball, s.color.face]) assert.ok(svg.includes(`"${color}"`), `${name} ${color}`);
    }
});
