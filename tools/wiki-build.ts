// Technique wiki: checks content/wiki/<category>.md against the format in content/wiki/README.md and writes
// content/wiki/wiki.json (the points by category, plus a content hash that is the wiki's version). Run from anywhere:
//   node tools/wiki-build.ts
// Prints every problem and exits 1 without writing. Category sizes follow the available evidence.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { pointLabel, studyFor } from "../docs/design/v3/viewer3d/study.js";

const root = new URL("../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const json = (p: string) => (existsSync(new URL(p, root)) ? JSON.parse(read(p)) : null);

const KEYS = ["子标签", "动画", "3D 特写", "相关", "审核"];
const SECTIONS = ["表现", "原因", "怎么改", "为什么", "体感小练习", "视频里看哪", "常见误区", "参考"];
const MEDIA_STATES = ["不适用", "待补", "需重做", "专项训练"];
const VIEWS = ["背后", "前斜", "侧面", "正面", "俯视"];
// Body words → figure part ids (content/media/figure/README.md), for a right-hander; the app mirrors them for a left-hander.
// ponytail: only the words the points use so far; add a word here when a point needs a new one.
const PARTS: Record<string, string[]> = {
  球路: ["ball"], 头: ["head"], 肩: ["torso"], 躯干: ["torso"], 髋: ["pelvis"], 手臂: ["upper_arm_r", "forearm_r", "hand_r"], 前臂: ["forearm_r"],
  手腕: ["hand_r"], 球拍: ["racket"], 左臂: ["upper_arm_l", "forearm_l", "hand_l"],
  腿: ["thigh_r", "shin_r", "thigh_l", "shin_l"], 右腿: ["thigh_r", "shin_r"], 左腿: ["thigh_l", "shin_l"],
  脚: ["foot_r", "foot_l"], 右脚: ["foot_r"], 左脚: ["foot_l"],
};

const problems: string[] = [];
const bad = (id: string, msg: string) => { problems.push(`${id}：${msg}`); };
const list = (s = "") => s.split(/[,，]\s*/).filter(Boolean);
const publicLink = (link: string) => {
  const url = URL.parse(link);
  return /^https:\/\/[^\s\\]+$/i.test(link) && url && !url.username && !url.password;
};
const parts = (id: string, s: string) => [...new Set(s.split("、").flatMap((w) =>
  PARTS[w.trim()] ?? (bad(id, `不认识的部位「${w}」，先在 PARTS 里加`), [])))];
const phase = (id: string, line: string, anim: any, label: string) => {
  const key = anim.phases.find((p: any) => p.name === label);
  if (key) return key.name;
  const matches = anim.phases.filter((p: any) => p.label === label);
  if (matches.length === 1) return matches[0].name;
  bad(id, matches.length ? `「${line}」的「${label}」重名，请指定 ${matches.map((p: any) => p.name).join(" / ")}` : `「${line}」没有阶段「${label}」`);
  return label;
};
const pair = (stem: string, ext = "png") => ["light", "dark"].every(t => existsSync(new URL(`content/media/${stem}-${t}.${ext}`, root)));
const media: Record<string, any> = {};

// Sub-labels are the taxonomy's "- fh.topspin 上旋 ｜…" lines; a retired one reads "- <old> 已废弃 → <new>".
const tags = new Map<string, string | undefined>();
for (const m of read("content/taxonomy/taxonomy.md").matchAll(/^- ([a-z]{2}\.[a-z_]+) (.*)$/gm)) tags.set(m[1], m[2].match(/^已废弃 → (\S+)/)?.[1]);

const categories: Record<string, any[]> = {};
const ids = new Set<string>();
for (const f of readdirSync(new URL("content/wiki/", root)).filter((f) => /^[a-z]{2}\.md$/.test(f)).sort()) {
  const cat = f.slice(0, 2), points: any[] = (categories[cat] = []);
  for (const block of read(`content/wiki/${f}`).split(/^(?=## )/m).filter((b) => b.startsWith("## "))) {
    const [head, ...rest] = block.split(/^### /m);
    const h = head.match(/^## ([a-z]{2}-\d{2}) (.+)/);
    if (!h || !h[1].startsWith(`${cat}-`)) { bad(f, `标题要写成「## ${cat}-两位数字 名称」：${head.split("\n")[0]}`); continue; }
    const [, id, name] = h;
    if (ids.has(id)) bad(id, "编号重复");
    ids.add(id);

    const kv: Record<string, string> = Object.fromEntries([...head.matchAll(/^- (.+?)：(.*)$/gm)].map((m) => [m[1], m[2].trim()]));
    for (const k of KEYS) if (!kv[k]) bad(id, `缺少「${k}」`);
    const sec: Record<string, string> = {};
    for (const s of rest) {
      const [t, ...body] = s.split("\n");
      if ((!SECTIONS.includes(t.trim()) && t.trim() !== "分步示意") || t.trim() in sec) bad(id, `多出或重复的小节「${t.trim()}」`);
      sec[t.trim()] = body.join("\n").trim();
    }
    for (const t of SECTIONS) if (!sec[t]) bad(id, `小节「${t}」缺了或是空的`);

    const subTags = list(kv["子标签"]);
    for (const t of subTags)
      if (!tags.has(t)) bad(id, `子标签 ${t} 不在 taxonomy.md 里`);
      else if (tags.get(t)) bad(id, `子标签 ${t} 已废弃，改用 ${tags.get(t)}`);

    let anim = null, closeup = null;
    const state = MEDIA_STATES.includes(kv["动画"]) ? kv["动画"] : null;
    const shotState = MEDIA_STATES.includes(kv["3D 特写"]) ? kv["3D 特写"] : null;
    if (shotState === "专项训练" && (cat !== "ft" || state !== shotState)) bad(id,"专项训练不绑定网球动作");
    const tacticalBoard = subTags.some(t => t.startsWith("tc.")) && sec["分步示意"]?.startsWith("- tactics/");
    if (state === "不适用" && !["tc","ft","mt"].includes(cat) && !tacticalBoard) bad(id, "动作卡缺素材请标待补，不是不适用");
    if ((state && state !== shotState) || (!state && shotState === "不适用")) bad(id, "动画与特写状态不符");
    const am = !state && (kv["动画"] ?? "").match(/^([a-z]{2}\.[a-z_]+)@(\S+) 高亮 (.+?)(?:（对比：(.+)）)?$/);
    const a = am && json(`content/motion/anim3d/${am[1]}.json`);
    if (!state && !am) bad(id, "「动画」应为真实动作与阶段，或明确的素材状态");
    else if (am && !a) bad(id, `没有动画 ${am[1]}`);
    else if (a) anim = { id: am[1], phase: phase(id, "动画", a, am[2]), highlight: parts(id, am[3]), compare: am[4] ?? null };

    const c = shotState ? [] : (kv["3D 特写"] ?? "").split("｜").map((s) => s.trim());
    if (!shotState && (c.length !== 5 || !VIEWS.includes(c[0]) || !/^(?:0\.25|0\.5|1) 倍速$/.test(c[3]) || !c[4]))
      bad(id, `「3D 特写」要写成「${VIEWS.join("/")}｜部位｜环节→环节｜0.5 倍速｜一句话」或「不适用」`);
    else if (!shotState && a) {
      const phases = c[2].split("→").map((l) => phase(id, "3D 特写", a, l));
      const seconds = phases.map((n) => +(a.phases.find((p: any) => p.name === n)?.t * a.duration_ms / 1000).toFixed(4));
      if (seconds.length < 2 || !seconds.every((s, i) => Number.isFinite(s) && (!i || s > seconds[i - 1]))) bad(id, "特写起止环节要按动作先后排列");
      const poster = a.phases.find((p: any) => p.name === anim?.phase);
      const time = poster?.t;
      if (!poster || poster.fade_ms || time < a.phases.find((p: any) => p.name === phases[0])?.t ||
          time > a.phases.find((p: any) => p.name === phases.at(-1))?.t)
        bad(id, "动画封面须在特写时间段内，且不能是淡出帧");
      closeup = { view: c[0], parts: parts(id, c[1]), phases, seconds, speed: parseFloat(c[3]), caption: c[4] };
    }
    // Independent availability: no missing requests, and an absent cover never disables valid 2D.
    const steps = a ? a.phases.filter((k: any) => !k.fade_ms) : [];
    const wanted = new Set([anim?.phase, ...(closeup?.phases ?? [])]);
    if (wanted.delete("recover") && steps.length) wanted.add(steps.at(-1).name);
    const full = `flat/${anim?.id}`, flight = closeup?.parts.includes("ball");
    const flat = flight ? `flat/${id}` : full;
    const cover = id === "fh-01" ? "stills/fh-closeup" : `stills/wiki/${id}`;
    const fullVideo = !!anim && pair(full, "mp4"), study = anim ? studyFor(anim.id) : {};
    const video = flight ? pair(flat, "mp4") : fullVideo;
    media[id] = { state: state ?? "动作", shotState, video, poster: !!anim && pair(`${flat}-${anim.phase}`),
      ...(flight ? {flatId:id} : {}),
      ...(state === "专项训练" ? { training:pair(`flat/${id}-training`,"mp4") } : {}),
      full2d: fullVideo && pair(`${full}-${a.phases[0].name}`) && steps.filter((k: any) => pointLabel(anim!.id,k)).every((k: any) => pair(`${full}-${k.name}`) && (!study[k.name] || pair(`${full}-${k.name}-detail`))),
      frames: steps.filter((k: any) => wanted.has(k.name) && pair(`${flat}-${k.name}`)).map(({name,label}: any) => ({name,label})),
      cover: !!closeup && (id === "fh-07" ? ["reach","fold"].every(k => pair(`${cover}-${k}`)) && pair(`${cover}-loop`, "mp4") : pair(cover)) };
    if (kv["对照镜头"]) {
      const [other, labels, cue, extra] = kv["对照镜头"].split("｜");
      const take = /^[a-z]{2}\.[a-z_]+$/.test(other) && json(`content/motion/anim3d/${other}.json`);
      if (!closeup || !take || !labels || !cue || extra !== undefined) bad(id,"对照镜头应为「另一母动作｜阶段→阶段｜说明」");
      else {
        const names = labels.split("→").map(l => phase(id,"对照镜头",take,l));
        const seconds = names.map(n => take.phases.find((p: any) => p.name===n)?.t * take.duration_ms / 1000);
        if (names.length < 2 || seconds.some((v,i)=>!Number.isFinite(v) || (i>0 && v<=seconds[i-1]))) bad(id,"对照阶段须按时间递增");
        media[id].alternate = {id:other,phases:names,seconds,cue,video:pair(`flat/${other}`,"mp4"),poster:pair(`flat/${other}-${names[0]}`)};
      }
    }
    if ("分步示意" in sec) {
      const sequence = sec["分步示意"].split("\n").map(line => {
        const [asset, label, cue, extra] = line.replace(/^- /, "").split("｜");
        if (!/^(tactics|flat\/cards)\/[a-z0-9-]+$/.test(asset) || !label || !cue || extra !== undefined)
          bad(id, "分步示意应为「素材｜步骤名｜具体提示」");
        else if (!["light","dark"].every(t => existsSync(new URL(`content/media/figure/${asset}-${t}.svg`, root))))
          bad(id, `缺少双主题分步图 ${asset}`);
        return {asset,label,cue};
      });
      if (sequence.length < 2) bad(id, "分步示意至少两步");
      media[id].sequence = sequence;
      delete sec["分步示意"];
    }

    const rv = (kv["审核"] ?? "").match(/^(?:(待审)|已审 (\d{4}-\d{2}-\d{2})|存疑：(.+))$/);
    if (!rv) bad(id, "「审核」只能是「待审」「已审 YYYY-MM-DD」或「存疑：问题」");
    const review = rv && (rv[1] ? { status: "待审" } : rv[2] ? { status: "已审", date: rv[2] } : { status: "存疑", question: rv[3] });

    const cues = [...(sec["怎么改"] ?? "").matchAll(/^场上口令：(.+)$/gm)].map((m) => m[1].trim());
    if (cues.length !== 1) bad(id, "「怎么改」里要有且只有一行「场上口令：…」");
    if (!sec["为什么"]?.includes("打个比方")) bad(id, "「为什么」里要有「打个比方」");
    if (!/(^|\n)怎么知道做对了：.+$/.test(sec["体感小练习"] ?? "")) bad(id, "「体感小练习」最后一行要是「怎么知道做对了：…」");

    const refs = (sec["参考"] ?? "").split(/\r?\n/).filter(Boolean).map((line) => {
      const [title, author, ...links] = line.slice(2).split(" — ").map((s) => s.trim());
      if (!line.startsWith("- ") || !title || !author || !links.length || !links.every(publicLink))
        bad(id, "参考要写成「- 标题 — 作者 — HTTPS 链接」，不含账号凭据");
      return { title, author, links };
    });
    if (new Set(refs.map((r) => r.author)).size < 2) bad(id, "参考至少要有两个不同作者");

    points.push({ id, name, tags: subTags, anim, closeup, related: list(kv["相关"]), review, cue: cues[0] ?? null,
      sections: sec, refs });
  }
}

const all = Object.values(categories).flat();
for (const p of all) for (const r of p.related) if (r === p.id || !ids.has(r)) bad(p.id, `相关 ${r} 不存在或指向自己`);
for (const l of read("content/taxonomy/ids.lock").split("\n").map((s) => s.trim()))
  if (/^[a-z]{2}-\d{2}$/.test(l) && !ids.has(l)) bad(l, "ids.lock 里有，wiki 里没了：发布过的编号不能删");
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
const hash = createHash("sha256").update(JSON.stringify([categories, media])).digest("hex").slice(0, 16);
writeFileSync(new URL("content/wiki/wiki.json", root), JSON.stringify({ hash, categories, media }, null, 2) + "\n");
console.log(`content/wiki/wiki.json：${all.length} 个难点，哈希 ${hash}`);

// Metro requires literal paths. Only ship videos actually used by a card or its comparison.
// The Web build resolves techniqueFilms.web.ts and streams the public files instead.
const filmIds = new Set<string>();
for (const {id, anim} of all) {
  const {video, flatId, alternate} = media[id];
  if (anim && video) filmIds.add(flatId ?? anim.id);
  if (alternate?.video) filmIds.add(alternate.id);
}
const native = [...filmIds].sort().map(id => `  '${id}': {
    light: require('../../../content/media/flat/${id}-light.mp4'),
    dark: require('../../../content/media/flat/${id}-dark.mp4'),
  },`);
writeFileSync(new URL('frontend/src/technique/techniqueFilms.ts', root), `// Generated by tools/wiki-build.ts. Metro bundles both themes for offline viewing.
const films: Record<string, { light: number; dark: number }> = {
${native.join('\n')}
}

export function techniqueFilm(id: string, theme: 'light' | 'dark'): number | string | undefined {
  return films[id]?.[theme]
}
`);
