export const playFrequencies = /** @type {const} */ (['偶尔打', '每周 1 次', '每周 2–3 次', '每周 4 次以上'])
// “接他二发” describes the returner's shot, not the player's own second serve.
export const serveReturn = /接(?:(?:[他她]|对[面手方]|球友|搭[档子])的?)?(?:[这那]几[记个球])?[快慢]?[一二]?发(?!力)/
// Only collapse the return phrase: “反手接他二发和自己的发球” still names two shots.
const returnPhrase = new RegExp(`(?:(?:[正反][手拍]|[单双]反)的?)?${serveReturn.source}球?`, 'g')
/** @param {string} text */
export const labelReturns = text => text.replace(returnPhrase, '接发')

// Feedback is dated with a local calendar day, not an instant. Compare ISO days
// at UTC midnight so crossing a daylight-saving boundary can't add a day.
export function localDay(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
}

/** @param {string | undefined} at */
export function recentOn(at, today = localDay()) {
  if (!at || !/^\d{4}-\d{2}-\d{2}$/.test(at)) return false
  const age = Date.parse(today) - Date.parse(at)
  return age >= 0 && age <= 90 * 86_400_000 && new Date(at).toISOString().startsWith(at)
}

// A deciding set isn't necessarily the third or fifth. Keep it as its own local scope.
const sets = ['第一盘', '第二盘', '第三盘', '第四盘', '第五盘', '决胜盘']
export const setTerm = /第[一二三四五1-5]盘|[首次]盘|决胜盘/
const setMentions = new RegExp(setTerm.source, 'g')
function setName(word) {
  if (word === '首盘') return '第一盘'
  if (word === '次盘') return '第二盘'
  return /[1-5]/.test(word) ? sets[Number(word[1]) - 1] : word
}

function setsIn(text) {
  if (!text.includes('盘')) return []
  // “首盘之后” isn't the first set. “第三盘”和“第3盘” refer to the same one.
  const phase = text.replace(/(?:(?:首|第[一1])盘(?:打完|结束|过)?|打完[一1]盘)[之以]?后(?!半|段|期|场)|(?:过了|打完了)(?:首|第?[一1])盘/g, '第二盘')
  return [...new Set(phase.match(setMentions)?.map(setName))]
}

/** @param {string} text */
export const multipleSets = text => setsIn(normalizedSituation(text)).length > 1

const setting = `比赛|实战|打比?分|平[时常]|练习|练球|训练|${setTerm.source}|[单双]打|[快慢]球|喂球|对拉`
const correction = new RegExp(`^我?不是(?:在?[问说指])?(${setting})[，,]?(?:而?是[问说指]?|我(?:想)?问)(${setting})`)

// “不是比赛，是平时” replaces a condition. “平时有用，比赛没用” still describes both.
/** @param {string} text */
export function normalizedSituation(text) {
  const change = correction.exec(text)
  if (!change) return text
  const [prefix, from, to] = change
  const rest = text.slice(prefix.length)
  if (/^(?:[吗吧？?]|[，,]?(?:还是|对吗|是吗))|如果|可能|不确定|好像|记错|朋友|搭档|球友|队友|对手|对方|教练|[他她]/.test(rest) ||
      !differentSituation(tagsOf(from), tagsOf(to)) || differentSituation(tagsOf(to), tagsOf(rest))) return text
  return to + rest
}

// Only the player's words supply a side. Never backfill a shared drill from
// a film, the dominant hand, or the player's current backhand preference.
/** @param {string} text */
export function practiceTags(text, limited = false) {
  return tagsOf(normalizedSituation(text), limited)
}

