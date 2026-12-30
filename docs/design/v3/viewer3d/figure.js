// The 2D cartoon player (content/media/figure/flat/style.json) in 3D, built from capsules, spheres, lathes and extrusions hung
// on a Rig: big head under a cap whose brim shows where he looks, blue shirt with a lighter panel on the chest front
// only, dark shorts, bare legs, sneakers, orange racket with a light face and strings, hands with jointed fingers (the
// racket hand closed on the handle in the stroke's grip, the free one relaxed and opening as its arm reaches out) and a
// wristband whose mark turns with the forearm. Fills are toon-shaded with local fabric and finger tones.
// Outlines are a screen pass (Outline below): each part has an id, and ink goes
// where the id changes (silhouettes and one part over or against another) or the depth creases.
// A ghost figure (the mistake variant) is one translucent colour without outlines; a depth pre-pass keeps it a single
// layer where its parts overlap, and the stencil keeps it behind the solid figure (it only shows where that is not).
import {
  BufferAttribute, BufferGeometry, NearestFilter, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, CircleGeometry, Color, Curve, CylinderGeometry, DepthTexture,
  DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Matrix3, Matrix4, Mesh, MeshBasicMaterial, MeshToonMaterial, NotEqualStencilFunc,
  Quaternion, ReplaceStencilOp, Scene, Shape, ShaderMaterial, SphereGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderTarget,
} from "./vendor/three.module.min.js";
import { NECK } from "./rig.js";

const SOLID = { stencilWrite: true, stencilRef: 1, stencilZPass: ReplaceStencilOp }; // the solid figure marks its pixels
const BEHIND = { stencilWrite: true, stencilRef: 1, stencilFunc: NotEqualStencilFunc }; // the ghost skips them
const ID_LAYER = 1; // meshes drawn into the outline's id pass

// Colours of a theme: style.json's base colours with the theme's overrides (rig.ts themed()).
export function themeColors(st, theme) {
  const t = st.themes?.[theme] ?? {};
  return { ...st.color, ...t.color, ink: theme === "light" ? "#1e3228" : "#000000" }; // outline: the app's ink on paper
}

// Grips: the bevel (1..8) the index knuckle and the heel pad sit on, right hand, counted as tennis coaches do: with the
// strings vertical and the butt toward you, 1 is the top edge and the count runs clockwise (3 = the side behind the
// forehand face). Strokes without a "grip" field take the default of their id prefix.
// Racket-local centimetres, positive toward the butt. Keep both hands together.
export const GRIP_Y = 3.25;
const BUTT_Y = 8, BUTT_HEIGHT = 1.2, BUTT_FLARE = 0.55;
export const GRIPS = { eastern_backhand: 1, continental: 2, eastern: 3, semi_western: 4, western: 5, semi_western_backhand: 8 };
const GRIP_DEFAULT = { fh: "semi_western", bh: "eastern_backhand", sv: "continental" };
export const gripOf = (anim, id) => anim.grip ?? GRIP_DEFAULT[id.split(".")[0]] ?? "eastern";

// Shapes, all in cm in the frame of the joint they hang on (a bone runs from its joint down -y to the child).
// Lathe of a unit-radius profile [[r, y]] scaled to an ellipse sx (along x) by sz.
const lathe = (pts, sx, sz, phi = [0, 2 * Math.PI], seg = 20) =>
  new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), seg, phi[0], phi[1]).scale(sx, 1, sz);
const bone = (r, len) => new CapsuleGeometry(r, len, 5, 16).translate(0, -len / 2, 0);
// Tonal variation is baked into the mesh, not a screen-space texture. It works
// in unlit orthographic artwork as well as in the lit viewer.
function tint(geo, shade) {
  const pos = geo.attributes.position, rgb = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const value = shade(pos.getX(i), pos.getY(i), pos.getZ(i));
    rgb.fill(value, 3 * i, 3 * i + 3);
  }
  return geo.setAttribute("color", new BufferAttribute(rgb, 3));
}

// A rolled sleeve hem with a darker return, and a rounded shoulder under the jersey.
function cuff(r, len) {
  const pts = [[0, -len + 0.5], [r - 0.7, -len + 0.5], [r - 0.6, -len], [r, -len],
    [r + 0.1, -len + 0.7], [r - 0.1, -len + 1.3], [r * 0.95, -len * 0.64], [r, -2]];
  for (let i = 4; i >= 0; i--) pts.push([r * Math.sin(i * Math.PI / 8), r * Math.cos(i * Math.PI / 8)]);
  return tint(lathe(pts, 1, 1, undefined, 20), (x, y) =>
    (y + len < 1 ? 0.71 : 0.94) + 0.1 * x / r - 0.07 * Math.max(0, y / r));
}

