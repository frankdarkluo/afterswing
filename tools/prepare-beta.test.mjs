import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { betaOptions, packageBeta } from '../deploy/prepare-beta.mjs'

const site = 'https://tennis.example'
const url = 'https://abcdefghij0123456789.supabase.co'
const key = 'sb_publishable_' + 'a1b2c3d4'.repeat(4)
const source = {
  PATH: '/bin', AFTERSWING_SYNC_URL: url, AFTERSWING_SYNC_PUBLISHABLE_KEY: key,
  EXPO_PUBLIC_COACH_BETA_URL: 'https://unrelated.example', COACH_DB: '/private',
  EXPO_PUBLIC_SUPABASE_URL: 'https://unrelated.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'legacy',
  EXPO_PUBLIC_UNRELATED: 'private', EXPO_PUBLIC_BETA_SIGN_IN_ONLY: '0', EXPO_NO_DOTENV: '0',
  DASHSCOPE_API_KEY: 'private', GEMINI_API_KEY: 'private', NODE_OPTIONS: '--require private',
}
const script = '_expo/static/js/web/index-0123456789abcdef.js'
function fixture(t) {
  const web = mkdtempSync(join(realpathSync(tmpdir()), 'as-beta-test-'))
  t.after(() => rmSync(web, { recursive: true, force: true }))
  const out = join(web, 'output')
  const args = ['--site', site + '/', '--out', out]
  mkdirSync(join(web, '_expo/static/js/web'), { recursive: true })
  writeFileSync(join(web, 'index.html'), `<html lang="en"><head></head><body><div id="root"></div><script src="/${script}" defer></script></body></html>`)
  return { web, out, args }
}

