import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { lessons } from '../core/coaching/homeLessons.ts'
import { personalModel } from '../core/memory/personal.ts'
import { teachingIndex, videoMarks } from '../frontend/src/calendar/markers.ts'

const session = { id: 'a', date: '2026-12-03', kind: '对拉', blocks: [] }

test('video markers have the same identity as notebook observations, including revisions and duplicate timestamps', () => {
  const first = { ...session, text: '随手记\r\n视频 · 0.0 秒　\r\n视频 · 1.25 秒 旧的\r\n视频 · 1.25 秒　转肩' }
  const second = { ...session, id: 'b', date: '2026-12-07', text: '视频 · 1.25 秒' }
  const rows = Object.freeze([first, second])
  const marks = videoMarks(rows)
  assert.deepEqual(marks.map(m => [m.id, m.time, m.description]), [
    ['b@1.25', '1.25', ''], ['a@0.0', '0.0', ''], ['a@1.25', '1.25', '转肩'],
  ])
  assert.equal(marks[0].row, second)
  const video = personalModel(rows, '2026-12-08').observations.filter(o => o.source === 'video')
  assert.deepEqual(marks.map(m => m.id).sort(), video.map(o => o.id).sort())
  assert.deepEqual(videoMarks([{ ...first, rawText: first.text, text: '已删掉标记' }]), [])
  assert.deepEqual(videoMarks([]), [])
})

test('only a complete, standalone, finite timestamp is a marker; prose and exercise links are not', () => {
  const text = [
    '我在视频 · 3.1 秒看到球', '视频 · 2..4 秒', '视频 · . 秒', '视频 · -1 秒', '视频 · 3 秒钟',
    `视频 · ${'9'.repeat(400)} 秒`, '双手反拍 · 击球（手动对齐）',
  ].join('\n')
  assert.deepEqual(videoMarks([{ ...session, text, practice: { topic: 'high', alternate: false } }]), [])
})

test('teaching films require a matching hand-aligned shot and phase, not a keyword in the note', () => {
  const read = file => JSON.parse(readFileSync(new URL('../content/' + file, import.meta.url), 'utf8'))
  const cards = Object.values(read('wiki/wiki.json').categories).flat()
  const index = teachingIndex((shot, i) => {
    const lesson = lessons[shot]
    const { anim } = cards.find(card => card.id === lesson.card)
    return read(`motion/anim3d/${anim.id}.json`).phases.find(phase => phase.name === lesson.phases[i]).label
  })
  const text = ['双手反拍 · 击球（手动对齐）', '调整步 · 左脚再调（手动对齐）', '调整步 · 右脚再调（手动对齐）',
    '正手截击 · 击球（手动对齐）', '双手反拍 · 击球', '双手反拍 · 抛球（手动对齐）', '反手', '']
    .map((caption, i) => `视频 · ${i}.00 秒　${caption}`).join('\n')
  assert.deepEqual(videoMarks([{ ...session, text }]).map(m => index.get(m.description)), [
    { shot: 'high' }, { shot: 'adjust', left: true }, { shot: 'adjust', left: false }, { shot: 'volley' },
    undefined, undefined, undefined, undefined,
  ])
})
