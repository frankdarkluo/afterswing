// Camera orbit around a target: one-finger drag turns it all the way round and tilts it between eye level and 60 degrees
// above; two-finger pinch (or the mouse wheel, eased) zooms; presets glide there and may go past the drag range (a true top
// view); a drag from there comes back into the range without jumping. Angles in degrees: azimuth 0 = the 2D side view
// (camera on the player's right, +z), 90 = in front of him (from the net), -90 = behind him. Zoom below 1 moves in (to half
// the distance); above 1 it glides out toward wide ({ target, pts }: where to look and points to keep in view, the whole
// court), reached at ZOOM[1], tilting up to at least WIDE_EL on the way (a court seen from eye level is a thin strip).
import { Euler, Vector3 } from "./vendor/three.module.min.js";

const RAD = Math.PI / 180, EL_MAX = 60, ZOOM = [0.5, 6], WIDE_EL = 30;
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2);

export class Orbit {
  constructor(camera, el, onInput, inline = false) {
    Object.assign(this, { camera, el, onInput, az: 0, elev: 8, zoom: 1, zoomTo: 1, dist: 500, target: new Vector3(), wide: null, flip: false, auto: false });
    this.v = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    this.ptrs = new Map();
    this.euler = new Euler(0, 0, 0, "YXZ");
    el.addEventListener("pointerdown", (e) => this.down(e));
    el.addEventListener("pointermove", (e) => this.move(e));
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(t, (e) => this.up(e));
    // A card is part of a scrollable notebook. Zoom belongs to the full viewer.
    if (!inline) el.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.zoomTo = Math.min(Math.max(this.zoomTo * Math.exp(e.deltaY * 0.001), ZOOM[0]), ZOOM[1]);
      this.anim = null;
      this.onInput();
    }, { passive: false });
  }
  get dragging() { return this.ptrs.size > 0; }
  down(e) {
    this.el.setPointerCapture?.(e.pointerId);
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.anim = null;
    this.hi = Math.max(EL_MAX, this.elev); // upper bound of the tilt for this drag
    this.pinch = this.ptrs.size === 2 ? { d: this.spread(), zoom: this.zoom } : null;
    this.onInput();
  }
  spread() {
    const [a, b] = [...this.ptrs.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  }
  move(e) {
    const p = this.ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pinch && this.ptrs.size === 2) {
      this.zoom = this.zoomTo = Math.min(Math.max((this.pinch.zoom * this.pinch.d) / this.spread(), ZOOM[0]), ZOOM[1]);
    } else if (this.ptrs.size === 1) {
      const w = this.el.clientWidth || 1, k = 110 / (this.el.clientHeight || 1);
      this.az = wrap(this.az - ((this.flip ? -dx : dx) * 300) / w); // a mirrored picture turns the other way
      this.hi = Math.max(EL_MAX, this.hi - Math.hypot(dx, dy) * k); // above the range, any drag brings the tilt down into it
      this.elev = Math.min(Math.max(this.elev + dy * k, 0), this.hi);
    }
    this.onInput();
  }
  up(e) {
    this.ptrs.delete(e.pointerId);
    this.pinch = null;
  }
  // Glide to a view (zoom optional) over ms.
  go(az, elev, zoom = this.zoom, ms = 650) {
    this.anim = { from: [this.az, this.elev, this.zoom], to: [this.az + wrap(az - this.az), elev, zoom], u: 0, ms };
    this.zoomTo = zoom;
  }
  // Per frame: preset glide, auto-orbit, the wheel's eased zoom, then place the camera. Returns true while the view moves.
  tick(dt) {
    let moving = false;
    if (this.anim) {
      const a = this.anim;
      a.u = Math.min(a.u + (dt * 1000) / a.ms, 1);
      [this.az, this.elev, this.zoom] = a.from.map((f, i) => f + (a.to[i] - f) * ease(a.u));
      this.az = wrap(this.az);
      if (a.u >= 1) this.anim = null;
      moving = true;
    } else if (this.auto && !this.dragging) {
      this.az = wrap(this.az + 14 * dt);
      moving = true;
    }
    if (!this.anim && this.zoom !== this.zoomTo) { // the wheel's zoom, eased
      this.zoom = Math.abs(this.zoomTo - this.zoom) < 1e-3 ? this.zoomTo : this.zoomTo + (this.zoom - this.zoomTo) * Math.exp(-12 * dt);
      moving = true;
    }
    // out by s (0..1): the distance from dist toward the one where every wide point is in view, geometrically (a point q
    // from the target is in view while r >= q.back + |q.right| / tan(half width), and likewise up); the target toward
    // wide's as far as the distance has gone, so the player stays in view on the way
    const s = this.wide && this.zoom > 1 ? Math.log(this.zoom) / Math.log(ZOOM[1]) : 0;
    const e = (this.elev + Math.max(WIDE_EL - this.elev, 0) * s) * RAD, a = this.az * RAD, [back, right, up, look, q] = this.v;
    back.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
    let r = this.dist * this.zoom;
    look.copy(this.target);
    if (s) {
      const vf = Math.tan((this.camera.fov * RAD) / 2), hf = vf * this.camera.aspect;
      right.set(Math.cos(a), 0, -Math.sin(a));
      up.set(-Math.sin(e) * Math.sin(a), Math.cos(e), -Math.sin(e) * Math.cos(a));
      let rw = 0;
      for (const p of this.wide.pts) q.subVectors(p, this.wide.target), rw = Math.max(rw, q.dot(back) + Math.max(Math.abs(q.dot(right)) / hf, Math.abs(q.dot(up)) / vf));
      r = this.dist ** (1 - s) * rw ** s;
      look.lerp(this.wide.target, (r - this.dist) / (rw - this.dist || 1));
    }
    this.camera.position.copy(look).addScaledVector(back, r);
    this.camera.quaternion.setFromEuler(this.euler.set(-e, a, 0));
    return moving;
  }
}
