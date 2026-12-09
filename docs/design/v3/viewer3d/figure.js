// The 2D cartoon player (content/figure/flat/style.json) in 3D, built from capsules, spheres, lathes and extrusions hung
// on a Rig: big head under a cap whose brim shows where he looks, blue shirt with a lighter panel on the chest front
// only, dark shorts, bare legs, sneakers, orange racket with a light face and strings, a five-finger hand wrapped on the
// handle in the stroke's grip and a wristband whose mark turns with the forearm. Fills are toon-shaded, one colour per
// material on both sides (only the light darkens the side turned away). Outlines are a screen pass (Outline below): each part
// has an id, and ink goes where the id changes (silhouettes and one part over or against another) or the depth creases.
// A ghost figure (the mistake variant) is one translucent colour without outlines; a depth pre-pass keeps it a single
// layer where its parts overlap, and the stencil keeps it behind the solid figure (it only shows where that is not).
import {
  BufferAttribute, BufferGeometry, NearestFilter, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, CircleGeometry, Curve, CylinderGeometry, DepthTexture,
  DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshToonMaterial, NotEqualStencilFunc,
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
export const GRIPS = { eastern_backhand: 1, continental: 2, eastern: 3, semi_western: 4, western: 5, semi_western_backhand: 8 };
const GRIP_DEFAULT = { fh: "semi_western", bh: "eastern_backhand", sv: "continental" };
export const gripOf = (anim, id) => anim.grip ?? GRIP_DEFAULT[id.split(".")[0]] ?? "eastern";

// Shapes, all in cm in the frame of the joint they hang on (a bone runs from its joint down -y to the child).
// Lathe of a unit-radius profile [[r, y]] scaled to an ellipse sx (along x) by sz.
const lathe = (pts, sx, sz, phi = [0, 2 * Math.PI], seg = 20) =>
  new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), seg, phi[0], phi[1]).scale(sx, 1, sz);
const bone = (r, len) => new CapsuleGeometry(r, len, 3, 10).translate(0, -len / 2, 0);
// A tube with a round top and a flat hem len below the joint (sleeves, shorts legs). Lathe profiles run bottom to top,
// which makes their normals point outward.
const dome = (r, len) => {
  const pts = [[0, -len], [r, -len]];
  for (let i = 4; i >= 0; i--) pts.push([r * Math.sin((i * Math.PI) / 8), r * Math.cos((i * Math.PI) / 8)]);
  return lathe(pts, 1, 1, undefined, 14);
};
const Y = new Vector3(0, 1, 0);
// Rod (capped cylinder) or capsule of radius r from a to b.
const along = (geo, a, b) => geo.applyQuaternion(new Quaternion().setFromUnitVectors(Y, new Vector3().subVectors(b, a).normalize()))
  .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
const rod = (a, b, r) => along(new CylinderGeometry(r, r, a.distanceTo(b), 6), a, b);
const seg = (a, b, r) => along(new CapsuleGeometry(r, a.distanceTo(b), 2, 8), a, b);
// Ellipsoid with half axes sx, sy, sz along the unit vectors ex, ey (ez = ex x ey) around c.
const blob = (c, ex, ey, sx, sy, sz) => {
  const ez = new Vector3().crossVectors(ex, ey);
  return new SphereGeometry(1, 14, 10).scale(sx, sy, sz).applyMatrix4(new Matrix4().makeBasis(ex, ey, ez).setPosition(c));
};
// One geometry from several (position and normal), each tagged with its index in the "part" attribute (the outline
// draws a line where the part changes, so fingers merged into one mesh still read as separate fingers).
function merge(groups) {
  const pos = [], nor = [], part = [], idx = [];
  groups.forEach((geos, k) => {
    for (const g of geos) {
      const base = pos.length / 3, p = g.attributes.position.array;
      pos.push(...p);
      nor.push(...g.attributes.normal.array);
      for (let i = 0; i < p.length / 3; i++) part.push(k);
      for (const i of g.index.array) idx.push(base + i); // all parts here are indexed
    }
  });
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(pos), 3))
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

