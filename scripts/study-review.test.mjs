import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {Stage} from '../docs/design/v3/viewer3d/stage.js';
import {Motion} from '../docs/design/v3/viewer3d/rig.js';
import {studyFor} from '../docs/design/v3/viewer3d/study.js';
import {layout} from '../docs/design/v3/issue-map/layout.js';
import {Group, Mesh, Vector3} from '../docs/design/v3/viewer3d/vendor/three.module.min.js';
const read = id => JSON.parse(fs.readFileSync(new URL(`../content/anim3d/${id}.json`,import.meta.url)));
const index = read('index');
test('all published teaching phases and declared insets exist in both themes',()=>{
  for(const {id} of index){
    const phases = read(id).phases.filter(p=>!p.fade_ms).map(p=>p.name), details = Object.keys(studyFor(id));
    assert.ok(details.length && details.every(n=>phases.includes(n)),id);
    for(const theme of ['light','dark'])for(const frame of [...phases,...details.map(n=>n+'-detail')])
      assert.ok(fs.existsSync(new URL(`../docs/design/v3/flat/${id}-${frame}-${theme}.png`,import.meta.url)),`${id} ${frame} ${theme}`);
  }
});
test('serve flight leaves a trail from contact; no tube bridges a missing ball',()=>{
  for(const {id} of index.filter(x=>x.id.startsWith('sv.'))){
    const a=read(id),motion=new Motion(a), tc=a.phases.find(p=>p.name==='contact').t;
    const samples=Array.from({length:241},(_,i)=>{const t=i*.9999/240;return {t,racket:new Vector3(t,0,0),ball:motion.at(t).ball?.clone()};});
    const racket=new Mesh();racket.material.uniforms={t0:{},t1:{}};
    const trails={racket,ball:new Group()};Stage.prototype.setTracks.call({trails},samples,tc);
    const long=trails.ball.children.filter(m=>m.material.uniforms.span.value>1);assert.equal(long.length,1,id);
    const {t0,t1}=long[0].material.uniforms;
    assert.ok(Math.abs(t0.value-tc)<1/240 && t1.value>tc+.08,id);
    for(const mesh of trails.ball.children){const {t0,t1}=mesh.material.uniforms;assert.ok(samples.filter(s=>s.t>=t0.value&&s.t<=t1.value).every(s=>s.ball));}
  }
});
test('graph arrangement is repeatable and node size is connectivity, not a root diagnosis',()=>{
  const nodes=Array.from({length:6},(_,i)=>({id:String(i),label:'测试节点',root:i===0}));const links=[{from:'1',to:'3'},{from:'2',to:'3'},{from:'4',to:'3'}];
  const coords=layout(nodes,links);assert.deepEqual(coords,layout(nodes.slice().reverse(),links));
  const by=Object.fromEntries(coords.map(n=>[n.id,n]));assert.ok(by['3'].r>by['0'].r);
  for(const n of coords)assert.ok(Number.isFinite(n.x+n.y)&&n.x>=n.r&&n.y>=n.r&&n.x<=320-n.r&&n.y<=300-n.r);
});
