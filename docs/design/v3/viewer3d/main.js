// 3D 观摩: the cartoon player's strokes on a court, for a phone browser. Motion comes from content/motion/anim3d/<id>.json
// (format: rig.js; sources and licence: content/motion/anim3d/README.md). Without WebGL 2, or when it plays too slowly,
// render the same scene on the CPU. ?2d opens phase cards, ?3d skips the speed check, ?stroke=<id> opens that file (listed in
// content/motion/anim3d/index.json or not).
// vendor/three.module.min.js is three.js r187 (MIT, vendor/LICENSE): its build/three.module.js bundled into one file
// with esbuild --bundle --minify --format=esm.
import { AmbientLight, Box3, Color, DirectionalLight, Fog, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "./vendor/three.module.min.js";
import { Fade, Figure, Outline, gripOf, outlined, themeColors } from "./figure.js";
import { Orbit } from "./orbit.js";
import { JOINTS, Motion, NECK, Rig } from "./rig.js";
import { Stage } from "./stage.js";
import { SoftwareRenderer } from "./software.js";
import { impactGuides, lessonStops, pointLabel, studyFor } from "./study.js";
import "../flat-player.js";

const ROOT = "../../../../";
const SPEEDS = [0.25, 0.5, 1];
// The replay (rig.js fade_ms), in ms of real time at any speed: the finish holds HOLD[0] with its trails, the player fades
// out over FADE and, back at the start, in over FADE, and the start holds HOLD[1] before it plays. FLASH: the opponent's
// strike ring, ms at 1x.
const HOLD = [500, 300], FADE = 250, FLASH = 400;
const VIEWS = { side: [0, 8], front: [90, 8], back: [-90, 8], front3q: [55, 13], top: [-90, 90] }; // [azimuth, elevation], orbit.js
// Look from the hitting side. A slight offset in flight lessons keeps the net from vanishing edge-on.
function viewOf(v) {
  if (v !== "side") return VIEWS[v];
  const left = (cur?.anim.side_view ?? (S.id.startsWith("bh.") ? "left" : "right")) === "left";
  const offset = cur?.clip?.parts.includes("ball") ? 9 : 0;
  return [left ? 180 - offset : offset, 8];
}
const GHOST_VIEW = [-90, 60]; // 对比错误动作: behind and high, where the forehand's two figures lie farthest apart on screen
// short of straight above (measured at the backswing; the top-view inset of compare() covers straight above)
// Stage colours per theme: page colours of app.html; trails in the racket's and the ball's colours (darker on paper).
const THEMES = {
  light: { bg: "#f3f2ea", ground: "#e9e9de", line: "#c3cab7", net: "#475a4d", accent: "#2e5c45", racketTrail: "#e0603f", ballTrail: "#6f7d0c", blob: 0.16, ghost: "#b3261e" },
  dark: { bg: "#0d1210", ground: "#141b18", line: "#36443c", net: "#a9b3ab", accent: "#c8f03c", racketTrail: "#ff7a59", ballTrail: "#d7f541", blob: 0.55, ghost: "#ff5c7a" },
};
const flatImg = (id, phase) => `${ROOT}content/media/flat/${id}-${phase}-${S.theme}.png`;
// Toss clock pictures of the 2D serves by brush, and the hour each shows; a serve whose clock matches none gets its hour in
// words only.
const CLOCKS = { flat: 12, kick: 11, slice: 1 };
const clockImg = (c) => (CLOCKS[c.brush] === c.toss ? `${ROOT}content/media/figure/flat/phases/sv.${c.brush}-clock-${S.theme}.svg` : "");
// Stroke picker: content/motion/anim3d/index.json, [{ id, label, category }], grouped in this order.
const CATS = ["正手", "反手", "发球", "切削", "截击", "高压", "接发球", "挑高球", "放小球", "步法"];
let index = [];
// Centre of mass: trunk, limb segments at their middles, head and hands and feet at points (Dempster-style fractions).
const SEGS = [["pelvis", "neck", 0.497], ...["l", "r"].flatMap((s) => [[`upper_arm_${s}`, `forearm_${s}`, 0.028], [`forearm_${s}`, `hand_${s}`, 0.016], [`thigh_${s}`, `shin_${s}`, 0.1], [`shin_${s}`, `foot_${s}`, 0.0465]])];
const POINTS = [["head", 0, 15, 0, 0.081], ...["l", "r"].flatMap((s) => [[`hand_${s}`, 0, -5, 0, 0.006], [`foot_${s}`, 5, -3, 0, 0.0145]])];

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const inline = query.has("inline");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
document.body.classList.toggle("inline", inline);
const backLink = $("viewer-back"), cardURL = new URL(backLink.href);
const entry = query.get("entry");
if (entry === "notebook" || entry === "demo") {
  cardURL.href = new URL(ROOT + (entry === "demo" ? "?welcome=1#tech" : "#tech"), location.href).href;
} else {
  cardURL.hash = query.get("from") || "tech";
}
const source = document.referrer && new URL(document.referrer);
if (source && ["prototype.html", "app.html", "cards.html"].some(file => new URL("../" + file, location.href).href === source.origin + source.pathname)) {
  history.replaceState({ ...history.state, viewerBack: source.pathname === cardURL.pathname ? cardURL.href : source.href }, "");
}
backLink.href = history.state?.viewerBack || cardURL.href;
const plainClick = e => !e.button && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
backLink.onclick = e => {
  if (plainClick(e) && history.state?.viewerBack && (window.navigation?.canGoBack ?? (history.length > 1))) {
    e.preventDefault(); history.back();
  }
};
// 2D and 3D are two modes of this viewer, not new steps between the user and the source card.
function switchMode(url) { history.replaceState(history.state, "", url); location.reload(); }
function modeLink(e) {
  if (plainClick(e)) { e.preventDefault(); switchMode(e.currentTarget.href); }
}
const S = { id: "fh.topspin", t: 0, playing: true, speed: 0.5, mirror: false, ghost: false, theme: "light", held: -1, flat: null, phase: -1, rest: null }; // rest: ms into the replay
// Match the card's mirrorCue, including the serve's clock-face directions.
const lr = (s) => !S.mirror ? s : s
  .replace(/左右|右左|[左右]/g, m => m === "左" ? "右" : m === "右" ? "左" : m)
  .replace(/\d+(?=\s*点)/g, h => h > 0 && h < 12 ? 12 - h : h);
const el = (tag, props, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

const getJSON = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
};
const anims = {};
const loadAnim = (id) => (anims[id] ??= getJSON(`${ROOT}content/motion/anim3d/${id}.json`));

function loadError(message) {
  $("msg").replaceChildren(message, el("button", { textContent: "重试", onclick: () => location.reload() }));
}

// Fit the whole sequence, not just its first few stops. Keep the last two rows balanced.
function arrangeStops(rail) {
  const count = rail.childElementCount;
  if (count < 2) return;
  const perRow = [...rail.children].some(b => b.textContent.length > 3) ? 4 : 6;
  rail.style.setProperty("--cols", Math.ceil(count / Math.ceil(count / perRow)));
}

let gl, software, scene, camera, orbit, stage, outline, fade, ink, style, cur, dirty = true;
const figures = {}; // { rig, fig } per skeleton (and ghost)
const box = new Box3(), v1 = new Vector3(), v2 = new Vector3(), com = new Vector3(), fa = new Vector3(), fb = new Vector3();

// A canvas bound to WebGL cannot switch context types. Replace only the drawing
// surface, keeping Orbit, the selected take, playback time and mirror intact.
function useSoftware() {
  const canvas = $("view").cloneNode(false);
  let context;
  try { context = canvas.getContext("2d", { alpha: false }); } catch { return false; }
  if (!context) return false;
  canvas.removeAttribute("data-engine");
  $("view").replaceWith(canvas);
  software = new SoftwareRenderer(context, gl?.getPixelRatio() ?? Math.min(devicePixelRatio, 2));
  gl?.dispose();
  gl = undefined;
  if (camera) resize();
  return true;
}

function init3D() {
  const canvas = $("view");
  try {
    // Probe the actual surface once; a throwaway context can exhaust the device's limit.
    const context = canvas.getContext("webgl2", { alpha: true, antialias: true, stencil: true });
    if (context) gl = new WebGLRenderer({ canvas, context, antialias: true, stencil: true });
  } catch { /* WebGL may be blocked even when the API is exposed. */ }
  if (gl) {
    gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    canvas.addEventListener("webglcontextlost", () => {
      if (gl && !useSoftware()) fallback("unavailable");
    }, { once: true });
    outline = new Outline();
    fade = new Fade();
  } else if (!useSoftware()) return false;
  scene = new Scene();
  scene.fog = new Fog(0, 1400, 4200);
  camera = new PerspectiveCamera(30, 1, 10, 9000);
  const sun = new DirectionalLight(0xffffff, 0.9 * Math.PI); // with the ambient light, lit faces show the style colours
  sun.position.set(-0.6, 1.3, 1);
  sun.target.position.set(0, 0, -1);
  camera.add(sun, sun.target); // the light comes over the viewer's left shoulder whichever way the camera turns
  scene.add(camera, new AmbientLight(0xffffff, 0.1 * Math.PI));
  stage = new Stage();
  scene.add(stage.group);
  outlined(stage.ball.children[0], 254);
  orbit = new Orbit(camera, $("viewport"), () => {
    dirty = true;
    $("hint").hidden = true;
    markView(null);
  }, inline);
  [orbit.az, orbit.elev] = VIEWS.back; // start in the default view (markView below), not gliding in from the side
  new ResizeObserver(resize).observe($("viewport"));
  return true;
}

function figureFor(anim, ghost) {
  // The throat release arc is built into the figure, not sampled by pose().
  const grip = gripOf(anim, S.id), key = (ghost ? "ghost" : "") + JSON.stringify([anim.bones, anim.rest, anim.racket_axes, grip, anim.free_hand_rest_spread, anim.throat_release]);
  if (!figures[key]) {
    const rig = new Rig(anim), fig = new Figure(rig, style, grip, ghost && { color: THEMES[S.theme].ghost, opacity: 0.38 });
    figures[key] = { rig, fig };
    scene.add(fig.group);
    applyColors();
  }
  // The same continental-grip figure can switch between serving and volleying.
  figures[key].rig.tossHold = anim.ball_spec?.toss?.hold;
  return figures[key];
}

// Framing on the player: the camera's target follows the pelvis over the ground, smoothed (a Gaussian of 0.2 s, so steps
// do not shake it), shifted to the middle of the box that holds the player with the racket around that path; the distance
// fits that box (clear of the buttons over it and the cue under it). Balls do not count, except a serve's toss (before
// contact, near him). cur.path: the target at N + 1 even steps of the cycle.
function fit() {
  const { motion, rig, anim } = cur, box = new Box3(), B = rig.bones, N = 96, pel = [], pts = [];
  const toss = S.id.startsWith("sv.") ? motion.phases.find((p) => p.name === "contact")?.t ?? 0 : 0;
  for (let i = 0; i <= N; i++) {
    const p = motion.at(i / N);
    rig.pose(p);
    pel.push(new Vector3().setFromMatrixPosition(rig.j.pelvis.matrixWorld).setY(0));
    pts.push([...JOINTS.map((n) => new Vector3().setFromMatrixPosition(rig.j[n].matrixWorld)), rig.at("racket", 0, -B.racket - B.face[0], 0), rig.at("head", 0, B.head[1] - NECK + B.head[0], 0)]);
    if (i / N < toss && p.ball && Math.hypot(p.ball.x - pel[i].x, p.ball.z - pel[i].z) < 120) pts[i].push(p.ball.clone());
  }
  const sd = (200 * N) / anim.duration_ms; // 0.2 s in steps
  cur.path = pel.map((_, i) => {
    const v = new Vector3();
    let sum = 0;
    for (let j = Math.round(i - 3 * sd); j <= i + 3 * sd; j++) {
      const w = Math.exp(-((j - i) ** 2) / (2 * sd * sd));
      v.addScaledVector(pel[Math.min(Math.max(j, 0), N)], w);
      sum += w;
    }
    return v.divideScalar(sum);
  });
  if (cur.clip) {
    // Fit the whole passage relative to the moving pelvis. Don't chase the wrist frame
    // by frame: the learner needs to see it move against the body.
    const { start, end, parts } = cur.clip;
    // Keep the ground fixed in a footwork or ball-flight lesson. Following the hips hides the distance covered.
    if (parts.includes("ball") || anim.id === "fw.adjust") cur.path.forEach(v=>v.set(0,0,0));
    for (let i = 0; i <= 48; i++) {
      const t = start + (end - start) * i / 48, x = t * N, j = Math.min(N - 1, Math.floor(x));
      const origin = v1.lerpVectors(cur.path[j], cur.path[j + 1], x - j);
      const pose = motion.at(t);
      rig.pose(pose);
      // A toss lesson needs the ball above the fingertips. Stop following at
      // contact: fitting the outgoing flight would shrink the player to a dot.
      if (toss && t <= toss && pose.ball && parts.includes("hand_l")) box.expandByPoint(pose.ball.clone().sub(origin));
      if (anim.id === "fw.adjust" && pose.ball?.distanceTo(pose.root) < 125) box.expandByPoint(pose.ball.clone().sub(origin));
      for (const n of parts) {
        if (n === "ball") {
          if (pose.ball) box.expandByPoint(pose.ball.clone().sub(origin));
          continue;
        }
        const points = n === "torso" ? ["pelvis", "neck", "upper_arm_l", "upper_arm_r"] : [n];
        for (const joint of points) box.expandByPoint(rig.at(joint, 0, 0, 0).sub(origin));
        if (n === "racket") box.expandByPoint(rig.at(n, 0, -B.racket - B.face[0], 0).sub(origin));
        if (n === "head") box.expandByPoint(rig.at(n, 0, B.head[1] - NECK, 0).sub(origin));
      }
    }
    box.expandByScalar(22);
  } else {
    pts.forEach((p, i) => p.forEach((v) => box.expandByPoint(v.sub(cur.path[i]))));
    box.min.y = 0;
  }
  const c = box.getCenter(new Vector3()), size = box.getSize(new Vector3()), w = Math.max(size.x, size.z);
  const h = size.y * (inline ? 1.28 : 1.45);
  const vf = Math.tan((camera.fov * Math.PI) / 360);
  for (const p of cur.path) p.add(v1.set(c.x, c.y - size.y * 0.05, c.z));
  orbit.dist = Math.max(h / 2 / vf, w / 2 / (vf * camera.aspect)) + 0.06 * w;
  // Leave room for the trailing foot as well as the near player and far landing.
  if (cur.clip?.parts.includes("ball")) orbit.dist = orbit.dist * 1.07 + size.z * .55;
  else if (cur.clip && anim.id === "fw.adjust") orbit.dist += size.x * .6;
}
// The camera's target at the current time, between the path's steps.
function aim() {
  const p = cur.path, x = S.t * (p.length - 1), i = Math.min(Math.floor(x), p.length - 2);
  orbit.target.lerpVectors(p[i], p[i + 1], x - i);
}

// Racket-head and ball positions over the cycle, for the trails.
function tracks() {
  const { motion, rig } = cur, out = Stage.trackSamples(motion, rig);
  cur.impacts = impactGuides(motion, out);
  for (const hit of cur.impacts) {
    rig.pose(motion.at(hit.t));
    hit.neck = rig.at("neck", 0, 0, 0);
  }
  const flight = cur.anim.ball_spec?.toss || cur.clip?.parts.includes("ball");
  stage.setTracks(out, flight ? motion.hits[0]?.t : undefined, motion.hits[1]?.incoming);
  cur.still = out.findLast((s, i) => i && s.racket.distanceTo(out[i - 1].racket) > 0.05)?.t ?? 1; // the racket at rest from here
}

async function show(id) {
  if (id !== S.id) for (const key of ["phase", "until", "parts", "focus", "flat"]) query.delete(key);
  if (id === "oh.backhand") {
    $("pick-name").textContent = "选择高压动作";
    $("msg").textContent = "这条示范已下架，请选择其他高压动作。";
    openSheet("高压");
    return;
  }
  S.id = id;
  const row = index.find((r) => r.id === id);
  $("pick-name").textContent = row?.label ?? id;
  $("msg").textContent = "加载中…";
  $("msg").hidden = false;
  query.set("stroke", id);
  history.replaceState(history.state, "", `?${query}`); // keep the stroke on reload or mode switch
  let anim;
  try {
    anim = await loadAnim(id);
  } catch {
    delete anims[id];
    if (S.id === id) loadError("示范未加载");
    return;
  }
  if (S.id !== id) return; // a later tap won
  if (!row) $("pick-name").textContent = anim.label ?? id;
  if (S.flat) return renderFlat();
  for (const f of Object.values(figures)) f.fig.group.visible = false;
  const main = figureFor(anim), variant = anim.variants?.turn_short;
  try {
    cur = { anim, motion: new Motion(anim), ...main,
      ghost: variant ? { motion: new Motion(anim, "turn_short"), label: variant.label, ...figureFor(anim, true) } : null };
  } catch (e) {
    console.error(`content/motion/anim3d/${id}.json:`, e);
    cur = null;
    loadError("动作数据不可用");
    return;
  }
  main.fig.group.visible = true;
  const court = anim.court ?? (id.startsWith("sv.") ? { baseline: 35, centre: -60 } : { baseline: 100, centre: 0 });
  stage.setCourt(court.baseline, court.centre);
  orbit.wide = stage.wide;
  orbit.zoom = orbit.zoomTo = 1; // a new stroke starts framed on the player
  Object.assign(S, { t: 0, playing: !reducedMotion.matches, held: -1, phase: -1, rest: null });
  cur.hit = anim.opponent_hit === undefined ? null : cur.motion.at(anim.opponent_hit).ball?.clone(); // the opponent's strike
  const start = cur.motion.phases.find((p) => p.name === query.get("phase"));
  const end = anim.phases.find((p) => p.name === query.get("until"));
  const parts = (query.get("parts") ?? "").split(",").filter((n) => JOINTS.includes(n) || ["torso","racket","ball"].includes(n));
  if (start && end && end.t > start.t && parts.length) {
    cur.clip = { start: start.t, end: end.t, parts };
    S.t = start.t;
  }
  $("whole").hidden = !cur.clip;
  $("serve-wide").hidden = !anim.ball_spec?.toss;
  fit();
  const v = [...$("views").children].find((b) => b.classList.contains("on"))?.value ?? (query.get("view")==="front3q" ? "front3q" : null);
  // The racket side can change by 180° between takes. Don't orbit during the new takeback.
  if (v) { orbit.go(...viewOf(v)); orbit.tick(1); }
  tracks();
  stage.trails.racket.visible = !inline && gripOf(anim, id) !== "none";
  stage.trails.ball.visible = stage.com.visible = !inline;
  if (inline) {
    const stops = lessonStops(id, cur.motion.phases, query.get("focus") || start?.name);
    // Include a short lead-in to fast serves; never start at the extended arm.
    cur.loop = { start: Math.max(0, stops[0].t - 150 / anim.duration_ms),
      end: Math.min(1, stops.at(-1).t + 120 / anim.duration_ms) };
    cur.stops = stops;
    $("quick-view").hidden = false;
  }
  $("phases").replaceChildren(...cur.motion.phases.flatMap((p, i) => {
    if (inline && !cur.stops.includes(p)) return [];
    const label = inline ? shortLabel(p) : pointLabel(id, p);
    return label ? [el("button", { textContent: lr(label), value: String(i), onclick: () => hold(i) })] : [];
  }));
  if (!inline) arrangeStops($("phases"));
  $("ghost").closest("label").hidden = !cur.ghost;
  $("msg").hidden = true;
  $("net").hidden = $("com").hidden = false;
  syncCue(cur.motion.phaseAt(S.t));
  syncPlay();
  syncClock();
  dirty = true;
}

function shortLabel(p) {
  if (cur.anim.id === "fh.passing" && p.name === "unit_turn") return "转肩";
  if (cur.anim.id === "oh.retreat" && p.name === "retreat") return "后撤";
  return ({ guard: "还原", drop: "落拍", through: "延伸", settle: "短送", volley_step: "上步", adjust1: "收步",
    adjust2: "微调", set: "站稳", hop: "小跳", land: "落地", landing: "落地", split: "垫步" })[p.name] ?? p.label;
}

function hold(i) {
  const {t,frame} = cur.motion.phases[i];
  if (cur.clip && (t < cur.clip.start || t > cur.clip.end ||
      (cur.clip.parts.includes("ball") && frame !== "flight" && t !== cur.clip.start))) leaveClip();
  if (frame === "flight" && !cur.clip?.parts.includes("ball")) {
    if (cur.clip) leaveClip();
    const time = n => cur.motion.phases.find(p=>p.name===n).t;
    cur.clip = {start:time("contact"),end:time("first_bounce"),parts:["torso","racket","ball"]};
    $("whole").hidden = false; markView("side"); fit(); tracks(); orbit.go(...viewOf("side")); orbit.tick(1);
  }
  Object.assign(S, { t: cur.motion.phases[i].t, playing: false, held: i, phase: -1, rest: null });
  if (inline) document.documentElement.dataset.phase = cur.motion.phases[i].name;
  syncPlay();
  dirty = true;
}

function leaveClip() {
  const flight = cur.clip?.parts.includes("ball");
  cur.clip = null;
  $("whole").hidden = true;
  for (const key of ["phase", "until", "parts", "flat", "focus"]) query.delete(key);
  history.replaceState(history.state, "", `?${query}`);
  fit();
  syncClock();
  if (flight) {
    tracks();
    if (query.get("view") === "side") orbit.go(...viewOf("side"));
  }
  dirty = true;
}
$("whole").onclick = () => { leaveClip(); Object.assign(S, { t: 0, playing: true, rest: null, held: -1 }); syncPlay(); };

function syncPlay() {
  $("play").firstElementChild.innerHTML = `<use href="#i-${S.playing ? "pause" : "play"}"/>`;
  $("play").setAttribute("aria-label", S.playing ? "暂停" : "播放");
}

function syncCue(i) {
  const p = cur.motion.phases[i], label = pointLabel(cur.anim.id, p);
  if (cur.anim.clock && cur.motion.hits.length > 1) syncClock();
  $("cue").hidden = !label && !cur.clip;
  $("cue").firstElementChild.textContent = lr(p.cue || label || p.label);
  const g = $("cue").lastElementChild;
  g.hidden = !(S.ghost && cur.ghost);
  for (const b of $("phases").children) {
    b.classList.toggle("on", Number(b.value) === i);
    b.classList.toggle("held", Number(b.value) === S.held);
    b.setAttribute("aria-pressed", String(Number(b.value) === S.held));
  }
}

// Toss clock of a serve, seen from behind: the 2D clock picture, mirrored for a left-hander (hour h becomes 12 - h).
function syncClock() {
  const c = cur?.anim.clock;
  // A toss clock over the racket would contradict the *brush* direction at impact.
  const toss = c && cur.motion.phases.find(p => p.name === "toss");
  $("clock").hidden = !c || (cur.clip && toss && (toss.t < cur.clip.start || toss.t > cur.clip.end)) ||
    (cur.motion.hits.length > 1 && cur.motion.phases[cur.motion.phaseAt(S.t)].t > cur.motion.hits[0].t);
  if ($("clock").hidden) return;
  const img = $("clock").querySelector("img"), src = clockImg(c);
  img.hidden = !src;
  if (src) img.src = src;
  img.classList.toggle("mirror", S.mirror);
  $("clock").querySelector("figcaption").textContent = `${S.mirror ? 12 - c.toss || 12 : c.toss} 点 · 从身后看`;
}

function markView(v) {
  if (v) query.set("view", v);
  else query.delete("view");
  for (const b of $("views").children) {
    b.classList.toggle("on", b.value === v);
    b.setAttribute("aria-pressed", b.value === v);
  }
  if (inline) {
    document.documentElement.dataset.view = v || "";
    const next = v === "side" ? (query.get("other") === "front" ? "front" : "back") : "side";
    const name = { side: "侧面", front: "正面", back: "背面" };
    $("quick-view").value = next;
    $("quick-view").lastElementChild.textContent = "换" + name[next];
    $("quick-view").title = (name[v] ? "当前" + name[v] + "，" : "") + "换到" + name[next];
    const brush = v === "back" && { "sv.kick": "拍头向上刷", "sv.slice": "拍头横向擦" }[query.get("stroke")];
    $("impact-key").querySelector("b").textContent = brush || "拍头移动方向";
  }
}

function resize() {
  const c = $("view"), w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return;
  (gl ?? software).setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (cur) fit();
  dirty = true;
}

function applyColors() {
  if (!scene || !style) return;
  const T = THEMES[S.theme], c = themeColors(style, S.theme);
  scene.background = new Color(T.bg);
  scene.fog.color.set(T.bg);
  for (const { fig } of Object.values(figures)) fig.ghost ? fig.setGhost(T.ghost) : fig.setColors(c);
  ink = new Color(c.ink);
  stage.setColors({ ...T, ball: c.ball, racketTrail: new Color(T.racketTrail), ballTrail: new Color(T.ballTrail) });
  dirty = true;
}

function applyTheme() {
  S.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = S.theme;
  applyColors();
  syncClock();
  if (S.flat && $("msg").hidden) renderFlat();
}

function draw() {
  dirty = false;
  const { motion, rig, fig, ghost, anim } = cur, p = motion.at(S.t);
  rig.pose(p);
  fig.setFreeHand(motion.freeHandAt(S.t));
  fig.update();
  com.set(0, 0, 0);
  for (const [a, b, w] of SEGS) for (const n of [a, b]) com.addScaledVector(v1.setFromMatrixPosition(rig.j[n].matrixWorld), w / 2);
  for (const [n, x, y, z, w] of POINTS) com.addScaledVector(rig.at(n, x, y, z, v1), w);
  const flightScale = cur.clip?.parts.includes("ball") || (orbit.zoom > 3 && anim.ball_spec?.toss)
    ? 2 * camera.position.distanceTo(orbit.target) * Math.tan(camera.fov * Math.PI / 360) / $("view").clientHeight : 0;
  stage.update(S.t, p.ball, com, rig.at("foot_l", 5.5, -6.5, 0, fa), rig.at("foot_r", 5.5, -6.5, 0, fb), cur.still, orbit.zoom, flightScale);
  stage.setFlash(inline ? null : cur.hit, ((S.t - anim.opponent_hit) * anim.duration_ms) / FLASH, camera);
  // fog only past the whole court (so its far half reads like the near half), the far plane just past the fog
  let far = 0;
  for (const q of stage.wide.pts) far = Math.max(far, camera.position.distanceTo(q));
  scene.fog.near = Math.max(1400, far);
  scene.fog.far = scene.fog.near + 2800;
  camera.far = scene.fog.far + 1000;
  camera.updateProjectionMatrix();
  if (ghost) {
    ghost.fig.group.visible = S.ghost;
    if (S.ghost) ghost.rig.pose(ghost.motion.at(S.t)), ghost.fig.setFreeHand(ghost.motion.freeHandAt(S.t)), ghost.fig.update();
  }
  // The replay fades the player at the finish, then back in at the start.
  const u = S.rest === null ? 1 : Math.min(Math.abs(S.rest - HOLD[0] - FADE) / FADE, 1), a = u * u * (3 - 2 * u);
  if (software) software.render(scene, camera, stage, cur, ink, a);
  else drawGL(rig, p.ball, a);
  $("com").style.opacity = flightScale ? 0 : a;
  // "net direction" compass: its arrow points where +x on the ground runs on screen
  const o = orbit.target, c = $("view"), W = c.clientWidth, H = c.clientHeight, sx = S.mirror ? -1 : 1;
  v1.set(o.x, 0, o.z).project(camera);
  v2.set(o.x + 100, 0, o.z).project(camera);
  $("net").firstElementChild.style.transform = `rotate(${Math.atan2((v1.y - v2.y) * H, (v2.x - v1.x) * W * sx)}rad)`;
  // 重心 under the weight-shift dot
  v1.set(com.x, 0, com.z).project(camera);
  $("com").style.transform = `translate(${(0.5 + 0.5 * sx * v1.x) * W}px, ${(0.5 - 0.5 * v1.y) * H}px) translate(-50%, 10px)`;
  drawImpact(W, H, sx);
  compare(); // after render: the camera's matrices are current
  const i = motion.phaseAt(S.t);
  if (i !== S.phase) syncCue((S.phase = i));
}

// Project after the camera update, for both WebGL and CPU. A fixed-length
// arrow conveys direction only. Hide it if viewed almost along the swing.
function drawImpact(w, h, sx) {
  const mark = $("impact"), key = $("impact-key");
  const hit = orbit.zoom < 3 && !(S.ghost && cur.ghost) && !cur.clip?.parts.includes("ball") &&
    cur.impacts.find(({ t }) => Math.abs(t - S.t) * cur.motion.ms <= (S.held >= 0 ? 0 : 85) &&
      (!cur.clip || t >= cur.clip.start && t <= cur.clip.end));
  if (hit) v1.copy(hit.point).project(camera);
  const show = hit && Math.abs(v1.x) < 1 - 24 / w && Math.abs(v1.y) < 1 - 24 / h && Math.abs(v1.z) < 1;
  mark.toggleAttribute("hidden", !show);
  key.hidden = !show;
  if (!show) return;
  const center = mark.firstElementChild, arrow = center.lastElementChild;
  const x = w * (.5 + sx * v1.x / 2), y = h * (.5 - v1.y / 2);
  center.setAttribute("transform", `translate(${x} ${y})`);
  v1.copy(hit.from).project(camera);
  v2.copy(hit.to).project(camera);
  const dx = sx * (v2.x - v1.x) * w, dy = (v1.y - v2.y) * h;
  // Offset the arrow parallel to the swing, away from the player's face.
  // A line through the ball would look like its flight and can mask the grip.
  v1.copy(hit.neck).project(camera);
  const nx = x - w * (.5 + sx * v1.x / 2), ny = y - h * (.5 - v1.y / 2);
  const angle = Math.atan2(dy, dx), side = dx * ny - dy * nx > 0 ? 22 : -22;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  // For a high contact use the approach side if there is no space above it.
  const space = (u, v) => Math.min(u, w - u, v, h - v) >= 16;
  const beside = space(x - side * sin, y + side * cos);
  const edgeOn = Math.hypot(dx, dy) < 1.5 || (!beside && !space(x - 32 * cos, y - 32 * sin));
  key.classList.toggle("low", inline && y > h - 74);
  arrow.toggleAttribute("hidden", edgeOn);
  key.lastElementChild.hidden = edgeOn;
  key.querySelector("svg").style.transform = `rotate(${angle}rad)`;
  arrow.setAttribute("transform", `rotate(${angle * 180 / Math.PI}) translate(${beside ? "0 " + side : "-32 0"})`);
}

function drawGL(rig, ball, a) {
  gl.render(scene, camera);
  // outlines, only over the figure (and the ball) on screen
  box.makeEmpty();
  for (const n of JOINTS) box.expandByPoint(v1.setFromMatrixPosition(rig.j[n].matrixWorld).project(camera));
  box.expandByPoint(rig.at("racket", 0, -rig.bones.racket - rig.bones.face[0], 0, v1).project(camera));
  box.expandByPoint(rig.at("head", 0, rig.bones.head[1] - NECK + rig.bones.head[0], 0, v1).project(camera));
  if (ball && v1.copy(ball).project(camera).z < 1) box.expandByPoint(v1); // a ball behind the camera projects to nonsense
  {
    // pad: 25 cm at the target's distance, for what sticks out past the joints (head, shoe toes, fingers, racket face)
    const W = $("view").clientWidth, H = $("view").clientHeight, pad = 2 + (25 * H) / (2 * camera.position.distanceTo(orbit.target) * Math.tan((camera.fov * Math.PI) / 360));
    const x0 = Math.max(((box.min.x + 1) / 2) * W - pad, 0), y0 = Math.max(((box.min.y + 1) / 2) * H - pad, 0);
    const x1 = Math.min(((box.max.x + 1) / 2) * W + pad, W), y1 = Math.min(((box.max.y + 1) / 2) * H + pad, H);
    if (box.max.z >= 1) outline.render(gl, scene, camera, ink); // part of the figure behind the camera: ink the whole view
    else if (x1 > x0 && y1 > y0) outline.render(gl, scene, camera, ink, [x0, y0, x1 - x0, y1 - y0]);
  }
  if (a < 1) fade.render(gl, scene, camera, [stage.fades, ...Object.values(figures).map((x) => x.fig.group)], a);
}

// 对比错误动作: each figure's shoulder line as a bar on screen (green right, red the mistake), a top-view inset of how far
// each turned, and a caption. Turn seen from above: 0 = shoulders square to the net, + = the racket side turned back.
const turnOf = (rig, a, b) => (a.setFromMatrixPosition(rig.j.upper_arm_l.matrixWorld), b.setFromMatrixPosition(rig.j.upper_arm_r.matrixWorld),
  (Math.atan2(a.x - b.x, b.z - a.z) * 180) / Math.PI);
function compare() {
  const on = !!(S.ghost && cur.ghost);
  $("bars").toggleAttribute("hidden", !on); // an <svg> has no hidden property
  $("turn").hidden = !on;
  if (!on) return;
  const W = $("view").clientWidth, H = $("view").clientHeight, sx = S.mirror ? -1 : 1, deg = [];
  [cur.rig, cur.ghost.rig].forEach((rig, k) => {
    deg[k] = turnOf(rig, fa, fb);
    const ends = [fa.clone().lerp(fb, -0.3), fb.clone().lerp(fa, -0.3)].map((v) => v.project(camera));
    const line = $("bars").querySelector(k ? ".bad" : ".ok");
    ends.forEach((v, j) => (line.setAttribute(`x${j + 1}`, (0.5 + 0.5 * v.x) * W), line.setAttribute(`y${j + 1}`, (0.5 - 0.5 * v.y) * H)));
    // inset: net up, the player's right to the right (left for a left-hander); the bar's dot is the racket shoulder
    const r = (deg[k] * Math.PI) / 180, c = Math.cos(r) * sx, s = Math.sin(r);
    const g = $("turn").querySelector(k ? "g.bad" : "g.ok");
    g.children[0].setAttribute("d", `M${-30 * c} ${-30 * s}L${30 * c} ${30 * s}`);
    g.children[1].setAttribute("cx", 30 * c), g.children[1].setAttribute("cy", 30 * s);
    const arc = [];
    for (let i = 0; i <= 12; i++) arc.push(`${(40 - 6 * k) * Math.cos((r * i) / 12) * sx},${(40 - 6 * k) * Math.sin((r * i) / 12)}`);
    g.children[2].setAttribute("points", arc.join(" "));
  });
  const [a, b] = deg.map((d) => Math.round(Math.abs(d)));
  $("turn").querySelector("figcaption").innerHTML = `<b class="ok">示意 ${a}°</b> <b class="bad">虚影 ${b}°</b>`;
  $("cue").lastElementChild.textContent = "虚影：" + (a < 30 || b > 0.8 * a ? cur.ghost.label : b < 0.5 * a ? "肩只转了不到一半" : "肩转得不够");
}

// Speed check: lower the pixel ratio first, then keep 3D interactive without the GPU.
const perf = { skip: 30, ts: [], done: query.has("3d") };
function watch(dt) {
  if (perf.done || perf.skip-- > 0) return;
  perf.ts.push(dt);
  if (perf.ts.length < 90) return;
  const med = perf.ts.sort((a, b) => a - b)[45];
  perf.ts = [];
  if (med < 0.045) perf.done = true;
  else if (software) {
    perf.done = true;
    if (software.pixelRatio > 1) software.pixelRatio = 1, resize();
  } else if (gl.getPixelRatio() > 1) gl.setPixelRatio(1), resize();
  else {
    perf.done = true;
    if (!useSoftware()) fallback("unavailable");
  }
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
  last = now;
  if (!cur || S.flat || !$("msg").hidden) return;
  const rest = S.rest;
  if (S.playing) {
    const ms = cur.anim.duration_ms, end = HOLD[0] + 2 * FADE + HOLD[1];
    const range = cur.loop ?? cur.clip, lo = range?.start ?? 0, hi = range?.end ?? 1;
    if (S.rest === null) { // the cycle plays to its end, then the replay starts (with what is left of the frame)
      S.t += (dt * S.speed * 1000) / ms;
      if (S.t >= hi) (S.rest = ((S.t - hi) * ms) / S.speed), (S.t = hi);
    } else {
      S.rest += dt * 1000;
      if (S.rest >= HOLD[0] + FADE) S.t = lo; // the restart, unseen
      if (S.rest >= end) (S.t = lo + ((S.rest - end) * S.speed) / ms), (S.rest = null);
    }
  }
  // Nothing changes during the still holds at either end of the replay.
  const moving = S.playing && (rest === null || S.rest === null || (S.rest > HOLD[0] && rest < HOLD[0] + 2 * FADE));
  aim();
  if (orbit.tick(orbit.anim && reducedMotion.matches ? 1 : dt) || moving || dirty) draw();
  if (moving) watch(dt);
}

function fallback(reason) {
  S.flat = reason;
  document.body.classList.add("flat");
  return show(S.id);
}

let studyState = {};
function phaseStudy(anim, phases, player, flatId, full) {
  const id = anim.id;
  if (studyState.id !== id) {
    const focus = phases.find(p => p.name === query.get("focus"));
    studyState = { id, phase: focus?.name ?? query.get("phase"), selected: !!focus, video: query.get("mode") === "video" };
  }
  const serve = id.startsWith("sv.");
  const rail = el("nav", { className: "study-rail", ariaLabel: serve ? "选择发球技术重点" : "选择动作阶段" });
  const pic = el("img", {}), inset = el("img", { alt: "" }), cap = el("small", {}), detail = el("button", { type:"button", className:"study-detail" }, inset, cap);
  const refresh = () => render(phases.findIndex(p => p.name === studyState.phase));
  const retry = el("button", { textContent: "重新加载图解", hidden: true, onclick: refresh });
  pic.onerror = () => { pic.hidden = true; retry.hidden = false; };
  inset.onerror = () => { inset.hidden = true; cap.textContent = "重试特写"; };
  const cue = el("p", { ariaLive: "polite" }), panel = el("section", { className: "study-panel" },
    el("div", { className: "study-figures" }, pic, retry, detail), cue, rail);
  const render = (i) => {
    const p = phases[i], label = flatId===id && studyFor(id)[p.name];
    panel.classList.remove("enlarged"); detail.setAttribute("aria-expanded", "false");
    studyState.phase = p.name;
    pic.hidden = inset.hidden = false; inset.alt = ""; retry.hidden = true;
    cue.textContent = lr(p.cue || ""); pic.src = flatImg(flatId, p.name); pic.alt = `${p.label} · ${flatId===id ? "全身姿态" : "球路"}`;
    pic.classList.toggle("mirror", S.mirror); detail.hidden = !label;
    if (label) { inset.src = flatImg(id, `${p.name}-detail`); cap.textContent = "放大" + lr(label); inset.classList.toggle("mirror", S.mirror); }
    [...rail.children].forEach((b,j) => b.setAttribute("aria-pressed", i === j));
  };
  detail.onclick = () => {
    if (inset.hidden) return refresh();
    const big = panel.classList.toggle("enlarged"); detail.setAttribute("aria-expanded", big);
    const label = lr(studyFor(id)[studyState.phase]);
    inset.alt = big ? label : "";
    cap.textContent = big ? "返回全身" : "放大" + label;
  };
  phases.forEach((p,i) => rail.append(el("button", {type:"button", textContent:p.label, onclick:() => { studyState.selected = true; render(i); }})));
  arrangeStops(rail);
  render(Math.max(0, phases.findIndex(p => p.name === studyState.phase)));
  const modes = el("div", {className:"study-modes"});
  const swap = video => {
    // Only an explicit stop seeks the film. The first visible serve point skips the dribble.
    if (video && !studyState.video && studyState.selected) {
      const p = phases.find(p => p.name === studyState.phase), time = p.t * anim.duration_ms / 1000;
      if (time >= player.lo && time < (Number(player.getAttribute("end")) || Infinity)) {
        player.video.poster = flatImg(flatId, p.name);
        player.video.preload = "auto";
        player.video.currentTime = time;
      }
    }
    studyState.video = video; panel.hidden = video; player.hidden = !video;
    if (!video && player.running) player.stop();
    [...modes.children].forEach((b,i) => b.setAttribute("aria-pressed", i === Number(video)));
  };
  for (const [i,text] of ["分解图","连续动画"].entries()) modes.append(el("button", {type:"button", textContent:text, onclick:()=>swap(!!i)}));
  modes.append(full);
  swap(studyState.video);
  return [modes, panel, player];
}

// 2D fallback: the stroke's phase cards (and a serve's clock), mirrored like the 3D view.
async function renderFlat() {
  const id = S.id, anim = await loadAnim(id);
  if (id !== S.id) return;
  const cards = [];
  if (anim.clock && anim.ball_spec.hits.length === 1) {
    const h = S.mirror ? 12 - anim.clock.toss || 12 : anim.clock.toss, src = clockImg(anim.clock);
    cards.push(el("li", { className: "clock" }, ...(src ? [el("img", { src, alt: "抛球钟面", className: S.mirror ? "mirror" : "" })] : []),
      el("p", { textContent: `抛球在 ${h} 点（从身后看）` })));
  }
  const head = S.flat === "unavailable" ? [el("p", { textContent: "3D 暂时不可用。" })] : [];
  const previous = studyState.id === id && studyState.video && $("flat").querySelector("video");
  const player = el("flat-player", {});
  const lo = anim.phases.find((p) => p.name === query.get("phase")), hi = anim.phases.find((p) => p.name === query.get("until"));
  const flat = query.get("flat"), flight = lo && hi?.frame==="flight" && /^[a-z]{2}-\d{2}$/.test(flat) && flat===query.get("from") && id===query.get("stroke");
  const flatId = flight ? flat : id;
  player.setAttribute("src", `${ROOT}content/media/flat/${flatId}-${S.theme}.mp4`);
  player.setAttribute("poster", flatImg(id, anim.phases[0].name));
  player.setAttribute("label", anim.label); player.setAttribute("speed", S.speed);
  player.setAttribute("rates", "");
  player.toggleAttribute("mirror", S.mirror);
  if (lo && hi && lo.t < hi.t) {
    player.setAttribute("begin", lo.t * anim.duration_ms / 1000);
    player.setAttribute("end", hi.t * anim.duration_ms / 1000);
    player.setAttribute("poster", flatImg(flatId, lo.name));
  }
  const back = new URLSearchParams(query);
  back.delete("2d"); back.delete("mode"); back.delete("focus");
  back.set("3d", ""); back.set("stroke", id); back.set("mirror", S.mirror ? "1" : "0");
  const full = el("a", { textContent: "返回 3D", ariaLabel: "返回 3D 观摩", href: `?${back}`, onclick: e => {
    back.set("speed", player.video.playbackRate);
    if (studyState.selected && !hi) back.set("phase", studyState.phase);
    full.href = `?${back}`;
    modeLink(e);
  } });
  const art = phaseStudy(anim, anim.phases.flatMap(p => {
    if (flight && p!==lo && !(p.frame==="flight" && p.t>=lo.t && p.t<=hi.t)) return [];
    const label = pointLabel(id, p);
    return label ? [{...p, label: lr(label)}] : [];
  }), player, flatId, full);
  $("flat").replaceChildren(...head, ...art, ...(cards.length ? [el("ol", {}, ...cards)] : []));
  // Recolouring or mirroring a paused close-up must not jump back to the ready pose.
  if (previous?.currentTime) {
    player.video.preload = "auto";
    player.video.currentTime = previous.currentTime;
  }
  player.video.onratechange = () => { S.speed = player.video.playbackRate; };
  $("flat").hidden = false;
  $("msg").hidden = true;
}

// Stroke picker: a sheet with the categories down the left and the strokes of the chosen one as large rows.
function openSheet(cat) {
  setMenu(false);
  $("cats").replaceChildren(...CATS.filter((c) => index.some((r) => r.category === c)).map((c) =>
    el("button", { textContent: c, onclick: () => chooseCategory(c) })));
  chooseCategory(cat);
  $("sheet").showModal();
  $("pick").setAttribute("aria-expanded", true);
  for (const item of $("sheet").querySelectorAll(".on")) item.scrollIntoView({ block: "nearest" });
}
function chooseCategory(cat) {
  for (const b of $("cats").children) {
    b.classList.toggle("on", b.textContent === cat);
    b.setAttribute("aria-pressed", b.textContent === cat);
  }
  $("list").replaceChildren(...index.filter((r) => r.category === cat).map((r) =>
    el("button", { textContent: r.label, value: r.id, className: r.id === S.id ? "on" : "", ariaPressed: String(r.id === S.id),
      onclick: () => { $("sheet").close(); if (r.id !== S.id) show(r.id); } })));
  $("list").scrollTop = 0;
}

// Controls
$("open-flat").onclick = modeLink;
$("pick").onclick = () => openSheet(index.find((r) => r.id === S.id)?.category ?? index[0]?.category);
$("sheet-close").onclick = () => $("sheet").close();
$("sheet").onclick = (e) => e.target === e.currentTarget && $("sheet").close();
$("sheet").onclose = () => $("pick").setAttribute("aria-expanded", false);
function togglePlayback() {
  if (!S.playing && cur?.loop && S.held >= 0) S.t = cur.loop.start;
  S.playing = !S.playing;
  S.held = -1;
  S.phase = -1;
  S.rest = null; // a pause ends the replay where it is (the finish or the start, fully drawn)
  syncPlay();
  dirty = true;
}
$("play").onclick = togglePlayback;
// The practice sheet covers the inline viewer; keep this frame until the user resumes.
if (inline) document.addEventListener("pause", () => {
  if (S.flat) $("flat").querySelector("flat-player")?.stop();
  else if (S.playing) togglePlayback();
});
function syncSpeed() {
  $("speed").textContent = `${S.speed}×`;
  $("speed").setAttribute("aria-description", `当前 ${S.speed} 倍`);
}
$("speed").onclick = () => {
  S.speed = SPEEDS[(SPEEDS.indexOf(S.speed) + 1) % SPEEDS.length];
  syncSpeed();
};
$("views").onclick = $("quick-view").onclick = (e) => {
  const v = e.target.value;
  if (!v || !orbit) return;
  orbit.auto = $("auto").checked = false;
  orbit.go(...viewOf(v));
  markView(v);
};
function setMirror(on) {
  S.mirror = on;
  $("flip").setAttribute("aria-pressed", S.mirror);
  $("view").classList.toggle("mirror", S.mirror);
  $("bars").classList.toggle("mirror", S.mirror);
  if (orbit) orbit.flip = S.mirror;
  if (cur) for (const b of $("phases").children) {
    const p = cur.motion.phases[b.value];
    b.textContent = lr(inline ? shortLabel(p) : pointLabel(cur.anim.id, p));
  }
  S.phase = -1;
  syncClock();
  if (S.flat && $("msg").hidden) renderFlat();
  dirty = true;
}
$("flip").onclick = () => setMirror(!S.mirror);
function setMenu(open) {
  $("menu").hidden = !open;
  $("more").setAttribute("aria-expanded", open);
}
function returnToControls() {
  setMenu(false);
  $("more").focus();
}
$("more").onclick = () => {
  if (!$("menu").hidden) return setMenu(false);
  const flat = new URLSearchParams(query);
  flat.delete("3d"); flat.set("2d", ""); flat.set("mirror", S.mirror ? "1" : "0"); flat.set("speed", S.speed);
  if (S.held >= 0) flat.set("focus", cur.motion.phases[S.held].name);
  else flat.delete("focus");
  $("open-flat").href = `?${flat}`;
  $("serve-wide").textContent = orbit.zoomTo > 3 ? "回到球员近景" : "看全场发球线路";
  setMenu(true);
};
$("serve-wide").onclick = () => {
  const wide = orbit.zoomTo <= 3;
  // A wrist close-up can end a few frames after impact, before the ball even crosses the net.
  if (wide && cur.clip) {
    leaveClip();
    const toss = cur.motion.phases.find(p => p.name === "toss");
    Object.assign(S, { t: toss?.t ?? 0, playing: true, rest: null, held: -1, phase: -1 });
    syncPlay();
  }
  orbit.go(wide ? -55 : -90, wide ? 38 : 8, wide ? 6 : 1);
  markView(wide ? null : "back");
  returnToControls();
};
for (const event of ["pointerdown", "focusin"]) addEventListener(event, e => {
  if (!$("menu").hidden && !e.target.closest("#menu, #more")) setMenu(false);
});
addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("menu").hidden) returnToControls();
});
$("ghost").onchange = (e) => {
  S.ghost = e.target.checked;
  S.phase = -1;
  if (S.ghost && cur?.ghost) {
    $("hint").hidden = true;
    orbit?.go(...GHOST_VIEW), markView(null);
    const i = cur.motion.phases.findIndex((p) => p.name === "backswing"); // the largest gap in the turn
    if (i >= 0) hold(i);
  }
  returnToControls();
  dirty = true;
};
$("auto").onchange = (e) => {
  orbit.auto = e.target.checked;
  if (orbit.auto) markView(null);
  returnToControls();
};

