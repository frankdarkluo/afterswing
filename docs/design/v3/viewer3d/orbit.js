// Camera orbit around a target: one-finger drag turns it all the way round and tilts it between eye level and 60 degrees
// above; two-finger pinch (or the mouse wheel) zooms; presets glide there and may go past the drag range (a true top
// view); a drag from there comes back into the range without jumping. Angles in degrees: azimuth 0 = the 2D side view
// (camera on the player's right, +z), 90 = in front of him (from the net), -90 = behind him.
import { Euler, Vector3 } from "./vendor/three.module.min.js";

const RAD = Math.PI / 180, EL_MAX = 60, ZOOM = [0.5, 2.4];
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2);

export class Orbit {
  constructor(camera, el, onInput) {
    Object.assign(this, { camera, el, onInput, az: 0, elev: 8, zoom: 1, dist: 500, target: new Vector3(), flip: false, auto: false });
    this.ptrs = new Map();
    this.euler = new Euler(0, 0, 0, "YXZ");
    el.addEventListener("pointerdown", (e) => this.down(e));
    el.addEventListener("pointermove", (e) => this.move(e));
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(t, (e) => this.up(e));
    el.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.zoom = Math.min(Math.max(this.zoom * Math.exp(e.deltaY * 0.001), ZOOM[0]), ZOOM[1]);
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
      this.zoom = Math.min(Math.max((this.pinch.zoom * this.pinch.d) / this.spread(), ZOOM[0]), ZOOM[1]);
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
  }
  // Per frame: preset glide, auto-orbit, then place the camera. Returns true while the view moves.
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
    const r = this.dist * this.zoom, e = this.elev * RAD, a = this.az * RAD;
    this.camera.position.set(this.target.x + r * Math.cos(e) * Math.sin(a), this.target.y + r * Math.sin(e), this.target.z + r * Math.cos(e) * Math.cos(a));
    this.camera.quaternion.setFromEuler(this.euler.set(-e, a, 0));
    return moving;
  }
}
