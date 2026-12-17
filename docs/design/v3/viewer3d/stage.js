// Everything around the player (cm, same axes): ground with the whole court, the ball, trails of the ball and the racket
// head, a soft shadow blob and the weight-shift marker (centre of mass projected on the ground, on a band between the feet),
// and a ring that flashes at the opponent's strike.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Curve, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshToonMaterial,
  PlaneGeometry, RingGeometry, ShaderMaterial, SphereGeometry, TubeGeometry, Vector3,
} from "./vendor/three.module.min.js";

// Court (ITF, cm): half length 1188.5, singles half width 411.5, doubles 548.5, service line 640 from the net.
const HALF = 1188.5, SINGLES = 411.5, DOUBLES = 548.5, SERVICE = 640, LINE = 5;

// One flat mesh of ground rectangles [x0, z0, x1, z1] at height y.
function rects(list, y) {
  const pos = [], idx = [];
  for (const [x0, z0, x1, z1] of list) {
    const k = pos.length / 3;
    pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0);
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(pos), 3)).setIndex(idx);
}

function blobTexture() {
  const c = Object.assign(document.createElement("canvas"), { width: 64, height: 64 }), g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(0,0,0,1)");
  r.addColorStop(0.5, "rgba(0,0,0,0.6)");
  r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

// Place one tube ring at each sample index, not at equal distances along the path.
class Track extends Curve {
  constructor(pts) { super(); this.pts = pts; }
  getPoint(u, out = new Vector3()) {
    const n = this.pts.length - 1, x = Math.min(Math.max(u, 0), 1) * n, i = Math.min(Math.floor(x), n - 1);
    return out.lerpVectors(this.pts[i], this.pts[i + 1], x - i);
  }
  getUtoTmapping(u) { return u; }
}
// Trail: a thin tube along a track, drawn only over the last `span` of cycle time before `head`, fading toward its tail.
function trailMaterial() {
  return new ShaderMaterial({
    uniforms: { color: { value: null }, head: { value: 0 }, span: { value: 0.2 }, t0: { value: 0 }, t1: { value: 1 }, widen: {value:0} },
    transparent: true, depthWrite: false,
    vertexShader: "uniform float t0, t1, widen; varying float vt; void main() { vt = mix(t0, t1, uv.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * widen, 1.0); }",
    fragmentShader: "uniform vec3 color; uniform float head, span; varying float vt; void main() { float d = head - vt; if (d < 0.0 || d > span) discard; float a = 1.0 - d / span; gl_FragColor = vec4(color, 0.95 * a * a); \n#include <colorspace_fragment>\n}",
  });
}

export class Stage {
  constructor() {
    this.group = new Group();
    const M = (o) => new MeshBasicMaterial(o);
    this.mGround = M({});
    this.mLine = M({ side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mNet = M({ side: DoubleSide, transparent: true, opacity: 0.22, depthWrite: false });
    this.mBlob = M({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.22 });
    this.mMark = M({ transparent: true, opacity: 0.9, depthWrite: false });
    this.mFeet = M({ transparent: true, opacity: 0.45, depthWrite: false });
    this.mBall = new MeshToonMaterial();
    this.mFlash = M({ side: DoubleSide, transparent: true, depthTest: false, depthWrite: false });
    this.ground = new Mesh(new PlaneGeometry(1e5, 1e5).rotateX(-Math.PI / 2), this.mGround); // its edge stays past the fog (main.js)
    this.ground.renderOrder = -2;
    this.court = new Group();
    this.blob = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.4, 0), this.mBlob);
    this.blob.scale.set(95, 1, 70);
    // weight shift: a dot at the centre of mass (main.js labels it 重心), on a band from one foot to the other
    this.feet = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0.6, 0), this.mFeet);
    this.com = new Mesh(new CircleGeometry(7, 24).rotateX(-Math.PI / 2).translate(0, 0.8, 0), this.mMark);
    this.ball = new Group();
    this.ball.add(new Mesh(new SphereGeometry(4.2, 16, 12), this.mBall)); // its outline: main.js marks it for figure.js Outline
    this.trails = { racket: new Mesh(new BufferGeometry(), trailMaterial()), ball: new Group() };
    this.trails.racket.material.uniforms.span.value = 0.22;
    this.flash = new Mesh(new RingGeometry(0.8, 1, 40), this.mFlash);
    this.flash.renderOrder = 3;
    // what fades with the player at the loop (main.js hides it, with the figures, to draw the court alone)
    this.fades = new Group().add(this.blob, this.feet, this.com, this.ball, this.trails.racket, this.trails.ball);
    this.group.add(this.ground, this.court, this.fades, this.flash);
  }

  // The whole court: the player's baseline at x = baseline, the net at baseline + HALF, the centre marks at z = centre
  // (player's right +z). Sets wide, orbit.js's view of it: its centre, and corners with room for the players (3.5 m
  // behind the baselines, 1.5 m outside the doubles lines) at the ground and 2.5 m up.
  setCourt(baseline, centre) {
    this.court.clear();
    const n = baseline + HALF, h = LINE / 2, c = centre;
    const lines = [-1, 1].flatMap((k) => { // the near half (k = -1) and the far one, from the baseline b to the net
      const b = n + k * HALF, sv = n + k * SERVICE;
      return [
        [b - h, c - DOUBLES - h, b + h, c + DOUBLES + h], // baseline
        ...[SINGLES, DOUBLES].flatMap((w) => [[b, c - w - h, n, c - w + h], [b, c + w - h, n, c + w + h]]), // sidelines
        [sv - h, c - SINGLES, sv + h, c + SINGLES], // service line
        [sv, c - h, n, c + h], // centre service line
        [b, c - h, b - k * 10, c + h], // centre mark
      ];
    });
    this.wide = { target: new Vector3(n, 0, c), pts: [-1, 1].flatMap((i) => [-1, 1].flatMap((k) => [0, 250].map((y) => new Vector3(n + i * (HALF + 350), y, c + k * (DOUBLES + 150))))) };
    this.court.add(new Mesh(rects(lines, 0.1), this.mLine));
    // the net: a band 91.4 high at the centre (107 at the posts, drawn level), its white tape and two posts
    const post = DOUBLES + 91.4, net = new Mesh(new PlaneGeometry(2 * post, 91.4).rotateY(Math.PI / 2).translate(n, 45.7, c), this.mNet);
    const tape = new Mesh(new PlaneGeometry(2 * post, 5).rotateY(Math.PI / 2).translate(n - 0.5, 91.4, c), this.mLine);
    this.court.add(net, tape, ...[-1, 1].map((k) => new Mesh(new PlaneGeometry(7, 107).rotateY(Math.PI / 2).translate(n - 1, 53.5, c + k * post), this.mLine)));
  }

  // Never draw a chord from the incoming ball to the outgoing one across impact.
  static trackSamples(motion, rig) {
    const times = new Set(Array.from({ length: 241 }, (_, i) => (i / 240) * 0.9999));
    for (const p of motion.phases) if (p.frame === "flight") times.add(p.t);
    for (const { incoming } of motion.hits) if (incoming > 0 && incoming < 1) times.add(incoming);
    for (const hit of motion.hits) for (let ms = -100; ms <= 100; ms += 5) {
      const t = hit.t + ms / motion.ms;
      if (t >= 0 && t <= 1) times.add(t);
    }
    return [...times].sort((a, b) => a - b).map(t => {
      const p = motion.at(t);
      rig.pose(p);
      return { t, racket: rig.at("racket", 0, -rig.bones.racket, 0), ball: p.ball && p.ball.clone() };
    });
  }

  // Trails of one stroke from samples over the cycle: [{ t, racket: Vector3, ball: Vector3 | null }].
  setTracks(samples, flightContact, reply) {
    const build = (mesh, keys, part, radius) => {
      mesh.geometry.dispose();
      if (keys.length < 2) { mesh.geometry = new BufferGeometry(); return; }
      const t0 = keys[0].t, t1 = keys.at(-1).t, sides = 5;
      mesh.geometry = new TubeGeometry(new Track(keys.map(s => s[part])), keys.length - 1, radius, sides, false);
      // The shader clips by time. Densely sampled hits must not retime the rest of the stroke.
      const uv = mesh.geometry.attributes.uv;
      for (let i = 0; i < keys.length; i++) {
        const u = (keys[i].t - t0) / (t1 - t0);
        for (let j = 0; j <= sides; j++) uv.setX(i * (sides + 1) + j, u);
      }
      mesh.material.uniforms.t0.value = t0;
      mesh.material.uniforms.t1.value = t1;
    };
    // A stationary start gives TubeGeometry a zero tangent and collapses the entire trail.
    let first = 0;
    while (first + 1 < samples.length && samples[first].racket.distanceToSquared(samples[first + 1].racket) <= 1e-8) first++;
    build(this.trails.racket, samples.slice(first), "racket", 0.85);
    const balls = this.trails.ball;
    for (const mesh of balls.children) { mesh.geometry.dispose(); mesh.material.dispose(); }
    balls.clear();
    // Break at held/missing balls: a tube starting with a zero tangent has no usable cross-section.
    // The redirection at the opponent's racket also ends the long serve trail.
    const start = flightContact == null ? -1 : samples.findIndex(s => s.t >= flightContact);
    const turn = reply == null ? -1 : samples.findIndex(s => s.t >= reply);
    const moves = j => samples[j-1].ball && samples[j].ball && samples[j-1].ball.distanceToSquared(samples[j].ball) > 1e-8;
    for (let i = 1; i < samples.length;) {
      if (!moves(i)) { i++; continue; }
      const lo = i - 1, flight = lo === start;
      do { i++; } while (i < samples.length && moves(i) && i - 1 !== start && i - 1 !== turn);
      const mesh = new Mesh(new BufferGeometry(), trailMaterial()), u = mesh.material.uniforms;
      build(mesh, samples.slice(lo, i), "ball", flight ? 1.8 : 1.1);
      u.span.value = flight ? 2 : 0.12; u.color.value = this.ballTrailColor;
      mesh.userData.endsAtReply = flight && turn >= 0;
      balls.add(mesh);
    }
  }

  // Per frame: cycle time, ball position (or null), centre of mass, the two foot centres (world, cm) and the cycle time
  // from which the racket rests (its trail stays as it was from there, so the finish holds with it).
  update(t, ball, com, footA, footB, still = 1, zoom = 1, flightCmPerPx = 0) {
    this.trails.racket.material.uniforms.head.value = Math.min(t, still);
    for (const mesh of this.trails.ball.children) {
      const u = mesh.material.uniforms; u.head.value = t;
      mesh.visible = (!flightCmPerPx || u.span.value > 1) && !(mesh.userData.endsAtReply && t > u.t1.value);
      if (u.span.value > 1) u.widen.value = Math.max(0, (zoom - 1) * 1.6, flightCmPerPx - 1.8);
    }
    this.ball.visible = !!ball;
    // In a flight lesson the whole court can be only 320 pixels wide. Enlarge
    // the marker, not the simulated ball, and restore its real size on exit.
    this.ball.scale.setScalar(Math.max(1, flightCmPerPx * 3.5 / 4.2));
    if (ball) this.ball.position.copy(ball);
    this.blob.position.set(com.x, 0, com.z);
    this.com.position.set(com.x, 0, com.z);
    const dx = footB.x - footA.x, dz = footB.z - footA.z;
    this.feet.position.set(footA.x, 0, footA.z);
    this.feet.rotation.y = -Math.atan2(dz, dx);
    this.feet.scale.set(Math.hypot(dx, dz), 1, 3);
  }

  // The opponent's strike: a ring at p facing the camera, growing and fading as u runs 0..1 (hidden outside, or without p),
  // sized by its distance so it reads the same at any zoom.
  setFlash(p, u, camera) {
    this.flash.visible = !!p && u >= 0 && u < 1;
    if (!this.flash.visible) return;
    this.flash.position.copy(p);
    this.flash.quaternion.copy(camera.quaternion);
    this.flash.scale.setScalar(camera.position.distanceTo(p) * (0.025 + 0.035 * u));
    this.mFlash.opacity = 0.9 * (1 - u) ** 2;
  }

  setColors(c) {
    this.mGround.color.set(c.ground);
    this.mLine.color.set(c.line);
    this.mNet.color.set(c.net);
    this.mMark.color.set(c.accent);
    this.mFlash.color.set(c.accent);
    this.mFeet.color.set(c.accent);
    this.mBall.color.set(c.ball);
    this.mBlob.opacity = c.blob;
    this.trails.racket.material.uniforms.color.value = c.racketTrail;
    this.ballTrailColor = c.ballTrail;
    for (const mesh of this.trails.ball.children) mesh.material.uniforms.color.value = c.ballTrail;
  }
}