// A hand closed around a bar along y (the racket handle, or the throat for the free hand), in the bar's frame. bevel:
// where the heel pad sits, the index knuckle a little further round (GRIPS); r: the bar's radius; y0: height of the middle finger; left: the left hand (its
// fingers curl the other way). Fingers are rigid phalanges on chords of a ring around the bar, index toward -y (the
// racket head), thumb wrapping the other way from the palm's far edge. Returns the merged geometry, the heel point the
// wrist joins and the outward normal of the back of the hand.
function fist(bevel, r, y0, left = false) {
  const b = ((bevel - 1) * Math.PI) / 4, e1 = new Vector3(-Math.sin(b), 0, Math.cos(b)), e2 = new Vector3(-e1.z, 0, e1.x).multiplyScalar(left ? -1 : 1);
  const ring = (q, rr, y) => new Vector3().addScaledVector(e1, rr * Math.cos(q)).addScaledVector(e2, rr * Math.sin(q)).setY(y);
  const chain = (q, rr, y, lens, dy, fr, dir = 1) => {
    const pts = [ring(q, rr, y)], out = [];
    for (const L of lens) pts.push(ring((q += dir * 2 * Math.asin(Math.min(L / (2 * rr), 1))), rr, (y += dy)));
    for (let i = 0; i < lens.length; i++) out.push(seg(pts[i], pts[i + 1], fr * (i === 2 ? 0.92 : 1)));
    return out;
  };
  const F = [[-3.2, 0.57, 1.3, [4.2, 2.6, 2.2], -0.7], [-0.6, 0.45, 1.35, [4.6, 2.9, 2.4], 0], [1.9, 0.39, 1.25, [4.3, 2.7, 2.2], 0.1], [4.2, 0.29, 1.1, [3.4, 2.1, 1.9], 0.2]];
  const qp = -0.35, t = new Vector3().addScaledVector(e1, -Math.sin(qp)).addScaledVector(e2, Math.cos(qp)).normalize(), n = ring(qp, 1, 0).normalize();
  const palm = [blob(ring(qp, r + 2.1, y0 + 1.4), t, Y, 4.6, 5.6, 2.5), blob(ring(-1.1, r + 1.9, y0 - 0.9), t, Y, 2.3, 2.6, 2.1)];
  return {
    geo: merge([palm, ...F.map(([y, q, fr, lens, dy]) => chain(q, r + fr, y0 + y, lens, dy, fr)), chain(-1.3, r + 1.45, y0 - 1.8, [3.4, 2.8], -1.5, 1.38, -1)]),
    heel: ring(qp, r + 2.3, y0 + 5.2), back: n,
  };
}
// The free hand open and relaxed, in the hand's frame (wrist at the origin, fingers down -y, palm toward +z for the left
// hand at rest, thumb forward +x).
function openHand(side = 1) {
  const chain = (p, lens, bend, fr) => {
    const out = [], d = new Vector3(0, -1, 0), q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -side * bend);
    for (const L of lens) {
      d.applyQuaternion(q);
      const e = p.clone().addScaledVector(d, L);
      out.push(seg(p, e, fr));
      p = e;
    }
    return out;
  };
  const X = new Vector3(1, 0, 0);
  const fingers = [[2.6, 1.25, [3.8, 2.4, 2]], [0.85, 1.3, [4.2, 2.6, 2.2]], [-0.9, 1.22, [3.9, 2.4, 2]], [-2.6, 1.08, [3.1, 2, 1.8]]]
    .map(([x, fr, lens]) => chain(new Vector3(x, -8.2, 0), lens, 0.38, fr));
  const thumb = [seg(new Vector3(2.8, -3.2, 0.6 * side), new Vector3(4.6, -6, 1.6 * side), 1.4), seg(new Vector3(4.6, -6, 1.6 * side), new Vector3(5.2, -8.5, 2 * side), 1.3)];
  return merge([[blob(new Vector3(0, -4.6, 0), X, Y, 4.3, 4.4, 2)], ...fingers, thumb]);
}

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

// Id pass material: the part id (pid + the vertex's part) in red, for the Outline.
const ID_VERT = "attribute float part; varying float vid; uniform float pid; void main() { vid = (pid + part) / 255.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const ID_FRAG = "varying float vid; void main() { gl_FragColor = vec4(vid, 0.0, 0.0, 1.0); }";
// Marks a mesh for the outline with part id pid (1..254; the background is 0).
export function outlined(mesh, pid) {
  const g = mesh.geometry;
  if (!g.attributes.part) g.setAttribute("part", new BufferAttribute(new Float32Array(g.attributes.position.count), 1));
  mesh.layers.enable(ID_LAYER);
  mesh.userData.idm = new ShaderMaterial({ uniforms: { pid: { value: pid } }, vertexShader: ID_VERT, fragmentShader: ID_FRAG, side: mesh.material.side });
  return mesh;
}

