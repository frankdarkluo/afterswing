// Local static server. Only serve the journal and its public teaching assets.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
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
  if (path.endsWith('/')) path += 'index.html'
  const type = mime[extname(path).slice(1)]
  if (!type || !/^\/(journal|content|docs\/design\/v3)\/[a-zA-Z0-9._/-]+$/.test(path))
    return res.writeHead(404).end()
  try {
    const body = await readFile(new URL('..' + path, import.meta.url))
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
}).listen(3000, '127.0.0.1', () => console.log('AfterSwing • port 3000 • /journal/'))
