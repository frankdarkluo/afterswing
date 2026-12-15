import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Figure, gripOf } from '../docs/design/v3/viewer3d/figure.js'
import { Motion, Rig } from '../docs/design/v3/viewer3d/rig.js'
import { Vector3 } from '../docs/design/v3/viewer3d/vendor/three.module.min.js'
import { check, checkStroke } from './anim3d-check.mjs'
import { gripProbe, soleProbe } from './motion-metrics.mjs'

const read = name => JSON.parse(readFileSync(new URL(`../content/${name}.json`,import.meta.url)))
const style = read('figure/flat/style')
function sample(id,variant) {
  const a=read('anim3d/'+id), rig=new Rig(a), motion=new Motion(a,variant)
  const figure=new Figure(rig,style,gripOf(a,id),{color:0,opacity:1}), sole=soleProbe(figure)
  function at(ms) {
    rig.pose(motion.at(ms/a.duration_ms)); figure.update()
    const palm=figure.opening[0]
    palm.updateWorldMatrix(true,false)
    return {weight:figure.holdWeight, palm:palm.getVertexPosition(0,new Vector3()).applyMatrix4(palm.matrixWorld)}
  }
  return {a,rig,motion,at,sole,figure}
}

test('four grip bevels keep all digits near the handle with the thumb opposed',()=>{
  for(const id of ['fh.topspin','fh.flat','bh.one_handed','bh.two_handed']){
    const {figure,at}=sample(id)
    at(0)
    const hand=figure.gripHand.children[0],part=hand.geometry.attributes.part
    const gap=Array(6).fill(Infinity),centers=gap.map(()=>new Vector3())
    const v=new Vector3()
    for(let i=0;i<part.count;i++){
      hand.getVertexPosition(i,v)
      const k=part.getX(i)
      if(Math.abs(v.y)<7)gap[k]=Math.min(gap[k],Math.hypot(v.x,v.z)-style.width.grip/2)
      centers[k].add(v.setY(0))
    }
    // Keep the nearest pad within a third of the narrowest fingertip radius.
    assert.ok(gap.every(d=>d<.28),`${id}: pad gaps ${gap}`)
    assert.equal(gripProbe(figure)(hand),0)
    for(const finger of centers.slice(1,5))assert.ok(finger.dot(centers[5])<0,id)
  }
})

test('two-handed backhands approach the upper grip without folding the support wrist back',()=>{
  for(const id of ['bh.two_handed','bh.defensive','bh.passing']){
    const {at,a,rig,figure}=sample(id)
    for(let ms=0;ms<=a.duration_ms;ms+=5){
      assert.equal(at(ms).weight,1)
      const elbow=rig.at('forearm_l',0,0,0),wrist=rig.at('hand_l',0,0,0)
      const heel=figure.holds.handle.heel.clone().applyMatrix4(rig.racket.matrixWorld)
      // Geometry guard for this rig, not a physiological angle limit.
      assert.ok(wrist.clone().sub(elbow).angleTo(heel.sub(wrist))<Math.PI/3,`${id} at ${ms}`)
    }
  }
})

test('a chip return and backhand volley release without flipping or teleporting the palm',()=>{
  for(const [id,start,end] of [['rt.chip',1100,1400],['vo.backhand',800,1120]]){
    const {at,figure}=sample(id)
    const mesh=figure.opening[0]
    let previous
    for(let ms=start;ms<=end;ms+=5){
      at(ms)
      const palm=mesh.getVertexPosition(0,new Vector3()).lerp(mesh.getVertexPosition(580,new Vector3()),.5).applyMatrix4(mesh.matrixWorld)
      const normal=new Vector3(0,0,1).transformDirection(mesh.matrixWorld)
      if(previous){
        assert.ok(palm.distanceTo(previous.palm)<3,`${id} at ${ms}`)
        assert.ok(normal.angleTo(previous.normal)<Math.PI/30,`${id} at ${ms}`)
      }
      previous={palm,normal}
    }
  }
})

test('the forehand support hand unwraps outside the fork, including the error demonstration',()=>{
  for(const variant of [undefined,'turn_short']){
    const {rig,figure,at}=sample('fh.topspin',variant)
    const depth=gripProbe(figure)
    for(let ms=420;ms<=580;ms++){
      at(ms)
      assert.ok(depth(figure.opening[0])<1e-5,`${variant??'main'}: palm or digit inside racket at ${ms} ms`)
      assert.ok(figure.holds.throat.link.scale.y<=16)
    }
  }
})

