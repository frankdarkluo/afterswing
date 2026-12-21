import { differentSituation, localDay, practiceContext, practiceTags, recentOn, serveReturn } from '../feedback/context.mjs'
import { acceptsCorrection, beforeDrill, chasingDrop, coachEmpathy, decline, declinedReply, feedbackFor, lessonLimit, limitedPractice, notebookStop, pauseTip, quiet, rejectsLatePrep, safety, speakerReply, withoutLesson } from '../feedback/intent.mjs'
export { feedbackFor, quiet }

// No model or network on the capture path. Keep the original text byte-for-byte.
export function capture(text) {
  const hours = text.match(/([一二两三四五六七八九\d.]+)\s*个?(半)?小时/)
  const mins = text.match(/(\d+)\s*分钟/)
  const n = hours?.[1]?.replace('两', '二')
  const count =
    n && (/^\d+(\.\d+)?$/.test(n) ? Number(n) : n.length === 1 ? '〇一二三四五六七八九'.indexOf(n) : -1)
  let minutes =
    hours && count >= 0 ? Math.round(count * 60) + (hours[2] ? 30 : 0) : /半小时/.test(text) ? 30 : 0
  if (mins) minutes += Number(mins[1])
  if (minutes > 1440) minutes = 0
  if (
    /计划|打算|明天|准备练|没打|只有|还剩|休息|等了|路上/.test(
      text.split(/[,，。]/).find((part) => /小时|分钟/.test(part)) || '',
    )
  )
    minutes = 0
  const info = matchInfo(text)
  const kind = /随笔|随想/.test(text) ? '随笔' : info.score || /比赛|单打|双打/.test(text) ? '比赛' : '训练'
  return { text, minutes: minutes || null, kind, ...info }
}

const drills = {
  height: [
    '正手',
    'fh-18',
    '过网留一点余地',
    '球路可能太贴网。',
    '站在发球线附近，自抛落地后轻打 10 球，瞄准网带上方约一米。',
    '看能否有 6 球过网且落在界内。',
  ],
  early: [
    '正手',
    'fh-05',
    '落地前架好拍',
    '快球时可能来不及准备。',
    '空手想象来球，慢喊「来、弹、打」。喊到「弹」前转好肩，做 5 次。',
    '能否有 4 次不用赶着出手？',
  ],
  space: [
    '正手',
    'fh-03',
    '身前碰球',
    '触球时可能离身体太近。',
    '空手慢挥 5 次，在想象碰球的位置停一秒，给手臂留空间。',
    '看能否有 4 次在身前停稳，不挤到身体。',
  ],
  toss: [
    '发球',
    'sv-01',
    '轻轻送上去',
    '抛球落点可能不够稳定。',
    '找上方空旷的地方，只抛球不挥拍，连续 5 次。',
    '能否有 4 次不挪脚就能接回？',
  ],
  serve: [
    '发球',
    'sv-20',
    '放松，挥到底',
    '担心失误时动作可能会中断。',
    '留足空间，不拿拍、不跳，慢慢模仿发球至自然收手，做 5 次。',
    '看能否有 4 次轻松连贯，不用猛发力。',
  ],
  bhReady: [
    '反手',
    'bh-02',
    '落地前先转肩',
    '转肩可能晚了。',
    '请球友往反手轻喂 5 球。想象胸前有盏手电筒，球落地前让光照向侧网。',
    '只看一件事，球落地前转好肩了吗？',
  ],
  back: [
    '反手',
    'bh-03',
    '留出手臂的位置',
    '反手触球可能偏晚。',
    '双手空握，慢慢转肩向前，在身体侧前方停住，做 5 次。',
    '有 4 次能保持平衡、手臂不贴身就好。',
  ],
  turn: [
    '反手',
    'bh-01',
    '肩和手一起走',
    '准备时可能只动了手。',
    '两手轻搭在一起，双脚站稳，缓慢转肩带动双手，做 5 次。',
    '有 4 次双手跟着肩走，没有单独往后拉。',
  ],
}
export const lessons = Object.fromEntries(
  Object.entries(drills).map(([id, [topic, card, cue, guess, how, check]]) => [
    id,
    { id, topic, card, cue, guess, how, check },
  ]),
)
export const topicOf = (text) => serveReturn.test(text) ? '接发' :
  text
    .match(/正手|反手|双反|双手反拍|发球|一发|二发|抛球/)?.[0]
    .replace(/双反|双手反拍/, '反手')
    .replace(/一发|二发|抛球/, '发球')

