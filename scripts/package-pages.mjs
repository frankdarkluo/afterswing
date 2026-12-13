// GitHub Pages serves main directly, without an npm build. Only publish the Web bundle.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
const root = join(import.meta.dirname, '..')
const dist = join(root, 'apps/app/dist')
const dest = join(root, 'docs/design/v3')
const html = readFileSync(join(dist, 'index.html'), 'utf8')
const match = html.match(/\/_expo\/static\/js\/web\/index-([a-f0-9]+)\.js/)
if (!match || !html.includes('/docs/design/v3/type/type.css')) throw Error('Run npm run export first')
const page = html
  .replace(/ +$/gm, '')
  .replaceAll('/docs/design/v3/', './')
  .replace(match[0], './notebook.js?v=' + match[1])
  .replace('You need to enable JavaScript to run this app.', '请启用 JavaScript 以打开随挥笔记。')
  .replace(
    '</head>',
    `<meta name="color-scheme" content="light dark">
    <script>
      // Preserve existing links into the interactive design archive.
      if (/^#[a-z0-9-]+$/.test(location.hash) && !['#tech', '#today'].includes(location.hash)) {
        location.replace('./sample.html' + location.hash)
      }
    </script>
  </head>`,
  )
copyFileSync(join(dist, match[0]), join(dest, 'notebook.js'))
writeFileSync(join(dest, 'prototype.html'), page)
