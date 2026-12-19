import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { topics, shuffle, type Topic } from './home.ts'

export type Exercise = { topic: Topic; alternate: boolean }
export type Route = 'deep' | 'cross' | 'serve' | 'short' | 'return' | 'recover' | 'adjust' | 'run' | 'volley' | 'backhand'
const routes: Partial<Record<Topic, Route>> = {
  rally: 'deep',
  backhand: 'backhand',
  serve: 'serve',
  adjust: 'adjust',
  recover: 'recover',
  drop: 'short',
  slice: 'deep',
  return: 'return',
  cross: 'run',
  lob: 'deep',
  block: 'volley',
  spin: 'cross',
}

function other(drill: string, count: string, instruction: string, route?: Route) {
  return { drill, count, instruction, route }
}

const alternatives: Record<Topic, ReturnType<typeof other>> = {
  rally: other('斜线过河', '6 回合', '和球友只打正手斜线。两人各有一球落在发球线后，就一起得一分。', 'cross'),
  serve: other(
    '两次都当二发',
    '5 组',
    '每组发两球，第一球进了也要发第二球。两球都进才算一组，数数能完成几组。',
    'serve',
  ),
  recover: other(
    '回家再出发',
    '6 次',
    '在底线中点放一块扁平标记。左右交替空挥，每拍后回到标记旁，站稳再启动。',
    'recover',
  ),
  backhand: other(
    '听到弹，停一下',
    '5 次',
    '请搭档慢慢放球，一落地就喊「停」。只做准备动作，看看肩和拍有没有一起转过去。',
    'backhand',
  ),
  volley: other(
    '不越肩线',
    '8 球',
    '在网前接轻喂球。想象身后有一面墙，拍头留在视野里，往中路轻挡。',
    'volley',
  ),
  adjust: other(
    '停在小岛上',
    '4 轮',
    '从底线向发球线慢跑。快到线时用小步停住，空挥后再回到底线。看能否平衡一秒。',
    'adjust',
  ),
  toss: other('原地接回来', '6 次', '不拿拍，照常抛球。让球落回抛球手，看看有几次不需要挪脚或探身去接。'),
  return: other(
    '中路开门',
    '8 球',
    '请球友慢发。把中线两侧各一米当作门，缩短引拍，数一数能挡进几球。',
    'return',
  ),
  drop: other(
    '看第二个落点',
    '6 球',
    '从发球线附近轻放小球，观察第二次落地。能在对面发球区内弹两次就记一分。',
    'short',
  ),
  smash: other(
    '侧身接高球',
    '5 次',
    '请搭档轻抛到身前上方。空手侧身，非持拍手先指球，再用持拍手接住。别倒着跑。',
  ),
  slice: other(
    '穿过低窗',
    '8 球',
    '接腰高慢球，想象网带上方有一扇半米高的窗。让球低低穿过，落在发球线后。',
    'deep',
  ),
  grip: other(
    '每拍松一次',
    '6 回合',
    '慢速对拉，每次回到准备姿势时用另一只手托住拍喉，放松握拍手。下一拍还能轻松挥完吗？',
  ),
  spin: other(
    '先高后深',
    '5 组',
    '两球一组。第一球拉高弧线，第二球保持弧线、再往前送一点。看第二球能否落到发球线后。',
    'deep',
  ),
  around: other(
    '让出一条路',
    '6 次',
    '在反手侧放一个扁平标记。从中间出发，绕到标记外侧空挥正手，停住检查手臂有没有空间。',
  ),
  loop: other(
    '拍头留在窗里',
    '5 次',
    '面对玻璃倒影慢做双反准备。双肩带着球拍一起转，观察拍头有没有先向上绕一圈。',
  ),
  high: other(
    '退一步等球落',
    '6 球',
    '让球友轻喂弧线球。先转身，用侧步调到合适距离，等球落到舒服的高度再打。',
  ),
  lob: other(
    '越过发球线',
    '8 球',
    '从底线往中路挑高，先让球越过想象中的网前对手。数一数落在发球线与底线之间的球。',
    'deep',
  ),
  brush: other(
    '听两种声音',
    '3 组',
    '每组先轻发一球，再试着向上刷一球。保持同样力度，听触球声、看两球的弧线有何不同。',
  ),
  balance: other(
    '定格看鞋尖',
    '5 球',
    '轻松发球，落地后稳住一秒再看脚下。记一记有几球不用多跨一步就能站稳。',
  ),
  block: other(
    '拍面照着中线',
    '6 球',
    '让球友左右交替轻喂。把拍面当镜子，正反两边都轻挡向对面中线。',
    'volley',
  ),
  start: other(
    '落地就选边',
    '8 次',
    '搭档在你轻垫步时指向一侧。落地就朝那边迈一步，停稳再回来。留意有没有先往反向晃。',
  ),
  cross: other(
    '大步接小步',
    '6 趟',
    '从底线中点出发，转身交叉步靠近单打边线，最后两步收小。停稳后走回来，左右各三趟。',
    'run',
  ),
  low: other(
    '先低后高',
    '4 组',
    '让搭档交替喂低球和腰高球。第一球先屈膝，第二球自然站高，慢慢把两球都送回中路。',
    'return',
  ),
  reset: other(
    '拍子回到窗前',
    '5 组',
    '网前接一正一反两球。第一拍后把拍头收回胸前，第二球来时还能从中间出发吗？',
    'volley',
  ),
}

export function exercise({ topic, alternate }: Exercise) {
  return alternate ? alternatives[topic] : { ...lessons[topic], route: routes[topic] }
}

// Each topic appears once per half, with its other exercise in the second half.
export function drillRound(first: Exercise, random = Math.random): Exercise[] {
  const rest = shuffle(
    topics.filter((t) => t !== first.topic),
    random,
  ).map((topic) => ({ topic, alternate: random() < 0.5 }))
  const group = [first, ...rest]
  return [...group, ...group.map(({ topic, alternate }) => ({ topic, alternate: !alternate }))]
}