export class Figure {
  // rig: a Rig; st: parsed style.json; grip: a GRIPS name or bevel; ghost: { color, opacity } for the mistake figure.
  constructor(rig, st, grip, ghost) {
    this.group = new Group();
    this.mats = {};
    this.ghost = ghost;
    this.rig = rig;
    this.pid = 0;
    if (ghost) {
      this.depth = new MeshBasicMaterial({ colorWrite: false, ...BEHIND });
      this.gmat = new MeshBasicMaterial({ color: ghost.color, transparent: true, opacity: ghost.opacity, depthWrite: false, ...BEHIND });
    }
    const W = st.width, T = st.trunk, R = st.head.r, j = rig.j, B = rig.bones;
    // add(): one part, with new outline ids (6 for a merged hand) unless pid is given; returns what it hung on node.
    // detail(): not on the ghost. id(): a new id for parts that share one.
    const id = () => ++this.pid;
    const add = (node, geo, key, pid) => {
      pid ??= (this.pid += geo.attributes.part ? 6 : 1) - (geo.attributes.part ? 5 : 0);
      if (ghost) {
        const g = new Group().add(Object.assign(new Mesh(geo, this.depth), { renderOrder: 1 }), Object.assign(new Mesh(geo, this.gmat), { renderOrder: 2 }));
        node.add(g);
        return g;
      }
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
    for (const k of [-1, 1]) {
      detail(head, new SphereGeometry(0.11 * R, 8, 6).translate(...new Vector3(0.82, -0.08, 0.55 * k).normalize().multiplyScalar(0.96 * R).toArray()), "face", headId);
      detail(head, new SphereGeometry(0.17 * R, 8, 6).translate(-0.1 * R, -0.14 * R, 0.97 * R * k), "skin");
    }
    detail(head, new SphereGeometry(0.15 * R, 8, 6).translate(0.96 * R, -0.18 * R, 0), "skin");

    // Shirt: waist on the spine joint and chest on the chest joint, so the coil between hips and shoulders shows (one
    // outline id: a line only where the chest overhangs the waist). Each has the lighter panel on its front (+x) only.
    // The waist flares a little at the hem so the shorts' top stays inside it. Shorts on the pelvis, a leg on each thigh.
    const top = 0.36 * B.torso + W.sleeve / 2 - 0.5; // chest-local top of the shirt (2D: torso + sleeve / 2 - 0.5)
    const chestPts = [[0, -14], [0.86, -14], [0.92, -4], [0.98, 6], [1, 12], [0.97, top - 5], [0.85, top - 2], [0.55, top - 0.3], [0, top]];
    const waistPts = [[0, -9], [1.04, -9], [1.02, -6], [1, -3], [1, 10], [0.96, 22], [0, 22]];
    const hemW = T.hip + 1.5, hemD = T.hip_depth + 1, shirt = id();
    add(j.chest, lathe(chestPts, T.chest, T.shoulder, undefined, 28), "shirt", shirt);
    add(j.spine, lathe(waistPts, hemD, hemW, undefined, 28), "shirt", shirt);
    // the panel: the front 110 degrees of the same surface, a hair outside it; a white V-neck on it (2D trim)
    const panel = (pts, d, w, y1) => lathe(pts.slice(1, -1).filter(([, y]) => y <= y1), d + 0.25, w + 0.25, [Math.PI / 2 - 0.96, 1.92], 16);
    add(j.chest, panel(chestPts, T.chest, T.shoulder, top - 1.5), "chest", shirt);
    add(j.spine, panel(waistPts, hemD, hemW, 22), "chest", shirt);
    const rAt = (y) => { const i = chestPts.findIndex(([, py], k) => k > 0 && py >= y); const [r0, y0] = chestPts[i - 1], [r1, y1] = chestPts[i]; return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0); };
    const onChest = (y, z) => { const r = 1.03 * rAt(y), c = Math.min(z / (T.shoulder * r), 1); return new Vector3(T.chest * r * Math.sqrt(1 - c * c), y, z); };
    for (const k of [-1, 1]) {
      const pts = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => onChest(top - 2.2 - 6.3 * u, 4.4 * k * (1 - u)));
      detail(j.chest, new TubeGeometry(new CatmullRomCurve3(pts), 8, 0.7, 5, false), "trim", shirt);
    }
    add(j.pelvis, lathe([[0, -9], [0.92, -9], [1, -6], [1, 4], [0.95, 7], [0, 7]], T.hip_depth, T.hip, undefined, 28), "shorts");