// One pair of shorts. Split the waist ellipse into two arcs and join their ends
// along one curved inseam. Both legs share those vertices even in a wide split;
// a separate flat-bottomed pelvis would leave a rectangular notch between them.
function shorts(j, T, r) {
  const pts = [], colors = [], triangles = [], legs = [];
  const ring = (count, vertex) => Array.from({ length: count }, (_, i) => vertex(i));
  function add(x, y, z, tone) {
    colors.push(tone, tone, tone);
    return pts.push(new Vector3(x, y, z)) - 1;
  }
  function join(a, b) {
    for (let i = 0; i < a.length; i++) {
      const k = (i + 1) % a.length;
      if (a[i] !== a[k]) triangles.push(a[i], a[k], b[i]);
      if (b[i] !== b[k]) triangles.push(b[i], a[k], b[k]);
    }
  }
  const ellipse = (height, depth, width) => ring(32, i => {
    const a = i * Math.PI / 16;
    return add(depth * Math.cos(a), height, width * Math.sin(a), .93 + .09 * Math.cos(a));
  });
  const waist = ellipse(7, T.hip_depth, T.hip), belt = ellipse(3, 12.3, 17), seat = ellipse(-4, 11.9, 18.4);
  join(Array(32).fill(add(0, 7, 0, 1)), waist);
  join(waist, belt);
  join(belt, seat);
  const seam = ring(7, i => {
    const a = (i + 1) * Math.PI / 8;
    return add(-11.9 * Math.cos(a), -4 - 8.8 * Math.sin(a), 0, .91 - .09 * Math.cos(a) - .12 * Math.sin(a));
  });
  for (const [thigh, sign] of [[j.thigh_l, -1], [j.thigh_r, 1]]) {
    const side = ring(17, i => (32 + sign * i) % 32);
    const fork = [...side.map(i => seat[i]), ...seam];
    const rows = [];
    let prev = fork;
    for (const [d, radius, mix] of [[11, r * 1.04, .5], [16, r, .86], [21.7, r - .1, 1],
      [22.3, r + .1, 1], [23, r, 1], [23, r - .6, 1], [22.5, r - .7, 1], [22.5, 0, 1]]) {
      const row = ring(radius ? 24 : 1, i => {
        const a = (i - 2) * Math.PI / 12, inner = Math.max(0, -Math.sin(a));
        const y = -d - (mix < 1 ? inner * 5 : 0);
        return add(radius * Math.cos(a), y, sign * radius * Math.sin(a), (d > 22 ? .71 : .94) + .09 * Math.cos(a) - .06 * inner);
      });
      const loop = radius ? row : Array(24).fill(row[0]);
      if (sign > 0) join(prev, loop);
      else join(loop, prev);
      rows.push({ row, mix });
      prev = loop;
    }
    legs.push({ thigh, fork, rows, top: side.map(i => belt[i]), dir: new Vector3() });
  }
  const pos = new BufferAttribute(new Float32Array(pts.length * 3), 3);
  const geo = new BufferGeometry().setIndex(triangles).setAttribute("position", pos)
    .setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  pts.forEach((p, i) => pos.setXYZ(i, p.x, p.y, p.z));
  const down = new Vector3(0, -1, 0), shift = new Vector3(), point = new Vector3(), q = new Quaternion();
  function fit() {
    for (const { thigh, dir } of legs) dir.copy(down).applyQuaternion(thigh.quaternion);
    shift.lerpVectors(legs[0].dir, legs[1].dir, .5).sub(down);
    for (const { thigh, dir, fork, rows, top } of legs) {
      q.setFromUnitVectors(down, dir); // the fabric follows the stride, not axial knee rotation
      for (let k = 0; k < fork.length; k++) {
        const i = fork[k];
        point.copy(pts[i]).addScaledVector(shift, -pts[i].y * .75);
        // A raised knee lifts its side of the cloth, not the whole waistband.
        if (k > 0 && k < 16) {
          v3.copy(pts[rows[0].row[k]]).applyQuaternion(q).add(thigh.position).lerp(pts[top[k]], .53);
          point.lerp(v3, Math.min(1, Math.abs(pts[i].z) / 10));
        }
        pos.setXYZ(i, point.x, point.y, point.z);
      }
      for (const { row, mix } of rows) for (let k = 0; k < row.length; k++) {
        const i = row[k];
        point.copy(pts[i]).applyQuaternion(q).add(thigh.position);
        if (mix < 1) point.lerp(v3.fromBufferAttribute(pos, fork[k]), 1 - mix);
        pos.setXYZ(i, point.x, point.y, point.z);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  fit();
  return { geo, fit };
}

// One continuous shirt. Rotate entire cross-sections so twisting cannot collapse
// their radius. The hem follows the pelvis, the collar stays on the chest, and
// the colour panel shares the actual surface (no second, intersecting shell).
function jersey(j, T, chestPts) {
  const sy = j.spine.position.y, cy = sy + j.chest.position.y;
  const rings = [[3, 0, 0], [3, 13.1, 17.5], [4.2, 13.2, 17.6], [6, 12.9, 17.2],
    [10, 12.5, 16.7], [15, 12.3, 16.4], [20, 12.1, 16.5], [24, 11.8, 17],
    ...chestPts.slice(2).map(([r, y]) => [cy + y, T.chest * r, T.shoulder * r])];
  const segments = 40, columns = segments + 1;
  const geo = lathe(rings.map(([y, d]) => [d, y]), 1, 1, undefined, segments);
  const { position, normal } = geo.attributes, rest = position.clone(), normals = normal.clone();
  const color = new BufferAttribute(new Float32Array(position.count * 3), 3);
  geo.setAttribute("color", color);
  const panel = [], tone = [];
  for (let i = 0; i < position.count; i++) {
    const [y, d, width] = rings[i % rings.length], x = rest.getX(i), z = rest.getZ(i);
    if (d) {
      rest.setZ(i, z * width / d);
      const n = new Vector3().fromBufferAttribute(normals, i);
      n.z *= d / width;
      n.normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
    }
    const front = d ? x / d : 0;
    // Taper the chest panel toward both the V-neck and the waist.
    const cut = 0.98 - 0.43 * ease(y, 10, 30) + 0.4 * ease(y, cy + 9, cy + 24);
    panel.push(ease(front, cut - 0.15, cut + 0.15) * ease(y, 10, 23));
    tone.push((y <= 4.2 ? 0.72 : 0.93) + 0.1 * front - 0.13 * (1 - ease(y, 6, 21)));
  }
  const center = new Vector3(), point = new Vector3(), rot = new Quaternion(), chest = new Quaternion();
  function fit() {
    const spine = j.spine.quaternion;
    chest.copy(spine).multiply(j.chest.quaternion);
    for (let k = 0; k < rings.length; k++) {
      const [y] = rings[k];
      center.set(0, Math.max(0, Math.min(y, cy) - sy), 0).applyQuaternion(spine);
      center.y += Math.min(y, sy);
      if (y > cy) center.add(point.set(0, y - cy, 0).applyQuaternion(chest));
      rot.identity().slerp(spine, ease(y, 6, 24)).slerp(chest, ease(y, 17, cy + 11));
      for (let i = k; i < columns * rings.length; i += rings.length) {
        point.fromBufferAttribute(rest, i).setY(0).applyQuaternion(rot).add(center);
        position.setXYZ(i, point.x, point.y, point.z);
        point.fromBufferAttribute(normals, i).applyQuaternion(rot);
        normal.setXYZ(i, point.x, point.y, point.z);
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
  function theme(c) {
    const base = new Color(c.shirt[0]), side = new Color(c.shirt[1]), light = new Color(c.chest), col = new Color();
    for (let i = 0; i < color.count; i++) {
      col.copy(base).lerp(side, 0.22).lerp(light, panel[i]).multiplyScalar(tone[i]);
      color.setXYZ(i, col.r, col.g, col.b);
    }
    color.needsUpdate = true;
  }
  return { geo, fit, theme };
}
const Y = new Vector3(0, 1, 0);
// Rod (capped cylinder) of radius r from a to b.
const along = (geo, a, b) => geo.applyQuaternion(new Quaternion().setFromUnitVectors(Y, new Vector3().subVectors(b, a).normalize()))
  .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
const rod = (a, b, r) => along(new CylinderGeometry(r, r, a.distanceTo(b), 6), a, b);
// Ellipsoid with half axes sx, sy, sz along the unit vectors ex, ey (ez = ex x ey) around c.
const blob = (c, ex, ey, sx, sy, sz) => {
  const ez = new Vector3().crossVectors(ex, ey);
  return new SphereGeometry(1, 14, 10).scale(sx, sy, sz).applyMatrix4(new Matrix4().makeBasis(ex, ey, ez).setPosition(c));
};
// One geometry from several (position and normal), each tagged with its index in the "part" attribute (the outline
// draws a line where the part changes, so fingers merged into one mesh still read as separate fingers).
function merge(groups) {
  const pos = [], nor = [], part = [], idx = [], colors = [];
  groups.forEach((geos, k) => {
    for (const g of geos) {
      const base = pos.length / 3, p = g.attributes.position.array;
      pos.push(...p);
      nor.push(...g.attributes.normal.array);
      // The same vertex marks the side of a digit throughout the open/closed
      // morph. Shade the creases between fingers without painting on the grip.
      const shade = g.attributes.color;
      for (let i = 0; i < p.length / 3; i++) {
        part.push(k);
        const tone = shade ? shade.getX(i) : 1;
        colors.push(tone, tone, tone);
      }
      for (const i of g.index.array) idx.push(base + i); // all parts here are indexed
    }
  });
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(pos), 3))
    .setAttribute("color", new BufferAttribute(new Float32Array(colors), 3))
    .setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3)).setAttribute("part", new BufferAttribute(new Float32Array(part), 1)).setIndex(idx);
}
class Ellipse extends Curve { // racket hoop in the y-z plane
  constructor(c, a, b) { super(); Object.assign(this, { c, a, b }); }
  getPoint(u, out = new Vector3()) { const q = 2 * Math.PI * u; return out.set(0, this.c + this.a * Math.cos(q), this.b * Math.sin(q)); }
}
// Side profile of the 2D sneaker around the ankle (x forward, y up; rig.ts leg()), extruded across the foot.
const SHOE = [[-5, -5.4], [-5.6, 1.2], [1.5, 2.4], [7, -1.4], [13, -2.6], [16.4, -4.4], [16, -5.4]];
const SOLE = [[-6.4, -6.5], [17.5, -6.5], [17.6, -5.3], [-6.6, -5.1]];
const extrude = (pts, width, round) => new ExtrudeGeometry(new Shape(pts.map(([x, y]) => new Vector2(x, y))), {
  depth: width, bevelEnabled: true, bevelThickness: round, bevelSize: round, bevelSegments: 2, curveSegments: 2,
}).translate(0, 0, -width / 2);

// Hands are built from digits. A digit is a chain of bones (capsules thinning toward the tip) from p along d, its joints
// bending toward w (about d x w) together, each in proportion to its most bend (bend, radians), as a hand closes; given
// obstacles ([{ a, b, r }] capsules), a bone that would sink into one stops there with the joints before it, and the
// joints after it close on (a hand closing on a handle: each bone comes to rest on it, the knuckles stand off it). rs:
// the radius at each joint and at the tip. Returns the bones [{ a, b, ra, rb, x }] (x: the bending axis).
const D = Math.PI / 180, v3 = new Vector3(), w3 = new Vector3();
const gap = (p, o) => { // distance from p to the axis of capsule o
  const ab = v3.subVectors(o.b, o.a), t = Math.min(Math.max(w3.subVectors(p, o.a).dot(ab) / (ab.lengthSq() || 1), 0), 1);
  return w3.copy(o.a).addScaledVector(ab, t).distanceTo(p);
};
function digit(p, d, w, lens, rs, bend, obstacles = []) {
  const axis = new Vector3().crossVectors(d, w).normalize(), q = new Quaternion(), s = new Vector3();
  const chain = (ang) => {
    const dir = d.clone(), out = [];
    let a = p;
    lens.forEach((L, j) => {
      const b = a.clone().addScaledVector(dir.applyQuaternion(q.setFromAxisAngle(axis, ang[j])), L);
      out.push({ a, b, ra: rs[j], rb: rs[j + 1], x: axis });
      a = b;
    });
    return out;
  };
  const sinks = (o) => {
    for (let k = 1; k <= 8; k++) if (obstacles.some((x) => gap(s.lerpVectors(o.a, o.b, k / 8), x) < x.r + o.ra + ((o.rb - o.ra) * k) / 8)) return true;
    return false;
  };
  if (!obstacles.length) return chain(bend);
  const ang = lens.map(() => 0);
  for (let fixed = 0, n = 0; fixed < lens.length && n < 60; n++) { // fixed: joints stopped by a bone resting on something
    const next = ang.map((x, j) => (j < fixed ? x : Math.min(x + bend[j] / 50, bend[j]))), bones = chain(next);
    const hit = bones.findIndex((o, i) => i >= fixed && sinks(o));
    if (hit >= 0) fixed = hit + 1;
    else next.forEach((x, j) => (ang[j] = x));
  }
  return chain(ang);
}
// A bone's surface: a capsule from a (radius ra) to b (radius rb), turned about its axis so its local x lies toward x (a
// digit's bending axis: every bone of a digit, in any pose, keeps one roll, so one pose morphs to another vertex by vertex).
function boneBasis({ a, b, x }) {
  const y = b.clone().sub(a).normalize(), e = x.clone().addScaledVector(y, -x.dot(y)).normalize();
  return new Matrix4().makeBasis(e, y, e.clone().cross(y));
}
const taper = bone => {
  const { a, b, ra, rb } = bone, h = a.distanceTo(b) / 2, pts = [];
  for (let i = 0; i <= 4; i++) pts.push([ra * Math.sin((i * Math.PI) / 8), -h - ra * Math.cos((i * Math.PI) / 8)]);
  for (let i = 4; i >= 0; i--) pts.push([rb * Math.sin((i * Math.PI) / 8), h + rb * Math.cos((i * Math.PI) / 8)]);
  const geo = lathe(pts, 1, 1, undefined, 12);
  return tint(geo, (x, y) => 1 - 0.23 * (x / Math.max(ra, rb)) ** 2 - 0.08 * ease(y, h, h + rb))
    .applyMatrix4(boneBasis(bone).setPosition(v3.addVectors(a, b).multiplyScalar(0.5)));
};
// A palm: a rounded slab (a superellipsoid of exponent 2 / 0.75) laid out by place(t, s, r, gt, gs, gr), which gives the
// point for local t, s, r in -1..1 (along the hand, across it, out of the palm) and the normal for the local gradient
// gt, gs, gr (to be divided by the half axes).
function slab(place) {
  const g = new SphereGeometry(1, 28, 20), pos = g.attributes.position, nor = g.attributes.normal, pw = (x, e) => Math.sign(x) * Math.abs(x) ** e;
  for (let i = 0; i < pos.count; i++) {
    const [x, h, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)], [p, n] = place(pw(x, 0.75), pw(h, 0.75), pw(z, 0.75), pw(x, 1.25), pw(h, 1.25), pw(z, 1.25));
    pos.setXYZ(i, p.x, p.y, p.z), nor.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}
// Fingers from the index to the little finger, the same in every hand: bone lengths, radii (knuckle to tip).
const FINGERS = [[[3.9, 2.4, 1.9], [1.15, 1.08, 1.01, 0.94]], [[4.3, 2.7, 2.1], [1.2, 1.13, 1.06, 0.99]], [[4, 2.5, 2], [1.13, 1.06, 0.99, 0.93]], [[3.3, 2.1, 1.8], [1.02, 0.96, 0.9, 0.84]]];
const THUMB = [[2.9, 2.5], [1.38, 1.24, 1.1]];

// A hand closed on the racket, in the racket's frame, as a real grip holds it: the index knuckle and the heel of the hand
// on the grip's bevel (GRIPS), the handle running diagonally across the palm, so the knuckles step round the handle from
// the index (toward -y, the head) to the little finger, each finger wrapping round it a little up the handle, the index a
// little apart and further up like a trigger finger (trigger 0..1), and the thumb wrapping the other way, its tip in the
// gap the index leaves. The palm is a rounded slab bent round the bar from the wrist to the knuckles; the thumb's
// metacarpal lies in the pad at its base (both drawn with the thumb). bar: the racket's parts the hand closes on
// ([{ a, b, r }]); more: other obstacles (the other hand's bones); y0: the middle finger's knuckle height; left: the left
// hand (wrapping the other way); heel: where on the palm (along it, across it, -1..1) the wrist joins; thumb: how far
// (degrees) the thumb leans up the bar toward the head (on the throat it lies along the frame). Returns the merged
// geometry, the bones (for a hand closing next to this one), the heel point, the palm's width direction there (the
// wrist's) and the outward normal of the back of the hand.
export function fist(bevel, y0, bar, { left = false, trigger = 1, more = [], heel: hp = [-0.8, 0], thumb: tt = 36, littleTilt = 22, stacked = false } = {}) {
  const b = ((bevel - 1) * Math.PI) / 4, e1 = new Vector3(-Math.sin(b), 0, Math.cos(b)), e2 = new Vector3(-e1.z, 0, e1.x).multiplyScalar(left ? -1 : 1);
  const R = (q) => new Vector3().addScaledVector(e1, Math.cos(q * D)).addScaledVector(e2, Math.sin(q * D)); // outward at q degrees (e1 toward e2)
  // round the bar (toward e2, or back with s = -1), tilted toward the head by tilt degrees
  const T = (q, tilt, s = 1) => new Vector3().addScaledVector(e1, -s * Math.sin(q * D)).addScaledVector(e2, s * Math.cos(q * D)).multiplyScalar(Math.cos(tilt * D)).setY(-Math.sin(tilt * D));
  // how far the bar reaches from the racket's axis toward dir at height y (so a hand sits on the throat where it widens)
  const reach = (y, dir) => Math.max(0, ...bar.map((o) => { const u = (y - o.a.y) / (o.b.y - o.a.y); return u >= 0 && u <= 1 ? v3.lerpVectors(o.a, o.b, u).dot(dir) + o.r : 0; }));
  const at = (q, off, y) => R(q).multiplyScalar(reach(y, R(q)) + off).setY(y);
  // what a digit closes on: the bar, the other hand's bones and this hand's (a little soft: fingers press together)
  const bones = [], parts = [], obstacles = () => [...bar, ...more.map((o) => ({ a: o.a, b: o.b, r: o.rb })), ...bones.map((o) => ({ a: o.a, b: o.b, r: o.rb - 0.2 }))];
  // index to little finger: knuckle height from y0, angle round the bar (degrees from e1 toward e2); tilt up the handle;
  // most bend at the three joints (degrees). Built from the little finger, each closing next to the last.
  // A cradle opens the index across the fork. Fan the fingers from the same palm, without pinching the rails.
  const cradle = left && !more.length;
  const F = [
    [-2.05 - 0.7 * trigger, 6, cradle ? 35 : 26, cradle ? [70, 55, 30] : [70, 95, 65]],
    [0, left ? 21 : 26, 24, [80, 105, 70]],
    [1.95, left ? 36 : 33, 19, [85, 105, 70]],
    [3.75, 51, littleTilt, [81, 105, 70]],
  ];
  // On two-handed drives close the gap above the lower index without sliding either palm.
  const stagger = stacked ? [.6, .5, .7, .9] : cradle ? [-.2, -.06, -.06, .06] : [0, 0, 0, 0];
  const TH = 1.7, off = TH + 0.15; // the palm's half thickness; knuckles in its middle
  for (let k = 3; k >= 0; k--) {
    const [dy, angle, tilt, bend] = F[k], [lens, rs] = FINGERS[k];
    const q = stacked ? angle - 2 : angle, lean = stacked ? 20 - 8 * k : tilt;
    parts[k] = digit(at(q, off, y0 + dy + stagger[k]), T(q, lean), R(q).negate(), lens, rs, bend.map((x) => x * D), obstacles());
    bones.push(...parts[k]);
  }
  // The palm in "unrolled" coordinates on the bar (cm round it at radius RN, height): across it W from the little
  // finger's knuckle to the index's, along it L (wrist to knuckles), its middle c so the knuckles lie 0.9 inside its end.
  const RN = 4.2, kn = F.map(([dy, q]) => [(q * D * RN), y0 + dy]), W = [kn[0][0] - kn[3][0], kn[0][1] - kn[3][1]], wl = Math.hypot(...W);
  W[0] /= wl, W[1] /= wl;
  const L = [-W[1], W[0]], LH = 3.9, WH = 4.7, c = [0, 1].map((i) => kn.reduce((s, k) => s + k[i], 0) / 4 - L[i] * (LH - 0.9));
  // the palm's point and normal from local t (along L), s (along W), r (out), bent round the bar
  const place = (t, s, r, gt = 0, gs = 0, gr = 0) => {
    const arc = c[0] + L[0] * LH * t + W[0] * WH * s, y = c[1] + L[1] * LH * t + W[1] * WH * s, q = arc / RN / D, nt = gt / LH, ns = gs / WH;
    // Let the heel wrap over the flared butt without sinking into its rim or
    // pinching back to the shaft axis below the last handle sample.
    const radius = left ? reach(y, R(q)) : reach(Math.min(y, BUTT_Y), R(q)) + BUTT_FLARE * ease(y, 6, BUTT_Y - BUTT_HEIGHT / 2 - 0.2);
    return [R(q).multiplyScalar(radius + off + TH * r).setY(y), T(q, 0).multiplyScalar(L[0] * nt + W[0] * ns).addScaledVector(R(q), gr / TH).setY(L[1] * nt + W[1] * ns).normalize()];
  };
  // the thumb: its metacarpal from the palm's corner by the wrist and the index side, in the pad at its base, then round
  // the bar the other way, steeply up the handle
  const [cmc] = place(-0.55, 0.62, -0.15), tm = cradle ? at(-40, 0.5, y0 - 2.2) : at(-88, 1.85, y0 - 2.2);
  if (left) cmc.sub(tm).setLength(3.4).add(tm); // same thumb metacarpal as openHand
  const tmeta = { a: cmc, b: tm, ra: 1.55, rb: THUMB[1][0], x: left ? R(180) : Y };
  const ax = new Vector3().subVectors(tm, cmc).normalize(), side = new Vector3().crossVectors(ax, R(-66)).normalize();
  const thumb = digit(tm, T(-88, tt, -1), R(-88).negate(), ...THUMB, [55 * D, 75 * D], obstacles());
  // In the left palm the open mesh's +z faces inward; pair corresponding vertices, not opposite surfaces.
  const palm = left ? slab((t,s,r,gt,gs,gr) => place(t,s,-r,gt,gs,-gr)) : slab(place);
  const [heel] = place(...hp, 0), [, back] = place(0, 0, 1, 0, 0, 1), [, wide] = place(...hp, 0, 0, 1, 0);
  return {
    geo: merge([[palm], ...parts.map((f) => f.map(taper)), [blob(cmc.clone().lerp(tm, 0.45).addScaledVector(R(-66), 0.25), ax, side, 2.8, 1.85, 1.7), taper(tmeta), ...thumb.map(taper)]]),
    chains: [...parts, [tmeta, ...thumb]], thumbOut: R(-90),
    bones: [...bones, ...thumb, tmeta], heel, back, wide, across: place(0, 0, 0, 0, 1, 0)[1],
  };
}
// The free hand open, in the hand's frame (wrist at the origin, fingers down -y, palm toward +z for the left hand at rest
// (side 1; -1 the right hand, palm toward -z), thumb forward +x). k 0: relaxed, as a hand at rest, each finger a little
// more bent than the one before it from the index to the little finger, fanned a little, the thumb's pad by the index;
// k 1: stretched out, the fingers nearly straight and spread, the thumb apart (the same mesh, so one morphs to the other).
function openHand(side = 1, k = 0) {
  const u = new Vector3(0, -1, 0), v = new Vector3(1, 0, 0), n = new Vector3(0, 0, side), mix = (a, b) => a + (b - a) * k;
  const P = (pu, pv, pn) => new Vector3().addScaledVector(u, pu).addScaledVector(v, pv).addScaledVector(n, pn);
  // knuckle [along the hand, toward the thumb, toward the palm], fan toward the thumb (degrees), bend at the three joints
  const F = [[[8.2, 3.05, 0.1], 7, [21, 31, 17]], [[8.5, 0.95, 0], 2, [27, 39, 21]], [[8.3, -1.2, 0.1], -4, [33, 47, 25]], [[7.7, -3.25, 0.35], -10, [39, 55, 29]]];
  const fingers = F.map(([kn, fan, bend], i) => digit(P(...kn), u.clone().applyAxisAngle(n, side * mix(fan, 1.8 * fan) * D), n, ...FINGERS[i], bend.map((x, j) => mix(x, [5, 7, 4][j]) * D)));
  const cmc = P(2, 2.5, 0.4), mcp = cmc.clone().addScaledVector(P(mix(0.72, 0.55), mix(0.62, 0.8), mix(0.3, 0.15)).normalize(), 3.4), meta = { a: cmc, b: mcp, ra: 1.55, rb: THUMB[1][0], x: n };
  const thumb = digit(mcp, P(mix(0.98, 0.85), mix(-0.02, 0.45), mix(0.12, 0.08)).normalize(), P(0.05, -0.75, 0.65).normalize(), ...THUMB, [mix(10, 5) * D, mix(20, 8) * D]);
  const ax = new Vector3().subVectors(mcp, cmc).normalize();
  const palm = slab((t, s, r, gt = 0, gs = 0, gr = 0) => [P(4.6 + 4.1 * t, 4.45 * s, 2.1 * r), P(gt / 4.1, gs / 4.45, gr / 2.1).normalize()]);
  const pad = blob(cmc.clone().lerp(mcp, 0.4).addScaledVector(n, 0.3), ax, new Vector3().crossVectors(ax, n).normalize(), 2.7, 1.8, 1.6);
  return { geo: merge([[palm], ...fingers.map((f) => f.map(taper)), [pad, taper(meta), ...thumb.map(taper)]]),
    chains: [...fingers, [meta, ...thumb]] };
}
// Share the sampled poses between WebGL, the outline pass and the CPU renderer.
function addPose(free, attributes) {
  const index = free.morphAttributes.position.length;
  for (const key of ["position", "normal"]) free.morphAttributes[key].push(attributes[key]);
  return index;
}

// Rotate each phalanx and attach the next at its end. A vertex crossfade would
// shorten a curled fingertip by more than half before it cleared the grip.
function uncurl(free, held, open, orientation, lift) {
  const local = orientation.clone().invert(), out = held.thumbOut.clone().applyQuaternion(local);
  const frame = bone => new Quaternion().setFromRotationMatrix(boneBasis(bone));
  const ids = [addPose(free, held.geo.attributes)];
  for (let step = 1; step < 6; step++) {
    const u = step / 6, attrs = {};
    // Keep the existing palm and thumb pad; only the articulated pieces rotate.
    for (const key of ["position", "normal"]) {
      const attr = attrs[key] = held.geo.attributes[key].clone(), target = open.geo.attributes[key].array;
      for (let j = 0; j < target.length; j++) attr.array[j] += (target[j] - attr.array[j]) * u;
    }
    let first = free.attributes.part.array.indexOf(1);
    held.chains.forEach((chain, i) => {
      let a = chain[0].a.clone().sub(held.heel).applyQuaternion(local).lerp(open.chains[i][0].a, u);
      chain.forEach((bone, j) => {
        const end = open.chains[i][j], rot = local.clone().multiply(frame(bone)).slerp(frame(end), u);
        if (i === 4) {
          // The thumb swings around the opposite side of the rail from the fingers.
          const axis = Y.clone().applyQuaternion(rot).cross(out).normalize();
          rot.premultiply(new Quaternion().setFromAxisAngle(axis, lift * D * 4 * u * (1 - u)));
        }
        const b = a.clone().addScaledVector(Y.clone().applyQuaternion(rot), end.a.distanceTo(end.b));
        const piece = taper({ ...bone, a, b, x: new Vector3(1, 0, 0).applyQuaternion(rot) }).attributes;
        // The thenar pad precedes the thumb's three capsules in the merged mesh.
        if (i === 4 && j === 0) first = attrs.position.count - chain.length * piece.position.count;
        for (const key of ["position", "normal"]) attrs[key].array.set(piece[key].array, 3 * first);
        first += piece.position.count;
        a = b;
      });
    });
    ids.push(addPose(free, attrs));
  }
  return [...ids, 0]; // the fully spread hand
}

// Interpolate knots with a common tangent on both sides, including when seeking backwards.
function blendPoses(weights, ids, u) {
  const n = ids.length - 1, t = n * u, i = Math.min(n - 1, Math.floor(t)), f = t - i;
  const add = (k, w) => { if (ids[k] >= 0) weights[ids[k]] += w; };
  const curve = (k, w) => {
    const c = Math.min(n - 1, Math.max(1, k));
    add(c - 1, w); add(c, -2 * w); add(c + 1, w);
  };
  add(i, 1 - f); add(i + 1, f);
  const scale = -f * (1 - f) / 2;
  curve(i, (1 - f) * scale); curve(i + 1, f * scale);
}

// 0 below a, 1 above b, eased between.
const ease = (x, a, b) => { const u = Math.min(Math.max((x - a) / (b - a), 0), 1); return u * u * (3 - 2 * u); };

// Racket face: a light translucent ellipse with a grid of strings (white, tinted by the material colour).
function stringsTexture() {
  const c = Object.assign(document.createElement("canvas"), { width: 128, height: 128 }), g = c.getContext("2d");
  g.fillStyle = "rgba(255,255,255,0.2)";
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "rgba(255,255,255,0.95)";
  g.lineWidth = 3;
  for (let i = 1; i < 8; i++) {
    const p = (i * 128) / 8;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 128); g.moveTo(0, p); g.lineTo(128, p); g.stroke();
  }
  return new CanvasTexture(c);
}

// Keep the digit separate from the limb id so creases on a hand can be lighter than its silhouette.
const ID_VERT = `#include <morphtarget_pars_vertex>
attribute float part; varying vec2 vid; uniform float pid;
void main() {
  vid = vec2(pid, part) / 255.0;
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <project_vertex>
}`;
const ID_FRAG = "varying vec2 vid; void main() { gl_FragColor = vec4(vid, 0.0, 1.0); }";
// Marks a mesh for the outline with part id pid (1..254; the background is 0).
export function outlined(mesh, pid) {
  const g = mesh.geometry;
  if (!g.attributes.part) g.setAttribute("part", new BufferAttribute(new Float32Array(g.attributes.position.count), 1));
  mesh.layers.enable(ID_LAYER);
  mesh.userData.idm = new ShaderMaterial({ uniforms: { pid: { value: pid } }, vertexShader: ID_VERT, fragmentShader: ID_FRAG, side: mesh.material.side });
  return mesh;
}

// Cap the rendered wrist link, not the distance to the grip of a still-open hand.
function supportWeight(rig, heel, weight) {
  const wrist = rig.racket.worldToLocal(rig.at("hand_l", 0, 0, 0));
  const distance = wrist.distanceTo(heel);
  return weight * distance <= 16 ? weight : 16 / distance;
}

// Yield only the inner skin against the grip. In centimetres, the last 1 cm
// of approach softens into a curved compressible pad: t²/(1+t) has zero
// slope at entry, leaves thickness, and never folds two depths onto one plane.
function wristPad(node, geo, radius, fore = false, plane = null) {
  const { position, normal } = geo.attributes, rest = position.clone(), normals = normal.clone();
  const m = new Matrix4(), linear = new Matrix3(), p = new Vector3(), n = new Vector3(), push = new Vector3(), grad = new Vector3();
  return (inv, out) => {
    node.updateWorldMatrix(true, false);
    m.multiplyMatrices(inv, node.matrixWorld);
    if (plane) out = plane;
    push.copy(out).applyMatrix3(linear.setFromMatrix4(m).invert());
    linear.setFromMatrix4(m).transpose();
    position.array.set(rest.array);
    normal.array.set(normals.array);
    for (let i = 0; i < rest.count; i++) {
      if (fore && i % 7 > 2) continue; // only the three distal lathe rings
      p.fromBufferAttribute(rest, i).applyMatrix4(m);
      const side = plane ? 0 : p.x * out.z - p.z * out.x, beyond = plane ? 0 : Math.max(0, p.y - BUTT_Y - BUTT_HEIGHT / 2);
      const t = radius + 1.1 - p.dot(out) - (side * side + beyond * beyond) / 16;
      if (t <= 0) continue;
      p.fromBufferAttribute(rest, i).addScaledVector(push, t * t / (1 + t));
      position.setXYZ(i, p.x, p.y, p.z);
      // Inverse-transpose of the soft compression (including the link's axial scale).
      grad.set(out.x + side * out.z / 8, out.y + beyond / 8, out.z - side * out.x / 8).applyMatrix3(linear);
      n.fromBufferAttribute(normals, i);
      n.addScaledVector(grad, t * (t + 2) * n.dot(push)).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    position.needsUpdate = normal.needsUpdate = true;
    geo.boundingSphere = null;
  };
}

export class Figure {
  // rig: a Rig; st: parsed style.json; grip: a GRIPS name or bevel; ghost: { color, opacity } for the mistake figure.
  constructor(rig, st, grip, ghost) {
    this.group = new Group();
    this.mats = {};
    this.ghost = ghost;
    this.rig = rig;
    this.pid = 0;
    this.garments = [];
    if (ghost) {
      this.depth = new MeshBasicMaterial({ colorWrite: false, ...BEHIND });
      this.gmat = new MeshBasicMaterial({ color: ghost.color, transparent: true, opacity: ghost.opacity, depthWrite: false, ...BEHIND });
    }
    const W = st.width, T = st.trunk, R = st.head.r, j = rig.j, B = rig.bones;
    // add(): one part, with a new outline id unless pid is given; returns what it hung on node.
    // detail(): not on the ghost. id(): a new id for parts that share one.
    const id = () => ++this.pid;
    const add = (node, geo, key, pid) => {
      if (key === "shirt" || key === "sleeve" || key === "shorts") this.garments.push({ node, geo, key });
      pid ??= id();
      if (ghost) {
        const g = new Group().add(Object.assign(new Mesh(geo, this.depth), { renderOrder: 1 }), Object.assign(new Mesh(geo, this.gmat), { renderOrder: 2 }));
        node.add(g);
        return g;
      }
      if (geo.attributes.color) this.mat(key).vertexColors = true;
      const m = outlined(new Mesh(geo, this.mat(key)), pid);
      node.add(m);
      return m;
    };
    const detail = (node, geo, key, pid) => !ghost && add(node, geo, key, pid);

    // Head: sphere BONES.head[1] above the neck base; cap tilted up at the front, brim forward (+x); hair at the back.
    const hc = B.head[1] - NECK, head = new Group();
    head.position.set(0, hc, 0);
    j.head.add(head);
    add(j.neck, bone(W.neck / 2, NECK).translate(0, NECK, 0), "skin");
    const headId = id();
    add(head, new SphereGeometry(R, 22, 16), "skin", headId);
    const cap = new Group(), brim = new Group();
    cap.rotation.z = 0.2;
    head.add(cap);
    add(cap, new SphereGeometry(1.04 * R, 22, 8, 0, 2 * Math.PI, 0, Math.PI / 2 + 0.12), "cap");
    brim.position.set(0.5 * R, 0.1 * R, 0);
    brim.rotation.z = -0.08;
    head.add(brim);
    add(brim, new CylinderGeometry(0.8 * R, 0.8 * R, 1.6, 18, 1, false, 0, Math.PI).scale(1.375, 1, 1), "brim");
    detail(head, new SphereGeometry(1.012 * R, 16, 6, -Math.PI / 2, Math.PI, 1.72, 0.72), "hair", headId);
    this.eyes = [];
    for (const k of [-1, 1]) {
      if (!ghost) {
        const eye = new Group();
        eye.position.set(0.88, -0.11, k * 0.47).normalize().multiplyScalar(0.98 * R);
        head.add(eye);
        detail(eye, new SphereGeometry(0.11 * R, 12, 8), "trim", headId);
        detail(eye, new SphereGeometry(0.067 * R, 10, 8).translate(0.088 * R, 0, 0), "face", headId);
        this.eyes.push(eye);
      }
      detail(head, new SphereGeometry(0.17 * R, 8, 6).translate(-0.1 * R, -0.14 * R, 0.97 * R * k), "skin");
    }
    detail(head, new SphereGeometry(0.15 * R, 8, 6).translate(0.96 * R, -0.18 * R, 0), "skin");

    // A continuous fabric panel and chest-local neckline.
    const top = 0.36 * B.torso + W.sleeve / 2 - 0.5; // chest-local top of the shirt (2D: torso + sleeve / 2 - 0.5)
    const chestPts = [[0, -14], [0.86, -14], [0.92, -4], [0.98, 6], [1, 12], [0.97, top - 5], [0.85, top - 2], [0.55, top - 0.3], [0, top]];
    const shirt = id();
    this.jersey = jersey(j, T, chestPts);
    add(j.pelvis, this.jersey.geo, "shirt", shirt).traverse(o => { o.frustumCulled = false; });
    const rAt = (y) => { const i = chestPts.findIndex(([, py], k) => k > 0 && py >= y); const [r0, y0] = chestPts[i - 1], [r1, y1] = chestPts[i]; return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0); };
    const onChest = (y, z) => { const r = 1.03 * rAt(y), c = Math.min(z / (T.shoulder * r), 1); return new Vector3(T.chest * r * Math.sqrt(1 - c * c), y, z); };
    for (const k of [-1, 1]) {
      const pts = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => onChest(top - 2.2 - 6.3 * u, 4.4 * k * (1 - u)));
      detail(j.chest, new TubeGeometry(new CatmullRomCurve3(pts), 8, 0.7, 5, false), "trim", shirt);
    }
    this.shorts = shorts(j, T, W.shorts / 2);
    add(j.pelvis, this.shorts.geo, "shorts").traverse(o => { o.frustumCulled = false; });

    const armIds = {};
    for (const s of ["l", "r"]) {
      // One id through each limb, so no artificial rings at the wrist, elbow or knee.
      const leg = id(), arm = id();
      armIds[s] = arm;
      const calf = W.leg / 2 - .5;
      add(j["thigh_" + s], bone(W.leg / 2, B.thigh - 21.7).translate(0, -21.7, 0), "skin", leg);
      add(j["shin_" + s], lathe([[0, -B.shin - 3.6], [3.4, -B.shin - 2], [4, -B.shin],
        [4.3, 6 - B.shin], [calf, -19], [calf + .25, -13], [calf, -6], [calf, 0], [0, 0]], 1, 1), "skin", leg);
      add(j["foot_" + s], extrude(SHOE, 7, 1.4), "shoe");
      add(j["foot_" + s], extrude(SOLE, 8.5, 0.5), "sole");
      // arms: sleeve over the upper arm, forearm
      add(j["upper_arm_" + s], cuff(W.sleeve / 2, 0.5 * B.upper), "sleeve", shirt);
      add(j["upper_arm_" + s], bone(W.arm / 2, B.upper - 8).translate(0, -8, 0), "skin", arm);
      // Narrow the sleeve-side muscle into the wrist. The racket hand has a
      // short carpal bridge, so end the forearm skin just before the wrist joint.
      const holding = s === "r" && grip !== "none", length = B.fore - (holding ? 3 : 0);
      const fore = new Group();
      j["forearm_" + s].add(fore);
      const foreGeo = lathe([[0, -length - 2.9], [2.2, -length - 2.1], [3.2, -length],
        [s === "l" ? 3.6 : 3.65, -length + 5], [W.arm / 2, -8], [W.arm / 2, 0], [0, 0]], 1, 1);
      add(fore, foreGeo, "skin", arm);
      if (holding) {
        this.foreSkin = fore;
        this.fitFore = wristPad(fore, foreGeo, W.grip / 2 + BUTT_FLARE, true);
      }
    }

    // Racket (shaft down -y from the grip, strings facing +x): handle and butt cap, throat, hoop, face.
    const rk = rig.racket, L = B.racket, [fa, fb] = B.face, gr = W.grip / 2;
    this.gripVolumes = [];
    const bar = (geometry, key, pid) => {
      this.gripVolumes.push(geometry);
      add(rk, geometry, key, pid);
    };
    bar(new CylinderGeometry(gr, gr, 22, 8).translate(0, -3, 0), "grip");
    bar(new CylinderGeometry(gr + BUTT_FLARE, gr + BUTT_FLARE, BUTT_HEIGHT, 8).translate(0, BUTT_Y, 0), "grip");
    const th = (s) => new Vector3(0, -(L + fa * Math.cos((130 * Math.PI) / 180)), s * fb * Math.sin((130 * Math.PI) / 180));
    const frame = id();
    for (const s of [-1, 1]) bar(rod(new Vector3(0, -15, 0.9 * s), th(s), (W.frame * 0.8) / 2), "frame", frame);
    // The fork starts at -15 while the grip ends at -14. Join them even in profile.
    bar(new CylinderGeometry(1.6, 1.35, 2, 8).translate(0, -14.75, 0), "frame", frame);
    add(rk, new TubeGeometry(new Ellipse(-L, fa, fb), 48, W.frame / 2, 6, true), "frame", frame);
    if (!ghost) {
      this.face = new MeshBasicMaterial({ map: stringsTexture(), transparent: true, side: DoubleSide, depthWrite: false, ...SOLID });
      rk.add(new Mesh(new CircleGeometry(1, 32).rotateY(Math.PI / 2).scale(1, fa, fb).translate(0, -L, 0), this.face));
    }

    // Hands. The racket hand closes on the handle at the grip's bevel (in the racket's frame; what a hand closes on: the
    // handle from the butt cap down, and the throat's two bars), joined to the forearm by a short firm wrist (a flat rod
    // turned with the palm, from the forearm's end to the heel of the hand, placed per frame).
    // Include the collar in the palm surface as well as the finger obstacles.
    // A gap between the cylinders would pinch the palm into the shaft.
    const handle = [{ a: new Vector3(0, BUTT_Y, 0), b: new Vector3(0, -15.75, 0), r: gr - 0.05 }];
    const throat = [-1, 1].map((s) => ({ a: new Vector3(0, -15, 0.9 * s), b: th(s), r: (W.frame * 0.8) / 2 }));
    const bevel = typeof grip === "number" ? grip : GRIPS[grip] ?? 3, rh = fist(bevel, GRIP_Y, handle, { littleTilt: 12 });
    const wristGeo = lathe([[0, -.1], [2.7, 0], [3.35, .23], [3.1, .73], [3.25, 1], [0, 1.1]], 1, .76);
    this.gripHand = add(rk, rh.geo, "hand", armIds.r);
    const gripLink = wristGeo.clone();
    this.hands = { r: { node: rk, heel: rh.heel, back: rh.back, wide: rh.wide, link: add(rk, gripLink, "skin", armIds.r) } };
    if (this.foreSkin) this.hands.r.fit = wristPad(this.hands.r.link, gripLink, gr + BUTT_FLARE);
    if (!ghost) {
      const band = new Group();
      // Keep the patch sewn to the rendered forearm. Driving it from the racket
      // would make a bend of the hand look like rotation of the arm.
      band.position.set(0, -B.fore + 6.35, 0);
      (this.foreSkin ?? j.forearm_r).add(band);
      add(band, new CylinderGeometry(4.2, 3.85, 3.6, 16), "trim");
      add(band, new CylinderGeometry(4.35, 4.05, 2.6, 6, 1, false, -0.45, 0.9), "frame");
      this.band = band;
    }
    // The free hand: open on its own hand joint (relaxed, opening as its arm reaches out: update()), or closed on the
    // racket's throat (the thumb along the frame), or on the handle just above the racket hand with its palm behind the
    // backhand face (two-handed backhand) (setFreeHand()).
    const free = openHand(1).geo, out = openHand(1, 1);
    free.morphAttributes = { position: [out.geo.attributes.position], normal: [out.geo.attributes.normal] };
    this.relaxedKeys = [-1, ...[1 / 3, 2 / 3].map(k => addPose(free, openHand(1, k).geo.attributes)), 0];
    this.holds = {};
    // On an outward semi-western turn the free forearm approaches the opposite rail.
    const farRail = rig.outwardRelease && bevel === GRIPS.semi_western;
    const bars = [...handle, ...throat];
    const holds = [
      ["throat", fist(farRail ? 1 : 5, -17.1, bars, { left: true, trigger: 0, heel: [-0.6, -0.3], thumb: 114, littleTilt: 11 })],
      ["handle", fist(7, -8.3, bars, { left: true, trigger: 0.3, more: rh.bones, heel: [-0.85, -0.2], littleTilt: 11, stacked: bevel === GRIPS.continental })],
    ];
    for (const [mode, lh] of holds) {
      const handleGrip = mode === "handle";
      if (handleGrip) {
        // Soften just the upper palm pad beside the lower thumb or index. Its
        // contact point shifts with the bevel; neither hand slides along the grip.
        const give = bevel === GRIPS.continental ? 3 : bevel === GRIPS.semi_western ? 5.5 : 1.6;
        const { position, normal, part } = lh.geo.attributes, n = new Vector3();
        for (let i = 0; i < position.count; i++) {
          const d = position.getY(i) + 3.5;
          if (part.getX(i) !== 0 || d <= 0) continue;
          const scale = 1 + d / give;
          position.setY(i, d / scale - 3.5);
          n.fromBufferAttribute(normal, i);
          n.setY(n.y * scale * scale).normalize(); // inverse transpose of the pad compression
          normal.setXYZ(i, n.x, n.y, n.z);
        }
      }
      // Put the closed shape in wrist-local axes first. Rotate the palm as a rigid body while the digits curl.
      const z = lh.back.clone().negate(), y = z.clone().cross(lh.across).normalize();
      const orientation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(y.clone().cross(z), y, z));
      lh.geo.translate(-lh.heel.x, -lh.heel.y, -lh.heel.z).applyQuaternion(orientation.clone().invert());
      // The two support modes need independent rest buffers when seeking backwards.
      const bridge = handleGrip ? wristGeo.clone() : wristGeo;
      const hold = this.holds[mode] = { node: rk, heel: lh.heel, wide: lh.wide, link: add(rk, bridge, "skin", armIds.l), orientation };
      if (handleGrip) {
        // The lower thumb projects beyond the grip itself on these bevels.
        // A supporting plane lets the wrist yield without moving the grip or fingers.
        const plane = (bevel === GRIPS.continental ? new Vector3(1, -.6, .4) : new Vector3(1, -1.5, 1.1)).normalize();
        const pos = rh.geo.attributes.position;
        let edge = -Infinity;
        for (let i = 0; i < pos.count; i++) edge = Math.max(edge, v3.fromBufferAttribute(pos, i).dot(plane));
        hold.fit = wristPad(hold.link, bridge, edge - .1, false, plane);
        hold.arc = new Vector3(5, 0, 4.5);
        hold.turnPower = .65;
        hold.curlPower = 2.1;
        hold.curve = uncurl(free, lh, out, orientation, 38);
      } else {
        // Open the fingers earlier on the far rail and lift the thumb clear of it.
        hold.fit = wristPad(hold.link, bridge, gr - .35);
        hold.arc = farRail ? new Vector3(-2.6, 0, 6.1) : rig.outwardRelease ? new Vector3(1, 1.5, -8) : new Vector3(3, 2.5, -9);
        hold.turnPower = rig.outwardRelease ? 1.2 : .6;
        hold.curlPower = farRail ? 4 : 3;
        hold.curve = uncurl(free, lh, out, orientation, farRail ? 28 : 20);
      }
    }
    this.relaxed = add(j.hand_l, free, "hand", armIds.l);
    this.opening = this.relaxed.isMesh ? [this.relaxed] : this.relaxed.children; // its meshes, for the morph
    this.setFreeHand("relaxed");
    // grip "none" (footwork without a racket): no racket, and the racket hand hangs open like the free one
    if (grip === "none") {
      rk.visible = false;
      this.openRight = add(j.hand_r, openHand(-1).geo, "hand", armIds.r);
    }
    this.group.add(rig.root);
  }
  mat(key) {
    return (this.mats[key] ??= new MeshToonMaterial(SOLID));
  }
  // For direct pose callers without a Motion support track.
  setFreeHand(mode) {
    this.free = mode;
  }
  // Training films also set the spread directly, both for calibration and playback.
  poseFingers(amount, curve = this.relaxedKeys) {
    for (const mesh of this.opening) blendPoses(mesh.morphTargetInfluences.fill(0), curve, amount);
  }
  // Per frame, after rig.pose(): wrists and the free hand.
  update() {
    const rig = this.rig, v = new Vector3(), w = new Vector3(), x = new Vector3(), q = new Quaternion(), m = new Matrix4();
    this.jersey.fit();
    this.shorts.fit();
    for (const eye of this.eyes) eye.rotation.set(0, rig.eyeYaw, rig.eyePitch, "YZX");
    const support = rig.support ?? {mode:this.free, weight:1};
    const active = this.holds[support.mode];
    const weight = active ? supportWeight(rig, active.heel, support.weight) : 0;
    this.holdWeight = weight;
    this.relaxed.position.set(0,0,0);
    this.relaxed.quaternion.identity();
    for (const [s, h] of [["r", this.hands.r], ["l", active]]) {
      if (!h) continue;
      w.setFromMatrixPosition(rig.j["hand_" + s].matrixWorld);
      h.node.worldToLocal(w);
      if (s === "r" && this.foreSkin) {
        // Aim only the tapered skin, never the motion or racket. The palm heel
        // determines which side of the butt the wrist approaches on each grip.
        const fore = rig.j.forearm_r, length = rig.bones.fore - 3;
        const end = h.heel.clone().setY(0).normalize().multiplyScalar(6.7);
        end.y = h.heel.y + 3.5;
        const direction = fore.worldToLocal(h.node.localToWorld(end)).normalize();
        this.foreSkin.quaternion.setFromUnitVectors(v.set(0, -1, 0), direction);
        w.copy(h.node.worldToLocal(fore.localToWorld(direction.multiplyScalar(length))));
      }
      w.sub(h.heel); // forearm end, from the heel, in the racket's frame
      if (s === "l") {
        const wrist = rig.j.hand_l;
        // The palm clears the near rail before moving across it. Join the wrist
        // to the actual palm heel, rather than leaving a gap along this arc.
        const heel = h.heel.clone().addScaledVector(w, 1 - weight);
        // Once the fingers are clear, don't keep levering the heel away from
        // the wrist. Keep the full clearance while the fingertips unwrap.
        const clearance = support.taper ? ease(weight, .1, .8) : 1;
        const arc = 4 * weight * (1 - weight) * clearance;
        heel.addScaledVector(h.arc, arc);
        if (arc > 0) {
          // Keep the sideways clearance, but don't let the arc drive the heel back into the forearm.
          const arm = v.set(0, -1, 0).transformDirection(rig.j.forearm_l.matrixWorld).transformDirection(m.copy(h.node.matrixWorld).invert());
          const reach = weight * Math.max(0, -arm.dot(w));
          heel.addScaledVector(arm, Math.max(0, -arc * arm.dot(h.arc) - reach));
        }
        h.link.position.copy(heel);
        w.add(h.heel).sub(heel);
        this.relaxed.position.copy(wrist.worldToLocal(heel.applyMatrix4(h.node.matrixWorld)));
        const target = wrist.getWorldQuaternion(new Quaternion()).invert().multiply(h.node.getWorldQuaternion(q)).multiply(h.orientation);
        if (support.anchor && weight > 0 && weight < 1) {
          const ref = support.anchor.clone().multiply(h.orientation);
          if ((ref.dot(target) < 0) !== (ref.w < 0)) target.set(-target.x, -target.y, -target.z, -target.w);
          const axis = new Vector3(target.x, target.y, target.z);
          const angle = 2 * Math.atan2(axis.length(), target.w);
          this.relaxed.quaternion.setFromAxisAngle(axis.normalize(), angle * weight ** h.turnPower);
        } else this.relaxed.quaternion.slerp(target, weight);
      }
      const len = w.length();
      v.copy(w).divideScalar(len || 1); // the rod's axis; its width along the hand's
      x.copy(h.wide).addScaledVector(v, -h.wide.dot(v)).normalize();
      if (s === "r") h.link.position.copy(h.heel);
      h.link.quaternion.setFromRotationMatrix(m.makeBasis(x, v, w.crossVectors(x, v)));
      h.link.scale.set(1, len, 1);
      if (h.fit && len > 0) {
        // Aim out from the axis toward the nearest point on the bridge's
        // projected centreline. A 1 cm bias toward the heel steadies short links.
        const span = v.setY(0).multiplyScalar(len), out = x.copy(h.link.position).setY(0);
        out.addScaledVector(span, Math.min(1, Math.max(0, -out.dot(span) / (1 + span.lengthSq())))).normalize();
        m.copy(h.node.matrixWorld).invert();
        if (s === "r") this.fitFore(m, out);
        h.fit(m, out);
      }
    }
    { // the free hand opens as its arm reaches out (raised and straight, away from the racket), and rests
      // curled as it hangs, bends or comes near the racket
      const sh = v.setFromMatrixPosition(rig.j.upper_arm_l.matrixWorld), el = w.setFromMatrixPosition(rig.j.forearm_l.matrixWorld);
      const up = new Vector3().subVectors(el, sh).normalize(), fore = x.setFromMatrixPosition(rig.j.hand_l.matrixWorld).sub(el).normalize();
      const shaft = { a: rig.at("racket", 0, 8, 0), b: rig.at("racket", 0, -33, 0) }, apart = gap(rig.at("hand_l", 0, -5, 0), shaft);
      const raised = ease(up.angleTo(v.set(0, -1, 0).transformDirection(rig.j.chest.matrixWorld)), 30 * D, 65 * D);
      // A bent elbow is not a closed fist. Keep a natural spread even as the free arm folds in.
      const rest = rig.freeHandRestSpread;
      const k = rest + (1 - rest) * raised * (1 - ease(up.angleTo(fore), 45 * D, 100 * D)) * ease(apart, 10, 22);
      let spread = k;
      if (rig.ball && rig.tossHold) {
        // Open earlier if the ball rolls past the thumb (+X) or arrives by the little finger (−X).
        const ball = rig.j.hand_l.worldToLocal(v.copy(rig.ball)).sub(x.set(...rig.tossHold));
        const edge = Math.max(ball.x - ball.z, -ball.x) - .5 * ball.y;
        const cup = .18 + (k - .18) * Math.tanh(Math.max(0, edge - .3) / (1 + 2 * k));
        spread = cup + (k - cup) * ease(ball.length(), 2, 14);
      }
      // Open first, then settle from the spread pose as the arm moves away.
      if (active && weight >= 0.5) this.poseFingers(1 - (2 * weight - 1) ** active.curlPower, active.curve);
      else this.poseFingers(spread + (1 - spread) * ease(weight, 0, 0.5));
    }
    for (const h of Object.values(this.holds)) h.link.visible = weight > 0 && h === active;
  }
  // The jersey carries its own theme colours; the other meshes tint their base material.
  setColors(c) {
    if (this.ghost) return;
    const near = (k) => (Array.isArray(c[k]) ? c[k][0] : c[k]);
    const keys = { skin: near("skin"), hand: near("skin"), sleeve: near("shirt"), shirt: "#ffffff", trim: c.trim, shorts: near("shorts"), shoe: near("shoe"), sole: c.sole, hair: c.hair, cap: c.cap, brim: c.brim, face: c.face, frame: c.frame, grip: c.grip };
    for (const [k, v] of Object.entries(keys)) this.mat(k).color.set(v);
    this.jersey.theme(c);
    this.face.color.set(c.strings);
  }
  setGhost(color) {
    this.gmat?.color.set(color);
  }
}

