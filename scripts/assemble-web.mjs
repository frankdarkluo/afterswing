// Package the existing standalone journal and V3 teaching screens alongside Expo Web.
// Only include tracked, public static assets. Each client keeps its own browser database.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
const root = join(import.meta.dirname, '..')
const out = join(root, 'apps/app/dist')
const files = execFileSync('git', ['ls-files', '-z', '--', 'journal', 'docs/design/v3', 'content'], {
  cwd: root,
  encoding: 'utf8',
})
for (const path of files.split('\0')) {
  if (!/\.(html|css|js|mjs|json|png|svg|mp4|woff2|txt)$|\/LICENSE$/.test(path)) continue
  const dest = join(out, path)
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(join(root, path), dest)
}
const index = join(out, 'index.html')
const html = readFileSync(index, 'utf8')
const nav = `
<nav id="editions" aria-label="版本与教学入口">
  <a target="_blank" rel="noopener" href="/docs/design/v3/prototype.html#today">原版 V3</a>
  <a target="_blank" rel="noopener" href="/journal/">Web 笔记</a>
  <a target="_blank" rel="noopener" href="/docs/design/v3/prototype.html#tech">技术库</a>
  <a target="_blank" rel="noopener" href="/docs/design/v3/viewer3d/?stroke=fh.topspin">3D 动作</a>
</nav>`
const css = `<style>
#editions{display:flex;height:44px;background:#e2eadb;font:600 14px system-ui,sans-serif}
#editions a{display:flex;align-items:center;justify-content:center;text-decoration:none;color:#28553d;flex:1}
#editions a:active{opacity:.65}
body #root{height:calc(100% - 44px)}
@media(prefers-color-scheme:dark){#editions{background:#1b2822}#editions a{color:#baed77}}
</style>`
if (!html.includes('<div id="root">')) throw Error('Expo Web root not found')
if (!html.includes('id="editions"')) {
  writeFileSync(
    index,
    html
      .replace('lang="en"', 'lang="zh-CN"')
      .replace('</head>', css + '</head>')
      .replace('<div id="root">', nav + '<div id="root">'),
  )
}
