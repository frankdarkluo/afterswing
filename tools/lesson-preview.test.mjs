import assert from 'node:assert/strict'
import { once } from 'node:events'
import { linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { startLessonPreview } from './lesson-preview.mjs'

const entry = '<html><head><link rel="manifest" data-revision="0123456789abcdef1234"></head>' +
  '<body><script src="./_expo/static/js/web/index-abc.js" defer></script></body></html>'
const clip = (id, key = id) => ({
  id, file: `clips/${key}.mp4`, start: 3.2, end: 18.9, focus: '抛球 < 摩擦',
  source: '/private/original.mp4', noteId: 'private-id', title: '原片标题', note: '私人转写',
})
const manifest = (...clips) => JSON.stringify({ version: 1, clips })
const tags = html => JSON.parse(html.match(/<script type="application\/json" id="afterswing-lessons">(.*?)<\/script><\/head>/)[1])

async function fixture(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'afterswing-lessons-'))
  const web = join(root, 'frontend/dist'), dir = join(root, '.local/lessons')
  function put(folder, name, data) {
    const file = join(folder, name)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, data)
    return file
  }
  const index = put(web, 'index.html', entry)
  const server = startLessonPreview(0, root)
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    rmSync(root, { recursive: true, force: true })
  })
  await once(server, 'listening')
  const { address, port } = server.address()
  assert.equal(address, '127.0.0.1')
  function read(path, headers = {}, method = 'GET') {
    return new Promise((resolve, reject) => {
      const req = request({ host: address, port, path, method, headers }, res => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', chunk => { body += chunk })
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }))
      })
      req.on('error', reject)
      req.end()
    })
  }
  return { read, put, web, dir, index, origin: `http://${address}:${port}` }
}

test('private entry exposes only installed, matching lesson metadata; removing a clip or the manifest restores placeholders', async t => {
  const { read, put, dir, index, web } = await fixture(t)
  assert.deepEqual(tags((await read('/')).body), {})
  const file = put(dir, 'clips/sv.kick.mp4', 'selected')
  for (const key of ['sv.toss', 'vo-01', 'vo-01-fh', 'vo-01-bh', 'sv.kick-bh', 'sv-99', 'fh-02', 'fh-05', 'sv.secret'])
    put(dir, `clips/${key}.mp4`, key)
  const config = put(dir, 'manifest.json', manifest(clip('sv.kick'), clip('sv.toss'),
    { ...clip('vo-01', 'vo-01-fh'), side: '正手' }, { ...clip('vo-01', 'vo-01-bh'), side: '反手' },
    clip('vo-01'), { ...clip('sv.kick', 'sv.kick-bh'), side: '反手' },
    clip('sv-99'), clip('sv.secret'), clip('fh.topspin'), clip('fh-02', 'sv.kick'),
    { ...clip('fh-05'), end: 1 }, { ...clip('sv.flat'), file: '../original.mp4' }, null))
  const { body, headers } = await read('/index.html?welcome=1')
  assert.deepEqual(Object.keys(tags(body)), ['sv.kick', 'sv.toss', 'vo-01-fh', 'vo-01-bh'])
  assert.deepEqual(tags(body)['sv.kick'], { seconds: 16, focus: '抛球 < 摩擦' })
  assert.doesNotMatch(body, /data-revision|private|original|原片标题|转写|抛球 <|clips\/|\.local|__lessons/)
  assert.match(headers['cache-control'], /no-store/)
  assert.equal(headers['cross-origin-resource-policy'], 'same-origin')
  assert.equal(readFileSync(index, 'utf8'), entry)
  assert.deepEqual((await read('/__lessons/vo-01-bh.mp4')).body, 'vo-01-bh')
  for (const path of ['/__lessons/fh-02.mp4', '/__lessons/fh.topspin.mp4', '/__lessons/sv.secret.mp4',
    '/__lessons/vo-01.mp4', '/__lessons/sv.kick-bh.mp4', '/__lessons/sv-99.mp4', '/__lessons/fh-05.mp4'])
    assert.equal((await read(path)).status, 404, path)
  rmSync(file)
  assert.equal((await read('/__lessons/sv.kick.mp4')).status, 404)
  assert.ok(!('sv.kick' in tags((await read('/')).body)))
  writeFileSync(config, 'not json')
  assert.deepEqual(tags((await read('/')).body), {})
  assert.equal((await read('/__lessons/vo-01-bh.mp4')).status, 404)
  assert.throws(() => readFileSync(join(web, '__lessons/vo-01-bh.mp4')), { code: 'ENOENT' })
})