// The optional model can only route the current question. Never render generated claims.
export async function route(text, key, request = fetch, previousReply) {
  if (!key || quiet(text) || decline.test(text) || lessonLimit(text) || beforeDrill(text, previousReply) || topicOf(text) || feedbackFor(text)) return {}
  try {
    const response = await request('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: 'deepseek-chat',
        max_tokens: 16,
        messages: [
          {
            role: 'system',
            content: '仅将这条网球问题分类为 正手、反手、发球 或 未知。只返回一个分类，不确定就返回未知。',
          },
          { role: 'user', content: text },
        ],
      }),
    })
    if (!response.ok) throw Error()
    const label = (await response.json()).choices[0].message.content.trim()
    if (label === '未知') return {}
    if (['正手', '反手', '发球'].includes(label)) return { label }
    throw Error()
  } catch {
    return { offline: true }
  }
}

// Keep the feedback statement on its own turn. Removing it restores the prior state.
// A rating and a correction can arrive separately. Carry their own dates, not the suggestion date.
export function applyFeedback(turns) {
  const ratings = new Map(), corrections = new Map()
  for (const e of turns) {
    if (!e.previous || !e.feedback) continue
    const correction = corrections.get(e.previous)
    if (e.feedback.rejected && !(correction?.date > e.date)) corrections.set(e.previous, e)
    const rating = ratings.get(e.previous)
    if (e.feedback.result && !(rating?.date > e.date) &&
        !(rating?.date === e.date && rating?.feedback.result === '没帮助')) ratings.set(e.previous, e)
  }
  return turns.map((e) => {
    const rating = ratings.get(e.id), correction = corrections.get(e.id)
    if (rating && !e.result) e = { ...e, result: rating.feedback.result, respondedOn: rating.date }
    if (correction && acceptsCorrection(e, correction)) e = { ...e, rejected: true, correctedOn: correction.date }
    return e
  })
}

function candidates(topic, text, pace) {
  if (topic === '发球') return /二发|双误/.test(text) ? ['serve', 'toss'] : ['toss', 'serve']
  if (topic === '反手') {
    if (/双反|双手反[拍手]/.test(text) && /来不及|慢半拍|[打太很偏总是易]晚|赶不上|迟了|深球/.test(text))
      return ['bhReady', 'back', 'turn']
    return ['back', 'turn']
  }
  if (/挤|击球点/.test(text)) return ['space', 'early', 'height']
  if (/快球|快速/.test(pace || '')) return ['early', 'height', 'space']
  return ['height', 'space', 'early']
}

const catalogShot = /挑高|放小球|放短|截击|切削|单反|单手反|高压|步法|回位|垫步|交叉步|最后两步|战术/
const fastBall = /快球|快速对拉/
const slowBall = /慢球|慢速/

// A note and a question on the same day have no reliable ordering. Don't infer
// speed from a feed, the order of a sync, or the date of a later rating.
function recentPractice(history, topic, search, limited, journal) {
  const today = localDay()
  const target = practiceTags(search, limited)
  let latest = '', note, paceNote
  let fast = false, slow = false
  for (const e of history) {
    if (e.kind) {
      if (topicOf(e.text) !== topic || catalogShot.test(e.text)) continue
    } else if (e.type !== 'coach' || e.source || !e.lesson || e.topic !== topic) continue
    const date = e.date ?? ''
    if (date < latest || (date ? !recentOn(date, today) : !journal)) continue
    if (quiet(e.text) || beforeDrill(e.text)) continue
    const tags = practiceTags(e.kind ? e.kind + ' ' + e.text : e.text, e.limited)
    if (differentSituation(target, tags)) continue
    if (topic !== '发球' && e.text.includes(topic) && !tags.includes(topic)) continue
    if (date > latest) {
      latest = date
      fast = slow = false
      note = paceNote = undefined
    }
    const quick = fastBall.test(e.text), gentle = slowBall.test(e.text)
    fast ||= quick
    slow ||= gentle
    if (e.kind) {
      note = e.id
      if (quick || gentle) paceNote = e.id
    }
  }
  const explicit = fastBall.test(search) || slowBall.test(search)
  const pace = explicit ? search : fast === slow ? undefined : fast ? '快球' : '慢球'
  const evidence = fast && slow ? undefined : fast || slow ? paceNote : note
  return { pace, evidence }
}

