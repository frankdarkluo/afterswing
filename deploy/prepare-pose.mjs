// Expo serves public/ during development and copies it as-is on Web export.
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'

const root = join(import.meta.dirname, '..')
const app = join(root, 'frontend')
const prefix = 'frontend/assets/pose'
const sdkFiles = ['vision_bundle.js', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm', 'LICENSE', 'NOTICE']
const task = 'pose_landmarker_full.task'
const url = `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/${task}`
const full = { bytes: 9398198, sha256: '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1' }
const names = ['poseWorker.js', ...sdkFiles, task]
export const poseFiles = names.map(name => `${prefix}/${name}`)

// Never silently publish an unlisted file or follow a link in generated assets.
function checkTree(dir, allowed) {
  if (!lstatSync(dir, { throwIfNoEntry: false })) return
  if (realpathSync(dir) !== dir) throw Error('姿态资源目录不能是链接。')
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && allowed.includes(entry.name) && lstatSync(join(dir, entry.name)).nlink === 1) continue
    const children = allowed.filter(p => p.startsWith(entry.name + '/')).map(p => p.slice(entry.name.length + 1))
    if (!entry.isDirectory() || !children.length) throw Error('公开资源目录含清单以外的文件或链接，请先移出再打包。')
    checkTree(join(dir, entry.name), children)
  }
}

function runtime() {
  const require = createRequire(join(app, 'package.json'))
  const sdk = dirname(require.resolve('@mediapipe/tasks-vision/vision_bundle.js'))
  if (require(join(sdk, 'package.json')).version !== require('./package.json').dependencies['@mediapipe/tasks-vision'])
    throw Error('MediaPipe 版本与工作区不符，请运行 npm ci。')
  const files = new Map()
  for (const name of ['poseWorker.js', ...sdkFiles]) {
    const file = name === 'poseWorker.js' ? join(app, 'src/training', name) : join(sdk, name)
    if (realpathSync(file) !== file) throw Error('姿态资源不能是链接。')
    files.set(name, readFileSync(file))
  }
  return files
}

function valid(bytes, expected) {
  return bytes.length === expected.bytes && createHash('sha256').update(bytes).digest('hex') === expected.sha256
}

function cached(dir, expected) {
  const path = join(dir, task)
  if (lstatSync(path, { throwIfNoEntry: false })?.size !== expected.bytes) return
  const bytes = readFileSync(path)
  if (valid(bytes, expected)) return bytes
}

async function download(request, expected) {
  const response = await request(url, { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(20_000) })
  if (response.status !== 200 || !response.body) throw Error('模型下载失败。')
  // Bound the transfer even when an intermediary omits Content-Length.
  const bytes = Buffer.alloc(expected.bytes)
  let offset = 0
  for await (const chunk of response.body) {
    if (offset + chunk.length > bytes.length) throw Error('模型大小不符。')
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  if (offset !== bytes.length || !valid(bytes, expected)) throw Error('模型校验失败。')
  return bytes
}

function install(dir, files) {
  mkdirSync(join(dir, 'wasm'), { recursive: true })
  checkTree(dir, names)
  for (const [name, bytes] of files) writeFileSync(join(dir, name), bytes)
}

export async function preparePose(publicDir = join(app, 'public'), request = fetch, expected = full) {
  const base = resolve(publicDir)
  checkTree(base, poseFiles)
  const dir = join(base, prefix)
  const files = runtime()
  if (!cached(dir, expected)) {
    // A fresh Pages checkout already carries the pinned model. Reuse it offline,
    // but always source the worker and SDK from this build.
    let shipped
    if (base === join(app, 'public')) {
      const pages = join(root, prefix)
      checkTree(pages, names)
      shipped = cached(pages, expected)
    }
    try {
      files.set(task, shipped ?? await download(request, expected))
    } catch {
      // A corrupt cache must not survive an offline rebuild. Only remove known generated outputs.
      checkTree(base, poseFiles)
      if (!cached(dir, expected)) {
        for (const name of names) rmSync(join(dir, name), { force: true })
        console.warn('姿态模型下载或校验失败，仍可记球和手动标记。联网后运行 node deploy/prepare-pose.mjs 重试。')
        return false
      }
    }
  }
  install(dir, files)
  return true
}

// Recheck the exported bytes before copying them to a separately published site.
export function packagePose(web, out, expected = full) {
  const src = resolve(web, prefix), dest = resolve(out, prefix)
  checkTree(src, names)
  checkTree(dest, names)
  const hasFiles = dir => names.some(name => lstatSync(join(dir, name), { throwIfNoEntry: false }))
  if (!hasFiles(src) && !hasFiles(dest)) return false
  const model = cached(src, expected)
  if (!model) throw Error('导出的姿态模型不完整或已变化，请重新运行 npm run export。')
  const files = runtime()
  for (const [name, bytes] of files)
    if (!bytes.equals(readFileSync(join(src, name)))) throw Error(`导出的姿态资源已变化：${name}，请重新导出。`)
  files.set(task, model)
  install(dest, files)
  return true
}

if (import.meta.main && await preparePose()) console.log('本机姿态资源已校验：./frontend/assets/pose/')
