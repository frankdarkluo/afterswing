import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextSet } from '../core/coaching/nextSet.ts'
import { changeSign, countOf, resultReply, trialCounts } from '../core/feedback/results.ts'

function readings(text) {
  return trialCounts(text).map(({ metric, hits, total, start, end }) => [metric, hits, total, text.slice(start, end)])
}

test('a stability question compares observed proportions in either order, without choosing a drill', () => {
  const side = '瞄边上，十二个进了七个。'
  for (const [hits, relation] of [[10, '低于'], [14, '等于'], [15, '高于']]) {
    const middle = `瞄中间，24 个进了 ${hits} 个。`
    for (const facts of [side + middle, middle + side]) {
      const reply = nextSet([], `我想提高二发得分率。${facts}能说瞄中间更稳定吗？`)
      assert.equal(reply.direction, 'check')
      assert.match(reply.text, new RegExp(`这次发进的比例.*瞄中间.*${hits}/24.*${relation}.*瞄边.*7/12.*不能断定.*长期`))
      assert.doesNotMatch(reply.text, /得分|继续|保留|下一组/)
    }
  }
  const receive = nextSet([], '接一发，踩底线十球接回七球；退半步后十五球接回八球。退半步是不是更稳？')
  assert.match(receive.text, /接回.*退半步.*8\/15.*低于.*踩底线.*7\/10/)
})

test('questions cannot supply missing trials, transfer settings or substitute another metric', () => {
  const first = '二发，瞄边上十球进六球。', second = '瞄中间二十球进八球。'
  const ask = '哪种更稳？'
  assert.match(nextSet([], first + '换了球拍，' + second + ask).text, /条件不一样.*先别/)
  for (const question of [first + '还没试过' + second + ask, first.replace('瞄', '没瞄') + second + ask,
    first + '一发，' + second + ask, first + '二十球进八球。瞄中间更稳吗？',
    first + second + '一发更稳吗？', first + second + '瞄中间得分更稳吗？',
    first + second + '降速更稳吗？', first + second + '如何更稳？', first + second + '能说瞄中间得分率更高吗？'])
    assert.equal(nextSet([], question), undefined, question)
})

test('a local negation flips the count, not the metric or the surrounding mood', () => {
  for (const [phrase, hits] of [['10 个里只有两个回深', 2], ['十个只有俩没回深', 8],
    ['10球中才2球能回深', 2], ['十个没能回深的就俩', 8], ['十个有两个回不深', 8]]) {
    const text = `🎾 红温了，原来十个能回深五个，拍子收小了，${phrase}，真服了。`
    assert.deepEqual(readings(text), [['回深', 5, 10, '十个能回深五个'], ['回深', hits, 10, phrase]], text)
  }
})

test('read each stated criterion separately, with offsets into the unedited input', () => {
  const text = '十二颗球进了九颗，十五次有三次没过网。发了２０球，发进了１７球。十球里有七球落在目标区。得分 4 / 9。'
  assert.deepEqual(readings(text), [
    ['进界', 9, 12, '十二颗球进了九颗'], ['过网', 12, 15, '十五次有三次没过网'],
    ['发进', 17, 20, '２０球，发进了１７球'], ['进区', 7, 10, '十球里有七球落在目标区'], ['得分', 4, 9, '得分 4 / 9'],
  ])
  for (const [phrase, metric, hits, total] of [['十个进了八个', '进界', 8, 10], ['二十中十七', '命中', 17, 20],
    ['十个里仨没进', '进界', 7, 10], ['8/11 回得深', '回深', 8, 11], ['回深十分之五', '回深', 5, 10],
    ['进区０／１０', '进区', 0, 10], ['一百二十球有二十一球没过网', '过网', 99, 120],
    ['十个二发里八个进了', '发进', 8, 10], ['十球，其中三球在界内', '进界', 3, 10],
    ['十次全都进了发球区', '进区', 10, 10], ['十球都回不深', '回深', 0, 10], ['十个一个也没过网', '过网', 0, 10]])
    assert.deepEqual(readings(phrase), [[metric, hits, total, phrase]], phrase)
  assert.deepEqual(readings('接他一发，十个进了八个。'), [['进界', 8, 10, '十个进了八个']])
})

