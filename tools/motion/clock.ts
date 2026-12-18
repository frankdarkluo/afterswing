// Serve toss clock: a small clock face seen from behind the server, 12 straight above the head and 3 to his right. The
// back of his head and shoulders sits at the centre and the ball on the rim at the toss hour, with a dark mark inside it
// for how the strings meet it: flat a target at its centre (straight through the back of the ball, seen end-on), slice
// an arc along its edge from 6 to 3 (brushing its right side), kick a stroke from 7 to 1. The clock carries no number:
// the app writes the hour next to it, so a left-hander's clock (hour h becomes 12 - h) is the plain mirror image.
// Pure and dependency-free like rig.ts, in the colours of its top view and figure, so every theme works.
import type { Vec } from "./anim.ts";
import type { Style } from "./rig.ts";

export type Clock = { toss: number; brush: "flat" | "slice" | "kick" }; // toss: hour, fractions allowed

const RAD = Math.PI / 180;

// Degrees clockwise from 12 of hour h on the clock of a right-hander, or of a left-hander with mirror.
export const hourAngle = (h: number, mirror = false) => ((((mirror ? 12 - h : h) * 30) % 360) + 360) % 360;

// Markup centred on (0, 0): a disc of radius 31.5 like drawTopView's, for an inset placed by the caller. mirror draws a
// left-hander's clock.
export function drawClock(c: Clock, st: Style, o: { mirror?: boolean } = {}): string {
  if (!["flat", "slice", "kick"].includes(c.brush) || !Number.isFinite(c.toss)) throw new Error(`bad clock: ${JSON.stringify(c)}`); // from anim JSON
  const C = st.color, b = 9, k = b / 3.8; // ball radius, scale of the rig's ball
  const n = (x: number) => (Math.round(x * 10) / 10).toString();
  const xy = (p: Vec) => `${n(o.mirror ? -p[0] : p[0])} ${n(p[1])}`; // a point of the right-hander's drawing
  const cxy = (p: Vec) => `cx="${n(o.mirror ? -p[0] : p[0])}" cy="${n(p[1])}"`;
  const rim = (deg: number, r: number, at: Vec = [0, 0]): Vec => [at[0] + r * Math.sin(deg * RAD), at[1] - r * Math.cos(deg * RAD)];
  const path = (pts: Vec[], close = false) => pts.map((p, i) => `${i ? "L" : "M"}${xy(p)}`).join("") + (close ? "Z" : "");
  let out = `<circle r="31.5" fill="${C.disc[0]}" stroke="${C.disc[1]}"/>` // ticks at 12, 3, 6 and 9
    + [0, 90, 180, 270].map((d) => `<path d="${path([rim(d, 25.5), rim(d, 29.5)])}" stroke="${C.guide}" stroke-width="2.4" stroke-linecap="round"/>`).join("");

  // The server from behind: the back of his head (hair under the cap) over the neck, which shows his skin colour so the
  // hair does not read as a face, and his shoulders in the back of his shirt.
  out += `<path d="${path([[-2.3, 0], [2.3, 0], [2.3, 6], [-2.3, 6]], true)}" fill="${C.skin[1]}"/>`
    + `<path d="M${xy([-13, 13])}C${xy([-13, 5.5])} ${xy([-8, 4.5])} ${xy([0, 4.5])}C${xy([8, 4.5])} ${xy([13, 5.5])} ${xy([13, 13])}Z" fill="${C.shirt[1]}"/>`
    + `<circle r="5.6" cy="-3.5" fill="${C.hair}"/><path d="${path(Array.from({ length: 9 }, (_, j) => rim(-90 + 22.5 * j, 5.9, [0, -4])), true)}" fill="${C.cap}"/>`;

  // The ball (the rig's felt, outline and seams, scaled) at the toss hour.
  const P = rim(hourAngle(c.toss), 20), on = (h: number, r: number) => rim(h * 30, r * b, P); // ball point: its hour, radii out
  out += `<circle ${cxy(P)} r="${b}" fill="${C.ball}" stroke="${st.ink}" stroke-width="0.8"/>`
    + [-1, 1].map((q) => `<path d="M${xy([P[0] + q * 2.2 * k, P[1] + 3.1 * k])}Q${xy([P[0] + q * 0.6 * k, P[1]])} ${xy([P[0] + q * 2.2 * k, P[1] - 3.1 * k])}" fill="none" stroke="${C.seam}" stroke-width="1.2"/>`).join("");

  // The brush mark inside the ball, in the face colour (dark on the ball in every theme): a shaft and its arrowhead.
  const ink = C.face, line = (pts: Vec[]) => `<path d="${path(pts)}" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`;
  const head = (tip: Vec, from: Vec) => { // tip, back along the line from `from`: 3.8 long, 4.8 wide
    const l = Math.hypot(tip[0] - from[0], tip[1] - from[1]), u: Vec = [(tip[0] - from[0]) / l, (tip[1] - from[1]) / l];
    const p = (s: number, t: number): Vec => [tip[0] - u[0] * s - u[1] * t, tip[1] - u[1] * s + u[0] * t];
    return `<path d="${path([tip, p(3.8, 2.4), p(3.8, -2.4)], true)}" fill="${ink}" stroke="${ink}" stroke-width="0.8" stroke-linejoin="round"/>`;
  };
  if (c.brush === "flat") return out + `<circle ${cxy(P)} r="4.4" fill="none" stroke="${ink}" stroke-width="1.5"/>`
    + `<circle ${cxy(P)} r="1.7" fill="${ink}"/>`;
  if (c.brush === "slice") { // along the edge from 6 up to 3, the arrowhead ending at the right edge
    const arc = Array.from({ length: 8 }, (_, j) => on(6 - (2.1 * j) / 7, 0.68));
    return out + line(arc) + head(on(2.85, 0.68), on(3.6, 0.68));
  }
  const [tail, ctl, tip] = [on(7, 0.75), on(10.5, 0.2), on(1, 1)]; // kick: from 7 up to the edge at 1, bowed a little toward 11
  const bend = (t: number): Vec => [0, 1].map((i) => (1 - t) ** 2 * tail[i] + 2 * t * (1 - t) * ctl[i] + t * t * tip[i]) as Vec;
  return out + line(Array.from({ length: 8 }, (_, j) => bend((0.86 * j) / 7))) + head(tip, bend(0.8));
}
