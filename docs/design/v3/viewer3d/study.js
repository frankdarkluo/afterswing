// The export and the mobile page use the same teaching moments. Only phases present in the take are shown.
const studies = {
  "bh.two_handed": { ready: "双手握柄", contact: "双手握柄" },
  "vo.forehand": { ready: "扶拍", contact: "身前迎球" },
  "vo.backhand": { ready: "扶拍", step: "松手分臂" },
  "vo.half_volley": { step: "降低重心", contact: "弹起即接" },
  "vo.drop_volley": { contact: "网前卸力" },
  "fw.split_step": { hop: "双脚离地", land: "前脚掌落地" },
  "sv.pinpoint": { ready: "前后站位", slide: "后脚并拢" },
  "fw.crossover": { open: "先开步", cross: "交叉步" },
  "fw.first_step": { pivot: "支撑脚转向", cross: "第一步" },
  "fw.recovery": { shuffle: "侧滑回位", land: "落地准备" },
  "fw.side_shuffle": { close: "收脚", step2: "再次跨开" },
  "fh.topspin": { contact: "身前击球", follow: "非持拍手收拢" },
  "fh.defensive": { retreat: "后撤支撑", contact: "击球位置" },
  "sv.serve_volley": { contact: "发球击点", split: "上网后垫步", volley: "拦截位置" },
  "sl.approach": { contact: "切送击球", step: "交叉上网" },
  "oh.retreat": { jump: "后撤起跳", contact: "高点击球", land: "换脚落地" },
};
const groups = {
  fh: { contact:"身前击球" }, bh: { contact:"拍面与击点" }, rt: { split:"接发垫步", contact:"短引拍迎球" },
  sv: { catch:"接回颠球", contact:"拍面与击点" }, oh: { contact:"高点击球" }, vo: { contact:"击球位置", split:"上网后垫步" },
  sl: { contact:"向前切送" }, lb: { contact:"向上送球" }, dr: { contact:"轻触球背" },
};
export const studyFor = id => studies[id] ?? groups[id.split(".")[0]] ?? {};
export const footDetail = (id, phase) => id.startsWith("fw.") || id === "sv.pinpoint" || ["split","retreat","jump","land"].includes(phase) || (phase === "step" && ["vo.half_volley","sl.approach"].includes(id));
