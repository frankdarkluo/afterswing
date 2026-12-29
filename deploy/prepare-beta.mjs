// Build a standalone site, never a Pages update. No model calls, uploads or migrations.
import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { coachOrigin } from '../core/coaching/beta.ts'
import { assembleWeb } from './assemble-web.mjs'
import { packagePose, preparePose } from './prepare-pose.mjs'
import { publicFiles } from './public-files.mjs'

const root = join(import.meta.dirname, '..')
const usage = '用法：node deploy/prepare-beta.mjs --site https://你的站点 --out 全新目录 [--coach] [--sync]'

export function betaOptions(args, source) {
  let values
  try {
    values = parseArgs({ args, options: {
      site: { type: 'string' }, out: { type: 'string' }, coach: { type: 'boolean' }, sync: { type: 'boolean' },
    } }).values
  } catch {
    throw Error(usage)
  }
  const site = coachOrigin(values.site)
  if (!site || site.includes('*') || !values.out?.trim()) throw Error(usage)
  const out = resolve(values.out)
  if (lstatSync(out, { throwIfNoEntry: false })) throw Error('输出目录已存在，请使用新路径。')

  // Start clean rather than trying to enumerate every possible provider's environment.
  const env = {
    PATH: source.PATH, CI: '1', NODE_ENV: 'production',
    EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1', EXPO_OFFLINE: '1',
  }
  if (values.coach) env.EXPO_PUBLIC_COACH_BETA_URL = site
  if (values.sync) {
    const url = coachOrigin(source.AFTERSWING_SYNC_URL)
    const key = source.AFTERSWING_SYNC_PUBLISHABLE_KEY
    if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) ||
        !/^sb_publishable_[\w-]{20,128}$/.test(key) ||
        /^sb_publishable_(?:example|test|offline|placeholder|demo)|sb_secret_/i.test(key))
      throw Error('请核对独立内测项目的 AFTERSWING_SYNC_URL 和 AFTERSWING_SYNC_PUBLISHABLE_KEY。')
    env.EXPO_PUBLIC_SUPABASE_URL = url
    env.EXPO_PUBLIC_SUPABASE_ANON_KEY = key
    env.EXPO_PUBLIC_BETA_SIGN_IN_ONLY = '1'
  }
  return { site, out, env }
}

const viewer = 'docs/design/v3/viewer3d'
const folders = ['frontend/assets/', 'content/media/flat/', 'content/media/figure/', 'content/motion/anim3d/', viewer + '/']
const files = ['LICENSE', 'content/motion/anim3d/README.md', 'content/media/flat/README.md']
for (const file of publicFiles) {
  if (file === 'content/LICENSE' || file === 'docs/design/v3/flat-player.js' ||
      file === 'core/coaching/skills/afterswing-plan/SKILL.md' || folders.some(dir => file.startsWith(dir)))
    files.push(file)
}

export function packageBeta(web, { out, env }) {
  // Expo copies all of public/. Take only the Web entry, its script and an optional verified pose bundle.
  function read(file) {
    const path = join(web, file)
    if (realpathSync(path) !== path) throw Error('导出文件不能是链接。')
    return readFileSync(path, 'utf8')
  }
  const html = read('index.html')
  const script = html.match(/src="\/(_expo\/static\/js\/web\/index-[a-f0-9]+\.js)"/)?.[1]
  if (!script || !html.includes('<div id="root">')) throw Error('找不到 Expo Web 入口。')
  const bundle = read(script)
  let checked = html + bundle
  for (const value of [env.EXPO_PUBLIC_COACH_BETA_URL, env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY]) {
    if (!value) continue
    if (!bundle.includes(value)) throw Error('内测设置未编入网页，请检查构建。')
    checked = checked.replaceAll(value, '')
  }
  if (/DASHSCOPE_API_KEY|COACH_DB|offline-test-placeholder|http:\/\/127\.0\.0\.1:8787/.test(checked) ||
      /https?:\/\/[\w-]+\.supabase\.co\b|sb_(?:publishable|secret)_[\w-]{10,}|eyJ[\w-]{12,}\.[\w-]+\.[\w-]+/i.test(checked) ||
      /AIza[\w-]{35}|sk-(?:proj-)?[\w-]{30,}|\bAS(?:-[A-HJ-NP-Z2-9]{4}){5}\b/.test(checked))
    throw Error('导出包含未获准的配置，请停止发布。')

  mkdirSync(dirname(out), { recursive: true })
  mkdirSync(out) // Claim the final directory exclusively, even if another build finished first.
  packagePose(web, out)
  mkdirSync(dirname(join(out, script)), { recursive: true })
  writeFileSync(join(out, script), bundle)
  writeFileSync(join(out, 'index.html'), html)
  assembleWeb(out, files)
  // The standalone app has a #tech tab, not the archive's per-card pages.
  for (const [file, from, to] of [
    ['index.html', '../prototype.html#tech', '../../../../#tech'],
    ['main.js', 'cardURL.hash = query.get("from") || "tech";', 'cardURL.hash = "tech";'],
  ]) {
    const path = join(out, viewer, file)
    const text = readFileSync(path, 'utf8')
    if (!text.includes(from)) throw Error('请重新核对动作查看器返回链接。')
    writeFileSync(path, text.replace(from, to))
  }
}

if (import.meta.main) {
  const options = betaOptions(process.argv.slice(2), process.env)
  // Expo deletes its output directory before exporting. Never pass it a user-selected path.
  const temp = mkdtempSync(join(realpathSync(tmpdir()), 'afterswing-beta-'))
  try {
    await preparePose()
    const web = join(temp, 'web')
    execFileSync(process.execPath, [
      './node_modules/.bin/expo', 'export', 'frontend', '--platform', 'web', '--clear', '--max-workers', '2', '--output-dir', web,
    ], { cwd: root, stdio: 'inherit', env: { ...options.env, HOME: temp, TMPDIR: temp } })
    packageBeta(web, options)
    const invite = options.env.EXPO_PUBLIC_COACH_BETA_URL
    console.log(`仅生成网页，尚未部署：${options.out}\n部署到 ${options.site} 并验收后，在「我的」复制球友体验链接（${invite ? '云端教练邀请码另发' : '内置教练，无需邀请码'}）。`)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