test('only a nearby comparison can share a stated criterion; never silently carry a denominator', () => {
  assert.deepEqual(readings('同一批快一发，照常回深 5/10，拍子收小后只有 2/10。'), [
    ['回深', 5, 10, '回深 5/10'], ['回深', 2, 10, '2/10'],
  ])
  assert.deepEqual(readings('常规回深5/10，缩短引拍后回深2/10，过网8/10。'), [
    ['回深', 5, 10, '回深5/10'], ['回深', 2, 10, '回深2/10'], ['过网', 8, 10, '过网8/10'],
  ])
  for (const phrase of ['十球中，只有俩', '10个中只有俩'])
    assert.deepEqual(readings('回深5/10，缩短后' + phrase), [['回深', 5, 10, '回深5/10'], ['回深', 2, 10, phrase]])
  for (const more of ['，换短后只有两个。', '。后来只有2/10。', '，球友收小后只有2/10。', '，现在腕痛2/10。',
    '，缩短后下网2/10。', '，缩短后2/10失误。', '，比分2/10。', '，目标是8/10。', '，改后大概2/10。'])
    assert.deepEqual(readings('回深5/10' + more), [['回深', 5, 10, '回深5/10']], more)
})

test('a shared denominator applies only to the two adjacent groups, never to a subset or another person', () => {
  assert.deepEqual(readings('两种练法各十球，照常回深五个，缩短后回深两个，后来又回深七个。'), [
    ['回深', 5, 10, '回深五个'], ['回深', 2, 10, '回深两个'],
  ])
  assert.deepEqual(readings('前后每组10个，照常5个回深，收小后俩没回深。'), [
    ['回深', 5, 10, '5个回深'], ['回深', 8, 10, '俩没回深'],
  ])
  assert.deepEqual(readings('每组十球，十球回深五个，改后十球回深两个。'), [
    ['回深', 5, 10, '十球回深五个'], ['回深', 2, 10, '十球回深两个'],
  ])
  for (const more of ['。改后七球回深。', '，球友有七球回深。', '，其中两球回深。', '，调整后回深十一球。'])
    assert.deepEqual(readings('前后各接十球，照常五球过网' + more), [['过网', 5, 10, '五球过网']], more)
})

test('a demonstrative can refer to the preceding landing target, not an unrelated success', () => {
  assert.deepEqual(readings('照常接十个，五个回到对面发球线后。缩短引拍再接十个，才两个到那儿。'), [
    ['回深', 5, 10, '十个，五个回到对面发球线后'], ['回深', 2, 10, '十个，才两个到那儿'],
  ])
  assert.deepEqual(readings('十个有五个回过发球线，收小后十个只有俩没到那里。'), [
    ['回深', 5, 10, '十个有五个回过发球线'], ['回深', 8, 10, '十个只有俩没到那里'],
  ])
  for (const tail of ['十个达标的有七个', '十球中七球到位'])
    assert.deepEqual(readings('进区5/10，调整后' + tail), [['进区', 5, 10, '进区5/10'], ['进区', 7, 10, tail]])
  for (const head of ['过网5/10。缩短引拍再接', '回深5/10。朋友再接', '回深5/10。换成反手再接'])
    assert.equal(trialCounts(head + '十个有俩到那儿。').length, 1, head)
})

test('questions, plans, hearsay, ratings and malformed counts are not training outcomes', () => {
  for (const text of ['我试了十个就俩。', '回深了5个。', '5/10。', '比分6:4，抢七8:6。', '手腕疼痛 5/10。',
    '十个有两个下网。', '十个有两个没用上。', '10个进了8个人。', '十个中有三个进了决赛。', '接发进步8/10。',
    '不是十个进八个。', '没有十个进八个。', '回深不到5/10。', '回深5/10左右。', '十个回深五个吗？', '回深5/10？',
    '十个不全回深。', '十个没进两个。', '十球过网五球回深。', '十个里有2个过网且进区。', '十个都回深了五个。',
    '十个回深五个是明天的目标。', '假如十球过网七球，改后十球过网九球。', '计划每组十球，照常回深五个，改后八个回深。',
    '我没说过十个里有八个回深。', '我看他十个进八个。', '十个有八个回深才算达标。', '回深5/10，但具体数字记不清。',
    '想让十个有六个回深。', '目标：回深8/10。', '假如十球过网七球。', '可能十个进了八个。', '十个回深五个就好。',
    '他十个进了八个。', '朋友说「回深5/10」。', '教练要求十球回深八球。', '第十个进了八个。',
    '回深 5/10/2026', '2026/5/10回深', '回深 3.5/10。', '回深 10/0。', '回深 11/10。', '十个回深两三个。',
    '十个中有2-3个回深。', '回深-1/10。', '回深1/10000。', '10个回深2次左右。'])
    assert.deepEqual(trialCounts(text), [], text)
})

