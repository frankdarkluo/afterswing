// The 2D cartoon player (content/figure/flat/style.json) in 3D, built from capsules, spheres, lathes and extrusions hung
// on a Rig: big head under a cap whose brim shows where he looks, blue shirt with a lighter panel on the chest front
// only, dark shorts, bare legs, sneakers, orange racket with a light face and strings. Fills are toon-shaded; each part
// gets an outline from an inverted hull (the same shape grown by the line width, drawn from the inside in ink).
// A ghost figure (the mistake variant) is one translucent colour without outlines; a depth pre-pass keeps it a single
// layer where its parts overlap, and the stencil keeps it behind the solid figure (it only shows where that is not).
import {
  BackSide, CapsuleGeometry, CanvasTexture, CircleGeometry, Curve, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group,
  LatheGeometry, Mesh, MeshBasicMaterial, MeshToonMaterial, NotEqualStencilFunc, Quaternion, ReplaceStencilOp, Shape, SphereGeometry,
  TubeGeometry, Vector2, Vector3,
} from "./vendor/three.module.min.js";
import { NECK } from "./rig.js";

const OUT = 0.75, THIN = 0.45; // outline widths (cm): body, small parts and racket
const SOLID = { stencilWrite: true, stencilRef: 1, stencilZPass: ReplaceStencilOp }; // the solid figure marks its pixels
const BEHIND = { stencilWrite: true, stencilRef: 1, stencilFunc: NotEqualStencilFunc }; // the ghost skips them

// Colours of a theme: style.json's base colours with the theme's overrides (rig.ts themed()).
export function themeColors(st, theme) {
  const t = st.themes?.[theme] ?? {};
  return { ...st.color, ...t.color, ink: theme === "light" ? "#1e3228" : "#000000" }; // outline: the app's ink on paper
}

// Shapes, all in cm in the frame of the joint they hang on (a bone runs from its joint down -y to the child).
// Lathe of a unit-radius profile [[r, y]] scaled to an ellipse sx (along x) by sz; grow also stretches it g up and down.
const lathe = (pts, sx, sz, g = 0, phi = [0, 2 * Math.PI], seg = 20) => {
  const ys = pts.map(([, y]) => y), mid = (Math.min(...ys) + Math.max(...ys)) / 2, k = 1 + g / (Math.max(...ys) - mid);
  return new LatheGeometry(pts.map(([r, y]) => new Vector2(r, mid + (y - mid) * k)), seg, phi[0], phi[1]).scale(sx + g, 1, sz + g);
};
const bone = (r, len) => new CapsuleGeometry(r, len, 3, 10).translate(0, -len / 2, 0);
// A tube with a round top and a flat hem len below the joint (sleeves, shorts legs). Lathe profiles run bottom to top,
// which makes their normals point outward.
const dome = (r, len) => {
  const pts = [[0, -len], [r, -len]];
  for (let i = 4; i >= 0; i--) pts.push([r * Math.sin((i * Math.PI) / 8), r * Math.cos((i * Math.PI) / 8)]);
  return lathe(pts, 1, 1, 0, undefined, 12);
};
// Rod of radius r from a to b.
const rod = (a, b, r) => {
  const d = new Vector3().subVectors(b, a);
  return new CylinderGeometry(r, r, d.length(), 6).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()))
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
};
class Ellipse extends Curve { // racket hoop in the y-z plane
  constructor(c, a, b) { super(); Object.assign(this, { c, a, b }); }
  getPoint(u, out = new Vector3()) { const q = 2 * Math.PI * u; return out.set(0, this.c + this.a * Math.cos(q), this.b * Math.sin(q)); }
}
// Side profile of the 2D sneaker around the ankle (x forward, y up; rig.ts leg()), extruded across the foot.
const SHOE = [[-5, -5.4], [-5.6, 1.2], [1.5, 2.4], [7, -1.4], [13, -2.6], [16.4, -4.4], [16, -5.4]];
const SOLE = [[-6.4, -6.5], [17.5, -6.5], [17.6, -5.3], [-6.6, -5.1]];
const extrude = (pts, width, round, grow) => {
  const geo = new ExtrudeGeometry(new Shape(pts.map(([x, y]) => new Vector2(x, y))), {
    depth: width, bevelEnabled: true, bevelThickness: round + grow, bevelSize: round + grow, bevelSegments: 2, curveSegments: 2,
  });
  return geo.translate(0, 0, -width / 2);
};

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

