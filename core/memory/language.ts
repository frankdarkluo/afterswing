import { labelReturns, localDay, recentOn } from '../feedback/context.mjs'
import { decline, noRetention, quiet, safety } from '../feedback/intent.mjs'
import { quoted } from '../feedback/speech.mjs'
import { diaryProse, joinedSpeech, otherPlayer, reported } from '../feedback/subjects.ts'
import {
  always, askedWord, definitionIn, languageControl, languageMeanings, once, unsafeWord, withdrawalIn, type LanguageHabit, type LanguageMeaning,
} from '../feedback/wording.ts'
import { validDay, type Entry } from './personal.ts'

export { definitionIn, languageMeanings, type LanguageHabit, type LanguageMeaning }

type Learned = LanguageHabit & { key: string; keys: Set<string>; veto: Map<LanguageMeaning, string> }

// Safe to repeat as wording, not as judgments about the player.
const expressions = /打铁|磕框|开飞机|放高炮|挂网|手忙脚乱|慢半拍|赶不上趟|掉链子|卡壳|手感在线|嘎嘎顺|顺溜|得劲|挺香|开窍|上头|手生|发飘|找不着北|没底/g
// A novel, short verb phrase must follow a stroke and a recurrence marker. Never mine arbitrary n-grams.
const nickname = /(?:[正反]手|[单双]反|[一二]发|接发|截击|发球|回球)(?:怎么|最近|今天)?(?:老是|总是|又开始|又在|又)([敲开踩喂捡放抡砸打挂送翻撒飘撞][一-鿿]{1,3}?)(?:了|啦|啊|呢)?(?=[，,？?]|$)/g
const confidential = (q: string) => quiet(q) || decline.test(q) || noRetention(q)
const voice = /[他她说讲]|搭档|球友|队友|朋友|老师|教练|对手|对方|别人|同学|同事|转述|引用|(?:^|[，,]|[今昨]天|刚才)(?:老(?!是|在|打)|小(?!球))[一-鿿]/
function anotherVoice(q: string) {
  const own = labelReturns(q).replace(/^(?:教练|老师)[，,]/, '')
    .replace(/[跟和](?:[小老][一-鿿]|球友|朋友|搭档)(?:一起)?(?:对拉|打球?|比赛)(?=[，,])/g, '')
  return reported(own) || otherPlayer(own) || voice.test(own.replace(/我(?:上次|平时|之前)?说的?/g, ''))
}

type Usage = {
  days: Set<string>
  explained: Map<string, LanguageMeaning | undefined>
  keys: Set<string>
  taught?: { at: string; meaning: LanguageMeaning; key: string }
}

