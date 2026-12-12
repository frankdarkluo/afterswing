// Top-down tactics boards for the 战术 cards (taxonomy 图示：战术板), drawn from board data.
// Run from anywhere: node scripts/tactics-board.ts
// For every board content/figure/tactics/<id>.json and every theme in content/figure/tactics/style.json, writes
// content/figure/tactics/<id>-<theme>.svg, 330 px wide (a card's figure area) and cropped top and bottom to what the
// board draws. style.json holds the player colours per side (bar, cap, brim: the flat figure's shirt, cap and brim for
// "me") and, per theme, the court, path, number, label and zone colours, with optional player overrides.
//
// Board data is in metres on a full court seen from above: origin at the centre of the net, x along the court (our
// half x < 0), y across it, down in the picture. Facing the net, our right (the deuce court) is y > 0 and the
// opponents' right is y < 0.
//   players  { side: "me" | "partner" | "opponent", at: [x, y], ghost?: true, face?: [x, y], label?, label_at?: [dx, dy] }.
//            A ghost is an earlier position, drawn faded. A player looks at face, else where its first shot lands, else
//            over the net. label (你, 搭档, 对手) sits on a plate centred label_at from the player, default just below.
//   moves    [from, to] player indices: a solid arrow from an earlier position to a later one.
//   shots    { from: player index, to: [x, y], bend?, at? }: dashed ball paths from the hitter to where the ball
//            lands, numbered in order. bend bows a path by that fraction of its length (+ to the left of travel,
//            default 0.04); at places its number along it (0 to 1, default 0.5). Nothing keeps numbers and labels off lines and
//            paths: check the render.
//   zones    [x, y, w, h, label?]: soft target rectangles, the label centred in them.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { build, courtOf, COURT } from "./anim3d-ball.mjs";

type Vec = [number, number];
type Player = { side: string; at: Vec; ghost?: boolean; face?: Vec; label?: string; label_at?: Vec };
type Board = {
  players: Player[];
  moves?: [number, number][];
  shots?: { from: number; to: Vec; bend?: number; at?: number }[];
  zones?: [number, number, number, number, string?][];
};
type Colours = Record<"bar" | "cap" | "brim", string>; // a side's player
type Theme = Record<"surround" | "court" | "line" | "net" | "ball" | "move" | "plate" | "rim" | "ink", string>
  & { badge: [string, string]; zone: [string, number]; players?: Record<string, Partial<Colours>> };

const dir = new URL("../content/figure/tactics/", import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));
const style: { players: Record<string, Colours>; themes: Record<string, Theme> } = read("style.json");

// Court (m): half length, doubles and singles half widths, service line, net posts 0.914 outside the doubles lines.
const L = 11.885, D = 5.485, S = 4.115, SV = 6.4, POST = D + 0.914;
const VIEW = [-14.85, -9.9, 29.7, 19.8]; // the court with room for players off it; each board keeps what it draws of the height
const R = 1.4; // player disc radius
// Text: 1.36 m is 14.8 px when the 29.7 m board is shown 324 px wide (a card's content width), the app's 14 px minimum.
const FONT = 1.36, SANS = `font-family="Inter, 'Noto Sans SC', sans-serif"`;

const n = (x: number) => (Math.round(x * 100) / 100).toString();
const pt = (p: Vec) => `${n(p[0])} ${n(p[1])}`;
const add = (p: Vec, d: Vec, s = 1): Vec => [p[0] + d[0] * s, p[1] + d[1] * s];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const unit = (d: Vec): Vec => [d[0] / Math.hypot(...d), d[1] / Math.hypot(...d)];

// Quadratic curve from a to b whose middle bows out by bend times its length (+ to the left of travel): its length, its
// point at t, its part between t0 and t1 as path data (blossoming), and its direction at b.
function curve(a: Vec, b: Vec, bend: number) {
  const d = sub(b, a), l = Math.hypot(...d), c = add(add(a, d, 0.5), [d[1] / l, -d[0] / l], 2 * bend * l);
  const f = (s: number, t: number): Vec => [0, 1].map((i) => (1 - s) * (1 - t) * a[i] + ((1 - s) * t + s * (1 - t)) * c[i] + s * t * b[i]) as Vec;
  return { l, at: (t: number) => f(t, t), part: (t0: number, t1: number) => `M${pt(f(t0, t0))}Q${pt(f(t0, t1))} ${pt(f(t1, t1))}`, end: unit(sub(b, c)) };
}
// Arrowhead with its tip at p, pointing along the unit vector d.
const head = (p: Vec, d: Vec, l: number, w: number, color: string) => {
  const base = add(p, d, -l), q: Vec = [-d[1], d[0]];
  return `<path d="M${pt(p)}L${pt(add(base, q, w))}L${pt(add(base, q, -w))}Z" fill="${color}"/>`;
};