test('public and private MP4s support HEAD, single byte intervals and seeking from either end', async t => {
  const { read, put, dir, web, origin } = await fixture(t)
  put(dir, 'manifest.json', manifest(clip('sv.kick')))
  const publicPath = 'content/media/flat/fh.topspin-light.mp4'
  put(web, publicPath, '0123456789')
  put(dir, 'clips/sv.kick.mp4', '0123456789')
  for (const path of ['/' + publicPath, '/__lessons/sv.kick.mp4']) {
    const head = await read(path, { origin }, 'HEAD')
    assert.equal(head.status, 200)
    assert.equal(head.body, '')
    assert.equal(head.headers['content-type'], 'video/mp4')
    assert.equal(head.headers['accept-ranges'], 'bytes')
    assert.equal(head.headers['content-length'], '10')
    for (const [range, span, body] of [['0-1', '0-1', '01'], ['7-', '7-9', '789'], ['-2', '8-9', '89'], ['8-50', '8-9', '89']]) {
      const res = await read(path, { range: `bytes=${range}` })
      assert.equal(res.status, 206)
      assert.equal(res.headers['content-range'], `bytes ${span}/10`)
      assert.equal(res.headers['content-length'], String(body.length))
      assert.equal(res.body, body)
    }
    for (const range of ['bytes=10-', 'bytes=3-1', 'bytes=-0', 'bytes=0-5,7-9']) {
      const res = await read(path, { range })
      assert.equal(res.status, 416)
      assert.equal(res.headers['content-range'], 'bytes */10')
    }
  }
})

test('only listed Web files and same-origin read requests are accepted; links do not count as installed clips', async t => {
  const { read, put, dir, web } = await fixture(t)
  put(web, 'docs/design/v3/viewer3d/index.html', 'embedded viewer')
  assert.equal((await read('/docs/design/v3/viewer3d/')).headers['content-security-policy'], "frame-ancestors 'self'")
  assert.equal((await read('/')).headers['content-security-policy'], "frame-ancestors 'none'")
  for (const [name, mime] of [['_expo/static/js/web/index-abc.js', 'text/javascript'],
    ['frontend/assets/pose/wasm/vision_wasm_internal.wasm', 'application/wasm'],
    ['frontend/assets/pose/pose_landmarker_full.task', 'application/octet-stream']]) {
    put(web, name, 'static')
    assert.equal((await read('/' + name)).headers['content-type'], mime)
  }
  put(web, '_expo/static/js/web/index-def.js', 'unlisted')
  put(web, 'test.mp4', 'unlisted')
  put(dir, 'manifest.json', manifest(clip('sv.kick'), clip('sv.flat')))
  const source = put(dir, 'original.mp4', 'not a selected clip')
  mkdirSync(join(dir, 'clips'))
  symlinkSync(source, join(dir, 'clips/sv.kick.mp4'))
  linkSync(source, join(dir, 'clips/sv.flat.mp4'))
  symlinkSync(source, join(web, 'manifest.webmanifest'))
  assert.deepEqual(tags((await read('/')).body), {})
  for (const path of ['/manifest.webmanifest', '/test.mp4', '/_expo/static/js/web/index-def.js',
    '/__lessons/sv.flat.mp4', '/__lessons/sv.kick.mp4', '/__lessons/', '/__lessons/manifest.json',
    '/.local/lessons/manifest.json', '/__lessons/../original.mp4', '/%2e%2e/index.html', '/docs/'])
    assert.equal((await read(path)).status, 404, path)
  assert.equal((await read('/', {}, 'POST')).status, 405)
  for (const headers of [{ host: 'foreign.invalid' }, { origin: 'https://foreign.invalid' },
    { referer: 'https://foreign.invalid/' }, { 'sec-fetch-site': 'same-site' }]) {
    const res = await read('/', headers)
    assert.equal(res.status, 403)
    assert.equal(res.headers['access-control-allow-origin'], undefined)
  }
})
