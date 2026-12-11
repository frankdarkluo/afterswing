// Render the teaching stills with the viewer itself. Run from anywhere; optional arguments are stroke IDs.
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL, fileURLToPath } = require("node:url");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const root = path.resolve(__dirname, ".."), tools = process.env.OT_TOOLS || path.resolve(root, "../tools");
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(tools, "ms-playwright");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.join(tools, "render/node_modules/playwright"));
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
const wiki = Object.values(read("content/wiki.json").categories).flat();
const viewNames = { 正面: "front", 背后: "back", 侧面: "side", 俯视: "top" };
const base = "http://afterswing.local", rootURL = pathToFileURL(root + path.sep);

// This function runs in the page. Crop to the requested anatomical landmarks with room for the hoop and fingers.
function capture({ phase, view, parts }) {
  const v = globalThis.viewer3d, { rig, motion, anim } = v.cur, orbit = v.orbit, source = v.gl.domElement;
  const W = source.width, H = source.height, p = motion.phases.find((p) => p.name === phase);
  if (!p) throw Error(`${anim.id}: missing phase ${phase}`);
  Object.assign(v.S, { t: p.t, rest: null, playing: false });
  document.querySelector(`#views button[value="${view}"]`).click();
  orbit.tick(1);
  orbit.zoom = orbit.zoomTo = 1;
  v.draw();
  const cam = orbit.camera;
  cam.updateMatrixWorld();
  const pts = [];
  function point(j, x = 0, y = 0, z = 0) {
    const q = rig.at(j, x, y, z).project(cam);
    pts.push([(1 + q.x) * W / 2, (1 - q.y) * H / 2]);
  }
  function include(j) {
    if (j === "torso") return ["pelvis", "neck", "upper_arm_l", "upper_arm_r"].forEach(include);
    point(j);
    if (j.startsWith("hand_")) point(j, 0, -15);
    if (j.startsWith("foot_")) { point(j, 14, -5); point(j, -4, -5); }
    if (j === "head") point(j, 0, 34);
    if (j.startsWith("shin_")) point(j, 0, -rig.bones.shin);
    if (j.startsWith("forearm_")) point(j, 0, -rig.bones.fore);
    if (j === "racket") for (const sign of [-1, 1]) {
      point(j, 0, -rig.bones.racket, sign * rig.bones.face[1]);
      point(j, 0, -rig.bones.racket - sign * rig.bones.face[0]);
    }
  }
  const c = document.createElement("canvas"), side = Math.min(W, H);
  let crop = [(W - side) / 2, (H - side) / 2, side, side];
  c.width = c.height = 320;
  if (parts) {
    parts.forEach(include);
    const xs = pts.map(([x]) => x), ys = pts.map(([, y]) => y);
    const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
    const w = Math.min(W, H * 16 / 9, Math.max(195, (r - l) * 1.3 + 55, ((b - t) * 1.3 + 45) * 16 / 9)), h = w * 9 / 16;
    crop = [Math.max(0, Math.min(W - w, (l + r - w) / 2)), Math.max(0, Math.min(H - h, (t + b - h) / 2)), w, h];
    c.width = 512; c.height = 288;
  }
  c.getContext("2d").drawImage(source, ...crop, 0, 0, c.width, c.height);
  return c.toDataURL("image/png").split(",")[1];
}

// --flat exports actual 2D media for devices without WebGL (also used by the technique cards).
async function exportFlat(page, id) {
  const dir = path.join(root, "docs/design/v3/flat"); fs.mkdirSync(dir, { recursive: true });
  const { phases, ms } = await page.evaluate(async () => {
    viewer3d.S.playing = false;
    const { flatTake } = await import("/scripts/flat-take.js"), { anim, motion } = viewer3d.cur;
    window.take = flatTake(anim, await (await fetch("/content/figure/flat/style.json")).json());
    return { phases: motion.phases.map(({ t, name }) => ({ t, name })), ms: anim.duration_ms };
  });
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => take.theme(theme), theme);
    for (const { t, name } of phases) fs.writeFileSync(path.join(dir, `${id}-${name}-${theme}.png`), Buffer.from(await page.evaluate((t) => take.frame(t), t), "base64"));
    const fps = 30, count = Math.ceil(ms * fps / 1000), bg = theme === "light" ? "#f3f2ea" : "#0d1210";
    const enc = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", String(fps), "-i", "pipe:0", "-c:v", "libx264", "-threads", "2", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(dir, `${id}-${theme}.mp4`)], { stdio: ["pipe", "ignore", "inherit"] });
    const done = once(enc, "close");
    try {
      for (let i = 0; i < count; i += 12) {
        const frames = await page.evaluate(([i, count, bg]) => Array.from({ length: Math.min(12, count - i) }, (_, j) => take.frame((i + j) / (count - 1), bg)), [i, count, bg]);
        for (const img of frames) if (!enc.stdin.write(Buffer.from(img, "base64"))) await once(enc.stdin, "drain");
      }
    } finally { enc.stdin.end(); }
    if ((await done)[0] !== 0) throw Error(`could not encode ${id}`);
  }
  console.log(`${id}: 2D × 2, ${phases.length} phases`);
}

(async () => {
  const flat = process.argv.includes("--flat"), all = read("content/anim3d/index.json").map((r) => r.id), ids = process.argv.slice(2).filter((x) => x !== "--flat");
  if (ids.some((id) => !all.includes(id))) throw Error("unknown stroke ID");
  const dir = path.join(root, "docs/design/v3/stills");
  for (const sub of ["phases", "wiki"]) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage({ viewport: { width: 760, height: 740 } });
    // Route only this local checkout; capture never depends on a deployed or running server.
    await page.route("**/*", async (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== base) return route.abort();
      const file = fileURLToPath(new URL("." + u.pathname, rootURL));
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404 });
      return route.fulfill({ path: file });
    });
    for (const id of ids.length ? ids : all) {
      await page.goto(`${base}/docs/design/v3/viewer3d/index.html?3d&stroke=${id}`);
      await page.waitForFunction((id) => globalThis.viewer3d?.cur?.anim.id === id, id);
      if (flat) { await exportFlat(page, id); continue; }
      const items = (await page.evaluate(() => viewer3d.cur.motion.phases.map((p) => p.name)))
        .map((phase) => ({ phase, view: "side", name: `phases/${id}-${phase}` }));
      for (const p of wiki.filter((p) => p.anim.id === id)) items.push({
        phase: p.closeup.phases[0], view: viewNames[p.closeup.view], parts: p.closeup.parts,
        name: p.id === "fh-01" ? "fh-closeup" : `wiki/${p.id}`,
      });
      for (const theme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: theme });
        await page.waitForFunction((theme) => viewer3d.S.theme === theme, theme);
        for (const item of items) {
          const image = await page.evaluate(capture, item);
          fs.writeFileSync(path.join(dir, `${item.name}-${theme}.png`), Buffer.from(image, "base64"));
        }
      }
      console.log(`${id}: ${items.length * 2} stills`);
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
