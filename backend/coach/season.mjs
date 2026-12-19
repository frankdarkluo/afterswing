// Synthetic, offline selection experiment. Qwen picks a plan; dated facts and drills are local.
import { seasonContext } from '../../core/memory/season.ts'

export function seasonTrial(question, today, allowed) {
  const { evidence, interest, cards, excluded, mobility, quote, needsGrip, emotional, review } = seasonContext(question, today, allowed)
  const latest = (key) => evidence.findLast((f) => f.key === key)
  const options = new Map()
  function add(choice, hint, answer, keys = [], lesson) {
    const facts = keys.map(latest).filter((f, i, all) => f && (!i || f.at !== all[0]?.at))
      .sort((a, b) => a.at.localeCompare(b.at))
    const dates = facts.map((f) => f.at)
    const notes = facts.map((f) => `${+f.at.slice(5, 7)}月${+f.at.slice(8)}日，${f.label}。`).join('')
    options.set(choice, {
      hint, dates, refs: facts.map((f) => f.sourceRecordId), answer: notes + answer,
      card: lesson?.card ?? null, motion: lesson?.motion ?? null,
    })
  }
  if (emotional) {
    add('倾听', '明确只想吐槽，不用教', '听起来挺不好受的。我在听，今天可以先不聊怎么改。')
    add('问意愿', '表达沮丧，没说需要什么', '听起来不太顺。想先说说，还是一起看看哪一拍开始不顺？')
  }
  if (mobility) add('问身体', '活动受限，先确认感受', '弯腰时会不舒服或活动受限，还是只在追低球时来不及降下来？', ['mobility'])
  if (quote) add('问原话', '核实教练的原意', '教练当时指的是引拍还是触球那一刻？还记得原话吗？', ['reported'])
  add('问场景', '缺乏记录，先问最近一次的来球', `${evidence.length ? '' : '我还没有能对照的反手记录。'}最近一次不顺，是慢球对拉、提速之后，还是比赛里？`)
  add('问目标', '想定新目标，还没说改善什么', '你最希望反手先有哪一点变化？')
  if (needsGrip) add('问握法', '明确要练，却没说单反还是双反', '你打的是单反还是双反？我想给你看和你握拍方式一致的示范。')
  if (excluded) add('换方向', '之前的练法已排除，不重复推荐', '上次你排除的练法先放下。换个角度看，遇到深球时，你离底线有多远？')
  if (review) {
    // Weak interest can choose a local follow-up angle, never the plan, dates or exercise.
    const follow = interest === 'bh-02' && latest('timing')
      ? '第一盘前后，碰到差不多的来球，球落地时你的拍子分别在哪里？'
      : '第一盘前后，反手最明显的差别是在接第一拍，还是连续打几拍之后？'
    if (latest('change')) add('问状态', '复盘反手整体状态的变化', follow, ['change', 'counter'])
    if (latest('timing')) add('问时机', '复盘反手准备时机', '来球速度相近时，顺手和赶的那两拍，准备动作有什么不同？', ['timing', 'counter'])
    if (latest('slow') || latest('rush')) add('问球速', '复盘来球快慢', '对拉速度变快时，你开始转身的时机有变化吗？', ['slow', 'rush'])
    if (latest('rhythm')) add('问节奏', '复盘连续来球', '是第一拍就赶，还是连续几拍后才赶？', ['rhythm', 'counter'])
  }
  for (const lesson of cards) add(lesson.goal, '双反练习：' + lesson.drill,
    `试 ${lesson.count}：${lesson.instruction}`, lesson.card === 'bh-02' ? ['timing'] : [], lesson)
  const choices = [...options].map(([name, { hint, dates }]) =>
    `"${name}"：${hint} ${dates.map((day) => day.slice(5)).join('、')}`.trim()).join('\n')
  const messages = [
    { role: 'system', content: '根据球友最后一句话，选教练下一步怎么回应。只输出一个 JSON 数组，格式为 ["动作名称"]，从清单逐字复制一个最合适的动作名称。' },
    { role: 'user', content: `${evidence.length ? '日期来自训练记录。' : '无训练记录。'}\n${choices}\n球友说：${question}` },
  ]
  return { messages, options }
}

export function seasonAnswer({ options }, content) {
  if (typeof content !== 'string') throw new Error('缺少模型原始文本')
  const result = JSON.parse(content)
  if (!Array.isArray(result) || result.length !== 1 || !options.has(result[0])) throw new Error('选择不在本次候选中')
  const [choice] = result
  const { dates, refs, answer, card, motion } = options.get(choice)
  return { choice, dates, refs, answer, card, motion }
}