    for (const s of ["l", "r"]) {
      // legs: shorts leg, thigh, shin, sneaker with its sole (thigh and shin, and upper arm and forearm, share an
      // outline id: the joint shows by its depth crease, not by the capsules' jagged intersection)
      const leg = id(), arm = id();
      add(j["thigh_" + s], dome(W.shorts / 2, 20).translate(0, -3, 0), "shorts");
      add(j["thigh_" + s], bone(W.leg / 2, B.thigh), "skin", leg);
      add(j["shin_" + s], bone(W.leg / 2 - 0.5, B.shin), "skin", leg);
      add(j["foot_" + s], extrude(SHOE, 7, 1.4), "shoe");
      add(j["foot_" + s], extrude(SOLE, 8.5, 0.5), "sole");
      // arms: sleeve over the upper arm, forearm
      add(j["upper_arm_" + s], dome(W.sleeve / 2, 0.5 * B.upper), "sleeve");
      add(j["upper_arm_" + s], bone(W.arm / 2, B.upper), "skin", arm);
      add(j["forearm_" + s], bone(W.arm / 2, B.fore), "skin", arm);
    }

    // Racket (shaft down -y from the grip, strings facing +x): handle and butt cap, throat, hoop, face.
    const rk = rig.racket, L = B.racket, [fa, fb] = B.face, gr = W.grip / 2;
    add(rk, new CylinderGeometry(gr, gr, 22, 8).translate(0, -3, 0), "grip");
    add(rk, new CylinderGeometry(gr + 0.7, gr + 0.7, 1.6, 8).translate(0, 8, 0), "grip");
    const th = (s) => new Vector3(0, -(L + fa * Math.cos((130 * Math.PI) / 180)), s * fb * Math.sin((130 * Math.PI) / 180));
    const frame = id();
    for (const s of [-1, 1]) add(rk, rod(new Vector3(0, -15, 0.9 * s), th(s), (W.frame * 0.8) / 2), "frame", frame);
    add(rk, new TubeGeometry(new Ellipse(-L, fa, fb), 48, W.frame / 2, 6, true), "frame", frame);
    if (!ghost) {
      this.face = new MeshBasicMaterial({ map: stringsTexture(), transparent: true, side: DoubleSide, depthWrite: false, ...SOLID });
      rk.add(new Mesh(new CircleGeometry(1, 32).rotateY(Math.PI / 2).scale(1, fa, fb).translate(0, -L, 0), this.face));
    }

