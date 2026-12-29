import { strokes } from '../training/training.ts'
import { lessons, type Topic } from './homeLessons.ts'
import { publicCards } from './library.ts'

export const situations = ['对拉', '喂球', '定点喂球', '移动喂球', '发球机', '对墙', '自练', '比赛'] as const
export type Situation = (typeof situations)[number]
const ground: Situation[] = ['对拉', '喂球', '定点喂球', '移动喂球', '发球机', '对墙', '比赛']
const feed: Situation[] = ['喂球', '定点喂球', '移动喂球', '发球机', '对拉', '比赛']
const solo: Situation[] = ['自练', '比赛']

// The situation is where the player wants to improve. A drill can deliberately
// start in easier conditions (e.g. slow feeds before a match).
function focus(id: string, label: string, settings: Situation[], check: string, practice: {
  goal: string; cue: string; count: string; instruction: string
}) {
  const card = publicCards.find(item => item.id === id)
  const amount = /^(\d+) (球|次|轮)$/.exec(practice.count)
  if (!card || !amount) throw Error(`请核对练习：${id}`)
  return {
    id, label, settings, category: strokes[id.split('-')[0]].name, check,
    goal: practice.goal, instruction: practice.instruction, cue: practice.cue,
    unit: id === 'sv-18' ? '球' : amount[2], reps: id === 'fh-17' ? 10 : Number(amount[1]),
    watch: card.sections.视频里看哪, review: card.review.status,
  }
}

function home(topic: Topic, label: string, settings: Situation[], check: string) {
  const lesson = lessons[topic]
  return focus(lesson.card, label, settings, check, lesson)
}

export const focuses = [
  home('spin', '正手上旋', ground, '过网有弧线，且落在界内。'),
  home('backhand', '双反准备', feed, '球落地时胸口已转向侧面。'),
  home('serve', '二发入区', solo, '用二发动作把球发进指定发球区。'),
  home('return', '接一发', ['对拉', '比赛', '喂球'], '回球落在事先约好的中路区域。'),
  home('volley', '网前截击', feed, '不大幅后拉，截回界内。'),
  home('rally', '正手深度', ground, '回球落在发球线和底线之间。'),
  focus('fh-05', '正手准备', feed, '来球落地时拍子已经架好。', {
    goal: '落地前架好拍', cue: '先架拍，再等球。', count: '8 球',
    instruction: '先接方向固定的慢球，请同伴在球落地时喊停，检查球拍是否已在身后。',
  }),
  focus('fh-02', '正手转体', feed, '引拍结束时肩线已经转向侧面。', {
    goal: '让转肩带动引拍', cue: '转身就是引拍。', count: '8 球',
    instruction: '请同伴轻喂正手，非持拍手扶拍一起转，侧身后再向前挥。',
  }),
  focus('bh-13', '单反准备', feed, '引拍结束时非持拍手仍扶着拍喉。', {
    goal: '单反引拍时扶稳球拍', cue: '前挥再松手。', count: '6 球',
    instruction: '同伴往反手慢喂，非持拍手扶拍喉，和肩膀一起转动，开始前挥再松开。',
  }),
  home('toss', '发球抛球', solo, '不挥拍，球落在预先放好的毛巾上。'),
  focus('sv-21', '一发入区', solo, '一发落进对应发球区。', {
    goal: '一发先求稳定', cue: '七分力，先进区。', count: '10 球',
    instruction: '按一发的节奏准备，用七分力发向对角发球区中间。',
  }),
  focus('sv-14', '平击发球', solo, '球落入对应发球区。', {
    goal: '平击发球不中途减速', cue: '拍框先走。', count: '8 球',
    instruction: '选定发球区，放松挥拍，让拍框先向上走，再顺势转拍面击球。',
  }),
  home('brush', '上旋发球', solo, '二发有弧线且落进发球区，不按旋转量打分。'),
  focus('sv-17', '侧旋发球', solo, '发进预先选好的半个发球区。', {
    goal: '侧旋发球控制方向', cue: '转身送肩。', count: '6 球',
    instruction: '选定发球区的一半。用舒适的速度练侧旋发球，随转身送出持拍肩。',
  }),
  home('drop', '放小球', feed, '过网并落在发球区靠网的一半。'),
  home('adjust', '前后调步', ['移动喂球', '喂球', '对拉', '比赛'], '一短一深为一轮，两次都能站稳再出手。'),
  home('recover', '回位', ['自练', '对拉', '比赛'], '空挥后不多停一步就回到起点。'),
  home('slice', '反手切削', feed, '低过网，落在发球线之后且在界内。'),
  home('block', '截击拍面', feed, '落点在预先约好的同一侧。'),
  home('reset', '连续截击', feed, '连续两球为一轮，第二球能直接迎上去。'),
  home('high', '双反高球', feed, '回高球后身体没有后仰，能站稳。'),
  home('loop', '双反引拍', solo, '转身后两手停在侧面，拍头没有多绕一圈。'),
  home('grip', '正手握拍', solo, '保持握稳，空挥时手指不僵硬。'),
  home('around', '正手让位', solo, '绕标记后空挥，肘部能顺畅通过。'),
  home('low', '正手低球', feed, '低球回到界内，击球后能站稳。'),
  home('start', '垫步启动', ['自练', '对拉', '比赛'], '落地后第一步朝同伴指定的方向。'),
  home('cross', '交叉步', solo, '到达标记后能停稳再空挥。'),
  home('balance', '发球落地', solo, '向场内迈步后能平衡一秒。'),
  home('lob', '正手挑高', ground, '越过预设高度，落在发球线后且在界内。'),
  home('smash', '高压找球', solo, '侧身后能用空手指向高球。'),
]