test('units, strokes and local speakers stay attached to the original count', () => {
  assert.equal(countOf('１２'), 12)
  assert.equal(countOf('一百零三'), 103)
  for (const bad of ['', '两三', '3.2', '十来']) assert.ok(Number.isNaN(countOf(bad)))
  for (const [phrase, metric, hits] of [['十个高压里有四个没打进', '进界', 6], ['１０个截击，就４个挡回来了', '接回', 4],
    ['十球接回了七球', '接回', 7], ['十个回进八个', '接回', 8], ['十个才落进三个', '进界', 3],
    ['十个反手里有六个能在身前打到', '身前触球', 6], ['十球有三球没在身前触球', '身前触球', 7],
    ['十个飞长两个', '出界', 2], ['十个只出界一个', '出界', 1]]) {
    const text = `🎾刚才练了${phrase}。`
    assert.deepEqual(readings(text), [[metric, hits, 10, phrase]], text)
  }
  assert.deepEqual(readings('队友往我手边喂，十个我只挡回了三个。她十个挡回九个。'), [['接回', 3, 10, '十个我只挡回了三个']])
  assert.deepEqual(readings('小碎步调整后，八球进了六球。'), [['进界', 6, 8, '八球进了六球']])
  assert.deepEqual(readings('我接了十二个一发，八个进了。'), [['进界', 8, 12, '十二个一发，八个进了']])
  for (const phrase of ['老王十个接回七个', '小李的十个高压里有八个打进了', '他十球回进八球', '假如十个我接回八个',
    '搭档说“十个我挡回八个”', '八个出了两个问题', '练了十分，进了八个', '用了十分钟，接回五个'])
    assert.deepEqual(readings(phrase), [], phrase)
})

test('a nested depth count is out of all attempts; it cannot exceed the number returned', () => {
  assert.deepEqual(readings('退后一点，十次接回八次，其中  三次落得深；踩线，十个回进六个，其中有五个回得深。'), [
    ['接回', 8, 10, '十次接回八次'], ['回深', 3, 10, '其中  三次落得深'],
    ['接回', 6, 10, '十个回进六个'], ['回深', 5, 10, '其中有五个回得深'],
  ])
  for (const tail of ['，其中七个落得深。', '，其中两球没回深。', '，其中两个进了区。', '，另外五个回深。', '。其中五个落得深。'])
    assert.deepEqual(readings('十球挡回六球' + tail), [['接回', 6, 10, '十球挡回六球']], tail)
})

test('a linked change can share an explicit total, but a new group or a goal cannot', () => {
  assert.deepEqual(readings('相同的来球，之前十二个反手里五个在身前打到，今天有八个。'), [
    ['身前触球', 5, 12, '十二个反手里五个在身前打到'], ['身前触球', 8, 12, '八个'],
  ])
  assert.deepEqual(readings('十球里回深的，练了三周才从七个变成四个。'), [
    ['回深', 7, 10, '十球里回深的，练了三周才从七个'], ['回深', 4, 10, '四个'],
  ])
  assert.deepEqual(readings('十个只进五个，按平常节奏倒进了八个。'), [
    ['进界', 5, 10, '十个只进五个'], ['进界', 8, 10, '进了八个'],
  ])
  assert.deepEqual(readings('二发十个只进五个，换回平时节奏进了七个。'), [
    ['发进', 5, 10, '十个只进五个'], ['发进', 7, 10, '进了七个'],
  ])
  for (const more of ['，今天有六个。', '，按平时节奏回深九个。', '，现在他进了九个。', '，目标进了九个。', '，按平常节奏进了十二个。'])
    assert.deepEqual(readings('十个只进五个' + more), [['进界', 5, 10, '十个只进五个']], more)
})

