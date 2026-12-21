// Calendar days are local labels, not timestamps. Durations stay in whole minutes.
/** @param {string} iso */
export const dateParts = iso => iso.split('-').map(Number)
export const durationParts = (minutes = 0) => [Math.floor(minutes / 60), minutes % 60]

/** @param {string} iso */
export function dateText(iso) {
  const [year, month, day] = dateParts(iso)
  return `${year} 年 ${month} 月 ${day} 日`
}

export function durationText(minutes = 0) {
  const [h, m] = durationParts(minutes)
  return [h && `${h} 小时`, m && `${m} 分钟`].filter(Boolean).join(' ')
}

/** @param {number} n @param {number} min @param {number} max */
const bounded = (n, min, max) => ({ min, max, value: Math.max(min, Math.min(n, max)) })

// Clamp the displayed day without overwriting the draft: scrolling Jan 31 through
// February to March should still land on the 31st.
/** @param {number[]} parts @param {string} earliest @param {string} latest */
export function dateSelection(parts, earliest, latest) {
  const [y, m, d] = parts
  const [y0, m0, d0] = dateParts(earliest)
  const [y1, m1, d1] = dateParts(latest)
  const year = bounded(y, y0, y1)
  const month = bounded(m, year.value === y0 ? m0 : 1, year.value === y1 ? m1 : 12)
  const end = new Date(0)
  end.setUTCFullYear(year.value, month.value, 0)
  const day = bounded(d, year.value === y0 && month.value === m0 ? d0 : 1,
    year.value === y1 && month.value === m1 ? d1 : end.getUTCDate())
  const columns = [year, month, day]
  const value = columns.map((part, i) => String(part.value).padStart(i ? 2 : 4, '0')).join('-')
  return { columns, value }
}

/** @param {number[]} parts */
export function durationSelection(parts) {
  const [h, m] = parts
  const hours = bounded(h, 0, 24)
  const minutes = bounded(m, 0, hours.value === 24 ? 0 : 59)
  return { columns: [hours, minutes], value: hours.value * 60 + minutes.value }
}
