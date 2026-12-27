// GitHub Pages serves main directly, without an npm build. Only publish the Web bundle.
import { readFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { coachOrigin } from '../core/coaching/beta.ts'
import { writeWebEntry } from './assemble-web.mjs'
import { packagePose, poseFiles } from './prepare-pose.mjs'
const root = join(import.meta.dirname, '..')
const dist = join(root, 'frontend/dist')
const html = readFileSync(join(dist, 'index.html'), 'utf8')
const match = html.match(/\.\/_expo\/static\/js\/web\/index-([a-f0-9]+)\.js/)
if (!match || !html.includes('/frontend/assets/type/type.css')) throw Error('Run npm run export first')
const bundle = readFileSync(join(dist, match[0]), 'utf8')
const beta = process.env.EXPO_PUBLIC_COACH_BETA_URL
if ((beta && (!coachOrigin(beta) || !bundle.includes(coachOrigin(beta)))) ||
    bundle.includes('http://127.0.0.1:8787') || /DASHSCOPE_API_KEY|COACH_DB/.test(bundle))
  throw Error('Do not publish a test or server configuration. Rebuild with npm run pages:prepare.')
const configured = Object.entries(process.env).some(
  ([k, v]) => (k.startsWith('EXPO_PUBLIC_SUPABASE_') || k.endsWith('_API_KEY')) && v && bundle.includes(v),
)
if (
  configured ||
  /AIza[0-9A-Za-z_-]{35}|sk-(?:proj-)?[a-zA-Z0-9_-]{30,}/.test(bundle) ||
  /https?:\/\/[a-z0-9-]+\.supabase\.co|sb_(?:publishable|secret)_[\w-]{10,}|eyJ[\w-]{12,}\.[\w-]+\.[\w-]+|offline-test-placeholder/i.test(
    bundle,
  )
)
  throw Error('This build may contain project configuration. Use npm run pages:prepare.')
if (packagePose(dist, root))
  console.log(`Pages 姿态资源已复制，默认由 Git 忽略；若要从仓库发布，请确认后另行加入以下文件：\n${poseFiles.join('\n')}`)
else console.warn('本次导出没有姿态资源；Pages 仍可记球和手动标记。')
// Only the project root boots the app. dist/index.html remains the original Expo entry.
const home = html
  .replace(/ +$/gm, '')
  .replace(match[0], './docs/design/v3/notebook.js?v=' + match[1])
  .replace('You need to enable JavaScript to run this app.', '请启用 JavaScript 以打开随挥笔记。')
  .replace('</head>', '<meta name="color-scheme" content="light dark">\n  <link rel="canonical" href="./">\n  </head>')
writeWebEntry(root, home)
for (const base of [root, dist])
  copyFileSync(join(dist, match[0]), join(base, 'docs/design/v3/notebook.js'))