// for remote debugging and the tests: draw() places the camera for S.t first (as a frame does)
globalThis.viewer3d = { S, get orbit() { return orbit; }, get gl() { return gl; }, get cur() { return cur; }, draw: () => cur && (aim(), orbit.tick(0), draw()) };
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
applyTheme();
markView(Object.hasOwn(VIEWS, query.get("view")) ? query.get("view") : "back");
const speed = Number(query.get("speed"));
if (SPEEDS.includes(speed)) S.speed = speed;
syncSpeed();
(async () => {
  try {
    style = await getJSON(`${ROOT}content/media/figure/flat/style.json`);
  } catch {
    loadError("示范未加载");
    return;
  }
  index = await getJSON(`${ROOT}content/motion/anim3d/index.json`).catch(() => []);
  $("pick").disabled = !index.length;
  S.id = query.get("stroke") || index[0]?.id || S.id;
  // Old bookmarks refer to both a take and its now-obsolete crop and clock.
  const replacement = new Map([
    ["lb.defensive_fh","lb.forehand"], ["lb.topspin_fh","lb.forehand"], ["lb.recover_fh","lb.forehand"],
    ["lb.defensive_bh","lb.backhand"], ["lb.topspin_bh","lb.backhand"],
    ["fh.run_around_io","fw.adjust"], ["fh.run_around_ii","fw.adjust"],
  ]).get(S.id);
  if (replacement) {
    S.id = replacement;
    for (const key of ["phase","until","parts","focus","flat","view"]) query.delete(key);
  }
  setMirror(query.get("mirror") === "1");
  if (query.has("2d") || !init3D()) {
    await fallback(query.has("2d") ? "asked" : "unavailable");
    return;
  }
  orbit.flip = S.mirror;
  applyColors();
  resize();
  await show(S.id);
  const i = cur?.motion.phases.findIndex((p) => p.name === query.get("phase")) ?? -1;
  if (i >= 0 && !cur.clip) hold(pointLabel(S.id, cur.motion.phases[i]) ? i : cur.motion.phases.findIndex(p => pointLabel(S.id, p)));
  $("hint").hidden = i >= 0;
  setTimeout(() => ($("hint").hidden = true), 6000);
  requestAnimationFrame(frame);
})();