/** @param {string} text */
function tagsOf(text, limited = false) {
  const parts = []
  const fore = /正[手拍]|正反[手拍]|forehand/i.test(text)
  const back = /反[手拍]|[单双]反|backhand/i.test(text)
  if (text.split(' · ').includes('两侧')) parts.push('两侧')
  else if (fore !== back) parts.push(fore ? '正手' : '反手')
  if (/二发(?!力)|双误/.test(text)) parts.push('二发')
  else if (/一发(?!力)/.test(text)) parts.push('一发')
  if (limited || /没(有)?(球场|场地|球拍)|在家|无场|空手/.test(text)) parts.push('无场地')
  else if (/对墙|打墙/.test(text)) parts.push('对墙')
  else if (/球场|上场/.test(text)) parts.push('球场')
  const mentioned = setsIn(text)
  if (mentioned.length || /比赛|单打|双打|打比?分|实战|抢[七十]/.test(text)) parts.push('比赛')
  else if (/练习|训练|自练|上课|平[时常]|练球/.test(text)) parts.push('练习')
  if (text.includes('单打') !== text.includes('双打')) parts.push(text.includes('单打') ? '单打' : '双打')
  if (mentioned.length === 1) parts.push(mentioned[0])
  if (/慢球|慢速|慢[一二]发/.test(text)) parts.push('慢球')
  if (/快球|快速|快[一二]发/.test(text)) parts.push('快球')
  if (/喂球/.test(text)) parts.push('喂球')
  if (/(?:定点|固定)(?:位置|站位)?的?喂球/.test(text)) parts.push('定点喂球')
  if (/移动[中后]?的?喂球/.test(text)) parts.push('移动喂球')
  if (/对拉/.test(text)) parts.push('对拉')
  if (/稳定|不稳/.test(text)) parts.push('稳定性')
  return parts
}

export const isSide = (tag) => tag === '正手' || tag === '反手'
export const isSet = (tag) => sets.includes(tag)

// A loss in a specific set doesn't rule a drill out across the whole match.
/** @param {string[]} source @param {string[]} target */
export const coversSet = (source, target) => source.every(tag => !isSet(tag) || target.includes(tag))

// Success is evidence for the recorded setting only. Side is checked by
// the caller (older shared drills can have no side); stability is a goal.
/** @param {string[]} source @param {string[]} target */
export function matchesConditions(source, target) {
  return source.every(t => target.includes(t)) && target.every(t => isSide(t) || t === '稳定性' || source.includes(t))
}

// Groundstroke lessons already have distinct topics. Keep their original key
// (including the local-only free-text fallback) when there are no other tags.
export function practiceContext(text, limited = false) {
  const tags = practiceTags(text, limited)
  const shared = /截[击球]|网前|放短|放小球|挑高|切削|接发|战术|volley|drop shot|lob/i.test(text)
  return (shared ? tags : tags.filter((t) => !isSide(t))).join(' · ') || text.trim()
}

const conditions = [
  ['正手', '反手'], ['快球', '慢球'], ['一发', '二发'], ['球场', '对墙', '无场地'], ['比赛', '练习'], ['喂球', '对拉'],
  ['定点喂球', '移动喂球'], ['单打', '双打', '练习'], [...sets, '练习'],
]

// An explicit change without a named new setting also breaks a comparison.
export const otherSetting = /(?:换|改|变)(?:了|到|成)?(?:另[一了]?|个|一[位个种]?|不同的?){0,3}(?:对[手面]|人|搭[档子]|球友|场地|场子|球拍|球速|喂球)|(?:来球|对手|速度|球速|场地|喂球|位置)(?:也|还|又)?(?:变了|更[快慢]|[快慢](?:多|不少|一点)?了|不太?一样|不同|有变化)|(?:不同|不一样)的(?:喂球|对手|场地|速度|来球)|(?:对[手方面]|搭[档子]|陪练|他|她)(?:也|还|又|把|来球|球速|速度){0,4}(?:[升降提]了|放[慢快]|加速|减速)/

/** @param {string[]} first @param {string[]} other */
export function differentSituation(first, other) {
  return conditions.some((set) => set.some((t) => first.includes(t)) && set.some((t) => other.includes(t)) &&
    !set.some((t) => first.includes(t) && other.includes(t)))
}

// Unknown-side feedback can be recalled as history but cannot retire both
// sides. With an unspecified question, avoid volunteering a dismissed cue.
/** @param {string[]} tags @param {string[]} target */
export function appliesTo(tags, target) {
  if (target.some(isSide) && !tags.some(isSide) && !tags.includes('两侧')) return false
  return !differentSituation(tags, target)
}
