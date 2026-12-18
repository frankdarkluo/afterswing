import { lessons, type Topic } from './homeLessons.ts'

// Suggestions are written locally. Even when a note contains names or locations,
// only these editable, public questions can make it into the composer.
export const prompts: Record<Topic, string> = {
  rally: '正手对拉怎么打得又深又稳？',
  serve: '二发紧张时，怎么减少双误？',
  recover: '打完一拍，怎么判断该回到哪里？',
  backhand: '遇到深球，双反怎么提前准备？',
  volley: '网前截击，怎样缩短引拍？',
  adjust: '快到球跟前，最后两步怎么调？',
  toss: '发球抛球不稳，可以怎么练？',
  return: '接一发来不及，怎么借力挡回去？',
  drop: '放小球时，怎么让球落得更近？',
  smash: '打高压时，怎么找准击球点？',
  slice: '怎么让反手切削低一点？',
  grip: '正手握拍，怎样才算够放松？',
  spin: '正手怎么打出有弧线的上旋？',
  around: '侧身打正手，怎么留出挥拍空间？',
  loop: '双反引拍怎么做得更紧凑？',
  high: '遇到反手高球，怎样站稳打回去？',
  lob: '正手挑高总落得浅，怎么把球送到对手身后？',
  brush: '二发怎样刷出上旋？',
  balance: '发球落地后，怎样保持平衡？',
  block: '截击时，怎么让拍面更稳定？',
  start: '分腿垫步后，怎样更快迈出第一步？',
  cross: '离球很远，什么时候用交叉步？',
  low: '正手遇到低球，怎样避免下网？',
  reset: '截击后，怎么准备下一拍？',
}

// These are different strokes, not just alternative wordings of a standard volley.
export const courtQuestions: Record<string, string> = {
  'dr-01': '放小球总被看穿，怎么准备？',
  'dr-02': '放小球时，怎样稳住拍面？',
  'dr-03': '放小球的击球点太靠后，怎么调整？',
  'vo-02': '截击的击球点太靠后，怎么调整？',
  'vo-04': '截击时脚停住等球，怎么上步？',
  'vo-06': '截击放小球总是太深，怎么控制落点？',
  'vo-07': '半截击时，怎样接住刚弹起的球？',
  'vo-08': '反手截击时，扶拍的手什么时候放开？',
}
export const volleySignals = {
  'vo-05': /还原|恢复|回位|第二[拍球]|下一?[拍球]|愣在/,
  'vo-04': /站着等|脚停|脚步|上步|迎上|跨步/,
  'vo-03': /拍面|手腕|翻腕|乱飞|拍子不稳|握拍/,
  'vo-02': /击球点|触球点|[击触]球时机|靠后|被挤|挤到/,
  'vo-01': /引拍|后摆|挥.{0,3}大|大挥拍|准备|太快|太晚|太迟|来不及/,
}
export const dropSignals = {
  'dr-01': /暴露|被看穿|看出来|猜到|伪装|提前.{0,3}(?:跑|冲)|隐蔽/,
  'dr-02': /拍面|手腕|翻腕|手感|挂网|下网|忽上忽下/,
  'dr-03': /击球点|太靠后|被挤|够不到|先到位/,
  'dr-04': /落点|过网|太[远长深高]|放[远长深]|弹.{0,3}高|飘|更近/,
}
export const volleyIssue = (text: string) => Object.entries(volleySignals).find(([, pattern]) => pattern.test(text))?.[0]

export const supportingHand = (text: string) => /两[只个]?手|双手|双臂|两臂|扶拍|另一只手|空手|拍喉|非持拍|分开/.test(text)

export function netShot(text: string) {
  if (/半截[击球]|半凌空|落地截击|脚[下边]球.{0,6}(?:弹|接|打)|half[ -]?volley/i.test(text)) return 'vo-07'
  if (/放小球|放短/.test(text) && /(?:落地后|弹起后|底线)[^，。？,?]{0,8}放/.test(text)) return
  if (/(?:截[击球]|网前|上网后?)[^，。？,?]{0,6}(?:放小球|放短|卸力)|截放[小短]?|截短球|放[小短]球式截击|drop[ -]?volley/i.test(text)) return 'vo-06'
  if (/反[手拍].{0,5}(?:截击|截球)|(?:网前|截击).{0,5}反[手拍]|backhand volley/i.test(text)) {
    if (supportingHand(text)) return 'vo-08'
    if (!volleyIssue(text)) return 'vo-08'
  }
}

// Keep the source lesson discoverable even when a conversational question
// uses different words from its technical title. Edits use normal retrieval.
export function starterCard(text: string) {
  const topic = (Object.keys(prompts) as Topic[]).find((t) => prompts[t] === text)
  return topic ? lessons[topic].card : Object.keys(courtQuestions).find((id) => courtQuestions[id] === text)
}