// Outlines as a screen pass: the outlined() meshes are drawn with their part ids (and depth) into a target, then one
// full-screen triangle inks each pixel that has a nearer part (or, for the background, any part) within the line's width
// along 8 directions (sampled at half and full width, so parts thinner than a line still get one). So every line lies on
// the far side of its edge only, keeps one width at any zoom, and a thin part (a finger, the racket frame) is ringed,
// not filled. Inside one part a crease is inked where the depth's second difference over the line's width, divided by
// that width in cm, passes a slope threshold (zoom-independent). The ink's alpha follows how many samples hit, which
// antialiases the lines even where the browser gives no MSAA.
const EDGE_FRAG = `
uniform sampler2D tId, tDepth; uniform vec2 px; uniform float r, near, far, cmpx; uniform bool ortho; uniform vec3 ink; varying vec2 vUv;
float lin(vec2 o) { float d = texture2D(tDepth, vUv + o * px).r; return ortho ? mix(near, far, d) : near * far / (far - d * (far - near)); }
vec2 id(vec2 o) { return texture2D(tId, vUv + o * px).rg; }
void main() {
  vec2 c = id(vec2(0.0));
  float zc = lin(vec2(0.0)), n = 0.0, lap = 0.0;
  vec2 dirs[8] = vec2[8](vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0), vec2(0.7071, 0.7071), vec2(-0.7071, -0.7071), vec2(0.7071, -0.7071), vec2(-0.7071, 0.7071));
  bool edge = false;
  for (int k = 0; k < 8; k++) for (int s = 1; s <= 2; s++) {
    vec2 d = dirs[k] * r * 0.5 * float(s);
    vec2 a = id(d);
    bool outline = abs(a.x - c.x) > 0.002;
    if (outline || abs(a.y - c.y) > 0.002) {
      edge = true;
      if (lin(d) < zc) n += outline ? 1.0 : (min(a.y, c.y) < 0.002 ? 0.17 : 0.43);
    }
  }
  if (c.x > 0.0 && !edge) for (int k = 0; k < 8; k += 2) {
    vec2 d = dirs[k] * r;
    lap = max(lap, abs(lin(d) + lin(-d) - 2.0 * zc));
  }
  float a = max(clamp(n / 3.0, 0.0, 1.0), smoothstep(3.0, 6.0, lap / ((ortho ? 1.0 : zc) * cmpx * r)));
  if (a < 0.01) discard;
  gl_FragColor = vec4(ink, a);
  #include <colorspace_fragment>
}`;
const TRI = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  .setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2)); // one triangle over the whole view
const SCREEN_VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
export class Outline {
  constructor() {
    this.target = new WebGLRenderTarget(1, 1, { depthTexture: new DepthTexture(1, 1), minFilter: NearestFilter, magFilter: NearestFilter });
    this.mat = new ShaderMaterial({
      uniforms: { tId: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, px: { value: new Vector2() }, r: { value: 1 }, near: { value: 1 }, far: { value: 2 }, cmpx: { value: 1 }, ortho: { value: false }, ink: { value: null } },
      vertexShader: SCREEN_VERT, fragmentShader: EDGE_FRAG, transparent: true, depthTest: false, depthWrite: false,
    });
    this.scene = new Scene().add(Object.assign(new Mesh(TRI, this.mat), { frustumCulled: false }));
    this.size = new Vector2();
    this.swapped = [];
  }
  // After gl.render(scene, camera): inks the outlines of the visible outlined() meshes of scene, inside the scissor box
  // [x, y, w, h] (CSS px from the bottom left; omit for the whole view).
  render(gl, scene, camera, ink, box) {
    const size = gl.getDrawingBufferSize(this.size), pr = gl.getPixelRatio(), { background, fog } = scene;
    if (this.target.width !== size.x || this.target.height !== size.y) this.target.setSize(size.x, size.y);
    scene.traverseVisible((o) => o.userData.idm && (this.swapped.push(o, o.material), (o.material = o.userData.idm)));
    Object.assign(scene, { background: null, fog: null });
    camera.layers.set(ID_LAYER);
    gl.setRenderTarget(this.target);
    gl.setClearColor(0, 0);
    gl.clear();
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    camera.layers.set(0);
    Object.assign(scene, { background, fog });
    for (let i = 0; i < this.swapped.length; i += 2) this.swapped[i].material = this.swapped[i + 1];
    this.swapped.length = 0;
    const u = this.mat.uniforms;
    u.px.value.set(1 / size.x, 1 / size.y);
    u.ortho.value = !!camera.isOrthographicCamera;
    u.r.value = (u.ortho.value ? 1.2 : 1.8) * pr;
    u.cmpx.value = (u.ortho.value ? camera.top - camera.bottom : 2 * Math.tan((camera.fov * Math.PI) / 360)) / size.y;
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.ink.value = ink;
    gl.autoClear = false;
    if (box) gl.setScissorTest(true), gl.setScissor(...box);
    gl.render(this.scene, camera);
    gl.setScissorTest(false);
    gl.autoClear = true;
  }
}

