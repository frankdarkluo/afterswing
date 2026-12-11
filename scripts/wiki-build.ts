// Technique wiki: checks content/wiki/<category>.md against the format in content/wiki/README.md and writes
// content/wiki.json (the points by category, plus a content hash that is the wiki's version). Run from anywhere:
//   node scripts/wiki-build.ts
// Prints every problem and exits 1 without writing; a category outside 15–30 points only gets a warning.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const json = (p: string) => (existsSync(new URL(p, root)) ? JSON.parse(read(p)) : null);

const KEYS = ["子标签", "动画", "3D 特写", "相关", "审核"];
const SECTIONS = ["表现", "原因", "怎么改", "为什么", "体感小练习", "视频里看哪", "常见误区", "参考"];
const VIEWS = ["背后", "侧面", "正面", "俯视"]; // the 3D viewer's camera buttons
// Body words → figure part ids (content/figure/README.md), for a right-hander; the app mirrors them for a left-hander.
// ponytail: only the words the points use so far; add a word here when a point needs a new one.
const PARTS: Record<string, string[]> = {
  头: ["head"], 肩: ["torso"], 躯干: ["torso"], 髋: ["pelvis"], 手臂: ["upper_arm_r", "forearm_r", "hand_r"], 前臂: ["forearm_r"],
  手腕: ["hand_r"], 球拍: ["racket"], 左臂: ["upper_arm_l", "forearm_l", "hand_l"],
  腿: ["thigh_r", "shin_r", "thigh_l", "shin_l"], 右腿: ["thigh_r", "shin_r"], 左腿: ["thigh_l", "shin_l"],
  脚: ["foot_r", "foot_l"], 右脚: ["foot_r"], 左脚: ["foot_l"],
};

const problems: string[] = [];
const bad = (id: string, msg: string) => { problems.push(`${id}：${msg}`); };
const list = (s = "") => s.split(/[,，]\s*/).filter(Boolean);
const parts = (id: string, s: string) => [...new Set(s.split("、").flatMap((w) =>
  PARTS[w.trim()] ?? (bad(id, `不认识的部位「${w}」，先在 PARTS 里加`), [])))];
const phase = (id: string, line: string, anim: any, label: string) =>
  anim.phases.find((p: any) => p.label === label)?.name ?? (bad(id, `「${line}」的环节「${label}」在动画里没有`), label);

// Sub-labels are the taxonomy's "- fh.topspin 上旋 ｜…" lines; a retired one reads "- <old> 已废弃 → <new>".
const tags = new Map<string, string | undefined>();
for (const m of read("content/taxonomy.md").matchAll(/^- ([a-z]{2}\.[a-z_]+) (.*)$/gm)) tags.set(m[1], m[2].match(/^已废弃 → (\S+)/)?.[1]);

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
      if (!SECTIONS.includes(t.trim()) || t.trim() in sec) bad(id, `多出或重复的小节「${t.trim()}」`);
      sec[t.trim()] = body.join("\n").trim();
    }
    for (const t of SECTIONS) if (!sec[t]) bad(id, `小节「${t}」缺了或是空的`);

    for (const t of list(kv["子标签"]))
      if (!tags.has(t)) bad(id, `子标签 ${t} 不在 taxonomy.md 里`);
      else if (tags.get(t)) bad(id, `子标签 ${t} 已废弃，改用 ${tags.get(t)}`);

    let anim = null, closeup = null;
    const am = (kv["动画"] ?? "").match(/^([a-z]{2}\.[a-z_]+)@(\S+) 高亮 (.+?)(?:（对比：(.+)）)?$/);
    const a = am && json(`content/anim3d/${am[1]}.json`);
    if (!am) bad(id, "「动画」要写成「动画编号@环节 高亮 部位、部位（对比：…）」");
    else if (!a) bad(id, `没有动画 ${am[1]}`);
    else anim = { id: am[1], phase: phase(id, "动画", a, am[2]), highlight: parts(id, am[3]), compare: am[4] ?? null };

    const c = (kv["3D 特写"] ?? "").split("｜").map((s) => s.trim());
    if (c.length !== 5 || !VIEWS.includes(c[0]) || !/^[\d.]+ 倍速$/.test(c[3]) || !c[4])
      bad(id, `「3D 特写」要写成「${VIEWS.join("/")}｜部位｜环节→环节｜0.5 倍速｜一句话」`);
    else if (a) {
      const phases = c[2].split("→").map((l) => phase(id, "3D 特写", a, l));
      const seconds = phases.map((n) => +(a.phases.find((p: any) => p.name === n)?.t * a.duration_ms / 1000).toFixed(4));
      if (seconds.length < 2 || !seconds.every((s, i) => Number.isFinite(s) && (!i || s > seconds[i - 1]))) bad(id, "特写起止环节要按动作先后排列");
      closeup = { view: c[0], parts: parts(id, c[1]), phases, seconds, speed: parseFloat(c[3]), caption: c[4] };
    }

    const rv = (kv["审核"] ?? "").match(/^(?:(待审)|已审 (\d{4}-\d{2}-\d{2})|存疑：(.+))$/);
    if (!rv) bad(id, "「审核」只能是「待审」「已审 YYYY-MM-DD」或「存疑：问题」");
    const review = rv && (rv[1] ? { status: "待审" } : rv[2] ? { status: "已审", date: rv[2] } : { status: "存疑", question: rv[3] });

    const cues = [...(sec["怎么改"] ?? "").matchAll(/^场上口令：(.+)$/gm)].map((m) => m[1].trim());
    if (cues.length !== 1) bad(id, "「怎么改」里要有且只有一行「场上口令：…」");
    if (!sec["为什么"]?.includes("打个比方")) bad(id, "「为什么」里要有「打个比方」");
    if (!/(^|\n)怎么知道做对了：.+$/.test(sec["体感小练习"] ?? "")) bad(id, "「体感小练习」最后一行要是「怎么知道做对了：…」");

    const refs = [...(sec["参考"] ?? "").matchAll(/^- (.+)$/gm)].map((m) => {
      const [title, author, ...links] = m[1].split(" — ").map((s) => s.trim());
      if (!title || !author || !links.length || !links.every((l) => /^https?:\/\/\S+$/.test(l))) bad(id, `参考要写成「标题 — 作者 — 链接」：${m[1]}`);
      return { title, author, links };
    });
    if (new Set(refs.map((r) => r.author)).size < 2) bad(id, "参考至少要有两个不同作者");

    points.push({ id, name, tags: list(kv["子标签"]), anim, closeup, related: list(kv["相关"]), review, cue: cues[0] ?? null,
      sections: sec, refs });
  }
}

const all = Object.values(categories).flat();
for (const p of all) for (const r of p.related) if (r === p.id || !ids.has(r)) bad(p.id, `相关 ${r} 不存在或指向自己`);
for (const l of read("content/ids.lock").split("\n").map((s) => s.trim()))
  if (/^[a-z]{2}-\d{2}$/.test(l) && !ids.has(l)) bad(l, "ids.lock 里有，wiki 里没了：发布过的编号不能删");
for (const [cat, points] of Object.entries(categories))
  if (points.length < 15 || points.length > 30) console.warn(`警告：${cat} 有 ${points.length} 个难点，应在 15–30 个之间`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
const hash = createHash("sha256").update(JSON.stringify(categories)).digest("hex").slice(0, 16);
writeFileSync(new URL("content/wiki.json", root), JSON.stringify({ hash, categories }, null, 2) + "\n");
console.log(`content/wiki.json：${all.length} 个难点，哈希 ${hash}`);
