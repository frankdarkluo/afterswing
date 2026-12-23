// Only copy the public site, not all files under frontend/ or content/.
import { copyFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { publicFiles } from './public-files.mjs'

const root = join(import.meta.dirname, '..')
const design = `<link rel="stylesheet" href="./frontend/assets/type/type.css">
<link rel="icon" href="./frontend/assets/icons/app-icon-light.svg">
<link rel="manifest" href="./manifest.webmanifest" data-revision="">
<link rel="apple-touch-icon" sizes="180x180" href="./frontend/assets/icons/apple-touch-icon.png">
<meta name="theme-color" content="#2e5c45">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="随挥笔记">
<style>
body { background:#f3f2ea }
video[style*="scaleX(-1)"]::-webkit-media-controls { transform:scaleX(-1) }
@media (prefers-color-scheme:dark){body{background:#0d1210}.wordmark{filter:brightness(0) invert(.95)}}
</style>`

// A new shell (including a new Expo bundle URL) installs in its own cache.
export function writeWebEntry(out, html) {
  const template = html.replace(/data-revision="[a-f0-9]*"/, 'data-revision=""')
  const version = createHash('sha256').update(template)
  for (const file of ['sw.js', 'manifest.webmanifest', ...publicFiles]) {
    if (/^(?:sw\.js|manifest\.webmanifest|frontend\/assets\/(?:home|icons|type)\/|content\/media\/flat\/bh\.two_handed-unit_turn-)/.test(file))
      version.update(readFileSync(join(out, file)))
  }
  writeFileSync(join(out, 'index.html'), template.replace('data-revision=""', `data-revision="${version.digest('hex').slice(0, 20)}"`))
}

export function assembleWeb(out, files) {
  // Only the Expo app gets the root worker. The standalone journal has its own scope.
  for (const file of [...files, 'manifest.webmanifest', 'sw.js']) {
    const source = join(root, file)
    if (realpathSync(source) !== source) throw Error(`Refusing linked public file: ${file}`)
    const dest = join(out, file)
    mkdirSync(dirname(dest), { recursive: true })
    copyFileSync(source, dest)
  }
  const index = join(out, 'index.html')
  const html = readFileSync(index, 'utf8')
  if (!html.includes('<div id="root">')) throw Error('Expo Web root not found')
  const page = html.includes('href="./manifest.webmanifest"') ? html : html
    .replace('lang="en"', 'lang="zh-CN"')
    .replace('shrink-to-fit=no', 'shrink-to-fit=no, viewport-fit=cover')
    .replace('src="/_expo/', 'src="./_expo/')
    .replace('</head>', design + '</head>')
  writeWebEntry(out, page)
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
