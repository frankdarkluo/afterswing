import { capture, advise, route, quiet, lessons, compare, applyFeedback } from '../../core/coaching/notebook.mjs'
import { decline, declinedReply, noRetention, noRetentionReply, restrictedLine, safety } from '../../core/feedback/intent.mjs'
import { transact, patch } from './db.mjs'
import { pickField, showFields } from './wheels.mjs'

const $ = (s) => document.querySelector(s)
const main = $('main')
const v3 = '../../docs/design/v3/'
const flat = '../../content/media/flat/'
const esc = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const pad = (n) => String(n).padStart(2, '0')
const day = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dateLabel = (date) => `${+date.slice(5, 7)} 月 ${+date.slice(8)} 日`
const tell = (msg) => {
  $('#status').textContent = msg
}
const link = (where, title, cls = 'row') => `<a class="${cls}" href="#${where}">${title}</a>`
const title = (name, extra = '') => `<div class="bar"><h1>${name}</h1>${extra}</div>`
const picture = (stem, alt = '') =>
  `<picture><source media="(prefers-color-scheme:dark)" srcset="${flat}${stem}-dark.png"><img alt="${alt}" src="${flat}${stem}-light.png"></picture>`
const tabs = [
  ['today', '今天', 'M12 2a10 10 0 1 0 .01 0M4 6q9 6 0 12M20 6q-9 6 0 12'],
  ['calendar', '日历', 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M8 15h2m4 0h2'],
  ['new', '记录', 'M4 12h16M12 4v16'],
  ['coach', '教练', 'M3 4h18v13H11l-5 4v-4H3zM8 9h8m-8 4h4'],
  ['me', '我的', 'M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0M3 21a9 8 0 0 1 18 0'],
]
let rows = [],
  notes = [],
  turns = [],
  profile = {},
  cards = [],
  recognition,
  clip,
  draft = '',
  chat = '',
  busy = false
const find = (id) => rows.find((e) => e.id === Number(id))
const cardFor = (id) => cards.find((c) => c.id === id)
const wiki = fetch('../../content/wiki/wiki.json', { signal: AbortSignal.timeout(5000) })
  .then((r) => r.json())
  .then((w) => {
    cards = Object.values(w.categories).flat()
  })
  .catch(() => {})
const entry = (e) =>
  link(
    'note/' + e.id,
    `<span><small>${e.date} · ${e.kind}${e.minutes ? ' · ' + e.minutes + ' 分钟' : ''}</small><span class="snippet">${esc(e.text)}</span></span>`,
  )
const empty = (msg) => `<p class="muted">${msg}</p>`
const current = () =>
  turns.findLast(
    (e) =>
      e.lesson && !e.rejected && !e.result && !turns.some((next) => next.id > e.id && next.topic === e.topic),
  )
function today() {
  const last = current()
  return (
    title('今天', link('calendar', dateLabel(day()), 'date')) +
    `
    <section class="hero">
      <div><small>${last ? '上次的口令' : profile.goal ? '我的目标' : '随手记'}</small>
      <h2>${esc(last?.lesson.cue || profile.goal || '记下这一拍')}</h2>
      ${last ? link('turn/' + last.id, '反馈练习 ›', '') : empty(notes.length ? '还记得今天的手感吗？' : '一句话就够了。')}</div>
      <div class="motion">${picture('fh.topspin-backswing')}${picture('fh.topspin-forward')}${picture('fh.topspin-contact')}</div>
    </section>
    ${link('new', '＋　记一笔', 'primary')}
    <h3>最近记录</h3>${notes.slice(0, 3).map(entry).join('') || empty('训练、比赛和随笔都会留在这里。')}
    <h3>场边</h3>${link('tech', '技术库') + link('video', '视频回看')}`
  )
}
function calendar(date) {
  const month = /^\d{4}-\d\d(-\d\d)?$/.test(date) ? date.slice(0, 7) : day().slice(0, 7)
  const [y, m] = month.split('-').map(Number)
  const move = (n) => day(new Date(y, m - 1 + n, 1)).slice(0, 7)
  const first = (new Date(y, m - 1, 1).getDay() + 6) % 7
  const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => {
    const d = month + '-' + pad(i + 1)
    const count = notes.filter((n) => n.date === d).length
    return `<a href="#calendar/${d}" aria-label="${d}，${count}条记录" class="${d === day() ? 'now ' : ''}${d === date ? 'selected ' : ''}${count ? 'marked' : ''}">${i + 1}</a>`
  })
  return (
    title(
      '日历',
      `<div class="bar">${link('calendar/' + move(-1), '上月', '')}<b>${y} · ${m}</b>${link('calendar/' + move(1), '下月', '')}</div>`,
    ) +
    `
  <div class="grid">${[...'一二三四五六日'].map((w) => '<small>' + w + '</small>').join('')}${'<i></i>'.repeat(first)}${days.join('')}</div>
  <h3>${date?.length === 10 ? dateLabel(date) : '本月记录'}</h3>
  ${date?.length === 10 ? link('calendar/' + month, '看整月', '') : ''}
  ${
    notes
      .filter((n) => n.date.startsWith(date || month))
      .map(entry)
      .join('') || empty('这段时间没有记录。')
  }
  <h3>查找全部记录</h3><input type="search" aria-label="搜索记录" placeholder="搜原文，例如二发"><div id="results"></div>`
  )
}
function editor(e) {
  const record = e || capture(draft)
  const today = day()
  const date = e?.date || today
  return (
    title(e ? '记录详情' : '记一笔', link('video', '视频回看', '')) +
    `
  <form id="note" data-record="${e?.id || ''}">
    ${
      e
        ? `<p class="original">${esc(e.text)}</p>`
        : `<textarea required name="text" rows="6" aria-label="记录原文" placeholder="今天打了多久？哪一拍特别有感觉？">${esc(draft)}</textarea>
    <div class="bar"><small>原文保留在本机</small><button type="button" id="voice">语音输入</button></div>`
    }
    <select name="kind" hidden>${['训练', '比赛', '随笔', '视频观察'].map((t) => `<option ${record.kind === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <button type="button" class="bar time-field" data-time="kind" aria-haspopup="dialog" aria-label="训练类型" aria-describedby="kind-value">训练类型<span id="kind-value"></span></button>
    <button type="button" class="bar time-field" data-time="date" aria-haspopup="dialog">日期<span></span></button>
    <input name="date" type="date" hidden max="${esc(date > today ? date : today)}" value="${esc(date)}" required>
    <button type="button" class="bar time-field" data-time="minutes" aria-haspopup="dialog">时长<span></span></button>
    <input name="minutes" type="number" hidden min="1" max="1440" value="${esc(record.minutes || '')}">
    <details ${record.score || record.rival ? 'open' : ''}><summary>比分与对手（选填）</summary>
    <label>比分<input name="score" value="${esc(record.score)}"></label>
    <label>对手<input name="rival" value="${esc(record.rival)}"></label></details>
    <button class="primary">${e ? '保存修正' : '保存'}</button>
  </form>${e ? remove(e) : ''}`
  )
}
const remove = (e) => `<button class="delete" data-remove="${e.id}">删除这条记录</button>`
function turn(e) {
  const l = e.lesson,
    note = find(e.evidence),
    prior = turns.find((t) => t.id === e.previous)
  return `<article>
    <small>${e.date} · 你说${e.label ? ' · 模型分类为' + e.label : ''}</small>
    <p class="original">${esc(e.text)}</p>
    ${note ? link('note/' + note.id, `<span class="snippet">依据 · ${esc(note.text)}</span>`) : ''}
    ${prior?.lesson ? link('turn/' + prior.id, '上次 · ' + prior.lesson.cue + ' · ' + (prior.rejected ? '已否定' : prior.result || '待反馈')) : ''}
    <p>${e.reply}</p>
    ${
      l
        ? `<small>${e.rejected ? '已否定' : '猜想 · 待验证'}　${l.guess}</small>
    ${
      e.rejected
        ? ''
        : `<h2>${l.cue}</h2><p>${l.how}</p><p>${l.check}</p>
    ${link('card/' + l.card, '看动作 · ' + (cardFor(l.card)?.name || l.topic))}
    ${e.question && !e.rejected && !e.result ? `<p>${e.question}</p>` : ''}
    <h3>练过之后${e.result ? ' · ' + e.result : ''}</h3>
    <div class="bar feedback">${['有帮助', '没帮助', '还不确定'].map((r) => `<button data-result="${r}" data-id="${e.id}" aria-pressed="${r === e.result}">${r}</button>`).join('')}</div>
    <details><summary>达标次数（选填）${Number.isInteger(e.hits) ? ' · ' + e.hits + ' 次' : ''}</summary>
    <form class="measure" data-id="${e.id}"><label>按上述练习标准，达标了几次？<input type="number" name="hits" min="0" max="${l.id === 'height' ? 10 : 5}" required value="${e.hits ?? ''}"></label>
    <button>保存次数</button></form></details>
    ${compare(turns, e) ? empty(compare(turns, e)) : ''}`
    }
    <button data-reject="${e.id}">${e.rejected ? '撤销否定' : '这个猜想不对'}</button>`
        : ''
    }

    ${remove(e)}
  </article>`
}
function coach() {
  const last = turns.at(-1)
  return (
    title('问教练', link('tech', '技术库', '')) +
    `
  ${profile.goal ? empty('目标 · ' + esc(profile.goal)) : ''}
  ${last ? turn(last) : empty('可以从正手、双手反拍或发球聊起。')}
  <form id="ask"><textarea required rows="3" name="text" aria-label="问教练" placeholder="我刚学两个月，正手老下网，怎么办？">${esc(chat)}</textarea>
  <details><summary>本地教练 · 可选 AI 识别</summary>
    <p>默认按本地规则选练习。填入 DeepSeek API Key 后，仅在无法识别球种时向 DeepSeek 发送这次提问进行分类，可能计费。历史、档案和视频不发送。密钥仅本次使用。</p>
    <input type="password" name="key" placeholder="DeepSeek API Key" autocomplete="off" aria-label="DeepSeek API Key">
  </details>
  <button class="primary">发送</button></form>
  ${
    turns.length > 1
      ? '<h3>之前的对话</h3>' +
        turns
          .slice(0, -1)
          .reverse()
          .map((e) => `<details><summary>${esc(e.text)}</summary>${turn(e)}</details>`)
          .join('')
      : ''
  }`
  )
}
function me() {
  return (
    title('我的档案') +
    `<form id="profile">
  <label>当前目标<input name="goal" maxlength="80" value="${esc(profile.goal)}" placeholder="例如，减少正手下网"></label>
  <label>常用训练条件<input name="condition" maxlength="80" value="${esc(profile.condition)}" placeholder="例如，在家、没有球场"></label>
  <button class="primary">保存档案</button></form>
  <h3>练习回顾</h3>${
    [...turns]
      .reverse()
      .filter((e) => e.lesson)
      .map((e) =>
        link(
          'turn/' + e.id,
          `<span>${e.lesson.cue}<small>${e.date} · ${e.rejected ? '猜想已否定' : e.result || '待反馈'}</small></span>`,
        ),
      )
      .join('') || empty('问教练后，可以在这里回看依据和修正猜想。')
  }
  <h3>本机数据</h3><p>仅保存在当前浏览器，清除网站数据会丢失记录。导出文件包含个人原文，请妥善保管。</p>
  <div class="bar"><button id="export">导出 JSON</button><button class="delete" id="clear">删除全部数据</button></div>`
  )
}
const groups = {
  fh: '正手',
  bh: '反手',
  sv: '发球',
  sl: '切削',
  vo: '截击',
  oh: '高压',
  rt: '接发球',
  lb: '挑高球',
  dr: '放小球',
  fw: '步法',
  tc: '战术',
  ft: '体能',
  mt: '心理',
}
const category = (c) => groups[c.id.split('-')[0]]
const cardLink = (c) => link('card/' + c.id, category(c) + ' · ' + esc(c.name))
function tech() {
  if (!cards.length) return empty('技术库暂时不可用，请联网刷新。')
  const ids = new Set([current()?.lesson.card, 'fh-18', 'sv-01', 'bh-03'].filter(Boolean))
  return (
    title('技术库', link('coach', '问教练', '')) +
    '<h3>先看这几项</h3>' +
    [...ids]
      .map((id) => cardFor(id))
      .filter(Boolean)
      .map(cardLink)
      .join('') +
    '<h3>全部技术</h3>' +
    Object.entries(groups)
      .map(
        ([id, name]) =>
          `<details><summary>${name}</summary>${cards
            .filter((c) => c.id.startsWith(id + '-'))
            .map(cardLink)
            .join('')}</details>`,
      )
      .join('')
  )
}
function reference({ title, author, links }) {
  // An official Bilibili alternative follows the original link in the wiki.
  const href = links.findLast((link) => {
    if (!/^https:\/\/\S+$/i.test(link)) return false
    try {
      const url = new URL(link)
      return !url.username && !url.password
    } catch {
      return false
    }
  })
  const label = href
    ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>`
    : `<span>${esc(title)}</span>`
  return `<li>${label}<small>${esc(author)}</small></li>`
}
function card(c) {
  const lesson = Object.values(lessons).find((l) => l.card === c.id)
  const stem = lesson && c.anim.id + '-' + c.anim.phase
  const review = c.review.status === '存疑' ? '存疑 · ' : ''
  return (
    title(esc(c.name), link('tech', '技术库', '')) +
    `
    <small>${category(c)} · ${review}仅供观察，不代表你的问题</small>
    ${
      lesson
        ? `<div class="demo">${picture(stem, c.name + '动作示范')}<div><h2>${lesson.cue}</h2>
    <a target="_blank" rel="noopener" href="${v3}viewer3d/?stroke=${c.anim.id}&phase=${c.anim.phase}&speed=0.5&view=side">看动作分解 ↗</a></div></div>
    <h3>先试一组</h3><p>${lesson.how}</p><p>${lesson.check}</p><p>不舒服就停下。做不到时，先减慢速度或空手走一遍。</p>`
        : ''
    }
    ${Object.entries(c.sections)
      .filter(([key]) => key !== '参考')
      .map(
        ([key, value]) =>
          `<details ${!lesson && key === '表现' ? 'open' : ''}><summary>${key === '原因' ? '可能原因' : key}</summary><p class="original">${esc(value)}</p></details>`,
      )
      .join('')}
    <details><summary>参考资料</summary><ul class="refs">${c.refs.map(reference).join('')}</ul></details>
    <h3>相关难点</h3>${c.related.map(cardFor).filter(Boolean).map(cardLink).join('')}`
  )
}
function video() {
  return (
    title('视频回看') +
    `<p>选一段本机视频，暂停在想回看的那一拍。视频不会上传或保存。</p>
  <label class="primary pick">选择本地视频<input type="file" aria-label="选择本地视频" accept="video/*"></label><video hidden controls playsinline></video>
  <form id="review" hidden><label>我看到的现象<textarea name="text" required rows="3" placeholder="只记一件事，例如球落地时我还没转身"></textarea></label>
  <label>我的猜想（选填）<input name="guess"></label>
  <label>下次试什么（选填）<input name="next"></label>
  <button class="primary">只保存文字和时间点</button></form>`
  )
}

let renderId = 0
async function render(msg = '') {
  const request = ++renderId
  recognition?.abort()
  if (clip) URL.revokeObjectURL(clip)
  clip = null
  rows = await transact()
  notes = rows.filter((e) => e.kind).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
  turns = applyFeedback(rows.filter((e) => e.type === 'coach'))
  profile = rows.find((e) => e.id === 'profile') || {}
  const [page, id] = location.hash.slice(1).split('/')
  if (['coach', 'turn', 'tech', 'card'].includes(page)) await wiki
  if (request !== renderId) return
  const item = turns.find((e) => e.id === Number(id)) || find(id)
  const pages = {
    calendar: () => calendar(id),
    new: () => editor(),
    coach,
    me,
    tech,
    video,
    card: () => (cardFor(id) ? card(cardFor(id)) : tech()),
    turn: () =>
      item?.type === 'coach' ? title('练习回顾') + turn(item) + link('coach', '继续提问') : coach(),
    note: () => (item?.kind ? editor(item) : today()),
  }
  main.innerHTML = Object.hasOwn(pages, page) ? pages[page]() : today()
  const active =
    { tech: 'coach', card: 'coach', turn: 'coach', note: 'calendar', video: 'new' }[page] || page || 'today'
  $('nav').innerHTML = tabs
    .map(
      ([key, name, path]) =>
        `<a href="#${key}" aria-label="${name}" ${active === key ? 'aria-current="page"' : ''}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>${key === 'new' ? '' : name}</a>`,
    )
    .join('')
  if ($('#note')) showFields($('#note'))
  if (page === 'new') {
    const form = $('#note')
    for (const name of ['score', 'rival'])
      form.elements[name].oninput = () => (form.elements[name].dataset.manual = 'yes')
    form.elements.text.oninput = (event) => {
      draft = event.target.value
      const record = capture(draft)
      for (const name of ['kind', 'minutes', 'score', 'rival'])
        if (!form.elements[name].dataset.manual) form.elements[name].value = record[name] ?? ''
      showFields(form)
    }
  }
  if (page === 'coach') $('#ask textarea').oninput = (e) => {
    chat = e.target.value
    tell('')
  }
  if (page === 'calendar')
    $('input').oninput = (e) => {
      const q = e.target.value.trim()
      $('#results').innerHTML = q
        ? notes
            .filter((n) => n.text.includes(q))
            .map(entry)
            .join('') || empty('没有找到相关记录。')
        : ''
    }
  if (page === 'video')
    $('input').onchange = (e) => {
      if (clip) URL.revokeObjectURL(clip)
      const file = e.target.files[0]
      if (!file) return
      clip = URL.createObjectURL(file)
      $('video').src = clip
      $('video').hidden = $('#review').hidden = false
      $('video').onerror = () => tell('无法播放，请更换视频格式')
    }
  tell(msg)
  window.scrollTo(0, 0)
}

function dictate() {
  const Voice = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!Voice) return tell('请用键盘的语音输入')
  if (recognition) return recognition.stop()
  if (!confirm('浏览器可能将这段语音发送到识别服务。继续录音？')) return
  const box = $('#note textarea')
  recognition = new Voice()
  recognition.lang = 'zh-CN'
  recognition.onresult = (e) => {
    if (!box.isConnected) return
    box.value += e.results[0][0].transcript
    box.dispatchEvent(new Event('input'))
  }
  recognition.onerror = () => tell('未能识别，可以继续打字')
  recognition.onend = () => {
    recognition = null
    if ($('#voice')) $('#voice').textContent = '语音输入'
  }
  $('#voice').textContent = '停止录音'
  recognition.start()
}
async function save(form) {
  const data = Object.fromEntries(new FormData(form))
  if ('text' in data && !data.text.trim()) return tell('请先写一句话')
  const id = Number(form.dataset.record)
  let dest = 'today',
    msg = '已保存在本机'
  if (form.classList.contains('measure')) {
    await patch(+form.dataset.id, { hits: Number(data.hits), measured: day() })
    return render('已记录达标次数')
  }
  if (form.id === 'note' && id) {
    await patch(id, { ...data, minutes: Number(data.minutes) || null })
    dest = 'calendar/' + data.date
  } else {
    let row = { date: day() }
    if (form.id === 'note') row = { ...row, ...data, minutes: Number(data.minutes) || null }
    if (form.id === 'profile') {
      row = { ...row, ...data, id: 'profile' }
      dest = 'me'
    }
    if (form.id === 'review') {
      const time = $('video').currentTime.toFixed(1)
      row = {
        ...row,
        kind: '视频观察',
        text: `${time} 秒 · 所见：${data.text}${data.guess ? '\n猜想：' + data.guess : ''}${data.next ? '\n下次：' + data.next : ''}`,
      }
    }
    if (form.id === 'ask') {
      const omit = noRetention(data.text)
      if (omit || (!quiet(data.text) && decline.test(data.text))) {
        chat = form.elements.text.value = form.elements.key.value = ''
        tell(safety(data.text)?.text ?? restrictedLine(data.text) ?? (omit ? noRetentionReply : declinedReply))
        return window.scrollTo(0, 0)
      }
      if (quiet(data.text)) row = { ...row, ...capture(data.text) }
      else {
        tell('正在整理…')
        const { label, offline } = await route(data.text, data.key.trim(), fetch, turns.at(-1)?.reply)
        form.elements.key.value = ''
        if (!form.isConnected) return
        row = { ...row, ...advise(data.text, rows, profile, label), label }
        dest = 'coach'
        if (offline) msg = '模型不可用，已用本地教练'
      }
    }
    await transact((store) => store.put(row))
    if (form.id === 'note') draft = ''
    if (form.id === 'ask') chat = ''
  }
  if (!form.isConnected) return tell(msg)
  history.replaceState(null, '', '#' + dest)
  await render(msg)
}
async function action(button) {
  const { result, id, reject, remove } = button.dataset
  if (button.dataset.time) return pickField(button.form.elements[button.dataset.time], day())
  if (button.id === 'voice') return dictate()
  if (button.id === 'export') {
    const file = new Blob([JSON.stringify({ version: 1, events: await transact() }, null, 2)], {
      type: 'application/json',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = 'afterswing-' + day() + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    return
  }
  if (result) await patch(+id, { result, resultDate: day() })
  else if (reject)
    await patch(+reject, { rejected: !turns.find((e) => e.id === +reject).rejected, rejectedDate: day() })
  else if (remove && confirm('删除这条记录和它的反馈？')) {
    await transact((store) => store.delete(+remove))
    if (/^#(note|turn)/.test(location.hash)) history.replaceState(null, '', '#today')
  } else if (button.id === 'clear' && confirm('永久删除本机全部记录、档案和对话？')) {
    await transact((store) => store.clear())
    draft = chat = ''
  } else return
  await render('已更新')
}
async function run(fn) {
  if (busy) return tell('请稍候，完成后再试')
  busy = true
  try {
    await fn()
  } catch {
    tell('操作失败，请检查浏览器存储权限和剩余空间')
  } finally {
    busy = false
  }
}
main.onsubmit = (e) => {
  e.preventDefault()
  run(() => save(e.target))
}
main.onclick = (e) => {
  const b = e.target.closest('button')
  if (b && (!b.form || b.type === 'button')) run(() => action(b))
}
window.onhashchange = () => render().catch(() => tell('无法读取本机记录'))
run(() => render())
if ('serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js').catch(() => tell('离线启动暂不可用'))
