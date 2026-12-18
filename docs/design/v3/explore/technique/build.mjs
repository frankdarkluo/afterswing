// node docs/design/v3/explore/technique/build.mjs [output directory]
// A double-click review file, not an entry point in the shipped app. No account, CDN or local server.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { flatView } from '../../../../../tools/flat-take.js'
const root = resolve(import.meta.dirname, '../../../../..')
const out = resolve(process.argv[2] ?? join(root, '.review/technique'))
const read = path => readFileSync(join(root, path))
const design = path => read(`docs/design/v3/${path}`)
const data = (mime, bytes) => `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
const js = code => data('text/javascript', code)
const modules = { three: js(design('viewer3d/vendor/three.module.min.js')) }
for (const name of ['rig', 'figure']) {
  modules[name] = js(design(`viewer3d/${name}.js`).toString()
    .replace('./vendor/three.module.min.js', 'three').replace('./rig.js', 'rig'))
}
const font = read('frontend/assets/type/type.css').toString().replace(/url\("(.+?\.woff2)"\)/g,
  (_, file) => `url(${data('font/woff2', read('frontend/assets/type/' + file))})`)
const { categories } = JSON.parse(read('content/wiki/wiki.json'))
const pack = { style: JSON.parse(read('content/media/figure/flat/style.json')), takes: {} }
for (const [card, alternate] of [['vo-06'], ['vo-07'], ['vo-01'], ['vo-08'], ['vo-05'], ['dr-02'], ['dr-02', 'dr.backhand']]) {
  const row = categories[card.slice(0,2)].find(c => c.id === card)
  const id = alternate ?? row.anim.id
  const motion = JSON.parse(read(`content/motion/anim3d/${id}.json`))
  const phases = id === 'vo.first_recovery' ? ['contact', 'guard', 'land']
    : [id.startsWith('dr.') ? 'forward' : 'step', 'contact', 'follow']
  const labels = phases.map(key => ({forward:'前挥', contact:'触球', step:'上步', follow:'随挥', guard:'回拍', land:'落地'})[key])
  const item = pack.takes[id] = { motion, view: flatView(motion).toArray(), labels, times: phases.map(key => motion.phases.find(p => p.name === key).t),
    cue: row.cue, refs: row.sections.参考, status: row.review.status }
  for (const theme of ['light','dark']) item[theme] = {
    film: data('video/mp4', read(`content/media/flat/${id}-${theme}.mp4`)),
    frames: phases.map(k => data('image/png', read(`content/media/flat/${id}-${k}-${theme}.png`))),
  }
}
const licenses = ['docs/design/v3/viewer3d/vendor/LICENSE', 'frontend/assets/type/LICENSE-Noto.txt',
  'frontend/assets/type/LICENSE-Smiley.txt', 'content/motion/anim3d/LICENSE'].map(f => read(f).toString())
const serialize = obj => JSON.stringify(obj).replaceAll('<','\\u003c')
const page = readFileSync(join(import.meta.dirname,'preview.html'),'utf8')
  .replace('/* fonts */', () => font)
  .replace('<!-- wordmark -->', () => read('frontend/assets/type/m1-zh.svg').toString())
  .replace('<!-- materials -->', () => `<script type="importmap">${serialize({imports:modules})}</script>
<script type="application/json" id="assets">${serialize(pack)}</script>`)
  .replace('<!-- credits -->', () => licenses.join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;'))
  .replace('/* player */', () => readFileSync(join(import.meta.dirname,'player.js'),'utf8'))
mkdirSync(out,{recursive:true})
writeFileSync(join(out,'index.html'),page)
console.log(`Generated ${Object.keys(pack.takes).length} paired demonstrations at ${join(out, 'index.html')}`)
