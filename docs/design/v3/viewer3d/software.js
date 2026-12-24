// A small CPU path for the viewer's own meshes. Use the same camera, fingers,
// racket and timed trails as WebGL; never turn a still or a film to fake a view.
import { Color, DoubleSide, Matrix3, Matrix4, Vector3 } from "./vendor/three.module.min.js";

const light = new Vector3(-0.6, 1.3, 1).normalize();
const tint = new Color(), normal = new Vector3(), modelView = new Matrix4(), normals = new Matrix3();
const masks = new WeakMap();

// Figure's strings and Stage's shadow are local, monochrome canvas textures.
function mask(texture) {
  if (!masks.has(texture)) {
    const c = texture.image;
    masks.set(texture, c.getContext("2d").getImageData(0, 0, c.width, c.height));
  }
  return masks.get(texture);
}

function pixel(color) {
  const n = color.getHex();
  return new Uint32Array(Uint8Array.of(n >> 16, n >> 8, n, 255).buffer)[0];
}

export class SoftwareRenderer {
  constructor(context, pixelRatio) {
    this.context = context;
    this.pixelRatio = pixelRatio;
    this.points = [];
  }

  setSize(w, h) {
    // Bound both work per frame and the depth/colour buffers on large or high-DPI displays.
    const scale = Math.min(this.pixelRatio, Math.sqrt(720000 / (w * h)));
    const canvas = this.context.canvas;
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    this.image = this.context.createImageData(canvas.width, canvas.height);
    this.pixels = new Uint32Array(this.image.data.buffer);
    this.court = new Uint8ClampedArray(this.image.data.length);
    this.depth = new Float32Array(this.pixels.length);
    this.parts = new Uint8Array(this.pixels.length);
  }

  render(scene, camera, stage, cur, ink, opacity) {
    scene.updateMatrixWorld();
    const { width, height, data } = this.image;
    this.camera = camera;
    this.focal = camera.projectionMatrix.elements[5] * height / 2;
    // Orbit never rolls. The horizon is the projection of the ground at infinity.
    const m = camera.matrixWorld.elements;
    const horizon = Math.max(0, Math.round(height / 2 - this.focal * m[9] / Math.max(m[5], 1e-6)));
    this.pixels.fill(pixel(scene.background), 0, width * horizon);
    this.pixels.fill(pixel(stage.mGround.color), width * horizon);
    this.parts.fill(0);
    this.depth.fill(0);
    // Test translucent strings, net and trails against the complete opaque scene.
    const transparent = [];
    const draw = (mesh) => {
      if (!mesh.isMesh) return;
      if (mesh.material.transparent) transparent.push(mesh);
      else this.mesh(mesh);
    };
    stage.court.traverseVisible(draw);
    if (opacity < 1) {
      this.court.set(data);
      for (const mesh of transparent) this.mesh(mesh, this.court);
    }
    stage.fades.traverseVisible(draw);
    cur.fig.group.traverseVisible(draw);
    this.outline(pixel(ink));
    cur.ghost?.fig.group.traverseVisible(mesh => {
      if (mesh.isMesh && mesh.material.colorWrite) this.mesh(mesh, data, true);
    });
    for (const mesh of transparent) this.mesh(mesh);
    if (stage.flash.visible) this.mesh(stage.flash);
    if (opacity < 1) {
      for (let i = 0; i < data.length; i++) data[i] = this.court[i] + (data[i] - this.court[i]) * opacity;
    }
    this.context.putImageData(this.image, 0, 0);
  }

  project(p) {
    p.q = -1 / p.z;
    p.sx = (this.image.width - 1) / 2 + this.focal * p.x * p.q;
    p.sy = (this.image.height - 1) / 2 - this.focal * p.y * p.q;
    return p;
  }

  // A court line or a trail can straddle the camera. Clip before dividing by depth.
  clip(a, b, c) {
    const near = -this.camera.near, out = [];
    let prev = c;
    for (const p of [a, b, c]) {
      if ((p.z <= near) !== (prev.z <= near)) {
        const t = (near - prev.z) / (p.z - prev.z);
        const hit = new Vector3().lerpVectors(prev, p, t);
        for (const k of ["u", "v", "r", "g", "b"]) hit[k] = prev[k] + t * (p[k] - prev[k]);
        out.push(this.project(hit));
      }
      if (p.z <= near) out.push(p);
      prev = p;
    }
    return out;
  }

