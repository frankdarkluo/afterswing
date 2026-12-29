import { focuses, focusByName, type Situation } from '../coaching/planCatalog.ts'
import { countOf } from '../feedback/results.ts'
import { coachSaid, diaryProse, joinedSpeech, otherPlayer, reported } from '../feedback/subjects.ts'
import { statedFeeling, trialTopics } from '../feedback/trials.ts'
import { withholdFromPack } from '../memory/planContext.ts'
import { memorySuggestion } from '../coaching/planText.ts'
import { runGroups, runItem, serveFor, type RunItem } from './planRuns.ts'

const aliases: Record<string, string> = { 一发: '一发入区', 二发: '二发入区', 抛球: '发球抛球' }
const names = [...focuses.map(f => f.label), ...Object.keys(aliases)].sort((a, b) => b.length - a.length).join('|')
const number = '(?:[0-9０-９]{1,4}|[零〇一二两俩三仨四五六七八九十百]{1,5})'
const next = new RegExp(`[，,](?=(?:接着|然后|我|又|还){0,2}(?:${names}|感觉|手感|觉得))`)
const title = new RegExp(`^(?:今天|今日|刚才|这次|我|接着|然后|还|又){0,4}(?:练了|打了|做了)?(${names})[，,：:]?` +
  '(对拉|喂球|定点喂球|移动喂球|发球机|对墙|自练|比赛)?(?:练习了|练了|打了|发了|做了|试了|练过|打过)?[，,]?(?:一共|总共|共)?(.+)$')