export class Figure {
  // rig: a Rig; st: parsed style.json; ghost: { color, opacity } for the translucent mistake figure.
  constructor(rig, st, ghost) {
    this.group = new Group();
    this.mats = {};
    this.ghost = ghost;
    if (ghost) {
      this.depth = new MeshBasicMaterial({ colorWrite: false, ...BEHIND });
      this.gmat = new MeshBasicMaterial({ color: ghost.color, transparent: true, opacity: ghost.opacity, depthWrite: false, ...BEHIND });
    } else this.ink = new MeshBasicMaterial({ side: BackSide, ...SOLID });
    const W = st.width, T = st.trunk, R = st.head.r, j = rig.j, B = rig.bones;
    const add = (node, make, key, w = OUT) => {
      if (ghost) {
        const g = make(0);
        node.add(Object.assign(new Mesh(g, this.depth), { renderOrder: 1 }), Object.assign(new Mesh(g, this.gmat), { renderOrder: 2 }));
        return;
      }
      node.add(new Mesh(make(0), this.mat(key)));
      if (w) node.add(new Mesh(make(w), this.ink));
    };
    const detail = (node, make, key, w = THIN) => !ghost && add(node, make, key, w); // face details: not on the ghost

    // Head: sphere BONES.head[1] above the neck base; cap tilted up at the front, brim forward (+x); hair at the back.
    const hc = B.head[1] - NECK, head = new Group();
    head.position.set(0, hc, 0);
    j.head.add(head);
    add(j.neck, (g) => bone(W.neck / 2 + g, NECK).translate(0, NECK, 0), "skin");
    add(head, (g) => new SphereGeometry(R + g, 22, 16), "skin");
    const cap = new Group(), brim = new Group();
    cap.rotation.z = 0.2;
    head.add(cap);
    add(cap, (g) => new SphereGeometry(1.04 * R + g, 22, 8, 0, 2 * Math.PI, 0, Math.PI / 2 + 0.12), "cap");
    brim.position.set(0.5 * R, 0.1 * R, 0);
    brim.rotation.z = -0.08;
    head.add(brim);
    add(brim, (g) => new CylinderGeometry(0.8 * R + g, 0.8 * R + g, 1.6 + 2 * g, 18, 1, false, 0, Math.PI).scale(1.375, 1, 1), "brim");
    detail(head, () => new SphereGeometry(1.012 * R, 16, 6, -Math.PI / 2, Math.PI, 1.72, 0.72), "hair", 0);
    for (const k of [-1, 1]) {
      detail(head, () => new SphereGeometry(0.11 * R, 8, 6).translate(...new Vector3(0.82, -0.08, 0.55 * k).normalize().multiplyScalar(0.96 * R).toArray()), "face", 0);
      detail(head, (g) => new SphereGeometry(0.17 * R + g, 8, 6).translate(-0.1 * R, -0.14 * R, 0.97 * R * k), "ear");
    }
    detail(head, (g) => new SphereGeometry(0.15 * R + g, 8, 6).translate(0.96 * R, -0.18 * R, 0), "skin");

    // Shirt: waist on the spine joint and chest on the chest joint, so the coil between hips and shoulders shows. Each
    // has the lighter panel on its front (+x) only. Shorts on the pelvis, with a leg down each thigh.
    const top = 0.36 * B.torso + W.sleeve / 2 - 0.5; // chest-local top of the shirt (2D: torso + sleeve / 2 - 0.5)
    const chestPts = [[0, -14], [0.86, -14], [0.92, -4], [0.98, 6], [1, 12], [0.97, top - 5], [0.85, top - 2], [0.55, top - 0.3], [0, top]];
    const waistPts = [[0, -9], [0.97, -9], [1, -3], [1, 10], [0.96, 22], [0, 22]];
    const hemW = T.hip + 1.5, hemD = T.hip_depth + 1;
    add(j.chest, (g) => lathe(chestPts, T.chest, T.shoulder, g), "shirt");
    add(j.spine, (g) => lathe(waistPts, hemD, hemW, g), "shirt");
    // the panel: the front 110 degrees of the same surface, a hair outside it; a white V-neck at its top (2D trim)
    const panel = (pts, d, w, y1) => lathe(pts.slice(1, -1).filter(([, y]) => y <= y1), d + 0.25, w + 0.25, 0, [Math.PI / 2 - 0.96, 1.92], 12);
    add(j.chest, () => panel(chestPts, T.chest, T.shoulder, top - 1.5), "chest", 0);
    add(j.spine, () => panel(waistPts, hemD, hemW, 22), "chest", 0);
    for (const k of [-1, 1]) detail(j.chest, () => rod(new Vector3(0.8 * T.chest, top - 2.2, 4.4 * k), new Vector3(0.99 * T.chest, top - 8.5, 0), 0.8), "trim", 0);
    add(j.pelvis, (g) => lathe([[0, -9], [0.92, -9], [1, -6], [1, 4], [0.95, 7], [0, 7]], T.hip_depth, T.hip, g), "shorts");

    for (const s of ["l", "r"]) {
      // legs: shorts leg, thigh, shin, sneaker with its sole
      add(j["thigh_" + s], (g) => dome(W.shorts / 2 + g, 20 + g).translate(0, -3, 0), "shorts");
      add(j["thigh_" + s], (g) => bone(W.leg / 2 + g, B.thigh), "skin");
      add(j["shin_" + s], (g) => bone(W.leg / 2 - 0.5 + g, B.shin), "skin");
      add(j["foot_" + s], (g) => extrude(SHOE, 7, 1.4, g), "shoe");
      add(j["foot_" + s], (g) => extrude(SOLE, 8.5, 0.5, g), "sole", THIN);
      // arms: sleeve over the upper arm, forearm, fist (the racket hand's 8 cm past the wrist, on a short hand bone)
      add(j["upper_arm_" + s], (g) => dome(W.sleeve / 2 + g, 0.5 * B.upper + g), "sleeve");
      add(j["upper_arm_" + s], (g) => bone(W.arm / 2 + g, B.upper), "skin");
      add(j["forearm_" + s], (g) => bone(W.arm / 2 + g, B.fore), "skin");
      if (s === "r") add(j.hand_r, (g) => bone(W.arm / 2 + g, B.hand), "skin");
      add(j["hand_" + s], (g) => new SphereGeometry(W.hand / 2 + g, 12, 9).translate(0, s === "r" ? -B.hand : -3, 0), "skin");
    }

    // Racket (shaft down -y from the grip, strings facing +x): handle and butt cap, throat, hoop, face.
    const rk = rig.racket, L = B.racket, [fa, fb] = B.face;
    add(rk, (g) => new CylinderGeometry(W.grip / 2 + g, W.grip / 2 + g, 22 + 2 * g, 8).translate(0, -3, 0), "grip", THIN);
    add(rk, (g) => new CylinderGeometry(W.grip / 2 + 0.7 + g, W.grip / 2 + 0.7 + g, 1.6 + 2 * g, 8).translate(0, 8, 0), "grip", THIN);
    const th = (s) => new Vector3(0, -(L + fa * Math.cos((130 * Math.PI) / 180)), s * fb * Math.sin((130 * Math.PI) / 180));
    for (const s of [-1, 1]) add(rk, (g) => rod(new Vector3(0, -15, 0.9 * s), th(s), (W.frame * 0.8) / 2 + g), "frame", THIN);
    add(rk, (g) => new TubeGeometry(new Ellipse(-L, fa, fb), 48, W.frame / 2 + g, 6, true), "frame", THIN);
    if (!ghost) {
      this.face = new MeshBasicMaterial({ map: stringsTexture(), transparent: true, side: DoubleSide, depthWrite: false, ...SOLID });
      rk.add(new Mesh(new CircleGeometry(1, 32).rotateY(Math.PI / 2).scale(1, fa, fb).translate(0, -L, 0), this.face));
    }
    this.group.add(rig.root);
  }
  mat(key) {
    return (this.mats[key] ??= new MeshToonMaterial(SOLID));
  }
  // Colours of a theme (themeColors()); parts take the near shade of a [near, far] pair, the shirt body the far one.
  setColors(c) {
    if (this.ghost) return;
    const near = (k) => (Array.isArray(c[k]) ? c[k][0] : c[k]);
    const keys = { skin: near("skin"), ear: c.skin[1], shirt: c.shirt[1], sleeve: near("shirt"), chest: c.chest, trim: c.trim, shorts: near("shorts"), shoe: near("shoe"), sole: c.sole, hair: c.hair, cap: c.cap, brim: c.brim, face: c.face, frame: c.frame, grip: c.grip };
    for (const [k, v] of Object.entries(keys)) this.mat(k).color.set(v);
    this.ink.color.set(c.ink);
    this.face.color.set(c.strings);
  }
  setGhost(color) {
    this.gmat?.color.set(color);
  }
}