export function focusFor(cardId: string) {
  const target = focuses.find(f => f.id === cardId)
  if (!target) throw Error('请重新选择训练重点。')
  return target
}

export function focusByName(name: string) {
  const target = focuses.find(f => f.label === name)
  if (!target) throw Error('训练重点未收录，请使用技术卡上的中文名称。')
  return target
}

// Tag only the stroke actually chosen. A card about preparation can cover
// both flat and topspin balls; the first tag on that card isn't a default.
const trainingTags: Record<string, string> = {
  正手上旋: 'fh.topspin', 正手让位: 'fh.run_around', 单反准备: 'bh.one_handed',
  双反准备: 'bh.two_handed', 双反高球: 'bh.two_handed', 双反引拍: 'bh.two_handed',
  一发入区: 'sv.first_second', 二发入区: 'sv.first_second', 平击发球: 'sv.flat',
  侧旋发球: 'sv.slice', 上旋发球: 'sv.kick', 发球抛球: 'sv.toss',
  反手切削: 'sl.backhand', 接一发: 'rt.first', 正手挑高: 'lb.forehand',
  交叉步: 'fw.crossover', 垫步启动: 'fw.first_step', 回位: 'fw.recovery',
}
export function tagFor(name: string): string | undefined {
  return Object.hasOwn(trainingTags, name) ? trainingTags[name] : undefined
}

export function isServe(name: string) {
  return ['一发入区', '二发入区', '上旋发球', '侧旋发球', '平击发球'].includes(name)
}

// Wall contact and rebound are observable. Neither measures spin or the landing
// spot a ball would reach on the other side of a net.
const wall: Record<string, { instruction: string; check: string }> = {
  'fh-17': {
    instruction: '在练习墙的网高线上方选一块目标区。固定站位，自抛落地后从球下方向前上方轻刷。',
    check: '球打中墙上目标区。只记命中，不估旋转量。',
  },
  'fh-03': {
    instruction: '在墙上选一条横带，身前地面标出回弹区。固定站位，自抛落地后在斜前方迎球，向横带送拍。',
    check: '击中横带，球弹回后第一跳落在标区。回弹距离不代表场上深度。',
  },
  'lb-01': {
    instruction: '在练习墙上选一块高于头顶、低于墙顶的目标区。离墙留足空间，自抛落地后向前上方轻挑。',
    check: '球直接打中墙面高区。只记高度和方向，不判断能否越人。',
  },
}

