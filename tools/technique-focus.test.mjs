import assert from 'node:assert/strict'
import { test } from 'node:test'
import { focuses } from '../core/coaching/planCatalog.ts'
import { publicCards } from '../core/coaching/library.ts'
import { guides } from '../frontend/src/technique/guides.ts'
import { practiceFocus } from '../frontend/src/technique/practiceFocus.ts'

function mapped(items) {
  return Object.fromEntries(items.flatMap(({ id }) => {
    const focus = practiceFocus({ id })
    return focus ? [[id, focus]] : []
  }))
}

test('动作示范只带出同名或标签唯一的重点，不代选一发二发、双反细节或截击问题', () => {
  assert.deepEqual(mapped(guides), {
    'fh.topspin': '正手上旋', 'fh.run_around': '正手让位', 'bh.one_handed': '单反准备',
    'sv.flat': '平击发球', 'sv.slice': '侧旋发球', 'sv.kick': '上旋发球', 'sv.toss': '发球抛球',
    'sl.backhand': '反手切削', 'rt.first': '接一发', 'lb.forehand': '正手挑高',
    'fw.crossover': '交叉步', 'fw.recovery': '回位', 'fw.first_step': '垫步启动',
  })
  for (const id of ['sv.first_second', 'bh.two_handed', 'vo.forehand', 'vo.backhand', 'fh.flat', 'unknown'])
    assert.equal(practiceFocus({ id }), undefined, id)
})

test('问题卡来源不等于练习目标：不从击点猜深度、从反手猜双反或从切削猜侧别', () => {
  const ambiguous = ['fh-03', 'bh-02', 'sl-01', 'fw-04']
  const expected = focuses.filter(f => !ambiguous.includes(f.id)).map(f => [f.id, f.label])
  assert.equal(expected.length, 26)
  assert.deepEqual(mapped(publicCards), Object.fromEntries(expected))
  assert.equal(practiceFocus({ id: 'fh-05' }), '正手准备')
  assert.equal(practiceFocus({ id: 'fh-03' }), undefined)
  assert.equal(practiceFocus({ id: 'fh-05', check: { id: 'fh-watch-prep', view: 'film' } }), undefined)
  assert.equal(practiceFocus({ id: 'fh-05', missingSide: '反手' }), undefined)
})
