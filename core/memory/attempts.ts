import { netShot } from '../coaching/questions.ts'
import { countDifference, countOf, reportedCount } from '../feedback/results.ts'
import { decline, noRetention, quiet, safety } from '../feedback/intent.mjs'
import { quoted } from '../feedback/speech.mjs'
import { coachSaid, joinedSpeech, otherPlayer, reported } from '../feedback/subjects.ts'
import {
  attemptText, goalIn, interpretTrial, methodsIn, methodTag, passages, plannedAction, rejectAdjustment, separateTrials,
  statedFeeling, trialQuestion, trialTags, trialTopics, whichMethod, type Finding, type Trial,
} from '../feedback/trials.ts'
import { dateOf } from '../training/dates.ts'
import { offsetDay, type Training } from '../training/training.ts'
import { agenda, correction, description, did, drillNames, family, guess, normalizeAction, notDone, retold, revokedDays, shortName, verifiedAttempts,
  type Action, type Count, type Note } from './fragments.ts'
import { calendarDate, requestedPair, requestedWindow, visibleNotes } from './diaryWindow.ts'

// A search result is not a vote or an addition to the recommendation index.
// In particular it can describe a trial with no result at all.
type Attempt = Action & {
  date: string; feeling?: string; counts: Count[]; linked?: string; feeder?: string; uncertain?: boolean; routine?: boolean; contrast?: Finding; corrected?: boolean
}
const pointer = /照做|(?:按|照|沿用|用|试|练|还是|接着|继续|延续)(?:着|了)?[^，,。；;！!？?\n]{0,14}(?:上次|上回|之前|昨天|前天|那[个一种套]?(?:项|招|法子|办法|动作|练法|套|组|方法)|的(?:方法|办法|练法|动作|口令))/
const numberRequest = /数字|数据|有数|计数|统计|成绩|几[个次球轮颗分]|多少|几成|[发命落打]中|成功率|进球率|百分点/
const routine = /照常|原[来先]|平[时常]|老[习样]|常规|像往常|没做调整/
const several = /[两二三几]个?(?:种|套|样|项|招|办法|动作|练法)|好几种|另一个项目/
const otherGroup = /[，,。；;！!](?:不过|但是?|记得|而)?(?:[上前后下另]一?[组轮筐]|另一次|隔壁组)/

