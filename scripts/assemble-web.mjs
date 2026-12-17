// Package the existing standalone journal and V3 teaching screens alongside Expo Web.
// Keep design proof sheets and type studies in the repo, not the runtime export.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
const root = join(import.meta.dirname, '..')
const out = join(root, 'apps/app/dist')
const files = execFileSync('git', [
  'ls-files', '-z', '--', 'journal', 'docs/design/v3', 'content',
  ':(exclude)docs/design/v3/png', ':(exclude)docs/design/v3/explore',
], { cwd: root, encoding: 'utf8' })
for (const path of files.split('\0')) {
  if (
    path !== 'content/taxonomy.md' &&
    !/\.(html|css|js|mjs|json|png|svg|mp4|woff2|txt)$|\/LICENSE$/.test(path)
  )
    continue
  const dest = join(out, path)
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(join(root, path), dest)
}
const index = join(out, 'index.html')
const html = readFileSync(index, 'utf8')
const design = `<link rel="stylesheet" href="/docs/design/v3/type/type.css">
<link rel="icon" href="/docs/design/v3/icons/app-icon-light.svg">
<style>
body { background:#f3f2ea }
video[style*="scaleX(-1)"]::-webkit-media-controls { transform:scaleX(-1) }
@media (prefers-color-scheme:dark){body{background:#0d1210}.wordmark{filter:brightness(0) invert(.95)}}
</style>`
if (!html.includes('<div id="root">')) throw Error('Expo Web root not found')
if (!html.includes('/docs/design/v3/type/type.css')) {
  writeFileSync(index, html.replace('lang="en"', 'lang="zh-CN"').replace('</head>', design + '</head>'))
}
