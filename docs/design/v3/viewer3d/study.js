// The export and the mobile page use the same teaching moments. Only phases present in the take are shown.
const studies = {
  "vo.first_recovery": { contact:"第一截击", guard:"拍回身前", land:"下一拍的支撑" },
  "fw.adjust": { adjust1:"收短第一步", adjust2:"右脚再调", set:"到球旁站稳" },
  "bh.two_handed": { ready: "双手握柄", contact: "双手握柄" },
  "vo.forehand": { ready: "扶拍", contact: "身前迎球", settle: "短送后的腕与拍柄" },
  "vo.backhand": { ready: "扶拍", step: "松手分臂", contact: "身前迎球", follow: "两臂平衡" },
  "vo.half_volley": { step: "降低重心", contact: "弹起即接" },
  "vo.drop_volley": { step: "轻跨一步", contact: "网前卸力", follow: "短送收拍" },
  "fw.split_step": { hop: "双脚离地", land: "前脚掌落地" },
  "sv.pinpoint": { catch: "接球迎拍", ready: "前后站位", slide: "后脚并拢", trophy: "屈肘架拍", contact: "向上伸展", landing: "前脚承重" },
  "fw.crossover": { open: "先开步", cross: "交叉步" },
  "fw.first_step": { pivot: "支撑脚转向", cross: "第一步" },
  "fw.recovery": { shuffle: "侧滑回位", land: "落地准备" },
  "fw.side_shuffle": { close: "收脚", step2: "再次跨开" },
  "fh.topspin": { contact: "身前击球", follow: "非持拍手收拢" },
  "fh.defensive": { retreat: "后撤支撑", contact: "击球位置" },
  "sv.serve_volley": { ready: "合拍再分手", contact: "发球击点", landing: "落地接第一步", split: "上网后垫步", volley: "正手截击", volley_settle: "短送稳拍", net_ready: "双手回到身前" },
  "sl.approach": { contact: "切送击球", step: "交叉上网", split: "分腿垫步", volley_step: "迎球上步", volley: "反手截击", volley_settle: "短送稳拍", guard: "重新扶拍" },
  "oh.retreat": { jump: "后撤起跳", contact: "高点击球", land: "换脚落地" },
};
const groups = {
  fh: { contact:"身前击球" }, bh: { contact:"拍面与击点" }, rt: { split:"接发垫步", contact:"短引拍迎球" },
  sv: { catch:"接回颠球", ready:"合拍再分手", contact:"拍面与击点", landing:"前脚承重" }, oh: { contact:"高点击球" }, vo: { contact:"击球位置", split:"上网后垫步" },
  sl: { contact:"触球拍面", through:"切穿延伸" },
  lb: { contact:"向上送球", follow:"延伸随挥", adjust:"脚下调整", guard:"扶拍再备" },
  dr: { backswing:"转肩架拍", forward:"拍柄先行", contact:"轻触球背", follow:"短送卸力" },
};
export const studyFor = id => studies[id] ?? groups[id.split(".")[0]] ?? {};
// These are teaching stops, not animation keys. The ball still bounces and is caught before the toss.
const delivery = { toss:"抛球落点", trophy:"屈膝蓄力", drop:"拍头下沉", landing:"前脚承重" };
const servePoints = {
  "sv.flat": { ...delivery, contact:"平击触球", follow:"随挥收拍" },
  "sv.slice": { ...delivery, contact:"切刷球侧", follow:"随挥收拍" },
  "sv.kick": { ...delivery, swing:"拍框领挥", contact:"向上刷球", follow:"向侧上随挥" },
  "sv.pinpoint": { slide:"后脚并步", toss:"抛球落点", trophy:"并步蓄力", contact:"蹬地击球", landing:"前脚承重" },
  "sv.serve_volley": { contact:"发球击点", landing:"落地跟进", run:"向网前跑", split:"网前垫步", step:"迎球上步", volley:"正手截击", volley_settle:"稳腕收拍", net_ready:"跟步再备" },
};
export function pointLabel(id, phase) {
  if (phase.fade_ms) return;
  return id.startsWith("sv.") ? servePoints[id]?.[phase.name] : phase.label;
}
// Start early enough to see the preparation named in the lesson. The
// intervening motion still plays; the full viewer keeps every labelled stop.
const passages = {
  "fh.passing": ["unit_turn", "contact", "follow"],
  "bh.two_handed": ["unit_turn", "contact", "follow"],
  "bh.passing": ["unit_turn", "contact", "follow"],
  "bh.defensive": ["unit_turn", "contact", "follow"],
  "rt.forehand": ["unit_turn", "contact", "follow"],
  "rt.backhand": ["unit_turn", "contact", "follow"],
  "rt.block": ["unit_turn", "contact", "follow"],
  "rt.attack": ["split", "contact", "follow"],
  "dr.forehand": ["backswing", "contact", "follow"],
  "oh.standing": ["point", "contact", "follow"],
  "oh.retreat": ["retreat", "jump", "land"],
  "oh.bounce": ["point", "contact", "follow"],
  "vo.first_recovery": ["settle", "guard", "land"],
  "fw.split_step": ["hop", "land", "step"],
  "fw.side_shuffle": ["land", "step2", "close2"],
  "fw.recovery": ["shuffle", "land", "go"],
};
export function lessonStops(id, phases, focus) {
  const stops = phases.filter(p => p.frame !== "flight" && pointLabel(id, p));
  const passage = passages[id];
  if (passage?.includes(focus)) return stops.filter(p => passage.includes(p.name));
  const at = stops.findIndex(p => p.name === focus);
  const start = Math.max(0, Math.min(stops.length - 3, at - 1));
  return stops.slice(start, start + 3);
}

// Use the very same head samples as the orange trail. This is the incoming
// racket direction in the authored take, never the departing ball or a wrist.
export function impactGuides(motion, samples) {
  return motion.hits.flatMap(({ t, point }) => {
    const at = samples.find(s => s.t === t);
    const before = samples.find(s => Math.abs((t - s.t) * motion.ms - 5) < 1e-6);
    return at && before && point ? [{ t, point, from: before.racket, to: at.racket }] : [];
  });
}
export const footDetail = (id, phase) => id.startsWith("fw.") || (id === "sv.pinpoint" && ["ready","slide"].includes(phase)) || ["split","retreat","jump","land","landing","adjust","volley_step"].includes(phase) || (phase === "step" && ["vo.half_volley","vo.drop_volley","sl.approach"].includes(id));
