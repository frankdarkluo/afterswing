// Only copy the public site, not all files under frontend/ or content/.
import { copyFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { publicFiles } from './public-files.mjs'

const root = join(import.meta.dirname, '..')
const design = `<link rel="stylesheet" href="/frontend/assets/type/type.css">
<link rel="icon" href="/frontend/assets/icons/app-icon-light.svg">
<style>
body { background:#f3f2ea }
video[style*="scaleX(-1)"]::-webkit-media-controls { transform:scaleX(-1) }
@media (prefers-color-scheme:dark){body{background:#0d1210}.wordmark{filter:brightness(0) invert(.95)}}
</style>`

export function assembleWeb(out, files) {
  for (const file of files) {
    const source = join(root, file)
    if (realpathSync(source) !== source) throw Error(`Refusing linked public file: ${file}`)
    const dest = join(out, file)
    mkdirSync(dirname(dest), { recursive: true })
    copyFileSync(source, dest)
  }
  const index = join(out, 'index.html')
  const html = readFileSync(index, 'utf8')
  if (!html.includes('<div id="root">')) throw Error('Expo Web root not found')
  if (!html.includes('/frontend/assets/type/type.css')) {
    writeFileSync(index, html.replace('lang="en"', 'lang="zh-CN"').replace('</head>', design + '</head>'))
  }
}

if (import.meta.main) {
  const out = join(root, 'frontend/dist')
  assembleWeb(out, publicFiles)
  // Preserve bookmarks to the old standalone journal, including links into individual entries.
  mkdirSync(join(out, 'journal'), { recursive: true })
  writeFileSync(join(out, 'journal/index.html'), `<!doctype html><meta charset="utf-8">
<script>location.replace('../frontend/journal/' + location.search + location.hash)</script>
<a href="../frontend/journal/">随挥笔记</a>`)
}