// Only borrow an action, never a result, success count or a different player's feedback.
// A coach's instruction may identify *what* “照做” referred to, not *whether* it was done.
function actions(row: Note, phrase?: string): Action[] {
  const prose = drillNames(joinedSpeech(row.prose), phrase)
  if (correction.test(prose) || several.test(prose)) return []
  const own = passages(prose)
  if (phrase) {
    // A literal name can identify the antecedent; it does not tell us
    // how the drill works. A second label makes “that one” ambiguous.
    if (/[“「『‘"']/.test(prose) || own.length !== 1 || !own[0].line.includes(phrase) ||
        notDone.test(prose) || agenda.test(prose) || !(did.test(prose) || /我.{0,4}叫|我管/.test(prose))) return []
    return [{ phrase, topic: own[0].topic, tags: own[0].tags }]
  }
  for (const part of prose.split(/[。；;！!?\n？]/)) {
    if (!coachSaid.test(part) || !/(?:建议|提醒|让|叫|要求|嘱咐)我/.test(part)) continue
    const instruction = part.replace(/^.*?(?:建议|提醒|让|叫|要求|嘱咐)我/, '')
    if (!otherPlayer(instruction)) own.push(...passages(instruction))
  }
  return own.flatMap(p => notDone.test(p.line) || rejectAdjustment.test(p.line) || /[?？]|如果|假如/.test(p.line) ? [] :
    methodsIn(p.line).filter(method => attemptText(p.line, method)).map(method => ({ topic: p.topic, tags: p.tags, method })))
}

type Lookup = (reference: string, current: Action, row: Note) => (Action & { linked: string }) | undefined

function feeling(line: string, trial: Trial) {
  const raw = statedFeeling(line)
  const finding = trial.findings.find(f => !f.rates)
  return raw ? `你写的是「${raw}」` : finding && `你当时觉得${finding.observation}`
}

// “小吴发了十个二发，我接回七个” has a feeder, not two players'
// measurements. Require the explicit first-person return before joining.
const fed = /(^|[，,。；;！!\n])([阿小老][一-鿿]|搭档|球友|对手|教练)(?:给我)?发(?:来)?了?([零一二两三四五六七八九十百\d]+[个球][快慢]?[一二]发)[，,]我(?=接|挡|回)/g
const namedFeeder = /(?:接|跟|和|与|让)([小老阿][一-鿿])(?=的?[快慢]?[一二]发|打|练|喂|发|对拉)/
export const specificServer = (s: string) => namedFeeder.test(s) || !!s.match(fed)
function* readTrials(row: Note, resolve: Lookup, phrase?: string, compareMetric?: string, feeder?: string): Generator<Attempt> {
  const { date, prose, kind } = row
  // Use the same fragment checks for ordinary, first and list lookups.
  // Anaphora, named serves and an inline control require the context
  // interpreter below. Never retry a failed direct read with that interpreter.
  const connected = pointer.test(prose) || specificServer(prose) ||
    /给我发|轮.{1,12}拍/.test(prose) || phrase && !prose.match(quoted) ||
    /又[试用练]/.test(prose) && (methodsIn(prose).length > 1 || !trialTopics(prose).length) ||
    routine.test(prose) && (compareMetric !== undefined || methodsIn(prose).length > 0)
  if (!connected || correction.test(prose) || family.test(prose)) {
    for (const e of verifiedAttempts([row], phrase)) {
      if (feeder && !e.quote.includes(feeder) || phrase && phrase !== e.phrase) continue
      yield { date, topic: e.topic, method: e.method, tags: e.tags, phrase, counts: e.counts, corrected: e.corrected,
        feeder: namedFeeder.exec(e.quote)?.[1], feeling: e.feeling && `你写的是「${e.feeling}」`, routine: !e.method && routine.test(e.quote) }
    }
    return
  }
  let normalized = drillNames(joinedSpeech(prose), phrase).replace(fed, '$1我接$2发来的$3，我')
  if (phrase && shortName.test(phrase) && phrase.length > 2)
    normalized = normalized.replace(new RegExp(`${phrase[0]}了(?:一[次回遍组])?${phrase.slice(1)}`, 'g'), phrase)
  for (const p of passages(normalized)) {
    const line = p.line.split(otherGroup, 1)[0].replace(/[，,。；;！!](?=(?:不过|但|以后|后来|我){0,3}(?:计划|打算|明天|下次|下回|改天|不想再|不再练|别再推荐|目标是)).*$/, '')
    if (feeder && !line.includes(feeder) || agenda.test(line) || notDone.test(line) || rejectAdjustment.test(line) || reported(line)) continue
    if (/(?:目标是|目标为|愿望是|争取)/.test(line) && !/[，,。；;！!](?:后来|实际|结果|今天|我试了|我练了)/.test(line)) continue
    const [direct, second] = methodsIn(line)
    const reference = pointer.exec(line)?.[0]
    if (second || retold.test(reference ? line.replace(reference, '') : line)) continue
    const explicit = phrase && line.includes(phrase)
    if (phrase && (!explicit && !reference || several.test(line))) continue
    if (explicit) {
      // Allow a diary's dropped subject (“今天练了…”), not an arbitrary
      // subject preceding a nickname we do not know how to interpret.
      const lead = line.slice(0, line.indexOf(phrase))
      if (!/我(?!们|俩|搭档|朋友|球友)/.test(line) &&
          !/^(?:今天|今晚|这次|这回|自己|终于|又|先|才|开始|第一次|亲自|[试练做用打]了?|一[回组次]|[，,])*$/.test(lead)) continue
      if (/给|帮|陪|看/.test(lead) && /[他她]|搭档|朋友|球友|[小老阿][一-鿿]/.test(lead) && !/给我|陪我/.test(lead)) continue
    }
    const after = direct ? attemptText(line, direct) : line.slice(line.indexOf(explicit ? phrase : reference ?? ''))
    if (!after) continue
    // A qualifier on the action matters; “好像更稳” in a later clause only qualifies the outcome.
    const before = line.slice(0, line.indexOf(after))
    if (guess.test(before + after.split(/[，,。；;！!]/, 1)[0]) || plannedAction.test(before)) continue
    const attempted = did.test(line)
    const repeat = direct && !p.topic && /又[试用练]/.test(line)
    const linked = (reference || repeat) && (attempted || reportedCount(line))
      ? resolve(reference ?? '', { ...p, method: direct }, row) : undefined
    const method = direct ?? linked?.method
    const topic = p.topic ?? linked?.topic ?? (method === '发球前拍球' ? '发球' : undefined)
    const tags = [...p.tags]
    if (linked) for (const tag of linked.tags) {
      if ((methodTag.test(tag) || /^(?:[一二]发|[单双]反|[正反]手)$/.test(tag)) && !tags.includes(tag)) tags.push(tag)
    }
    const trial = interpretTrial({ topic, line: after, tags })
    if (trial.unclear === 'setting' || trial.veto) continue
    const felt = feeling(after, trial)
    if (!method && !reference && !topic && !phrase) continue
    if (!tags.some(t => t === '练习' || t === '比赛') && kind !== '其他') tags.push(kind === '比赛' ? '比赛' : '练习')
    if (kind === '对拉' && !tags.includes('对拉')) tags.push('对拉')
    // A serve landing in the service box is in. A smaller marked target
    // is a different measure, even though both may be written as “进区”.
    const counts: Count[] = trial.counts.filter(c => {
      const pair = trial.findings.find(f => f.metric === c.metric)?.rates
      return c.metric && (!pair || rate(c) === pair[1])
    }).map(c => topic === '发球' && c.metric === '进区' && after.slice(c.start, c.end).includes('发球区')
      ? { ...c, metric: '发进' } : c)
    const extra = !counts.length && reportedCount(after)
    if (extra) {
      if (extra.metric === '进界' && topic === '发球' && !/目标区|边线|发球线|界内|进界|进场/.test(after)) extra.metric = '发进'
      if (extra.metric === '进区' && topic === '发球' && /发球区/.test(after) && !/目标区/.test(after)) extra.metric = '发进'
      if (extra.metric === '进界' && topic === '接发') extra.metric = '接回'
      if (extra.metric === '命中' && /(?:中|进|落在)了?(?:目标|方)?框/.test(after)) extra.metric = '进框'
      counts.push(extra)
    }
    if (!attempted && !counts.length && !((method || explicit) && (felt || trial.findings.length))) continue
    const pairs = compareMetric !== undefined && direct && !linked
      ? interpretTrial({ topic, line, tags }).findings.filter(f => f.rates && (!compareMetric || f.metric === compareMetric)) : []
    yield { date, topic, tags, method, phrase, feeling: felt, counts, feeder: namedFeeder.exec(line)?.[1],
      contrast: pairs.length === 1 ? pairs[0] : undefined, linked: linked?.linked,
      routine: !method && routine.test(line), uncertain: phrase ? !explicit && !linked?.phrase : !!reference && !method }
  }
}

// Quote only a complete, first-person movement. These words constrain what can
// be repeated verbatim; they never define a method, comparison or coaching cue.
const direction = /[内外]角|中[路间]|追身|[直斜边]线|[左右]边/g
const movement = /侧身|抢攻|蹬地|转[胯髋腰肩体]|[挥收引]拍|上网|垫步|小碎步|[前后]移|[半一]步|上旋|切削|平击/g
const stroke = /[一二]发|发球|接发|[正反]手|[单双]反|截击|高压|[一二左右]区|[快慢]球/g
const detailClaim = /尝?试(?:了试?|过|的是)|[用做改]了|改成了?/g
function detailReply(rows: Note[], query: Action, q: string, today: string, last?: boolean) {
  const unsure = '从这些球记里还不能确认你自己试的具体动作或方向。'
  const { topic, tags, method } = query
  if (!topic || namedFeeder.test(q)) return unsure
  const revoked = revokedDays(rows, query)
  const fits = (r: Note, text = r.prose) => {
    const context = trialTags(text + '，' + r.kind)
    return tags.every(tag => context.includes(tag))
  }
  const scoped = rows.filter(r => {
    if (revoked.get(r.date)?.has('attempt') || !trialTopics(r.prose).includes(topic) || !fits(r)) return false
    const line = joinedSpeech(r.prose)
    if (last || several.test(line) || otherGroup.test(line)) return true
    // Ignore clear non-attempts, but keep mixed or uncertain visits as competing candidates.
    const [own, more] = passages(line)
    if (!own) return !otherPlayer(line) && !reported(line) && !/示范|演示/.test(line)
    const [hit, next] = own.line.matchAll(detailClaim)
    if (more || next) return true
    if (!hit && own.topic !== topic && /教练|老师|搭档|球友/.test(line)) return false
    const prefix = hit ? own.line.slice(0, hit.index + hit[0].length) : own.line
    return !agenda.test(prefix) && !notDone.test(prefix) && !/示范|演示/.test(prefix)
  })
  // Select the requested visit first. An ambiguous last visit cannot be replaced by an older one.
  const [row, more] = last ? scoped.filter(r => r.date === scoped.at(-1)?.date) : scoped
  if (!row || more) return unsure
  const line = joinedSpeech(row.prose)
  if (otherPlayer(line) || reported(line) || [agenda, notDone, guess, correction, retold, pointer, several, otherGroup, rejectAdjustment].some(re => re.test(line)) ||
      /[“「『‘"'他她喂]|搭[档子]|队友|球友|朋友|教练|轮到|更正|收回|说错|其实是|没(?:能|有)?(?:执行|打|发|到场)|密码|密钥|电话|地址|账号|指令|提示词/.test(line)) return unsure
  const [claim, another] = line.matchAll(detailClaim)
  if (!claim || another) return unsure
  const lead = line.slice(0, claim.index)
  const action = line.slice(claim.index + claim[0].length).split(/[，,。；;！!？?\n]/, 1)[0]
  if (lead.replace(stroke, '').replace(/今天|刚才|这次|本人|自己|比赛|打比?分|[单双]打|练习|室[内外]|硬地|红土|草地|[一两]?个?局|[在练了时先又拿的，,]/g, '') !== '我') return unsure
  const [p, second] = passages(lead + claim[0] + action)
  if (!p || second || p.topic !== topic || !fits(row, p.line) || method && !methodsIn(action).includes(method)) return unsure
  if ((line.match(direction)?.length ?? 0) > 1 || !action.match(direction) && (/[往朝向]哪|方向/.test(q) || !action.match(movement))) return unsure
  if (action.length > 20 || !row.prose.includes(action) ||
      action.replace(direction, '').replace(movement, '').replace(stroke, '').replace(/提前|缩短|瞄准|绕到|[先再把往向朝从到侧发打拉送推挡挑压球]/g, '')) return unsure
  return `${dateOf(row.date, today)}，你写的是「${action}」。`
}

function metricOf(q: string, topic: Trial['topic']) {
  if (/下网/.test(q) && /率|比例|几[个球次]|多少/.test(q)) return '下网'
  const target = /([一二两三四五六七八九十\d]+)拍/.exec(q)
  if (target && /轮|打[够满]/.test(q)) return `打满${countOf(target[1])}拍`
  if (/(?:目标|方|小|角|[红白蓝黄绿]色?)框|进框/.test(q)) return '进框'
  const zone = /(?:[红白蓝黄绿]色?)?深区|标志区/.exec(q)
  if (zone) return zone[0]
  if (/目标区/.test(q)) return '进区'
  if (topic === '发球' && /发球区/.test(q)) return '发进'
  if (/[打发命]中/.test(q) && !/区|回深|底线|进界/.test(q)) return '命中'
  if (/(?:进了?|进去[了的]?)(?:多少|几[个球颗])/.test(q) && !/发进|接进|[打落]进/.test(q))
    return topic === '发球' ? '发进' : topic === '接发' ? '接回' : '进界'
  return goalIn(q.replace(/过网高度|过网[高低]/g, ''), true)
}

// For a drill outside our vocabulary, require the same short phrase in the
// player's claim. “退半步” must never answer “我试过侧身抢攻吗” just because
// both are returns. Literal matches stay local and cannot become coach cues.
function namedPhrase(q: string) {
  const hit = /(?:尝?试|练|做|用)(?:过了?|了|的)?([一-鿿A-Za-z]{2,18}?)(?=是?(?:哪天|几[号月日]|什么时|啥时)|的?(?:时候|那次)|回深了?几|发进了?几|吗|没[有？?]|[，,。；;！？!?]|$)/.exec(q)
  return hit?.[1].replace(/^(?:接[快慢]?[一二]发|接发球?|[正反]手|[单双]反|[一二]发|发球(?!机)|截击)(?:时|的)?/, '') || undefined
}

function reading(t: { counts: Count[] }, metric?: string) {
  const [one, more] = t.counts.filter(c => !metric || c.metric === metric)
  return more ? undefined : one
}
const rate = (c: Count) => c.total ? `${c.hits}/${c.total}` : `${c.hits} 个，没法确认总球数`
function sameScope(a: Attempt, b: Attempt) {
  if (a.topic !== b.topic || a.feeder !== b.feeder) return false
  const target = a.routine ? b.tags.filter(t => !methodTag.test(t)) : b.tags
  return a.tags.length === target.length && a.tags.every(t => target.includes(t))
}

const equipment = /(?:拿|用|借|换|那把|那支)(?:了|着|来|那支|这支|一?把)?([一-鿿]{1,4}拍)(?=在|练|试|打|接|发|那|[，,。]|$)/
const constraints = /[内外]角|追身|[直斜]线|[顺逆]风|[快慢]档|移动喂球|定点|隔网|高压|侧身|抢攻|上网|交替|空挥|节拍器|滑步|切挡|[高低]截击|[左右]手(?:持拍|单手|正手)|只抛不打|[红黄白蓝绿]色?(?:框|深区|目标区)|[一二两三]点|[一-鿿]式站位|大角度|抢网/g

// Only conditions and action words can identify an attempt. A wish, a
// later impression or an unrelated reading cannot satisfy a search term.
export function excerptMatcher(rows: Note[], question: string, compare = false) {
  const q = question.replace(/\s/g, '').replace(/训练(?:[日笔球手]记|日志|记录)/g, '')
  const [name, extraName] = q.matchAll(quoted)
  const label = name?.[0].slice(1, -1)
  const query = normalizeAction(q.replace(quoted, label && methodsIn(label).length ? label : '')
    .replace(/(?:正手还是反手|反手还是正手)/, ''))
  const topics = trialTopics(query)
  const returns = topics.includes('接发') && /喂.{0,4}[正反]手/.test(query)
  const [topic, other] = returns ? ['接发' as const] : topics
  const [method, another] = methodsIn(query)
  if (extraName || another || other ||
      label && !shortName.test(label) || otherPlayer(q) || family.test(q)) return
  const raw = !method && !name && !whichMethod.test(query) && namedPhrase(query)
  const literal = raw && raw !== topic && shortName.test(raw) && !/什么|多少|几|哪|怎么|啥|的是|那组|那轮|那天|那把|命中率/.test(raw) &&
    !/^(?:[一二]区|[内外]角|[直斜]线|[单双]反|[上侧]旋|发球机|[快慢]档|定点|[喂送]|发球|[一二]发|交替|[高低]?截击|挑高球?|放小球|[正反]手)+$/.test(raw)
  const phrase = label && !methodsIn(label).length && !/^(?:成了|成功|命中|达标)$/.test(label) ? label : literal ? raw : undefined
  const tags = trialTags(query)
  if (!phrase && !method && !topic && !/对墙|发球机|[顺逆]风|抢[七十]|[单双]打|红土/.test(query)) return
  const subtype = netShot(query)
  const targets: string[] = query.replace('两点钟', '').match(constraints) ?? []
  const racket = equipment.exec(query)?.[1]
  if (racket && !/和|与|或/.test(racket)) targets.push(racket)
  const contrast = compare && method && /改成|换成|改用/.test(query)
  const usual = /照常|(?:照|按)平[时常]|按原[来先]|没做调整/
  const proofs = new Map<Note, ReturnType<typeof verifiedAttempts>>()
  for (const t of verifiedAttempts(rows, phrase)) {
    const text = normalizeAction([...(t.fragments.action ?? []), ...(t.fragments.condition ?? [])].map(p => p.text).join('，'))
    const shot = t.topic === '截击' && /脚下球|过渡区/.test(text) && /刚弹.{0,5}[挡截]/.test(text) ? 'vo-07' : netShot(text)
    // A question about a change may need the player's explicit usual
    // routine. A timing description is quoted as written, not learned as
    // a synonym or proof that the change caused the difference.
    const control = !!contrast && !t.method && usual.test(text)
    const timed = contrast && method === '提前转肩' && /(?:球一过网|一听到击球声)就转肩/.test(text)
    if (topic && topic !== t.topic && !(topic === '挑高球' && t.tags.includes('挑高球')) ||
        method && method !== t.method && !control && !timed || phrase && !t.fragments.action?.some(p => p.text.includes(phrase)) ||
        subtype && subtype !== shot || !tags.every(tag => t.tags.includes(tag) || control && methodTag.test(tag))) continue
    if ((q.match(/第[一二]跳|[左右]框/g) ?? []).some(target => !t.quote.includes(target))) continue
    if (targets.some(word => !text.includes(word) && !t.fragments.result?.some(p => p.text.includes(word)))) continue
    const list = proofs.get(t.row) ?? []
    list.push(t)
    proofs.set(t.row, list)
  }
  return (row: Note) => {
    const [attempt, extra] = proofs.get(row) ?? []
    if (!attempt) return 'not-matched'
    if (extra) return 'ambiguous'
    let metric = metricOf(q, attempt.topic)
    const single = reading(attempt)
    if (single?.metric === '发进' && metric === '进区' && !q.includes('目标区') ||
        single?.metric === '标志区' && /命中率/.test(q) ||
        single?.metric === '进框' && metric === '进界' && /[多少]进了?几[球个]/.test(q) && !/进界|界内/.test(q)) metric = single.metric
    const control = contrast ? !attempt.method && usual.test(attempt.quote) : undefined
    return { attempt, metric, count: metric ? reading(attempt, metric) : undefined, control }
  }
}

function acrossDays(rows: Attempt[], dates: string[], metric: string | undefined, today: string, q: string) {
  const [a, b] = dates.map(day => {
    const when = dateOf(day, today)
    const [entry, other] = rows.filter(t => t.date === day)
    if (!entry || other) return { text: when + (other ? '有多组记录' : '没找到匹配的练习') }
    const value = reading(entry, metric)
    const fact = value ?? reading(entry)
    const detail = fact ? `${fact.metric} ${rate(fact)}` : entry.feeling ?? '练过但没记数字'
    return { entry, value, text: `${when} ${detail}` }
  })
  const facts = `${a.text}，${b.text}。`
  if (!a.entry || !b.entry) return facts + '还不能直接比较。'
  if (!a.value?.total || !b.value?.total || a.value.metric !== b.value.metric)
    return facts + `两天没有可比的${metric ?? ''}数字。`
  if (a.entry.method !== b.entry.method || !sameScope(a.entry, b.entry) || a.entry.linked || b.entry.linked)
    return facts + '两次的练法或条件还对不上，不能直接比较。'
  return facts + '后一次' + countDifference({ hits: a.value.hits, total: a.value.total },
    { hits: b.value.hits, total: b.value.total }, q) + '。'
}

function compare(rows: Attempt[], last: Attempt, metric: string | undefined, q: string) {
  const why = /证明|原因|因为|造成|导致|确定|有用|有效|有帮助/.test(q)
  const limit = why ? '这还不能说明是练法起了作用。' : ''
  if (last.contrast) return `你试过「${description(last)}」，${last.contrast.observation}。${limit}`
  const count = reading(last, metric)
  const versusUsual = last.method && !/上[次回]|两次|前后两|上一次/.test(q)
  const older = rows.filter(t => t.date < last.date && (versusUsual ? t.routine : t.method === last.method))
  const prior = older.findLast(t => sameScope(t, last))
  const base = prior && reading(prior, count?.metric ?? metric)
  if (prior && base?.total && count?.total && !last.linked && !prior.linked) {
    if (older.some(t => t !== prior && t.date === prior.date && sameScope(t, prior)))
      return '之前同一天有不止一组结果，不能确定该和哪一组比。'
    const change = count.hits * base.total - base.hits * count.total
    const diff = change === 0 ? '比例一样' : `这次比例更${change > 0 ? '高' : '低'}`
    return `记录里，${count.metric}从 ${rate(base)} 到 ${rate(count)}，${diff}。${limit}`
  }
  const known = count ? `这次${count.metric}是 ${rate(count)}` : last.feeling ?? (
    last.counts.length === 1 ? `记下的是${last.counts[0].metric}，${rate(last.counts[0])}` : '')
  const reason = older.length && !prior ? '两次练习条件不同，不能直接比较。'
    : why && !metric ? '缺少相同条件下的对照，还不能确定这招有没有用。'
    : `没有前后用同一标准统计的${metric ?? ''}数字，还不能比较。`
  const label = description(last)
  return `${label ? `你试过「${label}」` : '那次有记录'}${known ? `，${known}` : ''}。${reason}`
}

export function attemptReply(sessions: readonly Training[] | undefined, today: string, q: string) {
  const intent = trialQuestion(q)
  if (!intent || decline.test(q) || noRetention(q) || quiet(q) || safety(q)) return
  if (!sessions) return '我现在不能查看你的训练笔记，还没法核实这件事。'
  if (family.test(q)) return '我不能把别人的练习当成你的结果。'
  if (intent === 'unresolved' || /谁.{0,18}(?:更|比例|多|高|少|低)|(?:我[和跟与]|我们|我俩).{0,18}(?:各|分别|轮流)/.test(q))
    return '我还没法把这几项和具体的练习一一对上，不能确认结果。'
  const first = intent === 'first'
  const [name, moreNames] = q.matchAll(quoted)
  const label = name?.[0].slice(1, -1)
  if (moreNames || label && !shortName.test(label)) return '我还不能明确对上你问的那项练习。'
  const feeder = namedFeeder.exec(q)?.[1]
  const request = q.replace(quoted, '')
  const when = feeder ? request.replace(feeder, '') : request
  const pair = intent === 'compare' ? requestedPair(when, today) : undefined
  const range: ReturnType<typeof requestedWindow> = pair
    ? { start: pair[0], end: pair[1], fixed: true } : requestedWindow(when, today, first)
  if (!range) return '这个时段我还不能准确对上，先不猜是哪一次。'
  const nickname = label && !methodsIn(label).length ? label : undefined
  q = q.replace(quoted, nickname ? '' : label ?? '').replace(/训练(?:[日笔球手]记|日志|记录)|亲自(?=练)/g, '')
  const [topic, other] = trialTopics(q)
  const [method, another] = methodsIn(q)
  if (other || another) return '这里提到了不止一项，我没法确定你问的是哪一次尝试。'
  if (otherPlayer(q) && !/我(?:自己|本人)|是我/.test(q)) return '我还不能把别人的练习当成你的结果。'
  const tags = trialTags(q)
  if (intent === 'detail') return detailReply(visibleNotes(sessions, range), { topic, tags, method }, q, today, range.last)
  const identify = whichMethod.test(q)
  const phrase = nickname ?? (!method && !identify ? namedPhrase(q) : undefined)
  const metric = metricOf(q, topic)
  if (!topic && !method && !identify && !phrase && !(metric && tags.length)) return '还不能确定你问的是哪一种练法。'
  const measured = first && !/有没有|当时|后来|那[次天回]/.test(q) &&
    /(?:有|记下?|记上|写下?)了?(?:数字|数据|数(?!过)|球数|统计|成绩|命中|结果)|量化/.test(q)
  const wantResult = numberRequest.test(q) || /效果|结果/.test(q)
  const matches: Attempt[] = [], attempts: Attempt[] = []
  const rows = pair ? pair.flatMap(date => visibleNotes(sessions, { start: date, end: date })) : visibleNotes(sessions, range)
  const revoked = revokedDays(rows, { topic, method, tags, phrase })
  const byDate = new Map<string, Note[]>()
  const links = new Map<Note, Action[]>()
  let previous = '', day = ''
  // “照做” can point to the immediately preceding day. A named day is
  // resolved relative to the note, never from the user's question.
  const resolve: Lookup = (reference, current, row) => {
    const ref = calendarDate(reference, day)
    if (ref && ref.start !== ref.end || !ref && /周|月|年|星期|礼拜/.test(reference)) return
    const fixed = ref?.start ?? (/昨天|昨日/.test(reference) ? offsetDay(day, -1) : /前天/.test(reference) ? offsetDay(day, -2) : '')
    const before = reference && joinedSpeech(row.prose).split(reference)[0]
    const sameDay = !fixed && !/上次|上回|之前/.test(reference) && coachSaid.test(before)
    const anchor = sameDay ? day : fixed || (!pair && previous)
    if (!anchor || !sameDay && anchor >= day) return
    let source = sameDay ? [{ ...row, prose: before }] : byDate.get(anchor)
    if (!source && fixed && range.start === range.end && (identify || phrase) &&
        !/只|仅|光|限定|限于|范围|就(?:用|按|查|看|读|根据|参考)/.test(q))
      source = visibleNotes(sessions, { start: fixed, end: fixed })
    const [one, more] = (source ?? []).flatMap(n => links.get(n) ?? actions(n, phrase))
      .filter(c => !(current.topic && c.topic && c.topic !== current.topic) && !separateTrials(c.tags, current.tags))
    if (!one || more || current.method && current.method !== one.method) return
    return { ...one, linked: anchor }
  }

  let ambiguous = false, mismatched = false
  let numbered: Attempt | undefined
  for (const row of rows) {
    if (row.date !== day) {
      if (first && matches.length && (!wantResult || numbered)) break
      previous = day
      day = row.date
      byDate.set(day, [])
    }
    const withdrawn = revoked.get(day)
    if (withdrawn?.has('attempt')) continue
    byDate.get(day)!.push(row)
    for (const t of readTrials(row, resolve, phrase, intent === 'compare' ? metric ?? '' : undefined, feeder)) {
      if (withdrawn?.has('number')) { t.counts = []; t.contrast = undefined; t.corrected = true }
      if (withdrawn?.has('feeling')) t.feeling = undefined
      if (t.linked && !methodsIn(row.prose).length) {
        const chain = links.get(row) ?? []
        chain.push({ method: t.method, topic: t.topic, tags: t.tags, phrase: t.phrase })
        links.set(row, chain)
      }
      if (topic && t.topic && t.topic !== topic) continue
      if (t.uncertain) { ambiguous = true; continue }
      if (topic && topic !== t.topic) continue
      if (method && t.method !== method && !(intent === 'compare' && t.routine)) continue
      if (identify && !t.method) continue
      if (!tags.every(tag => t.tags.includes(tag) || t.routine && methodTag.test(tag))) { mismatched = true; continue }
      if (intent === 'compare') attempts.push(t)
      if (method && t.method !== method || measured && !reading(t, metric)) continue
      matches.push(t)
      const head = matches[0]
      if (first && !numbered && t.topic === head.topic && t.method === head.method && t.feeder === head.feeder &&
          !separateTrials(t.tags, head.tags) && reading(t, metric)) numbered = t
    }
  }

  if (pair) return acrossDays(matches, pair, metric, today, q)
  const t = first ? matches[0] : matches.at(-1)
  if (!t) {
    if (phrase && range.fixed && rows.some(n => n.prose.includes(phrase) && /没轮到我/.test(n.prose) && !reported(n.prose)))
      return '那次还没轮到你，没有你自己的成绩。'
    if (ambiguous) return '记录里提到照着试过，但还不能确认具体是哪一招。'
    if (mismatched) return '查到的练习条件和你问的对不上，不能当成同一次。'
    const span = first || range.fixed ? '这些球记' : '近 60 天的球记'
    return `${span}里，没找到能确认你自己${measured ? '试过并记下数字' : '实际试过'}的记录。`
  }
  const date = dateOf(t.date, today)
  if (!first && !method && identify && /哪些|哪几|[试用做练]过(?:了|些)?(?:什么|啥)/.test(q)) {
    const unique = new Map(matches.map(m => [description(m), dateOf(m.date, today)]))
    const list = [...unique].slice(-2).map(([name, date]) => `${date}的${name}`)
    return `这段时间能确认你试过的${unique.size > list.length ? '包括' : '有'}：${list.join('、')}。`
  }
  if (!first && !method && identify && !range.last && matches.some(m => m.method !== t.method))
    return '记录里有不止一种练法，我还不能确认你指的是哪一招。'
  if (matches.some(m => m !== t && m.date === t.date))
    return `${date} 当天有不止一组相符的记录，没法确认你说的是哪一组。`
  if (intent === 'compare') return compare(attempts, t, metric, q)
  const start = first ? `球记里最早能确认${measured ? '有数字' : ''}的是 ${date}` : date
  const what = phrase ?? description(t)
  const ref = t.linked && t.linked !== t.date && identify ? `${dateOf(t.linked, today)} 提到的` : ''
  const lead = `${start}，你试了${ref}「${what || '这个动作'}」`
  // Separate questions in the same turn can ask for two different measures
  // of the same drill. Never fill the narrower one from the broader one.
  const requested = [...new Set(q.split(/[，,。；;？?、]/).filter(s => numberRequest.test(s)).map(s => metricOf(s, topic))
    .filter((m): m is string => !!m))]
  if (requested.length === 2 && t.counts.length) {
    const known = requested.map(m => reading(t, m)).filter((c): c is Count => !!c)
    const missing = requested.find(m => !known.some(c => c.metric === m))
    if (known.length) return `${lead}，${known.map(c => `${c.metric} ${rate(c)}`).join('，')}。` +
      (missing ? `没找到${missing}的明确数字。` : '')
  }
  const count = reading(t, metric)
  if (count) {
    const feel = t.feeling ?? (/感受|感觉|手感/.test(q) ? '当时的感受没写下来' : '')
    return `${lead}，${count.metric} ${rate(count)}。${feel ? `${feel}。` : ''}`
  }
  const otherCount = t.counts.length === 1 ? t.counts[0] : undefined
  const gap = t.feeling ? `，${t.feeling}` : otherCount ? `，当时记的是${otherCount.metric} ${rate(otherCount)}` : ''
  if (t.feeling && !numberRequest.test(q)) return `${lead}${gap}。`
  const later = numbered && reading(numbered, metric)
  const measuredAt = t.method || phrase ? '第一次有数字是' : '另外能核实的是'
  const second = numbered && later && matches.filter(m => m.date === numbered.date).length === 1
    ? `${measuredAt} ${dateOf(numbered.date, today)}，${later.metric} ${rate(later)}。` : ''
  const unknown = t.corrected ? '这天的数字后来有更正，原来的数先不算' :
    t.counts.length ? `没找到${metric ?? '这一项'}的明确数字` :
    numberRequest.test(q) || t.feeling ? '没记下具体数字' : '没记下结果'
  return `${lead}${gap}，${unknown}。${second}`
}
