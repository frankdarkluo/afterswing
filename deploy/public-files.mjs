// Shared by the export and the loopback journal. Enumerate public entry points and
// declared teaching assets, never an entire workspace or a developer's untracked files.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { topics } from '../core/coaching/homeLessons.ts'

const root = join(import.meta.dirname, '..')
const read = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'))
export const publicFiles = new Set()
function add(dir, ...names) {
  for (const name of names) publicFiles.add(`${dir}/${name}`)
}
function pair(stem, extension = 'png', optional = false) {
  const files = ['light', 'dark'].map((theme) => `${stem}-${theme}.${extension}`)
  if (optional && !files.some((file) => existsSync(join(root, file)))) return
  for (const file of files) publicFiles.add(file)
}

add('frontend/journal', 'index.html', 'style.css', 'app.mjs', 'db.mjs', 'wheels.mjs', 'sw.js')
add('core', 'coaching/notebook.mjs', 'feedback/intent.mjs', 'feedback/context.mjs', 'feedback/speech.mjs', 'training/time.mjs')
// Player-facing instructions only. The other skills belong to the local research harness.
add('core/coaching/skills/afterswing-plan', 'SKILL.md')
add('frontend/assets/home', 'court.png', ...topics.map((id) => `${id}.png`))
add('frontend/assets/guide', 'first-note.mp4', 'first-note.png')
pair('frontend/assets/icons/app-icon', 'svg')
pair('frontend/assets/icons/app-mark', 'svg')
add('frontend/assets/icons', 'app-192.png', 'app-512.png', 'app-maskable-512.png', 'apple-touch-icon.png')
add('frontend/assets/type', 'type.css', 'm1-zh.svg', 'm1-en.svg', 'm1-digits.woff2', 'smiley-oblique.woff2',
  'noto-sc-reading.woff2', 'LICENSE-Noto.txt', 'LICENSE-Smiley.txt')
const pages = 'docs/design/v3'
add(pages, 'prototype.html', 'notebook.js', 'sample.html', 'app.html', 'personal.html', 'coach-concept.html',
  'brand.html', 'cards.html', 'figures.html', 'flat-player.js', 'mirror.js')
add(`${pages}/issue-map`, 'index.html', 'layout.js', 'map.js')
add(`${pages}/viewer3d`, 'index.html', 'main.js', 'figure.js', 'orbit.js', 'rig.js', 'stage.js', 'study.js', 'software.js',
  'vendor/three.module.min.js', 'vendor/LICENSE')

add('content', 'LICENSE', 'wiki/wiki.json', 'taxonomy/taxonomy.md', 'taxonomy/training-tags.json')
const motion = 'content/motion/anim3d'
const figure = 'content/media/figure'
add(motion, 'index.json', 'LICENSE')
for (const { id } of read(`${motion}/index.json`)) {
  if (!/^[a-z]{2}\.[a-z_0-9]+$/.test(id)) throw Error(`Invalid stroke: ${id}`)
  add(motion, `${id}.json`)
  pair(`content/media/flat/${id}`, 'mp4')
  for (const { name } of read(`${motion}/${id}.json`).phases) {
    if (!/^[a-z_0-9]+$/.test(name)) throw Error(`Invalid phase of ${id}`)
    // Intermediate keyframes are not necessarily teaching stills.
    for (const suffix of ['', '-detail']) pair(`content/media/flat/${id}-${name}${suffix}`, 'png', true)
  }
}
pair('content/media/flat/fh.flat-contact-side')
const archiveBoards = ['tc-doubles-basic', 'tc-serve-wide']
const boards = new Set(archiveBoards)
for (const [id, card] of Object.entries(read('content/wiki/wiki.json').media)) {
  if (!/^[a-z]{2}-\d{2}$/.test(id)) throw Error(`Invalid card: ${id}`)
  if (card.cover) pair(id === 'fh-01' ? 'content/media/stills/fh-closeup' : `content/media/stills/wiki/${id}`)
  if (card.training) pair(`content/media/flat/${id}-training`, 'mp4')
  for (const { asset } of card.sequence ?? []) {
    if (!/^(?:tactics|flat\/cards)\/[a-z0-9-]+$/.test(asset)) throw Error(`Invalid illustration of ${id}`)
    pair(`${figure}/${asset}`, 'svg')
    if (asset.startsWith('tactics/')) boards.add(asset.slice('tactics/'.length).replace(/-\d+$/, ''))
  }
  if (card.flatId) {
    pair(`content/media/flat/${id}`, 'mp4')
    for (const { name } of card.frames) {
      if (!/^[a-z_0-9]+$/.test(name)) throw Error(`Invalid frame of ${id}`)
      pair(`content/media/flat/${id}-${name}`)
    }
  }
}
for (const pose of ['reach', 'fold']) pair(`content/media/stills/wiki/fh-07-${pose}`)
pair('content/media/stills/wiki/fh-07-loop', 'mp4')
pair('content/media/stills/fh-side-backswing')
// The two historical comparison stills in app.html are the only runtime phase proofs.
pair('content/media/stills/phases/fh.topspin-backswing')
// Illustrations still used by the V3 design archive, outside the current card sequences.
add(figure, 'flat/style.json', 'tactics/style.json')
for (const id of boards) add(`${figure}/tactics`, `${id}.json`)
for (const id of archiveBoards) pair(`${figure}/tactics/${id}`, 'svg')
for (const name of [
  'pose-fh-ready', 'pose-fh-backswing', 'pose-fh-backswing-plain', 'pose-fh-contact', 'pose-fh-follow',
  'cmp-fh-backswing', 'cmp-fh-backswing-turn_short', 'top-fh-backswing', 'top-fh-backswing-turn_short',
  'cards/bh2-ready', 'cards/bh2-turn', 'cards/bh2-backswing', 'cards/bh2-forward', 'cards/bh2-contact', 'cards/bh2-follow',
  'cards/fh-turn', 'cards/fh-forward', 'cards/fh-contact-good', 'cards/fh-contact-late', 'cards/fw-split-hop', 'cards/fw-split-top',
]) pair(`${figure}/flat/${name}`, 'svg')
add('content/motion/anim', 'fh.topspin.json')
for (const id of ['bh.one_handed', 'bh.two_handed', 'sv.flat', 'sv.kick', 'sv.slice']) {
  add('content/motion/anim', `${id}.json`)
  const anim = read(`content/motion/anim/${id}.json`)
  for (const { name, fade_ms, inbetween } of anim.phases) {
    if (!/^[a-z_0-9]+$/.test(name)) throw Error(`Invalid illustration phase of ${id}`)
    if (!fade_ms && !inbetween) pair(`${figure}/flat/phases/${id}-${name}`, 'svg')
  }
  if (anim.clock) pair(`${figure}/flat/phases/${id}-clock`, 'svg')
}
