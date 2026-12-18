// Render public covers and the historical app.html comparison with the viewer itself.
// --cards <card IDs> limits covers; --phases [stroke IDs] creates only local review sheets.
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL, fileURLToPath } = require("node:url");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const root = path.resolve(__dirname, ".."), tools = process.env.OT_TOOLS || path.resolve(root, "../tools");
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(tools, "ms-playwright");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.join(tools, "render/node_modules/playwright"));
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
const wiki = Object.values(read("content/wiki/wiki.json").categories).flat();
const viewNames = { 正面: "front", 背后: "back", 前斜: "front3q", 侧面: "side", 俯视: "top" };
const base = "http://afterswing.local", rootURL = pathToFileURL(root + path.sep);

// This function runs in the page. Crop to the requested anatomical landmarks with room for the hoop and fingers.
function capture({ phase, view, parts }) {
  const v = globalThis.viewer3d, { rig, motion, anim } = v.cur, orbit = v.orbit, source = v.gl.domElement;
  const W = source.width, H = source.height, p = motion.phases.find((p) => p.name === phase);
  if (!p) throw Error(`${anim.id}: missing phase ${phase}`);
  Object.assign(v.S, { t: p.t, rest: null, playing: false });
  if (view === "front3q") orbit.go(55,13);
  else document.querySelector(`#views button[value="${view}"]`).click();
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
  if (parts?.includes("ball")) {
    // The viewer already framed the entire flight, not just this pose.
    crop = [0, (H - W*9/16)/2, W, W*9/16]; c.width=512; c.height=288;
  } else if (parts) {
    parts.forEach(include);
    if (anim.ball_spec?.toss && parts.includes("hand_l") && ["toss", "trophy"].includes(p.name) && rig.ball) {
      const ball = rig.ball.clone().project(cam);
      pts.push([(1 + ball.x) * W / 2, (1 - ball.y) * H / 2]);
    }
    const xs = pts.map(([x]) => x), ys = pts.map(([, y]) => y);
    const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
    const w = Math.min(W, H * 16 / 9, Math.max(195, (r - l) * 1.3 + 55, ((b - t) * 1.3 + 45) * 16 / 9)), h = w * 9 / 16;
    crop = [Math.max(0, Math.min(W - w, (l + r - w) / 2)), Math.max(0, Math.min(H - h, (t + b - h) / 2)), w, h];
    c.width = 512; c.height = 288;
  }
  c.getContext("2d").drawImage(source, ...crop, 0, 0, c.width, c.height);
  return c.toDataURL("image/png").split(",")[1];
}

// --window: the coach overlays the outgoing trajectory in court side view. The regular
// three-quarter view projects the strings behind the torso at this exact contact.
async function exportWindow(page) {
  const frames = await page.evaluate(async () => {
    const { flatTake } = await import("/tools/flat-take.js");
    const { Vector3 } = await import("/docs/design/v3/viewer3d/vendor/three.module.min.js");
    const { anim } = viewer3d.cur;
    const style = await (await fetch("/content/media/figure/flat/style.json")).json();
    const take = flatTake(anim, style, false, new Vector3(-.17, .07, 1).normalize());
    const contact = anim.phases.find(p => p.name === "contact");
    return ["light", "dark"].map(theme => {
      take.theme(theme);
      return [theme, take.frame(contact.t)];
    });
  });
  for (const [theme, png] of frames)
    fs.writeFileSync(path.join(root, `content/media/flat/fh.flat-contact-side-${theme}.png`), Buffer.from(png, "base64"));
}

