export const playFrequencies = /** @type {const} */ (['偶尔打', '每周 1 次', '每周 2–3 次', '每周 4 次以上'])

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

// Only the player's words supply a side. Never backfill a shared drill from
// a film, the dominant hand, or the player's current backhand preference.
/** @param {string} text */
export function practiceTags(text, limited = false) {
  const parts = []
  const fore = /正[手拍]|正反[手拍]|forehand/i.test(text)
  const back = /反[手拍]|[单双]反|backhand/i.test(text)
  if (text.split(' · ').includes('两侧')) parts.push('两侧')
  else if (fore !== back) parts.push(fore ? '正手' : '反手')
  if (/二发|双误/.test(text)) parts.push('二发')
  else if (/一发/.test(text)) parts.push('一发')
  if (limited || /没(有)?(球场|场地|球拍)|在家|无场|空手/.test(text)) parts.push('无场地')
  else if (/对墙|打墙/.test(text)) parts.push('对墙')
  else if (/球场|上场/.test(text)) parts.push('球场')
  if (/比赛|单打|双打/.test(text)) parts.push('比赛')
  else if (/练习|训练|自练|上课/.test(text)) parts.push('练习')
  if (/慢球|慢速/.test(text)) parts.push('慢球')
  if (/快球|快速/.test(text)) parts.push('快球')
  if (/喂球/.test(text)) parts.push('喂球')
  if (/对拉/.test(text)) parts.push('对拉')
  if (/稳定|不稳/.test(text)) parts.push('稳定性')
  return parts
}

export const isSide = (tag) => tag === '正手' || tag === '反手'

// Groundstroke lessons already have distinct topics. Keep their original key
// (including the local-only free-text fallback) when there are no other tags.
export function practiceContext(text, limited = false) {
  const tags = practiceTags(text, limited)
  const shared = /截[击球]|网前|放短|放小球|挑高|切削|接发|volley|drop shot|lob/i.test(text)
  return (shared ? tags : tags.filter((t) => !isSide(t))).join(' · ') || text.trim()
}

const conditions = [
  ['正手', '反手'], ['快球', '慢球'], ['一发', '二发'], ['球场', '对墙', '无场地'], ['比赛', '练习'], ['喂球', '对拉'],
]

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
