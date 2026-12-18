// Local static server. Only serve the journal and its public teaching assets.
import { createServer } from 'node:http'
import { readFile, realpath } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { publicFiles } from '../deploy/public-files.mjs'
const root = join(import.meta.dirname, '..')
const mime = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  png: 'image/png',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  mp4: 'video/mp4',
}
createServer(async (req, res) => {
  if (!URL.canParse(req.url, 'http://localhost')) return res.writeHead(400).end()
  let path = new URL(req.url, 'http://localhost').pathname
  if (path === '/' || path === '/journal') return res.writeHead(302, { Location: '/journal/' }).end()
  // Retain the local journal's original service-worker scope and saved links.
  if (path.startsWith('/journal/')) path = '/frontend' + path
  if (path.endsWith('/')) path += 'index.html'
  const type = path === '/content/taxonomy/taxonomy.md' ? 'text/markdown; charset=utf-8' : mime[extname(path).slice(1)]
  if (!type || !publicFiles.has(path.slice(1))) return res.writeHead(404).end()
  try {
    const source = join(root, path)
    if (await realpath(source) !== source) return res.writeHead(404).end()
    const body = await readFile(source)
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
}).listen(3000, '127.0.0.1', () => console.log('AfterSwing • port 3000 • /journal/'))
