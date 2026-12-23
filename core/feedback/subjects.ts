import { netShot, tactics } from '../coaching/questions.ts'
import { labelReturns, serveReturn, setTerm } from './context.mjs'
import { playerBoundary } from './intent.mjs'

// A private read, not a new coaching turn. Use the current text, not rawText (the pre-edit original).
const subjects = {
  反手: /反[手拍]|[单双]反/, 正手: /正[手拍]/, 发球: /发球(?![线区])|[一二]发(?!力)|抛球|双误/,
  截击: /截击|截球|截放|半凌空/, 放小球: /放小球|放短|搓[小短]球/, 接发: serveReturn, 战术: tactics,
}
export type DiaryTopic = keyof typeof subjects
export const topics = Object.keys(subjects) as DiaryTopic[]
export const comparison = new RegExp(String.raw`^对照(\d{4}-\d\d-\d\d)和(\d{4}-\d\d-\d\d)的(${topics.join('|')})笔记[。？?]?$`)
// A video mark can contain several sentences. Exclude the whole line before matching or quoting.
export const diaryProse = (text: string) => text.replace(/^[^\S\r\n]*视频[^\S\r\n]*·.*$/gm, '')
// A new line after “他说：” is still part of the reported speech.
export const joinedSpeech = (body: string) => body.replace(/[^\S\n]/g, '').replace(/([：:说讲])\n+/g, '$1')

// Scope the overlap to one clause. A later drop shot need not be a drop volley.
export function mentions(part: string, tag: DiaryTopic) {
  if (tag === '发球' || tag === '反手' || tag === '正手') part = labelReturns(part)
  if (tag === '截击' || tag === '放小球') {
    if (netShot(part) === 'vo-06') return tag === '截击'
  } else if (tag === '反手' || tag === '正手') {
    if (tactics.test(part)) return false
    part = part.replace(/[正反][手拍]的?(?=网前|半?截[击球放]|放小球|放短)|(?:网前|截击)[正反][手拍]/g, '')
  }
  return subjects[tag].test(part)
}

export function diaryTopics(text: string): DiaryTopic[] {
  const parts = diaryProse(text).split(/[，,。；;！？!?\n]/)
  return topics.filter(t => parts.some(part => mentions(part, t)))
}

export const coachSaid = /(?:教练|老师)[^没未不，。；]{0,10}(?:说|讲|提醒|让我|要求|强调|建议|告诉|提过|指出)/
export const reported = (s: string) => coachSaid.test(s) || /(?:球友|搭档|朋友)(?:说|建议|觉得)/.test(s)
const theirPlay = new RegExp(`(?:${setTerm.source}|到了网前|比赛时)[他她](?:自己|的|脚|步|移|引|转|正|反|发|截|放)`)
// “我搭档反手跟不上” isn't “我和搭档对拉，反手跟不上”.
export function otherPlayer(text: string) {
  if (playerBoundary(text)) return true
  if (/(?:^|[，,。；;]|今天|刚才|这次|看[到见着了]?|记得|轮到|场上|另一[名个位]|其他)(?:[阿老小](?!球|是|在|打|练|碎步|臂|腿)[一-鿿]|我(?:弟|哥|姐|妹|爸|妈|对象)|搭档|球友|朋友)(?=自己|[先刚也又最]|今[天晚]|这[回次]|第[一二三]|试|[练打做用玩]|的?(?:[一二]发|[正反]手|发球|接|截|改成))/.test(text)) return true
  if (/(?:给|帮|替|为)(?:我?的?搭[档子]|队友|球友|朋友|学员|[他她]|[阿老小][一-鿿])(?:在|练|[正反]手)?(?:喂|[送发]球|数球|记成绩)/.test(text)) return true
  if (/旁观|观战|我没参与|隔壁[^。]{0,12}(?:球场|那组|双误|失误)|(?:的|全|都)是[^，。]{0,7}(?:那位|对面|对手|队友|别人|搭档)/.test(text)) return true
  if (/(?:对方|对面|对手|队友)(?:的|刚才|总是|这次|又|也){0,3}(?:正手|反手|双打中路|发球(?![线区])|[一二]发|双误|放小球|放短|截击|变线)/.test(labelReturns(text))) return true
  if (theirPlay.test(text) || /(?:他|她|球友|搭档|队友|朋友|对手)(?:跟我说|告诉我|说自己)|不是我(?:的)?[。！!，,；;]?$/.test(text)) return true
  return /(?:^|[，。；！？,;!?\s]|我|帮|替|问|是|关于|[今昨]天|刚才|最近)(?:的)?(?:球友|搭档|队友|朋友|对手|别人|同学|教练|老师|哥{1,2}|姐{1,2}|弟{1,2}|妹{1,2}|[他她])(?:的|说|觉得|自己|也|先|[单双正反]手?|练|试|做|打|接|截|脚步|步法|上场|这|今|昨|又|最|第|最近|腰|手腕|膝盖)/.test(text)
}
