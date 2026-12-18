// Never inherit a private project's configuration. Only an explicit public origin can opt in.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { coachOrigin } from '../core/coaching/beta.ts'
const cwd = join(import.meta.dirname, '..')
const { values } = parseArgs({ options: { 'coach-beta-url': { type: 'string' } } })
const env = { ...process.env, EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1', CI: '1' }
for (const name of Object.keys(env))
  if (/^(EXPO_PUBLIC_|DASHSCOPE_|COACH_)/.test(name) || name.includes('SUPABASE') || name.endsWith('_API_KEY'))
    delete env[name]
if (values['coach-beta-url'] !== undefined) {
  const origin = coachOrigin(values['coach-beta-url'])
  if (!origin) throw Error('请只传入内测服务的公开 HTTPS 来源，不含路径、账号、邀请码或参数。')
  env.EXPO_PUBLIC_COACH_BETA_URL = origin
}
function run(cmd, ...args) {
  execFileSync(cmd, args, { cwd, env, stdio: 'inherit' })
}
run('npm', 'run', 'typecheck')
run('npm', 'test')
run('npm', 'run', 'export')
run(process.execPath, 'deploy/package-pages.mjs')
run('python', 'deploy/pages-smoke.py')
