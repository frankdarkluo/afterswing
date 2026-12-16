import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {Stage} from '../docs/design/v3/viewer3d/stage.js';
import {Motion, Rig} from '../docs/design/v3/viewer3d/rig.js';
import {pointLabel, studyFor} from '../docs/design/v3/viewer3d/study.js';
import {layout} from '../docs/design/v3/issue-map/layout.js';
import {Group, Mesh, Vector3} from '../docs/design/v3/viewer3d/vendor/three.module.min.js';
const read = id => JSON.parse(fs.readFileSync(new URL(`../content/anim3d/${id}.json`,import.meta.url)));
const index = read('index');
test('serve preparation stays in motion but not in the teaching controls or numbered cards',()=>{
  const cards=fs.readFileSync(new URL('../docs/design/v3/cards.html',import.meta.url),'utf8');
  for(const {id} of index){
    const a=read(id), full=new Motion(a).phases, stops=full.filter(p=>pointLabel(id,p));
    if(!id.startsWith('sv.')) {assert.equal(stops.length,full.length,id);continue;}
    assert.deepEqual(full.slice(0,4).map(p=>p.name),['dribble','bounce','catch','ready']);
    assert.ok(stops.length>=3 && stops.every(p=>p.t>full[3].t),id);
    if(id==='sv.pinpoint') assert.equal(stops[0].name,'slide');
    if(id==='sv.serve_volley') assert.ok(stops.some(p=>p.name==='split')&&stops.some(p=>p.name==='volley'));
    if(['sv.flat','sv.kick','sv.slice'].includes(id)){
      const rows=cards.split('\n').filter(l=>l.includes('<li class="ph">')&&l.includes(`src="flat/${id}-`));
      assert.equal(rows.length,stops.length,id);
      stops.forEach((p,i)=>assert.ok(rows[i].includes(`${id}-${p.name}-light.png`)&&rows[i].includes(`>${i+1}</span>${pointLabel(id,p)}</h3>`),`${id} ${p.name}`));
    }
  }
});
test('all published teaching phases and declared insets exist in both themes',()=>{
  for(const {id} of index){
    const phases = read(id).phases.filter(p=>!p.fade_ms).map(p=>p.name), details = Object.keys(studyFor(id));
    assert.ok(details.length && details.every(n=>phases.includes(n)),id);
    for(const theme of ['light','dark'])for(const frame of [...phases,...details.map(n=>n+'-detail')])
      assert.ok(fs.existsSync(new URL(`../docs/design/v3/flat/${id}-${frame}-${theme}.png`,import.meta.url)),`${id} ${frame} ${theme}`);
  }
});
function trailsFor(a) {
  const motion=new Motion(a),rig=new Rig(a),samples=Stage.trackSamples(motion,rig);
  const racket=new Mesh();racket.material.uniforms={t0:{},t1:{}};
  const trails={racket,ball:new Group()};
  Stage.prototype.setTracks.call({trails},samples,a.ball_spec?.toss?motion.hits[0].t:undefined);
  return {trails,samples,motion,rig};
}
test('serve flight leaves a trail from contact; no tube bridges a missing ball',()=>{
  for(const {id} of index.filter(x=>x.id.startsWith('sv.'))){
    const a=read(id),{trails,samples}=trailsFor(a),tc=a.phases.find(p=>p.name==='contact').t;
    const long=trails.ball.children.filter(m=>m.material.uniforms.span.value>1);assert.equal(long.length,1,id);
    const {t0,t1}=long[0].material.uniforms;
    assert.equal(t0.value,tc,id);assert.ok(t1.value>tc+.08,id);
    assert.ok(trails.ball.children.some(m=>m.material.uniforms.t1.value===tc),id);
    for(const mesh of trails.ball.children){const {t0,t1}=mesh.material.uniforms;assert.ok(samples.filter(s=>s.t>=t0.value&&s.t<=t1.value).every(s=>s.ball));}
  }
});
test('the rendered trail rings follow the ball and racket into and out of every impact',()=>{
  // Read the shader's clock from the actual mesh, not the sampled path or its bounding box.
  function ring(mesh,t,expected,label) {
    const {position,uv}=mesh.geometry.attributes,{radialSegments:n,radius}=mesh.geometry.parameters;
    const {t0,t1}=mesh.material.uniforms;
    let i=0;
    while(i<uv.count && Math.abs(t0.value+(t1.value-t0.value)*uv.getX(i)-t)>1e-7)i+=n+1;
    assert.ok(i<uv.count,`${label}: no ring at impact time`);
    const center=new Vector3(),p=new Vector3();
    for(let j=0;j<n;j++){
      p.fromBufferAttribute(position,i+j);
      assert.ok(Math.abs(p.distanceTo(expected)-radius)<.001,`${label}: displaced or collapsed tube`);
      center.add(p);
    }
    assert.ok(center.divideScalar(n).distanceTo(expected)<.001,label);
  }
  for(const {id} of index){
    const a=read(id);
    if(!a.ball_spec?.hits.length)continue;
    const {trails,motion,rig}=trailsFor(a);
    for(const {phase} of a.ball_spec.hits)for(const ms of [-5,0,5]){
      const t=a.phases.find(p=>p.name===phase).t+ms/a.duration_ms,label=`${id} ${phase} ${ms} ms`;
      const p=motion.at(t);rig.pose(p);
      ring(trails.racket,t,rig.at('racket',0,-rig.bones.racket,0),label);
      const active=trails.ball.children.filter(({material:{uniforms:u}})=>t>=u.t0.value&&t<=u.t1.value);
      assert.ok(active.length,label);
      for(const mesh of active)ring(mesh,t,p.ball,label);
    }
  }
});
test('graph arrangement is repeatable and node size is connectivity, not a root diagnosis',()=>{
  const nodes=Array.from({length:6},(_,i)=>({id:String(i),label:'测试节点',root:i===0}));const links=[{from:'1',to:'3'},{from:'2',to:'3'},{from:'4',to:'3'}];
  const coords=layout(nodes,links);assert.deepEqual(coords,layout(nodes.slice().reverse(),links));
  const by=Object.fromEntries(coords.map(n=>[n.id,n]));assert.ok(by['3'].r>by['0'].r);
  for(const n of coords)assert.ok(Number.isFinite(n.x+n.y)&&n.x>=n.r&&n.y>=n.r&&n.x<=320-n.r&&n.y<=300-n.r);
});