// A player from above, as in the figure's top view (drawTopView in rig.ts) with bolder parts for the small size: the
// shoulder bar in the side's colour and the cap on a disc, the brim toward where the player looks.
function player(p: Player, face: Vec, c: Theme): string {
  const k = { ...style.players[p.side], ...c.players?.[p.side] }, a = (Math.atan2(face[1] - p.at[1], face[0] - p.at[0]) * 180) / Math.PI;
  if (!k.bar) throw new Error(`unknown side: ${p.side}`);
  return `<g transform="translate(${pt(p.at)}) rotate(${n(a)}) scale(${R})"${p.ghost ? ` opacity="0.65"` : ""}>`
    + `<circle r="1" fill="${c.plate}" stroke="${c.rim}" stroke-width="0.08"/><path d="M0 -0.62V0.62" stroke="${k.bar}" stroke-width="0.42" stroke-linecap="round"/>`
    + `<path d="M0.1 -0.22Q0.62 -0.2 0.62 0Q0.62 0.2 0.1 0.22Z" fill="${k.brim}"/><circle r="0.33" fill="${k.cap}"/></g>`;
}

function board(b: Board, c: Theme, firstBeat = 1): { svg: string; box: number[] } {
  const at = (i: number) => b.players[i]?.at ?? (() => { throw new Error(`no player ${i}`); })();
  const ys = [-POST - 0.26, POST + 0.26, ...b.players.flatMap((p) => [p.at[1] - R, p.at[1] + R]), ...(b.zones ?? []).flatMap(([, y, , h]) => [y, y + h])]; // what is drawn across the court, for the crop
  const lines = `M${-L} ${-D}H${L}V${D}H${-L}ZM${-L} ${-S}H${L}M${-L} ${S}H${L}` // doubles, singles sidelines
    + `M${-SV} ${-S}V${S}M${SV} ${-S}V${S}M${-SV} 0H${SV}M${-L} 0h0.4M${L} 0h-0.4`; // service lines, centre line and marks
  const text = (p: Vec, s: string, fill: string, weight: number) => // centred on p
    `<text x="${n(p[0])}" y="${n(p[1] + 0.37 * FONT)}" ${SANS} font-size="${FONT}" font-weight="${weight}" fill="${fill}" text-anchor="middle">${s}</text>`;
  const out = [`<rect x="${-L}" y="${-D}" width="${2 * L}" height="${2 * D}" fill="${c.court}"/>`,
    ...(b.zones ?? []).map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.5" fill="${c.zone[0]}" fill-opacity="${c.zone[1]}"/>`),
    `<path d="${lines}" fill="none" stroke="${c.line}" stroke-width="0.13"/>`,
    `<path d="M0 ${-POST}V${POST}" stroke="${c.line}" stroke-width="0.24"/>`, ...[-POST, POST].map((y) => `<circle cy="${y}" r="0.26" fill="${c.net}"/>`)];
  for (const [i, j] of b.moves ?? []) { // from disc edge to disc edge
    const u = unit(sub(at(j), at(i))), e = add(at(j), u, -R - 0.2), k = curve(add(at(i), u, R + 0.2), e, 0.05);
    out.push(`<path d="${k.part(0, 1 - 0.35 / k.l)}" fill="none" stroke="${c.move}" stroke-width="0.16"/>`, head(e, k.end, 0.6, 0.32, c.move));
  }
  const badges = (b.shots ?? []).map((s, i) => { // from the hitter's disc edge to the landing point
    const k = curve(at(s.from), s.to, s.bend ?? 0.04), p = k.at(s.at ?? 0.5);
    out.push(`<path d="${k.part((R + 0.25) / k.l, 1 - 0.45 / k.l)}" fill="none" stroke="${c.ball}" stroke-width="0.18" stroke-dasharray="0.5 0.32"/>`,
      head(s.to, k.end, 0.75, 0.38, c.ball));
    ys.push(s.to[1] - 0.5, s.to[1] + 0.5, p[1] - 1.1, p[1] + 1.1);
    // shortcut: numbers and labels are SVG text in the platform's fonts; draw them as paths if a renderer without fonts needs the boards.
    return `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="1.05" fill="${c.badge[0]}" stroke="${c.plate}" stroke-width="0.14"/>` + text(p, String(i + firstBeat), c.badge[1], 700);
  });
  const face = (p: Player, i: number): Vec => p.face ?? b.shots?.find((s) => s.from === i)?.to ?? [0, p.at[1]];
  const order = b.players.map((p, i) => [p, i] as const).sort(([p], [q]) => Number(!!q.ghost) - Number(!!p.ghost)); // ghosts below
  out.push(...order.map(([p, i]) => player(p, face(p, i), c)), ...badges);
  for (const [x, y, w, h, s] of b.zones ?? []) if (s) out.push(text([x + w / 2, y + h / 2], s, c.ink, 600));
  for (const p of b.players) if (p.label) { // a plate fitted to the text (one em per character), on top of paths and lines
    const h = FONT + 0.5, w = p.label.length * FONT + 0.9, o = add(p.at, p.label_at ?? [0, R + 0.35 + h / 2]);
    ys.push(o[1] - h / 2, o[1] + h / 2);
    out.push(`<rect x="${n(o[0] - w / 2)}" y="${n(o[1] - h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(h / 2)}" fill="${c.plate}" stroke="${c.rim}" stroke-width="0.08"/>`, text(o, p.label, c.ink, 600));
  }
  const top = Math.max(VIEW[1], Math.min(...ys) - 0.5), box = [VIEW[0], top, VIEW[2], Math.min(VIEW[1] + VIEW[3], Math.max(...ys) + 0.5) - top];
  return { svg: `<rect x="${n(box[0])}" y="${n(box[1])}" width="${n(box[2])}" height="${n(box[3])}" rx="0.9" fill="${c.surround}"/>` + out.join(""), box };
}