test('support thumb and little finger clear the rails and handle between 5 ms samples',()=>{
  // The grip lip can catch the little finger for less than a millisecond.
  for(const id of ['sl.approach','vo.approach_bh','vo.approach_fh','lb.defensive_bh','rt.block','sv.serve_volley','sl.backhand','fw.recovery']){
    const {a,motion,figure,at}=sample(id)
    const depth=gripProbe(figure)
    assert.ok(motion.handModes.length>1,id)
    for(const key of motion.handModes.slice(1)){
      const center=key.t*a.duration_ms
      for(let ms=center-75;ms<=center+75;ms+=.25){
        const {weight}=at(ms)
        if(weight>0 && weight<1)
          assert.ok(depth(figure.opening[0])<1e-5,`${id}: support hand inside grip at ${ms} ms`)
      }
    }
  }
})

test('impact keys retain racket speed without a single sharp pre-contact peak',()=>{
  // The checker's 10 ms chord speeds, not target speeds for a player or another stroke.
  for(const [id,speed] of [['oh.backhand',80],['sv.pinpoint',78],['lb.topspin_fh',64],['lb.recover_fh',64],
                          ['oh.retreat',100],['oh.bounce',89],['sl.forehand',56]]){
    const {info}=check(read('anim3d/'+id),id)
    const [hit]=info.racket
    assert.ok(Math.abs(hit.contact_kmh-speed)<=1,id)
    assert.ok(hit.share>=.89 && Math.abs(hit.peak_ms)<=10,id)
    assert.ok(info.motion.max_local_hand_step_deg<11,id)
  }
})

test('left palm holds the throat through the early turn, then releases without a second catch',()=>{
  const {at,rig}=sample('fh.topspin')
  for(const ms of [0,200,400])assert.equal(at(ms).weight,1)
  let last=1
  for(let ms=400;ms<=800;ms+=5){
    const {weight}=at(ms)
    assert.ok(weight<=last && last-weight<.06,`unexpected grip change at ${ms}`)
    last=weight
    if(ms>=575){
      const elbow=rig.at('forearm_l',0,0,0), wrist=rig.at('hand_l',0,0,0)
      assert.ok(wrist.clone().sub(elbow).angleTo(rig.at('hand_l',0,-8,0).sub(wrist))<Math.PI/8,`folded release at ${ms}`)
    }
  }
  for(const ms of [800,1100,1550,1900,2500])assert.equal(at(ms).weight,0)
})

test('support palm moves continuously and identically on backward seeks',()=>{
  for(const [id,times] of [['fw.recovery',[380,1540]],['fh.topspin',[500]]]){
    const {at}=sample(id)
    for(const ms of times){
      const window=Array.from({length:41},(_,i)=>ms-100+5*i)
      const poses=window.map(t=>at(t).palm)
      for(let i=window.length-1;i>0;i--){
        assert.ok(poses[i].distanceTo(at(window[i]).palm)<1e-6,id)
        assert.ok(poses[i].distanceTo(poses[i-1])<4,`${id}: palm discontinuity at ${window[i]}`)
      }
    }
  }
})

test('unloaded shoes clear the floor, while the stance foot still supports the player',()=>{
  for(const [id,side,start,end] of [['fh.topspin','r',570,690],['fh.topspin','r',1490,2120],['fw.recovery','l',1530,1650],['fh.run_around_ii','r',780,830]]){
    const {at,sole}=sample(id)
    for(let ms=start;ms<=end;ms+=5){
      at(ms)
      assert.ok(sole(side)>.45,`${id} swing shoe ${ms}`)
      assert.ok(sole(side==='r'?'l':'r')<1,`${id} support shoe ${ms}`)
    }
  }
})

test('kick and slice: forefoot accepts the landing, heel can roll, ball contact stays airborne',()=>{
  for(const [id,start] of [['sv.kick',3180],['sv.slice',3240]]){
    const {a,rig,at,sole}=sample(id)
    at(a.phases.find(p=>p.name==='contact').t*a.duration_ms)
    assert.ok(sole('l')>5 && sole('r')>5,id)
    at(start)
    const anchor=rig.at('foot_l',17.5,-6.5,0)
    for(let ms=start;ms<=a.duration_ms;ms+=5){
      at(ms)
      const toe=rig.at('foot_l',17.5,-6.5,0)
      assert.ok(Math.abs(sole('l'))<.25,`${id}: clearance at ${ms}`)
      assert.ok(Math.hypot(toe.x-anchor.x,toe.z-anchor.z)<.2,`${id}: toe drift at ${ms}`)
    }
  }
})

test('the trailing leg comes through after the serve and the racket returns in front',()=>{
  for(const [id,plant] of [['sv.kick',3860],['sv.slice',3940]]){
    const {a,rig,at,sole}=sample(id)
    at(plant-160)
    assert.ok(sole('r')>3,id)
    at(plant)
    const anchor=rig.at('foot_r',17.5,-6.5,0)
    for(let ms=plant;ms<=a.duration_ms;ms+=5){
      at(ms)
      const toe=rig.at('foot_r',17.5,-6.5,0)
      assert.ok(Math.abs(sole('r'))<.25 && Math.hypot(toe.x-anchor.x,toe.z-anchor.z)<.2,`${id} at ${ms}`)
    }
    assert.ok(rig.at('racket',0,-rig.bones.racket,0).x>rig.j.pelvis.position.x,id)
    assert.ok(rig.at('foot_r',0,0,0).x>rig.at('foot_l',0,0,0).x,id)
  }
})