    // Hands. The racket hand wraps the handle at the grip's bevel (in the racket's frame), joined to the forearm by a
    // short firm wrist (a rod from the forearm's end to the heel of the hand, placed per frame). A wristband at the
    // forearm's end turns its mark toward the back of the hand, so pronation and supination show.
    const bevel = typeof grip === "number" ? grip : GRIPS[grip] ?? 3, rh = fist(bevel, gr, 0.6);
    const wristGeo = new CylinderGeometry(4, 4, 1, 10).translate(0, 0.5, 0);
    const rpid = this.pid + 1;
    add(rk, rh.geo, "skin");
    this.hands = { r: { node: rk, heel: rh.heel, back: rh.back, link: add(rk, wristGeo, "skin", rpid) } };
    if (!ghost) {
      const band = new Group();
      band.position.set(0, -B.fore + 3.2, 0);
      j.forearm_r.add(band);
      add(band, new CylinderGeometry(W.arm / 2 + 0.55, W.arm / 2 + 0.55, 3.6, 16), "trim");
      add(band, new CylinderGeometry(W.arm / 2 + 0.85, W.arm / 2 + 0.85, 2.6, 6, 1, false, -0.45, 0.9), "frame");
      this.band = band;
    }
    // The free hand: open and relaxed on its own hand joint, or closed on the racket's throat, or on the handle just above
    // the racket hand with its palm behind the backhand face (two-handed backhand) (setFreeHand()).
    this.relaxed = add(j.hand_l, openHand(1), "skin");
    this.holds = {};
    for (const [mode, lh] of [["throat", fist(5, 2.6, -18, true)], ["handle", fist(7, gr, -9.4, true)]]) {
      const lpid = this.pid + 1, lgeo = add(rk, lh.geo, "skin");
      this.holds[mode] = { node: rk, heel: lh.heel, back: lh.back, link: add(rk, wristGeo, "skin", lpid), lgeo };
    }
    this.setFreeHand("relaxed");
    // grip "none" (footwork without a racket): no racket, and the racket hand hangs open like the free one
    if (grip === "none") rk.visible = false, add(j.hand_r, openHand(-1), "skin");
    this.group.add(rig.root);
  }
  mat(key) {
    return (this.mats[key] ??= new MeshToonMaterial(SOLID));
  }
  // "relaxed", "throat" or "handle" (the motion's hand_l, main.js); a hold falls back to relaxed when the left wrist is
  // more than 16 cm from it (the motion did not bring the hand there).
  setFreeHand(mode) {
    this.free = mode;
  }
  // Per frame, after rig.pose(): wrists, the wristband's mark and the free hand.
  update() {
    const rig = this.rig, v = new Vector3(), w = new Vector3(), q = new Quaternion(), hold = this.holds[this.free];
    let held = !!hold;
    for (const [s, h] of [["r", this.hands.r], ["l", hold]]) {
      if (!h) continue;
      w.setFromMatrixPosition(rig.j["hand_" + s].matrixWorld);
      h.node.worldToLocal(w).sub(h.heel); // forearm end, from the heel, in the racket's frame
      if (s === "l" && w.length() > 16) held = false;
      h.link.position.copy(h.heel);
      h.link.quaternion.setFromUnitVectors(Y, v.copy(w).normalize());
      h.link.scale.set(1, w.length(), 1);
    }
    this.relaxed.visible = !held;
    for (const h of Object.values(this.holds)) h.link.visible = h.lgeo.visible = held && h === hold;
    if (this.band) { // the back of the hand in the forearm's frame, turned about the forearm's axis
      v.copy(this.hands.r.back).applyQuaternion(rig.racket.getWorldQuaternion(q)).applyQuaternion(rig.j.forearm_r.getWorldQuaternion(q).invert());
      this.band.rotation.y = Math.atan2(v.x, v.z);
    }
  }
  // Colours of a theme (themeColors()): every part takes the first shade of a [near, far] pair (one skin, one sleeve,
  // shorts and shoe colour on both sides), except the shirt body: the far shade, with the light panel on its front.
  setColors(c) {
    if (this.ghost) return;
    const near = (k) => (Array.isArray(c[k]) ? c[k][0] : c[k]);
    const keys = { skin: near("skin"), sleeve: near("shirt"), shirt: c.shirt[1], chest: c.chest, trim: c.trim, shorts: near("shorts"), shoe: near("shoe"), sole: c.sole, hair: c.hair, cap: c.cap, brim: c.brim, face: c.face, frame: c.frame, grip: c.grip };
    for (const [k, v] of Object.entries(keys)) this.mat(k).color.set(v);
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
uniform sampler2D tId, tDepth; uniform vec2 px; uniform float r, near, far, cmpx; uniform vec3 ink; varying vec2 vUv;
float lin(vec2 o) { float d = texture2D(tDepth, vUv + o * px).r; return near * far / (far - d * (far - near)); }
float id(vec2 o) { return texture2D(tId, vUv + o * px).r; }
void main() {
  float c = id(vec2(0.0)), zc = lin(vec2(0.0)), n = 0.0, lap = 0.0;
  vec2 dirs[8] = vec2[8](vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0), vec2(0.7071, 0.7071), vec2(-0.7071, -0.7071), vec2(0.7071, -0.7071), vec2(-0.7071, 0.7071));
  bool edge = false;
  for (int k = 0; k < 8; k++) for (int s = 1; s <= 2; s++) {
    vec2 d = dirs[k] * r * 0.5 * float(s);
    float a = id(d);
    if (abs(a - c) > 0.002) { edge = true; if (lin(d) < zc) n += 1.0; }
  }
  if (c > 0.0 && !edge) for (int k = 0; k < 8; k += 2) {
    vec2 d = dirs[k] * r;
    lap = max(lap, abs(lin(d) + lin(-d) - 2.0 * zc));
  }
  float a = max(clamp(n / 3.0, 0.0, 1.0), smoothstep(3.0, 6.0, lap / (zc * cmpx * r)));
  if (a < 0.01) discard;
  gl_FragColor = vec4(ink, a);
  #include <colorspace_fragment>
}`;
export class Outline {
  constructor() {
    this.target = new WebGLRenderTarget(1, 1, { depthTexture: new DepthTexture(1, 1), minFilter: NearestFilter, magFilter: NearestFilter });
    this.mat = new ShaderMaterial({
      uniforms: { tId: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, px: { value: new Vector2() }, r: { value: 1 }, near: { value: 1 }, far: { value: 2 }, cmpx: { value: 1 }, ink: { value: null } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: EDGE_FRAG, transparent: true, depthTest: false, depthWrite: false,
    });
    const tri = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
      .setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.scene = new Scene().add(Object.assign(new Mesh(tri, this.mat), { frustumCulled: false }));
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
    u.r.value = 1.8 * pr;
    u.cmpx.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / size.y; // cm per pixel at 1 cm depth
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