// Rebuilt only from an owner's currently visible records. No second transcript or rolling counters.
export function languageHabits(entries: readonly (Entry | { id: string; deleted: true })[], today = localDay()) {
  const words = new Map<string, Usage>()
  const withdrawn = new Map<string, { at: string; id: string }>()
  function observe(word: string, date: string, id: string, definition?: ReturnType<typeof definitionIn>) {
    let usage = words.get(word)
    if (!usage) words.set(word, usage = { days: new Set(), explained: new Map(), keys: new Set([editId(word)]) })
    usage.days.add(date)
    if (!definition) return
    if (definition.persistent) {
      const key = editId([word, id, date, definition.meaning].join(':'))
      usage.keys.add(key)
      if (!usage.taught || date >= usage.taught.at) usage.taught = { at: date, meaning: definition.meaning, key }
      // Within a day the notebook is ordered by creation; only a later instruction resets a conflict.
      usage.explained.delete(date)
      const claim = word + ':' + definition.meaning
      if (withdrawn.get(claim)?.at === date) withdrawn.delete(claim)
    } else {
      const { explained } = usage
      const conflict = explained.has(date) && explained.get(date) !== definition.meaning
      explained.set(date, conflict ? undefined : definition.meaning)
    }
  }
  function read(text: string | undefined, date: string, id: string) {
    if (!text || typeof text !== 'string' || !validDay(date) || date > today) return
    const body = diaryProse(text)
    if (confidential(body)) return false
    const recent = recentOn(date, today)
    if (!recent && !always.test(body) && !/不再?是|并非|不再指/.test(body)) return
    const prose = joinedSpeech(body)
    // The rest of a temporary definition can contain examples of that very word.
    if (once.test(prose.split(/[。；;！!\n]/, 1)[0]) && languageControl(prose)) return false
    // Keep short quoted labels within definitions; never split quoted speech into apparent first-person claims.
    const clean = prose.replace(quoted, quote => /^[“「『‘"'][一-鿿]{2,10}[”」』’"']$/.test(quote) ? quote : ' ')
    let foreign = false
    for (const part of clean.split(/[。；;！!\n·]/)) {
      if (part.includes('我')) foreign = false
      // Keep the withdrawal even after the alternative explanation ages out.
      const denied = withdrawalIn(part)
      if (denied?.meaning && !once.test(part)) {
        const claim = denied.word + ':' + denied.meaning
        if (date >= (withdrawn.get(claim)?.at ?? '')) withdrawn.set(claim, { at: date, id })
      }
      const definition = definitionIn(part)
      if (definition) {
        if (definition.persistent || (recent && !once.test(part))) observe(definition.word, date, id, definition)
        continue
      }
      if (denied) continue
      if (voice.test(part) && anotherVoice(part)) foreign = true
      if (!recent || foreign || /[“「『‘"']|我[说讲]|如果|假如/.test(part)) continue
      const found = new Set(part.match(expressions))
      for (const [, word] of part.matchAll(nickname)) {
        if (!unsafeWord.test(word) && !/[球拍得了的着到人]|[正反]手/.test(word)) found.add(word)
      }
      if (!found.size || [...found].every(w => words.get(w)?.days.has(date)) || languageControl(part) || otherPlayer(part) || safety(part)) continue
      for (const word of found) observe(word, date, id)
    }
  }
  const live = new Map(entries.map(e => [e.id, e]))
  for (const e of live.values()) {
    if ('deleted' in e) continue
    if (!('type' in e)) {
      if (read(e.text, e.date, e.id) === false) continue
      for (const block of e.blocks) read(block.note, e.date, e.id)
    } else if (e.type === 'coach' && !e.source) {
      // “换个练法” can reuse the original question internally.
      const prior = e.previous && live.get(e.previous)
      const retry = prior && 'type' in prior && prior.type === 'coach' && prior.text === e.text
      if (!retry && read(e.text, e.date, e.id) === false) continue
      if (e.result && e.respondedOn && e.date <= today) read(e.reflection, e.respondedOn, e.id)
    }
  }
  const habits: Learned[] = []
  const now = Date.parse(today)
  for (const [word, { days, explained, taught, keys }] of words) {
    // One vote per day, decaying by half in 45 days. Two days can never qualify.
    if (!taught && [...days].reduce((n, d) => n + 2 ** ((Date.parse(d) - now) / (45 * 86_400_000)), 0) < 2.1)
      continue
    const definitions = [...explained].filter(([day]) => !taught || day >= taught.at).map(([, meaning]) => meaning)
    const sense = taught?.meaning ?? definitions[0]
    const key = taught?.key ?? editId(word)
    const veto = new Map<LanguageMeaning, string>()
    for (const m of languageMeanings) {
      const denial = withdrawn.get(word + ':' + m)
      if (denial && (!taught || denial.at >= taught.at)) veto.set(m, editId([key, m, denial.at, denial.id].join(':')))
    }
    const meaning = sense && !veto.has(sense) && definitions.every(m => m === sense) ? sense : undefined
    habits.push({ word, meaning, key, keys, veto })
  }
  return habits.sort((a, b) => a.word.localeCompare(b.word))
}

// Only a phrasing hint for an on-device reply. Never rewrite input, select drills or send it to a provider.
function matches(habits: readonly LanguageHabit[], text: string, echo: boolean) {
  if (!habits.length) return
  const q = text.replace(/\s/g, '')
  const [item, other] = habits.filter(h => echo ? h.meaning && q.includes(h.meaning) : q.includes(h.word))
  if (!item || other) return
  if (confidential(q) || anotherVoice(q) || safety(q) ||
    /[“「『‘"']|意思是|[说讲]的?.{1,8}(?:指|就是)|这次说|不是|并非|假如|要是|如果|可能|差一?点|险些|担心|别再|不要/.test(q)) return
  const term = echo ? item.meaning! : item.word
  if (/[没不未无别]/.test(q.replace(term, '')) || q.indexOf(term) !== q.lastIndexOf(term) ||
    /^[，,]?(?:就?是|就?指|的?意思是)/.test(q.split(term)[1])) return
  return item
}

export function expressionFor(habits: readonly LanguageHabit[], text: string) {
  if (!habits.length) return
  const asked = askedWord(text)
  if (asked) return habits.find(h => h.word === asked)
  return matches(habits, text, false)
}

export function echoExpression(habits: readonly LanguageHabit[], text: string, recentReplies: readonly string[] = []) {
  if (text.length > 60 || /[？?\d吗呢]|[一二两三四五六七八九十几][次个拍球组]|怎么|想要|希望|下次|上次/.test(text)) return
  const item = matches(habits, text, true)
  if (!item || text.includes(item.word) || recentReplies.slice(-4).some(q => q.includes(item.word)) ||
    languageMeanings.some(m => m !== item.meaning && text.includes(m))) return
  return item
}

// A local preference key, not a security boundary. A new teaching supersedes older overrides.
function editId(source: string) {
  let id = 2166136261
  for (const ch of source) id = Math.imul(id ^ ch.charCodeAt(0), 16777619)
  return (id >>> 0).toString(36)
}

// Only deliberate edits are stored: an opaque short ID and a closed-set index; -1 means forgotten.
export function languageView(learned: readonly Learned[], raw: string | null) {
  const edits: Record<string, number> = JSON.parse(raw ?? '{}')
  if (!edits || typeof edits !== 'object' || Array.isArray(edits) || Object.entries(edits).some(([key, n]) =>
    !/^[a-z0-9]{1,7}$/.test(key) || !Number.isInteger(n) || n < -1 || n >= languageMeanings.length)) throw Error('无效的用词设置')
  const habits = learned.flatMap(({ key, word, meaning, veto }) => {
    const choice = edits[key]
    if (choice === -1) return []
    if (choice === undefined) return [{ word, meaning }]
    // An explicit denial wins over a stale edit, not over an edit made after that denial.
    const fixed = languageMeanings[choice]
    const stamp = veto.get(fixed)
    return [{ word, meaning: stamp && edits[stamp] !== choice ? undefined : fixed }]
  })
  return {
    habits,
    change(habit: LanguageHabit, meaning: LanguageMeaning | null) {
      const original = learned.find(h => h.word === habit.word)
      if (!original) throw Error('说法已更新')
      const next = { ...edits }
      if (meaning === null) {
        // Suppress ordinary uses and all prior instructions, even when a source later disappears.
        for (const key of original.keys) next[key] = -1
      } else {
        next[original.key] = languageMeanings.indexOf(meaning)
        const stamp = original.veto.get(meaning)
        if (stamp) next[stamp] = next[original.key]
      }
      return JSON.stringify(next)
    },
  }
}
