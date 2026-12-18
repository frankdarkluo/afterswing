// Local, self-contained review. Read only named public assets, never a directory tree.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { archivePath, baseline } from './compare.mjs'

const root=join(import.meta.dirname,'../..'), ui='tools/motion-review/'
const viewer='docs/design/v3/viewer3d/', fonts='frontend/assets/type/'
const read=(path,old=false)=>old
  ? execFileSync('git',['show',`${baseline}:${archivePath(path)}`],{cwd:root,maxBuffer:16*1024*1024})
  : readFileSync(join(root,path))
const data=(mime,bytes)=>`data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
const index=JSON.parse(read('content/motion/anim3d/index.json'))
const files={'/content/motion/anim3d/index.json':index,'/status.json':JSON.parse(read('docs/motion/motion-review-status.json'))}
const three=viewer+'vendor/three.module.min.js'
const imports={'/compare.mjs':data('text/javascript',read(ui+'compare.mjs')),['/'+three]:data('text/javascript',read(three))}
// Data modules have no base URL. Resolve their dependencies through the import map.
imports['as-three']=imports['/'+three]
for(const prefix of ['','/before']){
  const old=!!prefix
  const asset=path=>prefix+'/'+path
  const json=path=>{files[asset(path)]=JSON.parse(read(path,old))}
  json('content/media/figure/flat/style.json')
  for(const {id} of index){
    if(!/^[a-z]+\.[a-z_]+$/.test(id))throw Error(`Unexpected stroke: ${id}`)
    json(`content/motion/anim3d/${id}.json`)
    for(const theme of ['light','dark']){
      const path=`content/media/flat/${id}-${theme}.mp4`
      files[asset(path)]=data('video/mp4',read(path,old))
    }
  }
  for(const file of ['rig.js','figure.js']){
    const code=read(viewer+file,old).toString().replaceAll('./vendor/three.module.min.js','as-three')
      .replaceAll('./rig.js',old?'as-before-rig':'as-rig')
    imports[asset(viewer+file)]=data('text/javascript',code)
  }
  imports[old?'as-before-rig':'as-rig']=imports[asset(viewer+'rig.js')]
}
const shell=read(ui+'index.html').toString().split('<script type="importmap">')[0]
  .replace('url(/font.woff2)',`url(${data('font/woff2',read(fonts+'noto-sc-reading.woff2'))})`)
const license=[viewer+'vendor/LICENSE',fonts+'LICENSE-Noto.txt','content/motion/anim3d/LICENSE'].map(p=>read(p).toString()).join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;')
const html=`${shell}<details><summary>许可与来源</summary>教学动作改编自 Tennis-MoCap，出处与修改见各动作的 source。<pre style="white-space:pre-wrap">${license}</pre></details>
<script id="bundle" type="application/json">${JSON.stringify(files).replaceAll('<','\\u003c')}</script>
<script type="importmap">${JSON.stringify({imports})}</script>
<script type="module">${read(ui+'review.js')}</script></html>`
const out=join(root,'.review/motion-current')
mkdirSync(out,{recursive:true})
const path=join(out,'AfterSwing-Review.html')
writeFileSync(path+'.tmp',html)
renameSync(path+'.tmp',path)
console.log(path)