const volume = new RegExp(`^(?:(${number})(?:组[，,]?(?:每组(?:[打发做]了?)?|各|[×xX*])|[×xX*]))?(${number})(个球?|球|发|次|轮)?(.*)$`)
const landing = new RegExp(`^[，,]?(?:(最后|前|后|其中)(${number})(?:个球?|球|发)[，,]?)?发?进(?:界|发球区)?了?(${number})(?:个球?|球|发)?$`)
const uncertain = /[？?“”「」『』"]|目标|下次|打算|计划|明天|如果|要是|可能|大概|差不多|记错|写错|说错|记不清|不确定|不是|并非|没练|没打|没做|没说|没提|比分|视频|秒钟/

function practice(line: string) {
  const match = title.exec(line)
  if (!match) return
  const [, name, where, body] = match
  const focus = aliases[name] ?? name
  const { unit } = focusByName(focus)
  const situation = where as Situation | undefined
  const serve = serveFor(focus)
  let item: RunItem = { focus, situation, status: '练过' }
  let summary = '练过，没数'
  let last = false
  const count = volume.exec(body)
  if (count) {
    const [, groups, amount, measure, tail] = count
    if ((!measure && (!groups || unit !== '球')) || (measure && measure !== unit &&
        !(['个', '个球'].includes(measure) && unit === '球') && !(serve && measure === '发'))) return
    const sets = groups ? countOf(groups) : 1
    const reps = countOf(amount), actual = sets * reps
    item = { ...item, status: '调整', actual, sets, reps }
    summary = `${groups ? `${sets} 组 × ` : ''}${reps} ${unit}`
    if (tail) {
      const score = landing.exec(tail)
      if (!score || !serve) return
      const [, part, size, made] = score
      const counted = size ? countOf(size) : actual
      const hits = countOf(made)
      item.serves = [{ type: serve, counted, hits }]
      last = part === '最后' || part === '后'
      summary += `，${part ? `${part} ${counted} 球` : ''}进 ${hits} 球`
    }
  } else if (!/^(?:但)?没(?:有)?(?:数|记)(?:球数?)?了?$/.test(body) || !/(?:练|打|做|试)[了过]/.test(line)) return
  if (!runItem.safeParse(item).success) return
  const { blocks, practiced } = runGroups([item])
  // In “最后十个进了七个” the earlier balls are unscored, not seven hits out of the full session.
  if (last) blocks.reverse()
  return { blocks, practiced, line: [name, situation, summary].filter(Boolean).join(' · ') }
}

function prose(text: string) {
  const body = diaryProse(text).trim()
  return body && body.length <= 4000 && !withholdFromPack(body) ? joinedSpeech(body).replace(/([，,])\n+/g, '$1') : ''
}

// Match compact, finished statements, not numbers found anywhere in a diary.
// A candidate has no date, owner or original text and cannot save itself.
export function trainingCandidate(text: string) {
  const rows = []
  for (const sentence of prose(text).split(/[。；;！!\n]/)) {
    if (!sentence || uncertain.test(sentence) || otherPlayer(sentence) || reported(sentence)) continue
    for (const line of sentence.split(next)) {
      const row = practice(line)
      if (!row) break
      rows.push(row)
    }
  }
  if (!rows.length || rows.length > 8) return
  return { lines: rows.map(r => r.line), blocks: rows.flatMap(r => r.blocks), practiced: rows.flatMap(r => r.practiced) }
}

type Feedback = { type: '个人感受' | '教练反馈'; focus: string; text: string }
const named = new RegExp(`(?:${names})(?!力)`, 'g')
function topic(line: string, previous: string | undefined, defaults: string[]) {
  const explicit = [...new Set((line.match(named) ?? []).map(n => aliases[n] ?? n))]
  const topics = trialTopics(line)
  if (topics.length > 1 || explicit.length > 1) return
  const matches = (f: string) => (!topics.length || f.includes(topics[0]) || focusByName(f).category.startsWith(topics[0])) &&
    !(/单手?反/.test(line) && f.startsWith('双反')) && !(/双手?反/.test(line) && f.startsWith('单反'))
  if (explicit.length) return matches(explicit[0]) ? explicit[0] : undefined
  if (previous && matches(previous)) return previous
  const choices = defaults.filter(matches)
  return choices.length === 1 ? choices[0] : undefined
}

const assistant = /AI|ChatGPT|GPT|Claude|Gemini|Grok|DeepSeek|Kimi|模型|助手|机器人|人工智能|智能体|豆包|千问/i
const coachIntro = /(?:教练|老师)(?:跟我|对我|的)?(?:说|讲|提醒|强调|建议|指出|认为|觉得|告诉我|反馈|评价|点评|意见是|判断)/
const coachLead = new RegExp(`${coachIntro.source}[：:]?$`)
const personal = /^(?:但(?:是)?|可(?:是)?|而|不过)?我(?:自己|本人|倒|却|还是|实际)?(?:觉得|感觉|试了|认为|体会|打起来|的感受)/

// A hint for the editable source selector. Never infer a rating from it.
export function suggestedSource(text: string) {
  const line = text.normalize('NFKC').replace(/\s+/g, '')
  if (assistant.test(line)) return 'AI 假设'
  if (coachSaid.test(line) || coachIntro.test(line) || /(?:教练|老师):/.test(line)) return '教练反馈'
  return '个人感受'
}

// A comma after a speaker isn't a change of speaker. A quote is only a
// suggestion for the player to check, never a rating of a method.
export function feedbackCandidates(text: string, defaults: string[] = []): Feedback[] {
  let choices = focuses.filter(f => defaults.includes(f.label)).map(f => f.label)
  const result: Feedback[] = []
  let focus: string | undefined
  for (const sentence of prose(text).split(/[。；;！!\n]/)) {
    if (!sentence) continue
    if (uncertain.test(sentence) ||
        /换[成用到]?[左右]手|改用[左右]手|[他她]|搭档|朋友|队友|球友|同伴|对手|旁观|转述|联系方式|电话|账号|住址|微信|密码|密钥|邮箱|身份证/.test(sentence)) {
      focus = undefined
      choices = []
      continue
    }
    const clauses = sentence.split(/([，,])/)
    let speaker: 'player' | 'coach' | 'unknown' = 'player'
    for (let i = 0; i < clauses.length; i += 2) {
      let line = clauses[i]
      if (coachLead.test(line) && clauses[i + 2]) {
        line += clauses[i + 1] + clauses[i + 2]
        i += 2
      }
      const source = suggestedSource(line)
      if (source === 'AI 假设' || /据说|听说|有人说|网上说|别人说/.test(line)) {
        speaker = 'unknown'
        focus = topic(line, focus, choices)
        continue
      }
      const coach = source === '教练反馈'
      if (coach) speaker = 'coach'
      else if (/教练|老师/.test(line)) speaker = 'unknown'
      else if (personal.test(line) || (speaker === 'coach' && /(?:之后|以后)(?:舒服|轻松|省力)多了$/.test(line))) speaker = 'player'
      if (!coach && speaker !== 'player') {
        // A quoted clause can change the subject without becoming a personal observation.
        focus = topic(line, focus, choices)
        continue
      }
      if (!coach && (otherPlayer(line) || reported(line))) { focus = undefined; choices = []; break }
      focus = topic(line, focus, choices)
      if (!focus) {
        if (trialTopics(line).length) choices = []
        continue
      }
      if (coach ? line.replace(coachSaid, '').length < 2 : !statedFeeling(line) && !/更稳了|顺多了|有帮助|没帮助/.test(line)) continue
      const row: Feedback = { type: coach ? '教练反馈' : '个人感受', focus, text: line }
      if (memorySuggestion.safeParse(row).success && !result.some(r => r.focus === focus && r.type === row.type && r.text === line))
        result.push(row)
      if (result.length === 8) return result
    }
  }
  return result
}
