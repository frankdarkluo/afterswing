// Opt-in loopback preview. Nothing under .local/ is copied into the Web export.
import { createReadStream, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream'
import { pairedFilm, publicCards } from '../core/coaching/library.ts'
import { guides } from '../frontend/src/technique/guides.ts'
import { poseFiles } from '../deploy/prepare-pose.mjs'
import { publicFiles } from '../deploy/public-files.mjs'

const ids = new Set([...publicCards, ...guides].map(item => item.id))
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.md': 'text/markdown; charset=utf-8',
}

function regular(file) {
  try {
    const stat = lstatSync(file)
    if (stat.isFile() && stat.size && stat.nlink === 1 && realpathSync(file) === file) return stat
  } catch { /* Missing, unreadable or linked assets are unavailable. */ }
}

// Recheck both the manifest and the selected file on playback, not only when rendering the menu.
function lessons(dir, only) {
  const result = new Map()
  const file = join(dir, 'manifest.json')
  if (!regular(file)) return result
  let manifest
  try { manifest = JSON.parse(readFileSync(file, 'utf8')) } catch { return result }
  if (manifest?.version !== 1 || !Array.isArray(manifest.clips)) return result
  for (const clip of manifest.clips) {
    if (!ids.has(clip?.id)) continue
    const { id, side, start, end, focus } = clip
    const key = id + (side === '正手' ? '-fh' : side === '反手' ? '-bh' : '')
    if ((pairedFilm(id) ? side !== '正手' && side !== '反手' : side !== undefined) || (only && key !== only) ||
        clip.file !== `clips/${key}.mp4` ||
        !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < 3 || end - start > 18 ||
        typeof focus !== 'string' || !focus.trim() || focus.length > 60 || /[/\\\r\n]|\.(mp4|mov|mkv|webm)\b/i.test(focus) ||
        !regular(join(dir, clip.file))) continue
    result.set(key, { seconds: Math.round(end - start), focus: focus.trim() })
  }
  return result
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match) return
  const [, from, to] = match
  const start = from ? Number(from) : Math.max(0, size - Number(to))
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1
  if (start <= end) return { start, end }
}

export function startLessonPreview(port = 3217, root = join(import.meta.dirname, '..')) {
  const web = resolve(root, 'frontend/dist'), dir = resolve(root, '.local/lessons')
  const index = join(web, 'index.html')
  if (!regular(index)) throw Error('请先运行 npm run export，生成 Web 入口。')
  // Without the revision, InstallApp does not register a service worker for this private preview.
  const html = readFileSync(index, 'utf8').replace(/\sdata-revision="[a-f0-9]*"/g, '')
  const bundle = html.match(/<script src="\.?\/(_expo\/static\/js\/web\/index-[a-f0-9]+\.js)"/)?.[1]
  const allowed = new Set([...publicFiles, ...poseFiles, 'manifest.webmanifest', 'journal/index.html'])
  if (bundle) allowed.add(bundle)
  return createServer((req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    const { host, origin, referer, range } = req.headers
    const own = `http://${host}`
    const suffix = req.socket.localPort === 80 ? '' : `:${req.socket.localPort}`
    if (![`127.0.0.1${suffix}`, `localhost${suffix}`].includes(host) ||
        (origin && origin !== own) || (referer && !referer.startsWith(own + '/')) ||
        ![undefined, 'same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return res.writeHead(403).end()
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    const path = req.url.split('?')[0]
    const name = path.slice(1) + (path.endsWith('/') ? 'index.html' : '')
    if (!path.startsWith('/')) return res.writeHead(404).end()
    if (name === 'docs/design/v3/viewer3d/index.html')
      res.setHeader('Content-Security-Policy', "frame-ancestors 'self'")
    if (name === 'index.html') {
      const json = JSON.stringify(Object.fromEntries(lessons(dir))).replaceAll('<', '\\u003c')
      const tag = `<script type="application/json" id="afterswing-lessons">${json}</script>`
      const body = html.replace('</head>', () => tag + '</head>')
      return res.writeHead(200, { 'Content-Type': mime['.html'], 'Content-Length': Buffer.byteLength(body) })
        .end(req.method === 'HEAD' ? undefined : body)
    }
    const key = /^__lessons\/([a-z0-9._-]+)\.mp4$/.exec(name)?.[1]
    let file
    if (key && lessons(dir, key).has(key)) file = join(dir, 'clips', `${key}.mp4`)
    else if (allowed.has(name)) file = join(web, name)
    const stat = file && regular(file)
    if (!stat) return res.writeHead(404).end()
    const ext = extname(name)
    res.setHeader('Content-Type', mime[ext] ?? 'text/plain; charset=utf-8')
    let bytes
    if (ext === '.mp4') {
      res.setHeader('Accept-Ranges', 'bytes')
      if (range) {
        bytes = byteRange(range, stat.size)
        if (!bytes) return res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end()
        res.setHeader('Content-Range', `bytes ${bytes.start}-${bytes.end}/${stat.size}`)
      }
    }
    res.writeHead(bytes ? 206 : 200, { 'Content-Length': bytes ? bytes.end - bytes.start + 1 : stat.size })
    if (req.method === 'HEAD') return res.end()
    pipeline(createReadStream(file, bytes), res, () => { /* Seeking may cancel the previous request. */ })
  }).listen(port, '127.0.0.1')
}

if (import.meta.main) {
  const port = process.argv[2] ?? '3217'
  if (process.argv.length > 3 || !/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535)
    throw Error('用法：node tools/lesson-preview.mjs [端口号]')
  const server = startLessonPreview(+port)
  server.on('listening', () => console.log(`随挥笔记 · 本机讲解预览：http://127.0.0.1:${server.address().port}/`))
}