// --flat exports actual 2D media for devices without WebGL (also used by the technique cards).
async function exportFlat(page, id, onlyDetails, flightCard) {
  const dir = path.join(root, "content/media/flat"); fs.mkdirSync(dir, { recursive: true });
  const { phases, fps, samples, details } = await page.evaluate(async (flight) => {
    viewer3d.S.playing = false;
    const { flatTake } = await import("/tools/flat-take.js"), { anim, motion } = viewer3d.cur;
    const style = await (await fetch("/content/media/figure/flat/style.json")).json();
    window.take = flatTake(anim, style, flight);
    // A stroke can have flight stops without having a dedicated wide-format card.
    window.wide = !flight && motion.phases.some(p => p.frame === "flight") ? flatTake(anim, style, true) : null;
    const { studyFor } = await import("/docs/design/v3/viewer3d/study.js");
    const { filmSamples, FILM_FPS } = await import("/docs/design/v3/viewer3d/rig.js");
    return { phases: motion.phases.map(({ t, name, frame }) => ({ t, name, frame })), fps: FILM_FPS,
      samples: filmSamples(anim.duration_ms, motion.phases), details: flight ? {} : studyFor(anim.id) };
  }, !!flightCard);
  if (flightCard) id = flightCard.id;
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => { take.theme(theme); wide?.theme(theme); }, theme);
    for (const { t, name } of phases.filter(p => details[p.name])) {
      fs.writeFileSync(path.join(dir, `${id}-${name}-detail-${theme}.png`), Buffer.from(await page.evaluate(([t,n]) => take.frame(t, null, n), [t,name]), "base64"));
    }
    if (onlyDetails) continue;
    for (const { t, name, frame } of phases.filter(p => !flightCard || flightCard.closeup.phases.includes(p.name))) {
      const png = Buffer.from(await page.evaluate(([t, wideStop]) => (wideStop && wide || take).frame(t), [t, frame === "flight"]), "base64");
      fs.writeFileSync(path.join(dir, `${id}-${name}-${theme}.png`), png);
    }
    const bg = theme === "light" ? "#f3f2ea" : "#0d1210";
    const enc = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", String(fps), "-i", "pipe:0", "-c:v", "libx264", "-threads", "2", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(dir, `${id}-${theme}.mp4`)], { stdio: ["pipe", "ignore", "inherit"] });
    const done = once(enc, "close");
    try {
      for (let i = 0; i < samples.length; i += 12) {
        const frames = await page.evaluate(([times, bg]) => times.map(t => take.frame(t, bg)), [samples.slice(i,i+12),bg]);
        for (const img of frames) if (!enc.stdin.write(Buffer.from(img, "base64"))) await once(enc.stdin, "drain");
      }
    } finally { enc.stdin.end(); }
    if ((await done)[0] !== 0) throw Error(`could not encode ${id}`);
  }
  console.log(`${id}: ${onlyDetails ? "detail frames only" : "2D × 2"}, ${Object.keys(details).length} insets per theme`);
}

// fh-07 pilot: real viewer pixels. Both stills share one crop, and the film never zooms
// to chase the wrist. The small wrist mark is projected from the non-racket hand joint.
async function exportSupportHand(page, dir) {
  const card = wiki.find((p) => p.id === "fh-07"), shot = card.closeup;
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme });
    await page.waitForFunction((theme) => viewer3d.S.theme === theme, theme);
    const { stills, frames } = await page.evaluate((shot) => {
      const v = viewer3d, { rig, anim, fig } = v.cur, src = v.gl.domElement, cam = v.orbit.camera;
      const state = Object.assign(v.S, { playing: false, rest: null });
      v.orbit.go(120, 12); // left-front three-quarter: the folded forearm stays visible against the shirt.
      v.orbit.tick(1);
      // Remove only the two trail meshes from this offline take: focus is the arm, not the racket path.
      fig.group.parent.traverse((o) => { if (o.material?.uniforms?.span && o.material.uniforms.head) o.visible = false; });
      const [start, end] = [shot.seconds[0], shot.seconds.at(-1)].map((s) => s * 1000 / anim.duration_ms);
      const times = Array.from({ length: Math.round((end - start) * anim.duration_ms / 1000 * 30 / shot.speed) }, (_, i) => i);
      const sample = (i) => start + (end - start) * i / (times.length - 1);
      const xy = (joint, y = 0) => {
        const q = rig.at(joint, 0, y, 0).project(cam);
        return [(1 + q.x) * src.width / 2, (1 - q.y) * src.height / 2];
      };
      const draw = (t) => { state.t = t; v.draw(); };
      const pts = [];
      for (const i of times) {
        draw(sample(i));
        pts.push(xy("head", 34), xy("thigh_l"), xy("upper_arm_l"), xy("upper_arm_r"), xy("forearm_l"), xy("hand_l"), xy("hand_l", -17));
      }
      const X = pts.map((p) => p[0]), Y = pts.map((p) => p[1]), l = Math.min(...X), r = Math.max(...X), t = Math.min(...Y), b = Math.max(...Y);
      const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
      function frame(at, square) {
        draw(at);
        const ratio = square ? 1 : 16 / 9, h = Math.max(b - t, (r - l) / ratio) * 1.15, w = h * ratio;
        const left = (l + r - w) / 2, top = (t + b - h) / 2;
        canvas.width = square ? 384 : 640; canvas.height = square ? 384 : 360;
        ctx.fillStyle = state.theme === "light" ? "#f3f2ea" : "#141b18"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(src, left, top, w, h, 0, 0, canvas.width, canvas.height);
        const [x, y] = xy("hand_l");
        ctx.beginPath(); ctx.arc((x-left)*canvas.width/w, (y-top)*canvas.height/h, square ? 6.5 : 6, 0, Math.PI*2);
        ctx.fillStyle = "#d4ef55"; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = "#20372a"; ctx.stroke();
        return canvas.toDataURL(square ? "image/png" : "image/jpeg", 0.94).split(",")[1];
      }
      return { stills: [frame(start, true), frame(end, true)], frames: times.map((i) => frame(sample(i), false)) };
    }, shot);
    const file = (name, ext) => path.join(dir, `fh-07-${name}-${theme}.${ext}`);
    for (const [i, name] of ["reach", "fold"].entries()) fs.writeFileSync(file(name, "png"), Buffer.from(stills[i], "base64"));
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", "30", "-i", "pipe:0",
      "-c:v", "libx264", "-threads", "2", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file("loop", "mp4")],
      { input: Buffer.concat(frames.map((s) => Buffer.from(s, "base64"))) });
  }
}