export function advise(text, history, profile = {}, label, memory) {
  if (quiet(text)) return capture(text)
  const turns = applyFeedback(history.filter((e) => e.type === 'coach' && e.source !== 'card-feedback'))
  const search = memory?.choice?.search ?? text
  const previous = turns.at(-1)
  const correction = feedbackFor(text, previous)
  const topic =
    (correction && previous?.topic) ||
    topicOf(search) ||
    label ||
    (/练什么|目标/.test(text) && topicOf(profile.goal || '')) ||
    (memory?.feedbackTarget !== null && topicOf(previous?.topic ?? '')) ||
    topicOf(profile.goal || '')
  const base = { type: 'coach', topic, text }
  const pause = beforeDrill(text, memory ? memory.previousReply : previous?.reply)
  if (pause?.safety || safety(profile.condition))
    return { ...base, reply: notebookStop }
  if (decline.test(text)) return { ...base, reply: declinedReply }
  const limit = lessonLimit(text)
  const chase = !pause && (!limit || limit === 'other') && chasingDrop(text)
  if (chase) return { ...base, topic: undefined, reply: chase }
  if (!pause && (limit === 'other' || limit === 'speaker')) {
    const prior = !memory || memory.feedbackTarget === previous?.id ? previous?.text : undefined
    return { ...base, topic: undefined, reply: limit === 'speaker' ? speakerReply(text, prior) : withoutLesson(limit) }
  }
  if (!pause && memory?.readback) return { ...base, reply: memory.readback }
  const active = memory?.model.facts ?? profile
  const instruction = !memory?.otherInstruction && active.hasCoach && active.coachNote?.trim()
  const prior = turns.findLast((e) => e.topic === topic && e.lesson)
  // Never apply a reaction to an older exercise across an intervening card or question.
  if (correction && (!prior || previous !== prior ||
    (memory?.feedbackTarget !== undefined && memory.feedbackTarget !== prior.id)))
    return { ...base, reply: pause?.text ?? '你说的是哪一条建议？可以说说当时的情况，我先不把它算作练习结果。' }
  if (correction) {
    base.previous = prior.id
    base.feedback = correction
  }
  if (pause) return { ...base, reply: pause.text }
  if (limit && limit !== 'solo') return { ...base, reply: withoutLesson(limit) }
  if (correction?.paused) return { ...base, reply: pauseTip }
  if (correction?.rejected && instruction) return { ...base, reply: '已记下你的纠正。先放下这个猜想，和教练核对后再试。' }
  // A clarification joins the original question and the player's answer. Respond to the new part only.
  const opening = coachEmpathy(text.split(' · ').at(-1))
  if (instruction && (!topicOf(text) || !topicOf(instruction) || topicOf(text) === topicOf(instruction))) {
    return {
      ...base,
      reply: opening + '按教练这次的要求练习：“' + instruction + '”。练完记一句，哪一球做到了，哪一球还做不到？',
    }
  }
  const previousLimited = previous?.limited && (memory?.feedbackTarget === undefined || memory.feedbackTarget === previous.id)
  const noCourt = (value) => limitedPractice(value) || /室内|无场/.test(value)
  if (
    limit === 'solo' || noCourt(text) ||
    (!/有场地|在球场|上场/.test(text) && (noCourt(profile.condition) || previousLimited))
  )
    base.limited = true
  if (/进步|有改善|变化如何/.test(text)) {
    const measured = turns.findLast((e) => e.topic === topic && Number.isInteger(e.hits))
    return {
      ...base,
      previous: measured?.id,
      reply: measured
        ? compare(turns, measured)
        : '还没有足够的同条件复测记录。可以在练习反馈里记下达标次数。',
    }
  }
  // A stroke mentioned as part of a lob, return or drop shot is not a groundstroke.
  // A catalog pointer is not a new diagnosis or trial in the player's personal model.
  const useHabit = topic === '反手' && !/[单双]手?反/.test(search)
  const single = useHabit && active.backhand === '单反'
  if (memory?.catalog || single || topic === '接发' || catalogShot.test(search) || (!topic && !base.limited)) {
    const card = !base.limited && !correction && memory?.lookup?.(single ? `单反 ${search}` : search)
    if (card) {
      const known = memory?.choice?.preferred === card.id
      return {
        ...base, reply: opening + (known ? '这招之前帮到过你。再试试：' : '') + (card.instruction || card.cue),
        reference: {
          id: card.id, practice: !!card.practice,
          ...(card.offerContext && { offerContext: card.offerContext }), ...(card.backhandDemo && { backhandDemo: true }),
        },
      }
    }
    if (memory?.catalog && base.limited)
      return { ...base, reply: opening + '先不做喂球练习。可以看一次慢放，在触球时暂停，留意球和手的位置。' }
    if (memory?.catalog && memory.choice.blocked.size)
      return { ...base, reply: opening + '上次那组先放下。' + (memory.alternative || '能说说球碰拍时在哪里，第一跳又落在哪里吗？') }
    return {
      ...base,
      reply: opening ? opening + '你最想先练哪一拍？' : memory
        ? '你想先练哪一拍？可以说说刚才球是怎么飞的。'
        : '目前能一起试的是正手、双手反拍和发球。可以说说哪一拍最困扰你，或去技术库查找。',
    }
  }
  if (!topic)
    return {
      ...base,
      reply: opening +
        '不用场地或陪练。找一小块防滑空地，空手向一侧迈一步，站稳再回到原位，左右各 3 次。每次能停稳两秒就好，不舒服就停下。',
    }
  if (topic === '正手' && /没(有)?力|打不远|不够深/.test(text) && !/下网/.test(text))
    return { ...base, reply: opening + '你更想让球落得深一点，还是想用更小的力气打到原来的位置？先别急着使劲。' }
  const related = turns.filter((e) => e.topic === topic && e.lesson)
  base.previous = prior?.id
  const limited = base.limited
  const { pace, evidence } = recentPractice(history, topic, search, limited, !memory)
  const ids = candidates(topic, useHabit && active.backhand === '双反' ? `双反 ${search}` : search, pace)
  const context = practiceContext(text, !!limited)
  const tags = practiceTags(text, !!limited)
  const matchesContext = (turn) => memory ? practiceContext(turn.text, !!turn.limited) === context
    : !differentSituation(practiceTags(turn.text, !!turn.limited), tags)
  const last = prior && (correction || matchesContext(prior))
    ? { ...prior, ...correction }
    : undefined
  const matches = (m) => {
    const lesson = lessons[m.lessonId]
    return (
      m.topic === topic &&
      m.context === context &&
      ids.includes(m.lessonId) &&
      lesson?.cue === m.cue &&
      lesson.how === m.drill &&
      lesson.check === m.check
    )
  }
  const restored = memory?.model.strategies.filter(matches) ?? []
  const learned = restored[0]
  const recovered = (id) => restored.some((m) => m.lessonId === id)
  const proven = learned && recentOn(learned.updatedAt) ? learned : undefined
  const supported = memory?.model.hypotheses.find(
    (h) => h.status === 'supported' && matches(h) && lessons[h.lessonId].guess === h.claim,
  )
  const blocked = new Set()
  for (const id of ids) if (memory?.choice?.blocked.has(lessons[id].card)) blocked.add(id)
  // Legacy journal has no derived model. In Expo allow a method to earn
  // another chance after fresh positive trials. Never override a correction.
  const pauses = new Set(turns.filter((e) => e.feedback?.paused).map((e) => e.previous))
  for (const e of related) {
    if (!matchesContext(e)) continue
    if (e.rejected || (!memory && pauses.has(e.id))) blocked.add(e.lesson.id)
    if (e.result === '没帮助' && !recovered(e.lesson.id)) blocked.add(e.lesson.id)
  }
  for (const h of memory?.model.hypotheses ?? [])
    if (matches(h) && h.status === 'rejected') blocked.add(h.lessonId)
  for (const revision of memory?.model.history ?? [])
    if (matches(revision) && !recovered(revision.lessonId)) blocked.add(revision.lessonId)
  // A later-created suggestion may have an older rating. Only a new objection can override a recovery.
  const failed = last?.result === '没帮助' && (correction?.result === '没帮助' || !recovered(last.lesson.id))
  if (last?.rejected || failed) blocked.add(last.lesson.id)
  if (rejectsLatePrep(text)) {
    blocked.add('early')
    blocked.add('bhReady')
  }
  if (limited) {
    blocked.add('bhReady')
    blocked.add('height')
    blocked.add('toss')
  }
  const lastHelped = last?.result === '有帮助' && (!last.date || recentOn(last.respondedOn ?? last.date))
  // One trial is not an established preference. Keep the standalone journal's
  // immediate follow-up, but let the personal model decide what to promote.
  if (!memory && lastHelped) ids.unshift(last.lesson.id)
  const preferred = ids.find((id) => lessons[id]?.card === memory?.choice?.preferred)
  if (preferred) ids.unshift(preferred)
  if (proven) ids.unshift(proven.lessonId)
  if (supported) ids.unshift(supported.lessonId)
  // A specific current observation outranks a preference learned in a broader context.
  if (memory && topic === '正手' && /太挤|离身体太近/.test(text)) ids.unshift('space')
  const lesson = lessons[ids.find((id) => !blocked.has(id))]
  if (!lesson)
    return { ...base, evidence, reply: opening + '先不重复旧练习。可以回看一球，记下触球时看到了什么，再决定下一步。' }
  const reason =
    proven && lesson.id === proven.lessonId
      ? '在相似情况下，你有 ' + proven.refs.length + ' 天反馈“' + lesson.cue + '”有帮助。今天可以先沿用。'
      : supported && lesson.id === supported.lessonId
        ? '之前的观察支持这个猜想。先试一组，再看今天的结果。'
        : preferred && lesson.id === preferred
          ? '这类练法之前对你有帮助。今天先试一组，看看感觉还在不在。'
          : last?.rejected
            ? '上次的猜想已被你否定，换个方向试试。'
            : failed
              ? '上次的方法没帮到你，换个小实验。'
              : lastHelped && last.lesson.id === lesson.id
                ? '这句口令你觉得有帮助。用相同条件再试一次，看看是否稳定。'
                : last && last.lesson.id === lesson.id
                  ? '上次提到这个练习。试过的话，可以记下感受。'
                  : ''
  const reply = opening + reason || (/下网/.test(text)
    ? '球下网只告诉我们结果。先试一个小变化，看看球路会不会变。'
    : lesson.id === 'bhReady' ? '试试这个感觉' : '先做一个小实验，只看一件事。')
  const question =
    topic === '正手' && /下网/.test(text) && !limited && !pace && !correction && !/还不确定/.test(text)
      ? opening + '慢球也下网，还是主要在快速对拉时下网？'
      : null
  return { ...base, lesson, evidence: question ? undefined : evidence, reply, question }
}

// A comparison requires the same protocol and an explicit count, not just a positive impression.
export function compare(history, event) {
  if (!event.lesson || !Number.isInteger(event.hits)) return
  const earlier = history.findLast(
    (e) =>
      e.id < event.id &&
      e.lesson?.id === event.lesson.id &&
      e.lesson.how === event.lesson.how &&
      e.lesson.check === event.lesson.check &&
      Number.isInteger(e.hits) &&
      e.measured <= event.measured,
  )
  if (!earlier) return '还没有同一练习的复测数据。'
  return `同一练习达标次数：${earlier.measured} 的 ${earlier.hits} 次 → ${event.measured} 的 ${event.hits} 次。仅供自评，不能推断比赛表现。`
}
export function matchInfo(text) {
  const score = Array.from(text.matchAll(/(?:^|[^\d])([0-7][:：][0-7])(?!\d)/g), (m) => m[1]).join('、') || ''
  const rival = text.match(/(?:和|跟|对阵)([\u4e00-\u9fa5A-Za-z]{1,8}?)(?:打了|打比赛|比赛)/)?.[1] || ''
  return { score, rival }
}