const machine: Record<string, string> = {
  'fh-17': '固定送正手。站在底线，从球下方向前上方刷，留意过网弧线。',
  'bh-02': '固定送反手。球一出机就转肩，来球落地时检查胸口方向，再接着打。',
  'vo-01': '站在发球线内，接腰高的不落地球。只转肩，向前短送。',
  'fh-03': '固定送正手。在身体斜前方迎球，向前送拍，瞄准对面发球线后的深区。',
  'fh-05': '固定送正手。看清来球就架拍，球一落地自己喊「弹」，核对喊声前是否已经架好拍。',
  'fh-02': '固定送正手。非持拍手扶拍一起转，侧身后再向前挥。',
  'bh-13': '固定送反手。非持拍手扶着拍喉一起转肩，开始前挥时再松手。',
  'dr-04': '送到中场。上前迎球，轻放到对面发球区靠网的一半。',
  'sl-01': '送到反手侧，等球弹到腰高，拍面略开，向前送过网。',
  'vo-03': '站在发球线内，选定一个目标半场。身前短送，保持拍面方向，把球截向目标。',
  'vo-05': '站在发球线内，两球一轮。第一球截完立刻把拍头带回身前，准备迎第二球。',
  'bh-19': '送反手高弹球。提前架拍，移动找距离，在胸到肩的高度回球，打完站稳。',
  'fh-15': '送正手低球。先屈膝降到合适的高度，再向前上方送，打完站稳。',
  'lb-01': '固定送正手。想象网前有人举拍，向前上方挑过拍头，再看球的第一落点。',
}

export function drillFor(cardId: string, situation: Situation) {
  const focus = focusFor(cardId)
  if (!focus.settings.includes(situation)) throw Error('请重新选择训练情境。')
  let { instruction, check } = focus
  if (cardId === 'fh-03') instruction = '慢速对拉，在身体斜前方迎球，瞄准对面发球线和底线之间。'
  if (cardId === 'dr-04') instruction = '先保证过网，轻送到对面发球区靠网的一半。'
  if (cardId === 'sv-20') instruction = '每球都当作二发，用舒服的速度向上挥，留出过网余量。'
  if (situation === '对墙') return { ...wall[cardId] }
  if (situation === '发球机') {
    instruction = '发球机设慢速，留足还原时间。' + machine[cardId]
    if (cardId === 'vo-03') check = '球截进预先选好的半场内。'
  } else if (situation === '自练' && cardId === 'fw-02') {
    instruction = '两侧各放一个标记，左右交替练。轻轻垫步，落地就朝选好的标记迈一步，再回到中间。'
    check = '落地后第一步朝选好的标记迈出，中间不多停一拍。'
  } else if (situation === '自练' && cardId === 'oh-02') {
    instruction = '选一个高处的标记当作高球。不拿拍，侧身后抬起非持拍手指向标记，开始上挥时自然收回。'
    check = '侧身后能用空手指向标记。'
  } else if (situation === '自练' && cardId === 'sv-18') {
    instruction = '先轻松空挥热身，再放慢速度，用上旋动作练二发，留意过网弧线。'
  } else if (situation.endsWith('喂球')) {
    const start = situation === '移动喂球' ? '请同伴在正手侧交替喂一近一远，边移动边准备。' : '请同伴往正手轻喂。'
    if (cardId === 'fh-17') instruction = start + '拍头从球下方向前上方挥，留意过网弧线。'
    if (cardId === 'fh-03') instruction = start + '在斜前方迎球，往对面发球线后的深区打。'
    if (cardId === 'fh-05' && situation === '移动喂球') instruction = start + '来球落地时喊「弹」，检查拍子是否已经架好。'
    if (cardId === 'rt-01') instruction = '请同伴从对面轻喂较平的落地球。垫步后转肩，短送回中路，先练紧凑准备。'
  }
  return { instruction, check }
}