(async () => {
  const pilot = process.argv[2] === "--fh-07";
  const cards = process.argv[2] === "--cards" ? process.argv.slice(3).map(id => {
    const p = wiki.find(p => p.id === id);
    if (!p?.closeup || !p.anim || id === "fh-07") throw Error(`No regular close-up: ${id}`);
    return p;
  }) : null;
  if (cards && !cards.length) throw Error("--cards requires card IDs");
  const phasesOnly = process.argv[2] === "--phases";
  const windowOnly = process.argv[2] === "--window";
  const details = process.argv.includes("--details"), flat = details || process.argv.includes("--flat");
  if (process.argv.includes("--phases") && (!phasesOnly || flat)) throw Error("Use --phases [stroke IDs] by itself");
  const all = read("content/motion/anim3d/index.json").map((r) => r.id);
  const ids = windowOnly ? ["fh.flat"] : cards ? [...new Set(cards.map(p=>p.anim.id))] : pilot ? [wiki.find((p) => p.id === "fh-07").anim.id] : process.argv.slice(2).filter((x) => !["--flat","--details","--phases"].includes(x));
  if (ids.some((id) => !all.includes(id))) throw Error("unknown stroke ID");
  const dir = path.join(root, phasesOnly ? ".review/stills" : "content/media/stills");
  if (!phasesOnly) fs.mkdirSync(path.join(dir, "wiki"), { recursive: true });
  if (!cards && !pilot && !flat && !windowOnly) fs.mkdirSync(path.join(dir, "phases"), { recursive: true });
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage({ viewport: { width: 760, height: 740 }, deviceScaleFactor: pilot ? 2 : 1 });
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
      if (windowOnly || (id === "fh.flat" && flat && !details)) await exportWindow(page);
      if (windowOnly) continue;
      if (pilot) { await exportSupportHand(page, path.join(dir, "wiki")); continue; }
      if (flat) {
        await exportFlat(page,id,details);
        if (!details) for (const card of wiki.filter(c=>c.anim?.id===id && c.closeup?.parts.includes("ball"))) await exportFlat(page,id,false,card);
        continue;
      }
      const flight = wiki.find(p=>p.anim?.id===id && p.closeup?.parts.includes("ball"))?.closeup
        ?? { phases:["contact","first_bounce"], parts:["torso","racket","ball"] };
      const items = phasesOnly ? (await page.evaluate(() => viewer3d.cur.motion.phases.map(({name,frame})=>({name,frame}))))
        .map(({name,frame}) => ({ phase:name, view:"side", name:`phases/${id}-${name}`, parts:frame==="flight" ? flight.parts : undefined })) : [];
      if (!phasesOnly && !cards && id === "fh.topspin")
        items.push({ phase: "backswing", view: "side", name: "phases/fh.topspin-backswing" });
      for (const p of (phasesOnly ? [] : cards ?? wiki).filter((p) => p.anim?.id === id && p.closeup)) items.push({
        // Match the 2D poster. The teaching moment may lie between the clip endpoints.
        phase: p.anim.phase, view: viewNames[p.closeup.view], parts: p.closeup.parts,
        name: p.id === "fh-01" ? "fh-closeup" : `wiki/${p.id}`,
      });
      for (const theme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: theme });
        await page.waitForFunction((theme) => viewer3d.S.theme === theme, theme);
        for (const item of items) {
          if (item.parts?.includes("ball")) {
            await page.goto(`${base}/docs/design/v3/viewer3d/index.html?3d&stroke=${id}&phase=${flight.phases[0]}&until=${flight.phases.at(-1)}&parts=${item.parts.join(",")}&view=${item.view}`);
            await page.waitForFunction(()=>window.viewer3d?.cur?.clip);
          }
          const image = await page.evaluate(capture, item);
          fs.writeFileSync(path.join(dir, `${item.name}-${theme}.png`), Buffer.from(image, "base64"));
          if (item.parts?.includes("ball")) {
            await page.locator("#whole").click();
            // Hiding the clip controls resizes the canvas. Wait for the viewer's ResizeObserver.
            await page.waitForFunction(() => {
              const { gl } = viewer3d, canvas = gl.domElement;
              return canvas.height === canvas.clientHeight * gl.getPixelRatio();
            });
          }
        }
      }
      console.log(`${id}: ${items.length * 2} stills`);
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