  mesh(mesh, data = this.image.data, ghost = false) {
    const { geometry, material } = mesh, { position, uv, color } = geometry.attributes;
    if (!position) return;
    const trail = material.isShaderMaterial && material.uniforms;
    const texture = material.map && mask(material.map);
    const base = (trail ? trail.color.value : material.color).getHex();
    const id = mesh.userData.idm?.uniforms.pid.value ?? 0;
    const paint = { material, texture, trail, data, ghost, id };
    const points = this.points, index = geometry.index?.array, near = -this.camera.near;
    modelView.multiplyMatrices(this.camera.matrixWorldInverse, mesh.matrixWorld);
    if (material.isMeshToonMaterial) normals.getNormalMatrix(modelView);
    for (let i = 0; i < position.count; i++) {
      const p = points[i] ??= new Vector3();
      mesh.getVertexPosition(i, p); // includes the opening/closing hand's morph targets
      if (trail && trail.widen.value) p.addScaledVector(normal.fromBufferAttribute(geometry.attributes.normal, i), trail.widen.value);
      p.applyMatrix4(modelView);
      const rgb = material.vertexColors && color ? tint.fromBufferAttribute(color, i).multiply(material.color).getHex() : base;
      const shade = material.isMeshToonMaterial
        ? 0.78 + 0.22 * Math.max(0, normal.fromBufferAttribute(geometry.attributes.normal, i).applyNormalMatrix(normals).dot(light)) : 1;
      p.r = (rgb >> 16) * shade;
      p.g = (rgb >> 8 & 255) * shade;
      p.b = (rgb & 255) * shade;
      // A trail uses u for age, as in Stage's time-based shader.
      p.u = trail ? (trail.head.value - trail.t0.value - uv.getX(i) * (trail.t1.value - trail.t0.value)) / trail.span.value
        : texture ? uv.getX(i) : 0;
      p.v = texture ? uv.getY(i) : 0;
      if (p.z <= near) this.project(p);
    }
    for (let i = 0; i < (index?.length ?? position.count); i += 3) {
      const j = index ? index[i] : i;
      const a = points[j], b = points[index ? index[i+1] : i+1], c = points[index ? index[i+2] : i+2];
      if (a.z > near && b.z > near && c.z > near) continue;
      if (trail && (Math.max(a.u, b.u, c.u) < 0 || Math.min(a.u, b.u, c.u) >= 1)) continue;
      const clipped = a.z > near || b.z > near || c.z > near;
      if (!clipped && material.side !== DoubleSide && (b.sx-a.sx)*(c.sy-a.sy) >= (c.sx-a.sx)*(b.sy-a.sy)) continue;
      if (clipped) {
        const poly = this.clip(a, b, c);
        for (let k = 2; k < poly.length; k++) this.triangle(poly[0], poly[k-1], poly[k], paint);
      } else this.triangle(a, b, c, paint);
    }
  }

  // Fill horizontal spans. Reciprocal camera depth interpolates linearly on screen.
  triangle(a, b, c, { material, texture, trail, data, ghost, id }) {
    if (a.sy > b.sy) [a, b] = [b, a];
    if (b.sy > c.sy) [b, c] = [c, b];
    if (a.sy > b.sy) [a, b] = [b, a];
    const { width, height } = this.image, { depth, parts } = this;
    for (let y = Math.max(0, Math.ceil(a.sy)); y < c.sy && y < height; y++) {
      const start = y < b.sy ? a : b, end = y < b.sy ? b : c;
      const u = (y-a.sy)/(c.sy-a.sy), v = (y-start.sy)/(end.sy-start.sy);
      const x0 = a.sx + (c.sx-a.sx)*u, x1 = start.sx + (end.sx-start.sx)*v;
      const lo = Math.max(0, Math.ceil(Math.min(x0, x1))), hi = Math.min(width, Math.max(x0, x1));
      if (lo >= hi) continue;
      const q0 = a.q + (c.q-a.q)*u, dq = (start.q + (end.q-start.q)*v - q0)/(x1-x0);
      for (let x = lo; x < hi; x++) {
        const p = y * width + x, q = q0 + (x-x0)*dq;
        if (material.depthTest && q <= depth[p]) continue;
        if (ghost && parts[p]) continue; // one translucent silhouette behind the real player
        const t = (x-x0)/(x1-x0);
        const wa = (1-t)*(1-u), wc = (1-t)*u, ws = t*(1-v), we = t*v;
        let weight = material.opacity, gray = 1;
        if (texture || trail) {
          const qa = wa*a.q, qc = wc*c.q, qs = ws*start.q, qe = we*end.q;
          const tx = (qa*a.u + qc*c.u + qs*start.u + qe*end.u) / q;
          if (trail) {
            if (tx < 0 || tx >= 1) continue;
            weight = 0.95 * (1 - tx) ** 2;
          } else {
            const ty = (qa*a.v + qc*c.v + qs*start.v + qe*end.v) / q;
            const sample = 4 * (Math.round(ty*(texture.height-1))*texture.width + Math.round(tx*(texture.width-1)));
            weight *= texture.data[sample+3] / 255;
            gray = texture.data[sample] / 255;
          }
        }
        if (ghost) parts[p] = 255;
        if (material.depthWrite) {
          depth[p] = q;
          parts[p] = id;
        }
        const k = 4*p;
        data[k] += ((wa*a.r + wc*c.r + ws*start.r + we*end.r) * gray - data[k]) * weight;
        data[k+1] += ((wa*a.g + wc*c.g + ws*start.g + we*end.g) * gray - data[k+1]) * weight;
        data[k+2] += ((wa*a.b + wc*c.b + ws*start.b + we*end.b) * gray - data[k+2]) * weight;
      }
    }
  }

  // As in the GPU outline pass, ink the far side, not the thin part itself.
  outline(ink) {
    const { pixels, parts, depth } = this, w = this.image.width;
    const edge = (p, other) => {
      if (parts[p] !== parts[other] && depth[p] > depth[other]) pixels[other] = ink;
    };
    for (let p = 0; p < pixels.length; p++) {
      if (!parts[p]) continue;
      const x = p % w;
      if (x) edge(p, p-1);
      if (x < w-1) edge(p, p+1);
      if (p >= w) edge(p, p-w);
      if (p < pixels.length-w) edge(p, p+w);
    }
  }
}
