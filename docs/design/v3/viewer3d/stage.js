// Everything around the player (cm, same axes): ground with half a court, the ball, trails of the ball and the racket
// head, a soft shadow blob and the weight-shift marker (centre of mass projected on the ground, on a band between the feet).
import {
  BackSide, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Curve, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshToonMaterial,
  PlaneGeometry, ShaderMaterial, SphereGeometry, TubeGeometry, Vector3,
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

// A path through samples taken at equal time steps, parameterized by time (not arc length), so a tube's uv.x is time.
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
    uniforms: { color: { value: null }, head: { value: 0 }, span: { value: 0.2 }, t0: { value: 0 }, t1: { value: 1 } },
    transparent: true, depthWrite: false,
    vertexShader: "uniform float t0, t1; varying float vt; void main() { vt = mix(t0, t1, uv.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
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
    this.mInk = M({ side: BackSide });
    this.ground = new Mesh(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), this.mGround);
    this.ground.renderOrder = -2;
    this.court = new Group();
    this.blob = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.4, 0), this.mBlob);
    this.blob.scale.set(95, 1, 70);
    // weight shift: a dot at the centre of mass (main.js labels it 重心), on a band from one foot to the other
    this.feet = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0.6, 0), this.mFeet);
    this.com = new Mesh(new CircleGeometry(7, 24).rotateX(-Math.PI / 2).translate(0, 0.8, 0), this.mMark);
    this.ball = new Group();
    this.ball.add(new Mesh(new SphereGeometry(4.2, 16, 12), this.mBall), new Mesh(new SphereGeometry(4.7, 16, 12), this.mInk));
    this.trails = { racket: new Mesh(new BufferGeometry(), trailMaterial()), ball: new Mesh(new BufferGeometry(), trailMaterial()) };
    this.trails.racket.material.uniforms.span.value = 0.22;
    this.trails.ball.material.uniforms.span.value = 0.12;
    this.group.add(this.ground, this.court, this.blob, this.feet, this.com, this.ball, this.trails.racket, this.trails.ball);
  }

  // Half a court in front of the player: baseline at x = baseline, the centre mark at z = centre (player's right +z).
  setCourt(baseline, centre) {
    this.court.clear();
    const b = baseline, n = b + HALF, sv = n - SERVICE, h = LINE / 2, c = centre;
    const lines = [
      [b - h, c - DOUBLES - h, b + h, c + DOUBLES + h], // baseline
      ...[SINGLES, DOUBLES].flatMap((w) => [[b, c - w - h, n, c - w + h], [b, c + w - h, n, c + w + h]]), // sidelines
      [sv - h, c - SINGLES, sv + h, c + SINGLES], // service line
      [sv, c - h, n, c + h], // centre service line
      [b, c - h, b + 10, c + h], // centre mark
    ];
    this.court.add(new Mesh(rects(lines, 0.1), this.mLine));
    // the net: a band 91.4 high at the centre (107 at the posts, drawn level), its white tape and two posts
    const post = DOUBLES + 91.4, net = new Mesh(new PlaneGeometry(2 * post, 91.4).rotateY(Math.PI / 2).translate(n, 45.7, c), this.mNet);
    const tape = new Mesh(new PlaneGeometry(2 * post, 5).rotateY(Math.PI / 2).translate(n - 0.5, 91.4, c), this.mLine);
    this.court.add(net, tape, ...[-1, 1].map((k) => new Mesh(new PlaneGeometry(7, 107).rotateY(Math.PI / 2).translate(n - 1, 53.5, c + k * post), this.mLine)));
  }

  // Trails of one stroke from samples over the cycle: [{ t, racket: Vector3, ball: Vector3 | null }].
  setTracks(samples) {
    const build = (mesh, pts, t0, t1) => {
      mesh.geometry.dispose();
      mesh.geometry = pts.length > 2 ? new TubeGeometry(new Track(pts), pts.length * 2, mesh === this.trails.ball ? 1.1 : 0.85, 5, false) : new BufferGeometry();
      mesh.material.uniforms.t0.value = t0;
      mesh.material.uniforms.t1.value = t1;
    };
    build(this.trails.racket, samples.map((s) => s.racket), samples[0].t, samples[samples.length - 1].t);
    const i = Math.max(samples.findIndex((s) => s.ball), 0); // the ball: its first unbroken run of samples
    let k = i;
    while (k < samples.length && samples[k].ball) k++;
    build(this.trails.ball, samples.slice(i, k).map((s) => s.ball), samples[i].t, samples[Math.max(k - 1, i)].t);
  }

  // Per frame: cycle time, ball position (or null), centre of mass and the two foot centres (world, cm).
  update(t, ball, com, footA, footB) {
    for (const m of Object.values(this.trails)) m.material.uniforms.head.value = t;
    this.ball.visible = !!ball;
    if (ball) this.ball.position.copy(ball);
    this.blob.position.set(com.x, 0, com.z);
    this.com.position.set(com.x, 0, com.z);
    const dx = footB.x - footA.x, dz = footB.z - footA.z;
    this.feet.position.set(footA.x, 0, footA.z);
    this.feet.rotation.y = -Math.atan2(dz, dx);
    this.feet.scale.set(Math.hypot(dx, dz), 1, 3);
  }

  setColors(c) {
    this.mGround.color.set(c.ground);
    this.mLine.color.set(c.line);
    this.mNet.color.set(c.net);
    this.mMark.color.set(c.accent);
    this.mFeet.color.set(c.accent);
    this.mBall.color.set(c.ball);
    this.mInk.color.set(c.ink);
    this.mBlob.opacity = c.blob;
    this.trails.racket.material.uniforms.color.value = c.racketTrail;
    this.trails.ball.material.uniforms.color.value = c.ballTrail;
  }
}