for (const file of readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "style.json")) {
  const b: Board | Board[] = read(file);
  for (const [theme, c] of Object.entries(style.themes)) {
    (Array.isArray(b) ? b : [b]).forEach((frame, i) => {
      const step = Array.isArray(b) ? `-${i + 1}` : "";
      const out = new URL(`${file.replace(/\.json$/, "")}${step}-${theme}.svg`, dir), { svg, box } = board(frame, c, i + 1);
      if (/undefined|NaN/.test(svg)) throw new Error(`${file} ${theme}: missing value`);
      // Same full court throughout a sequence, even when a player moves outside a sideline.
      const view = step ? VIEW : box;
      writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view.map(n).join(" ")}" width="330" height="${Math.round((330 * view[3]) / view[2])}">${svg}</svg>\n`);
      console.log(out.pathname);
    });
  }
}

// Unlike the plan-view arrows, this side profile uses the two simulated flights, at the same scale.
const lobProfiles = ["lb.defensive_fh","lb.topspin_fh"].map(id=>{
  const a=read(`../../anim3d/${id}.json`), b=build(a,id), hit=b.hits[0], net=courtOf(a,id).baseline+COURT.half;
  return Array.from({length:81},(_,i)=>{
    const [x,y]=b.segs.at(-1).at(hit.tc+(hit.lands_t-hit.tc)*i/80);
    return [(x-net)/100,y/100] as Vec;
  });
});
const scale=Math.min(11,136/Math.max(...lobProfiles.flat().map(p=>p[1])));
for (const [theme,c] of Object.entries(style.themes)) {
  const paths=lobProfiles.map((curve,i)=>`<polyline points="${curve.map(([x,y])=>pt([165+x*scale,180-y*scale])).join(" ")}" fill="none" stroke="${i ? c.net : c.ink}" stroke-width="2.6" ${i?'stroke-dasharray="6 3"':''}/>`).join("");
  writeFileSync(new URL(`lb-flight-pair-${theme}.svg`,dir),`<svg xmlns="http://www.w3.org/2000/svg" width="330" height="210" viewBox="0 0 330 210"><rect width="330" height="210" rx="8" fill="${c.surround}"/><path d="M22 180H308 M165 180v-${n(.914*scale)}" fill="none" stroke="${c.net}" stroke-width="2"/>${paths}<g ${SANS} font-size="15" fill="${c.ink}"><text x="20" y="24">实线：防守挑高</text><text x="178" y="24">虚线：上旋进攻</text><text x="165" y="201" text-anchor="middle">球网</text></g></svg>\n`);
}