test('Web build starts offline and clean; chat and invite-only notebook sign-in are independent opt-ins', t => {
  const { args } = fixture(t)
  const basic = { PATH: '/bin', CI: '1', NODE_ENV: 'production', EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1', EXPO_OFFLINE: '1' }
  const chat = { EXPO_PUBLIC_COACH_BETA_URL: site }
  const sync = { EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_ANON_KEY: key, EXPO_PUBLIC_BETA_SIGN_IN_ONLY: '1' }
  assert.deepEqual(betaOptions(args, source).env, basic)
  assert.deepEqual(betaOptions([...args, '--coach'], source).env, { ...basic, ...chat })
  assert.deepEqual(betaOptions([...args, '--sync'], source).env, { ...basic, ...sync })
  assert.deepEqual(betaOptions([...args, '--coach', '--sync'], source).env, { ...basic, ...chat, ...sync })
})

test('beta rejects credentials in URLs, unexpected hosts, test, secret and legacy keys without printing them', t => {
  const { args, out } = fixture(t)
  for (const origin of ['http://127.0.0.1:8787', 'https://*.example', site + '/v1', site + '?code=private',
    site + '#private', 'https://u:private@tennis.example'])
    assert.throws(() => betaOptions(['--site', origin, '--out', out], source), /^Error: 用法：(?!.*private)/)
  for (const invalid of [undefined, site, url + ':444', url + '.example', url + '/rest/v1', url + '?api_key=private'])
    assert.throws(() => betaOptions([...args, '--sync'], { ...source, AFTERSWING_SYNC_URL: invalid }), /AFTERSWING_SYNC_URL/)
  for (const invalid of [undefined, 'offline-test-placeholder', 'eyJabc.def.ghi', 'sb_secret_' + key, 'sb_publishable_offline-test-placeholder'])
    assert.throws(() => betaOptions([...args, '--sync'], { ...source, AFTERSWING_SYNC_PUBLISHABLE_KEY: invalid }), /AFTERSWING_SYNC_PUBLISHABLE_KEY/)
  assert.equal(existsSync(out), false)
})

test('packaging rejects a wrong build or linked bundle, and never replaces an existing destination', t => {
  const { web, out, args } = fixture(t)
  const options = betaOptions(args, source)
  const entry = join(web, script)
  for (const config of [url, key, 'sb_secret_' + 'x'.repeat(24), 'offline-test-placeholder', 'AS' + '-2222'.repeat(5)]) {
    writeFileSync(entry, config)
    assert.throws(() => packageBeta(web, options), /未获准/)
  }
  writeFileSync(entry, 'local')
  assert.throws(() => packageBeta(web, betaOptions([...args, '--coach'], source)), /未编入/)
  assert.equal(existsSync(out), false)
  mkdirSync(out)
  writeFileSync(join(out, 'index.html'), 'existing')
  assert.throws(() => betaOptions(args, source), /已存在/)
  assert.throws(() => packageBeta(web, options), { code: 'EEXIST' })
  assert.equal(readFileSync(join(out, 'index.html'), 'utf8'), 'existing')
  rmSync(entry)
  symlinkSync(join(out, 'index.html'), entry)
  assert.throws(() => packageBeta(web, options), /不能是链接/)
})

test('standalone output retains teaching media, viewer navigation, licenses and only the player skill from core', t => {
  const { web, out, args } = fixture(t)
  writeFileSync(join(web, script), [site, url, key].join('\n'))
  for (const file of ['.env', 'private.csv', 'metadata.json', 'ios.js', 'app.js.map'])
    writeFileSync(join(web, file), 'not for export')
  packageBeta(web, betaOptions([...args, '--coach', '--sync'], source))
  const text = file => readFileSync(join(out, file), 'utf8')
  const html = text('index.html')
  assert.ok(html.includes(`src="./${script}"`))
  assert.match(html, /href="\.\/frontend\/assets\/type\/type\.css"/)
  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest" data-revision="[a-f0-9]{20}"/)
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\.\/frontend\/assets\/icons\/apple-touch-icon\.png"/)
  assert.match(text('docs/design/v3/viewer3d/index.html'), /href="(?:\.\.\/){4}#tech"/)
  assert.doesNotMatch(text('docs/design/v3/viewer3d/main.js'), /cardURL\.hash = query/)
  for (const file of [script, 'sw.js', 'manifest.webmanifest', 'LICENSE', 'content/LICENSE', 'frontend/assets/type/LICENSE-Noto.txt',
    'frontend/assets/icons/app-192.png', 'frontend/assets/icons/app-512.png',
    'frontend/assets/icons/apple-touch-icon.png', 'frontend/assets/icons/app-maskable-512.png',
    'frontend/assets/guide/first-note.png', 'frontend/assets/guide/first-note.mp4',
    'frontend/assets/type/LICENSE-Smiley.txt', 'frontend/assets/home/court.png', 'docs/design/v3/flat-player.js',
    'docs/design/v3/viewer3d/vendor/LICENSE', 'content/motion/anim3d/LICENSE', 'content/motion/anim3d/bh.two_handed.json',
    'content/media/flat/bh.two_handed-light.mp4', 'content/media/figure/flat/phases/sv.kick-clock-dark.svg'])
    assert.ok(existsSync(join(out, file)), file)
  const skill = 'core/coaching/skills/afterswing-plan/SKILL.md'
  assert.equal(text(skill), readFileSync(join(import.meta.dirname, '..', skill), 'utf8'))
  const coreFiles = readdirSync(join(out, 'core'), { recursive: true, withFileTypes: true })
    .filter(entry => !entry.isDirectory())
  assert.equal(coreFiles.length, 1)
  assert.ok(coreFiles[0].isFile())
  for (const file of ['.env', 'private.csv', 'metadata.json', 'ios.js', 'app.js.map', 'backend', 'journal',
    'frontend/journal', 'frontend/src', 'frontend/assets/icons/app-1024.png', 'docs/design/v3/prototype.html', 'docs/design/v3/notebook.js'])
    assert.equal(existsSync(join(out, file)), false, file)
})

test('app icons are full-size opaque PNGs, and installation stays inside the notebook directory', () => {
  const root = join(import.meta.dirname, '..')
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest')))
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.start_url, './')
  assert.equal(manifest.scope, './')
  assert.deepEqual(manifest.icons.map(i => [i.sizes, i.purpose]), [
    ['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable'],
  ])
  function check(file, size) {
    const bytes = readFileSync(join(root, file))
    assert.equal(bytes.toString('ascii', 1, 4), 'PNG')
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes[25]], [size, size, 2], file)
  }
  for (const icon of manifest.icons) {
    assert.match(icon.src, /^\.\/frontend\/assets\/icons\/[\w-]+\.png$/)
    check(icon.src, parseInt(icon.sizes))
  }
  check('frontend/assets/icons/apple-touch-icon.png', 180)
  const { expo } = JSON.parse(readFileSync(join(root, 'frontend/app.json')))
  check(join('frontend', expo.icon), 1024)
})