test('recovery plants the right forefoot while the left shoe adjusts, then changes support',()=>{
  const {at,rig,sole}=sample('fw.recovery')
  at(1200)
  const anchor=rig.at('foot_r',17.5,-6.5,0)
  for(let ms=1200;ms<=1340;ms+=5){
    at(ms)
    const toe=rig.at('foot_r',17.5,-6.5,0)
    assert.ok(Math.abs(sole('r'))<.25 && Math.hypot(toe.x-anchor.x,toe.z-anchor.z)<.2,`support at ${ms}`)
    if(ms>=1240 && ms<=1300)assert.ok(sole('l')>1,`swing at ${ms}`)
  }
  for(let ms=1340;ms<=1480;ms+=5){
    at(ms)
    assert.ok(Math.abs(sole('l'))<.25,`replant at ${ms}`)
  }
})

test('the turn-only ghost has less turn but no extra collisions or pose spikes',()=>{
  const {a,at,rig}=sample('fh.topspin'), ghost=sample('fh.topspin','turn_short')
  const yaw=r=>{const axis=r.at('upper_arm_r',0,0,0).sub(r.at('upper_arm_l',0,0,0));return Math.abs(Math.atan2(axis.x,axis.z))}
  at(1100);ghost.at(1100);assert.ok(yaw(ghost.rig)<.6*yaw(rig))
  // The actual viewer draws one ball on the main take, not a second shot for the ghost.
  const report=checkStroke(a,a.id).variants.turn_short
  assert.deepEqual(report.clip,[]);assert.deepEqual(report.jitter,[])
  assert.equal(report.info.motion.max_bone_error_cm,0)
})

test('the final moving keys are checked even inside the last 250 ms',()=>{
  const a=read('anim3d/fh.flat')
  assert.deepEqual(check(a,a.id).jitter,[])
  a.frames.samples.at(-1).root[0]+=8
  assert.ok(check(a,a.id).jitter.some(e=>e.kind==='stop'||e.kind==='spike'))
})

test('serve stance, first landing and volley each have a supporting foot',()=>{
  for(const id of ['sv.kick','sv.slice','sv.serve_volley','sv.pinpoint']){
    const {at,sole,a}=sample(id)
    for(let ms=0;ms<=1400;ms+=5){
      at(ms)
      assert.ok(Math.max(sole('l'),sole('r'))<.5,`${id}: hovering at ${ms}`)
    }
    if(id==='sv.serve_volley'||id==='sv.pinpoint'){
      const start=id==='sv.pinpoint'?3260:4860
      for(let ms=start;ms<=a.duration_ms;ms+=5){
        at(ms)
        assert.ok(Math.abs(sole('l'))<.25,`${id}: front foot at ${ms}`)
      }
    }
  }
})

test('review windows distinguish both hits, landings and the following step',()=>{
  for (const [id,expected] of [['sv.serve_volley',[2810,3060,4940]],['fw.recovery',[1200,1740]]]){
    const a=read('anim3d/'+id),{windows,events}=check(a,id).info.motion
    const motion=new Motion(a)
    let frame=0
    for(const [i,event] of events.entries()){
      assert.equal(event.film_range[0],frame)
      for(;frame<=event.film_range[1];frame++)assert.equal(motion.phaseAt(frame/(a.duration_ms*.03)),i)
    }
    assert.equal(frame,Math.ceil(a.duration_ms*.03))
    if(id==='sv.serve_volley'){
      const feet=name=>events.find(e=>e.phase===name).foot_l_r.map(s=>s.near_ground)
      assert.deepEqual(feet('contact'),['neither','neither'])
      assert.deepEqual(feet('landing'),['forefoot','neither'])
      assert.equal(feet('volley')[0],'forefoot')
    }
    assert.deepEqual(windows.map(w=>w.anchor_ms),expected)
    for(const {frames,peak,jerk} of windows){
      assert.deepEqual(frames.map(f=>f.offset_ms),[-500,-300,-200,-150,-100,-50,-25,0,25,50,100,150,200,300,500])
      assert.equal(frames[7].hand_roll_deg,0)
      assert.ok(Math.abs(frames[7].hand_swing_deg)<.001)
      assert.ok(frames.every(f=>f.knee_bend_deg.every(k=>k>=0 && k<=180)))
      assert.ok(peak.racket.m_s>0 && Number.isFinite(jerk.racket.m_s3))
    }
  }
})
