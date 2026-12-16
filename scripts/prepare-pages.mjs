// Public builds are always local-only. Never publish the private project's configuration.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
const cwd = join(import.meta.dirname, '..')
const env = { ...process.env, EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1', CI: '1' }
for (const name of Object.keys(env))
  if (name.startsWith('EXPO_PUBLIC_') || name.includes('SUPABASE') || name.endsWith('_API_KEY'))
    delete env[name]
function run(cmd, ...args) {
  execFileSync(cmd, args, { cwd, env, stdio: 'inherit' })
}
run('npm', 'run', 'typecheck')
run('npm', 'test')
run('npm', 'run', 'export')
run(process.execPath, 'scripts/package-pages.mjs')
run(process.execPath, 'scripts/assemble-web.mjs')
run('python', 'scripts/pages-smoke.py')