// The loop's fade as a screen pass: the scene drawn again without the player (into a target), laid over the frame at
// 1 - a, so the player fades as one layer (no part shows through another) and the court stays as it is.
export class Fade {
  constructor() {
    this.target = new WebGLRenderTarget(1, 1, { samples: 4 });
    this.mat = new ShaderMaterial({
      uniforms: { map: { value: this.target.texture }, a: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, vertexShader: SCREEN_VERT,
      fragmentShader: "uniform sampler2D map; uniform float a; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb, a); \n#include <colorspace_fragment>\n}",
    });
    this.scene = new Scene().add(Object.assign(new Mesh(TRI, this.mat), { frustumCulled: false }));
    this.size = new Vector2();
  }
  // After the frame is drawn: the player's objects (hide) at opacity a over what is behind them.
  render(gl, scene, camera, hide, a) {
    const size = gl.getDrawingBufferSize(this.size), shown = hide.map((o) => o.visible);
    if (this.target.width !== size.x || this.target.height !== size.y) this.target.setSize(size.x, size.y);
    hide.forEach((o) => (o.visible = false));
    gl.setRenderTarget(this.target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    hide.forEach((o, i) => (o.visible = shown[i]));
    this.mat.uniforms.a.value = 1 - a;
    gl.autoClear = false;
    gl.render(this.scene, camera);
    gl.autoClear = true;
  }
}