test('a completely in-bounds group has zero balls out, not the other way around', () => {
  for (const [before, after, expected] of [['八个出了四个', '八个全在界内', [4, 0]], ['八个全留在界内', '八个飞长两个', [0, 2]]])
    assert.deepEqual(readings(`${before}，换边后${after}。`), [
      ['出界', expected[0], 8, before], ['出界', expected[1], 8, after],
    ])
  assert.deepEqual(readings('八球出界三球，八球六球在界内。'), [['出界', 3, 8, '八球出界三球'], ['进界', 6, 8, '八球六球在界内']])
  for (const [text, sign] of [['出界3/5，出界4/10', 1], ['回深3/5，回深4/10', -1], ['出界3/5，出界6/10', 0]])
    assert.equal(changeSign(...trialCounts(text)), sign, text)
})

test('rates distinguish a direct miss, a serve in, and a point won behind that serve', () => {
  for (const [facts, rate] of [['15个高压，三个没打进', /12\/15.*80%/], ['15个高压，三个打进了', /3\/15.*20%/],
    ['十二球里三球没进', /9\/12.*75%/], ['十个高压全没进', /0\/10.*0%/]])
    assert.match(resultReply(`${facts}。进球率是多少？`), rate)
  for (const facts of ['我发球的２４分里，有１５分是一发进的，这１５分我拿下了１０分。', '发了二十四个一发，进了十五个，其中赢了十分。']) {
    assert.match(resultReply(facts + '一发成功率怎么算？'), /一发成功率.*15\/24.*62\.5%/)
    assert.match(resultReply(facts + '帮我算一下一发得分率。'), /一发得分率.*10\/15.*约.*66\.7%/)
    assert.equal(resultReply(facts + '总得分率是多少？'), undefined)
  }
  assert.match(resultReply('我打了十五个高压三个没打进进球率多少'), /12\/15.*80%/)
  for (const question of ['20个高压下网4个，进球率多少？', '15个我接回10个，进球率多少？', '我发了30个一发，进了18个，赢了12分。一发得分率多少？',
    '我发了30个一发，进了18个，这16分我赢了12分。一发得分率是多少？', '一发打进了18个，怎么算成功率？',
    '我接了30个一发，18个进了。我的一发成功率多少？', '十个反手打进六个。我的正手进球率是多少？',
    '9个高压3个打进了。最近进球率多少？', '二十个高压打进十个。进球率比昨天高多少？',
    '搭档十球进了八球，我的进球率是多少？', '假如我十个进七个，进球率多少？', '这组十个进了七个，如何提高进球率？',
    '十个进了六个。上个月我总的进球率是多少？', '十个高压，只有三个打进了，帮我看看哪里没打好？'])
    assert.equal(resultReply(question), undefined, question)
})

test('describe comparable evidence, not a cause, a mood the player did not mention, or a lasting change', () => {
  const same = '一样的喂球，上次十个反手里有四个能在身前打到，这次有七个。'
  const progress = resultReply(same + '这个变化说明什么？')
  assert.match(progress, /身前.*4\/10.*7\/10.*多了 3.*稳定/)
  assert.doesNotMatch(progress, /难受|泄气|不好受|训练法|原因/)
  assert.match(resultReply('挺沮丧的，' + same + '我是不是白练了？'), /不好受.*多了 3.*白练.*稳定/)
  const before = '昨天练截击，队友慢慢往我手边送，十个我挡回八个。'
  const after = '十个我挡回五个，算退步了吗？'
  assert.match(resultReply(before + '今天他加速往两边抽，' + after), /球速.*位置.*不能直接.*退步/)
  const decline = resultReply(before + '今天照昨天的速度和位置喂，' + after)
  assert.match(decline, /同样.*8\/10.*5\/10.*少了 3.*退步/)
  assert.doesNotMatch(decline, /更快|更难|累|疲劳/)
  assert.match(resultReply('同样的球，出界从5/10降到2/10，这算进步吗？'), /少了 3.*好/)
  for (const context of ['不一样的喂球', '前后速度不同', '中间换了搭档'])
    assert.match(resultReply(`${context}，十球回深三个，十球回深六个。算进步吗？`), /不能直接/, context)
  for (const q of ['昨天十个接回八个，今天十个回深五个。算退步吗？', '我昨天十个接回八个，搭档今天十个接回五个。能说我退步吗？',
    '十二个里四个能在身前打到，换了喂法，有九个。这个变化能说明什么？', '十球进了八个，十球进了七个。下次怎么练？',
    '十球进了八个，十球进了九个。我打得有进步了。', '十个打进五个，十个打进八个。我还能怎么进步？'])
    assert.equal(resultReply(q), undefined, q)
})
