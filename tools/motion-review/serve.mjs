// Local-only, fixed asset allowlist. Never serve the checkout or private reference directory.
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { archivePath, baseline } from './compare.mjs'
const root = new URL('../../', import.meta.url)
const mime = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html; charset=utf-8', '.woff2': 'font/woff2', '.mp4': 'video/mp4' }
const index = JSON.parse(readFileSync(new URL('content/motion/anim3d/index.json',root)))
const allowed = new Set(['content/motion/anim3d/index.json','content/media/figure/flat/style.json',
  ...['rig.js','figure.js','vendor/three.module.min.js'].map(f=>'docs/design/v3/viewer3d/'+f),
  ...index.flatMap(({id})=>['content/motion/anim3d/'+id+'.json', ...['light','dark'].map(t=>`content/media/flat/${id}-${t}.mp4`)])])
const ui = new Map([['/','tools/motion-review/index.html'],['/review.js','tools/motion-review/review.js'],
  ['/compare.mjs','tools/motion-review/compare.mjs'],['/status.json','docs/motion/motion-review-status.json'],['/font.woff2','frontend/assets/type/noto-sc-reading.woff2']])
const version = path => execFileSync('git',['show',`${baseline}:${archivePath(path)}`],{cwd:root,maxBuffer:16*1024*1024})
version('content/motion/anim3d/index.json')
const server = createServer((req,res)=>{
  const url = req.url.split('?')[0], before = url.startsWith('/before/')
  const path = ui.get(url) ?? url.slice(before ? 8 : 1)
  if (!['GET','HEAD'].includes(req.method) || (!ui.has(url) && !allowed.has(path))) return res.writeHead(404).end()
  try {
    const data = before ? version(path) : readFileSync(new URL(path,root))
    res.setHeader('Content-Type',mime[extname(path)])
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Accept-Ranges','bytes')
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '')
    const start = range ? Number(range[1]) : 0, end = Math.min(data.length-1,range?.[2] ? Number(range[2]) : data.length-1)
    if(start>end) return res.writeHead(416).end()
    if(range) res.setHeader('Content-Range',`bytes ${start}-${end}/${data.length}`)
    res.setHeader('Content-Length',end-start+1)
    res.writeHead(range?206:200).end(data.subarray(start,end+1))
  } catch { res.writeHead(404).end() }
})
server.listen(Number(process.argv[2] ?? 8791),'127.0.0.1',()=>console.log(`AfterSwing · http://127.0.0.1:${server.address().port}/`))