// A second public drill, chosen by the player. It must also be usable with
// an empty notebook. Never generate its wording from a private rejection.
const alternatives: Record<string, string> = {
  'fh-17': '只打正手斜线，想象网带上方有一扇窗。让球穿过窗，再落回界内。',
  'fh-03': '沿中路打正手，每球先说出「深」或「短」，再看落点是否越过发球线。',
  'fh-05': '来球一落地就默念「弹」，只看这时拍子是否已经就位，接着把球打完。',
  'fh-02': '把胸前的标志当作箭头，先让它指向侧网，再向前打正手。',
  'fh-10': '在准备姿势轻动手指，握稳后慢慢空挥，回到准备姿势再放松一次。',
  'fh-19': '从正手击球的位置倒推一步，放好脚边标记。每次绕到标记旁，留出挥拍空间再空挥。',
  'fh-15': '接低球时把视线降到能看清球弹起的位置，轻送回中路，打完再站直。',
  'bh-02': '来球往反手飞时就把两手带向身侧。球落地时，两手还在身前吗？',
  'bh-05': '面对镜子慢做双反引拍，看看拍头能否直接移向侧面，不向上绕圈。',
  'bh-13': '单反准备时用非持拍手轻托拍喉，留意持拍手能否放松到开始前挥。',
  'bh-19': '接反手高球时，先用侧步让出空间，等球落到舒服的高度再用双反回球。',
  'sv-01': '不挥拍，平稳抛球，让球落回抛球手，留意是否需要探身去接。',
  'sv-10': '先不拿球，慢做发球动作。迈入场内后停一下，看能否稳稳回到准备姿势。',
  'sv-21': '每次一发前先选好落点，左右区轮换，保持同一个发球节奏。',
  'sv-20': '左右区轮换，每球只发一次二发。先看准发球区中间，再按固定节奏发球。',
  'sv-14': '放慢抛球前的节奏，瞄准发球区中路平击发球，挥到结束才放松。',
  'sv-17': '从同一侧发侧旋球，先瞄准中路，再瞄准外侧，观察弹地后的方向。',
  'sv-18': '用慢速上旋发球，想象球越过网带上方的高窗，再看球能否落进发球区。',
  'rt-01': '接一发时把中线两侧当作一扇门。小幅挡回，目标是让回球穿过这扇门。',
  'vo-01': '在网前接慢球，拍头始终留在视野里，向中路轻挡。',
  'vo-03': '正反手截击都瞄准同一条中线，触球后稍停，检查拍面朝向。',
  'vo-05': '两球一轮。第一拍截向中路，第二拍换方向，看能否从身前直接出拍。',
  'dr-04': '轻放小球，先不看第一跳的远近，观察球能否在对面发球区内再弹一次。',
  'sl-01': '想象网带上方有一扇矮窗，反手切削向前送，让球从窗里穿过。',
  'fw-02': '想象来球方向，垫步落地就迈出第一步。左右交替，注意中间有没有停顿。',
  'fw-03': '从边线向中点交叉跑，靠近中点改小步，站稳后再换方向。',
  'fw-04': '一短一深为一轮。打完短球就迈出回撤的第一步，接深球时再用小步找距离。',
  'fw-05': '把底线中点当作家，挥拍后立即回到中点，再向另一侧出发。',
  'lb-01': '正手往中路挑高，先越过想象中的对方拍头，再看球是否落入后场。',
  'oh-02': '不拿球拍，向身前上方轻抛球，侧身用非持拍手指球，再用持拍手接住。',
}
const wallAlternatives: Record<string, string> = {
  'fh-17': '在墙上选一高一低两个点，自抛落地后交替往两处轻刷，比较出球角度。',
  'fh-03': '选定墙上一条横带，自抛落地后交替轻送和向前多送一点，比较回弹距离。',
  'lb-01': '在墙上选一个安全的高点，退开留足距离，自抛落地后用正手轻挑向它。',
}
export function alternateFor(cardId: string, situation: Situation) {
  if (!focusFor(cardId).settings.includes(situation)) throw Error('请重新选择训练情境。')
  const drill = (situation === '对墙' ? wallAlternatives : alternatives)[cardId]
  if (!drill) throw Error('暂无其他练法，请换个重点。')
  if (situation === '发球机') return '发球机设为慢速。' + drill
  if (situation === '移动喂球') return '接球前先移动到位。' + drill
  return drill
}
