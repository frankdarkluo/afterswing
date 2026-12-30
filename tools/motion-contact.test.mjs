import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Figure, gripOf } from '../docs/design/v3/viewer3d/figure.js'
import { Motion, Rig, filmSamples, filmFrameAt } from '../docs/design/v3/viewer3d/rig.js'
import { Quaternion, Ray, Triangle, Vector3 } from '../docs/design/v3/viewer3d/vendor/three.module.min.js'
import { check, checkStroke } from './anim3d-check.mjs'
import { BALL_R, build } from './anim3d-ball.mjs'
import { cutView, detailView, flatView } from './flat-take.js'
import { gripProbe, clothingProbe, soleProbe } from './motion-metrics.mjs'

const read = name => JSON.parse(readFileSync(new URL(`../content/${name}.json`,import.meta.url)))
const style = read('media/figure/flat/style')
function sample(id,variant) {
  const a=read('motion/anim3d/'+id), rig=new Rig(a), motion=new Motion(a,variant)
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
    // The two central pads should sit as close as the index, not ride on one another.
    assert.ok(Math.max(gap[2],gap[3])<.14,`${id}: middle/ring gaps ${gap}`)
    assert.equal(gripProbe(figure)(hand),0)
    for(const finger of centers.slice(1,5))assert.ok(finger.dot(centers[5])<0,id)
  }
})

test('the wrist skin yields at the grip without moving fingers or accumulating deformation on rewind',()=>{
  for(const [id,ms] of [['bh.defensive',1740],['vo.approach_fh',2400],['fh.topspin',425],['rt.chip',1105]]){
    const {figure,at,rig}=sample(id), depth=gripProbe(figure)
    const fingers=figure.gripHand.children[0].geometry.attributes.position.array.slice()
    at(ms)
    const links=[figure.foreSkin,figure.hands.r.link,figure.holds[rig.support.mode].link]
    const meshes=links.map(o=>o.getObjectByProperty('isMesh',true))
    const pose=()=>meshes.map(mesh=>{
      const {position,normal}=mesh.geometry.attributes
      assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite),id)
      assert.ok(depth(mesh)<1e-5,id)
      return [position.array.slice(),normal.array.slice()]
    })
    const snapshot=pose()
    at(ms-150)
    at(ms+90)
    at(ms)
    assert.deepEqual(pose(),snapshot,id)
    assert.deepEqual(figure.gripHand.children[0].geometry.attributes.position.array,fingers,id)
  }
})

test('the shirt follows the pose on rewind and the hand probe detects an actual intrusion',()=>{
  const {figure,rig,at}=sample('sv.kick')
  const cloth=clothingProbe(figure), {position,normal}=figure.jersey.geo.attributes
  at(2540)
  const trophy=position.array.slice()
  at(2990)
  assert.notDeepEqual(position.array,trophy)
  at(2540)
  assert.deepEqual(position.array,trophy)
  assert.ok(normal.array.every(Number.isFinite))
  assert.equal(cloth().depth,0)
  // Positive control: place the closed palm inside the torso, independently of the arm.
  const hand=figure.gripHand.children[0]
  rig.j.pelvis.add(hand)
  hand.position.set(0,25,0)
  const hit=cloth()
  assert.ok(hit.depth>1 && hit.side==='r' && hit.part==='shirt')
})

test('both hands clear the shirt, sleeve and shorts through former overlaps',()=>{
  for(const [id,center] of [['oh.retreat',1680],['rt.block',2010],['dr.backhand',480],['sl.forehand',680],['fw.recovery',280],['bh.defensive',720]]){
    const {figure,at}=sample(id), cloth=clothingProbe(figure)
    for(let ms=center-100;ms<=center+100;ms++){
      const {weight}=at(ms)
      if(id==='dr.backhand')assert.equal(weight,1)
      assert.equal(cloth().depth,0,`${id} at ${ms} ms`)
    }
  }
})

test('the drop volley absorbs before gathering; the approach ends forward with soft elbows',()=>{
  const drop=sample('vo.drop_volley')
  const height=ms=>{drop.at(ms);return drop.rig.at('racket',0,-drop.rig.bones.racket,0).y}
  assert.ok(height(840)<160 && height(1100)>125 && height(1200)<110)
  for(let ms=1400;ms<=1900;ms+=5)assert.ok(height(ms)>95,`second chop at ${ms}`)
  const {at,rig,a}=sample('vo.approach_fh')
  for(let ms=2150;ms<=a.duration_ms;ms+=5){
    assert.equal(at(ms).weight,1)
    assert.ok(rig.at('neck',0,0,0).x>rig.at('pelvis',0,0,0).x)
    for(const side of ['l','r']){
      const arm=part=>rig.at(`${part}_${side}`,0,0,0), elbow=arm('forearm')
      const bend=arm('upper_arm').sub(elbow).angleTo(arm('hand').sub(elbow))*180/Math.PI
      assert.ok(bend>100 && bend<145,`${side} elbow at ${ms}`)
    }
  }
})

test('each approach meets the reply after one bounce, a split and a change of support',()=>{
  for(const [id,reply,side,guard,plants] of [
    ['sv.serve_volley',3760,1,'net_ready',[
      ['l',3060,3240],['r',3340,3460],['l',3540,3660],['l',3840,4090],['r',3840,3960],
      ['r',4160,4620],['l',4520,5060],['r',5020,5780],['l',5380,5780],
    ]],
    ['sl.approach',2460,-1,'guard',[['l',2840,3100],['r',3160,3380],['l',3620,4220],['r',3900,4220]]],
  ]){
    const {a,motion,rig,at,sole}=sample(id), model=build(a,id)
    assert.equal(a.opponent_hit*a.duration_ms,reply)
    const [out,back]=model.segs.slice(-3)
    assert.equal(out.bounces.filter(t=>t<out.t1).length,1)
    assert.equal(out.t1,a.opponent_hit)
    assert.equal(back.t0,a.opponent_hit)
    assert.ok(new Vector3(...out.at(out.t1)).distanceTo(new Vector3(...back.at(back.t0)))<.001,id)
    assert.equal(model.hits[1].bounces_in,0)
    assert.equal(at(reply).weight,1)
    assert.ok(Math.min(sole('l'),sole('r'))>4,id)
    const phase=name=>motion.phases.find(p=>p.name===name).t*a.duration_ms
    assert.equal(at(phase('volley')).weight,0)
    assert.ok(side*rig.racket.worldToLocal(motion.at(phase('volley')/a.duration_ms).ball.clone()).x>4,id)
    assert.equal(at(phase(guard)).weight,1)
    for(const [foot,start,end] of plants){
      at(start)
      const pivot=rig.at('foot_'+foot,17.5,-6.5,0)
      for(let ms=start;ms<=end;ms+=5){
        at(ms)
        const toe=rig.at('foot_'+foot,17.5,-6.5,0)
        assert.ok(Math.abs(sole(foot))<.25,`${id} ${foot} support at ${ms}`)
        assert.ok(Math.hypot(toe.x-pivot.x,toe.z-pivot.z)<.35,`${id} ${foot} drift at ${ms}`)
      }
    }
    const bad=structuredClone(a)
    bad.ball_spec.hits[1].in.from=[1200,120,0]
    assert.throws(()=>build(bad,id),/reply needs one bounce/)
  }
})

test('the striking side stays slightly open through the slice, not closed then flipped',()=>{
  for(const id of ['sl.backhand','sl.approach','sl.forehand']){
    const {a,at,rig}=sample(id), contact=a.phases.find(p=>p.name==='contact')
    const hit=contact.t*a.duration_ms
    at(hit)
    // The two sides of the same string bed have opposite signed inclinations.
    const side=id==='sl.forehand'?1:-1
    assert.ok(side*rig.racket.worldToLocal(new Vector3(...contact.ball)).x>0,id)
    for(let dt=-40;dt<=40;dt+=5){
      at(hit+dt)
      const face=new Vector3(side,0,0).transformDirection(rig.racket.matrixWorld)
      assert.ok(face.x>.75 && face.y>.03 && face.y<.22,`${id} at ${dt}`)
    }
  }
})

test('serves, cuts and lobs keep the selected face through preparation without a compensating wrist roll',()=>{
  // Independent of strikingSide(): a change in the generator must not redefine the expected side.
  const serves=['sv.flat','sv.slice','sv.kick','sv.pinpoint','sv.serve_volley']
  const cuts=['sl.backhand','sl.approach','sl.forehand','rt.chip','rt.chip_charge','dr.backhand','dr.forehand']
  for(const id of [...serves,...cuts,'lb.forehand','lb.backhand']){
    const {a,rig,at}=sample(id), serve=serves.includes(id)
    const side=serve || id.endsWith('.forehand')?1:-1
    const {info,racket}=check(a,id), f=info.motion.striking_face
    assert.deepEqual(racket,[],id)
    assert.equal(f.side,side,id)
    assert.ok(f.min_ball_dot.value>.1 && f.min_net_dot.value>.1,id)
    assert.ok(f.mount_drift_deg.value<.01 && f.shaft_roll_step_deg.value<(serve?6:3),id)
    assert.ok(f.wrist_step_deg.value<5.5 && f.wrist_100ms_deg.value<60,id)
    assert.ok(f.bridge_deg.value<(id==='rt.chip_charge'?75:65),id)
    if(serve)assert.ok(f.min_trophy_to_hit_ball_dot.value>0,id)
    else assert.ok(f.pre_hit_roll_range_deg<75,id)
    for(const {phase} of a.ball_spec.hits){
      const hit=a.phases.find(p=>p.name===phase)
      at(hit.t*a.duration_ms)
      assert.ok(side*rig.racket.worldToLocal(new Vector3(...hit.ball)).x>3,`${id} ${phase}`)
    }
  }
})

test('the forehand volley and its recovery lesson keep the same grip and short punch',()=>{
  const takes=['vo.forehand','vo.first_recovery'].map(id=>sample(id))
  for(const {a,motion,rig,figure,at} of takes){
    const {info,racket}=check(a,a.id), f=info.motion.striking_face
    assert.deepEqual(racket,[],a.id)
    assert.equal(f.side,1)
    assert.ok(f.min_ball_dot.value>.4 && f.min_net_dot.value>.3 && f.bridge_deg.value<60)
    const from=motion.phases.find(p=>p.name==='step').t*a.duration_ms, hit=motion.hits[0].t*a.duration_ms
    const wrists=[]
    for(let ms=from;ms<=hit;ms+=5){
      at(ms)
      const wrist=figure.foreSkin.getWorldQuaternion(new Quaternion()).invert().multiply(rig.racket.getWorldQuaternion(new Quaternion()))
      if(wrists.length===20)assert.ok(wrists.shift().angleTo(wrist)<5*Math.PI/180,`${a.id} at ${ms}`)
      wrists.push(wrist)
    }
  }
  for(let ms=0;ms<=1500;ms+=5){
    const [first,next]=takes.map(({a,motion,rig})=>{
      rig.pose(motion.at(ms/a.duration_ms))
      return rig.racket.matrixWorld.elements
    })
    assert.ok(first.every((x,i)=>Math.abs(x-next[i])<.01),`volley at ${ms}`)
  }
})

test('a flipped contact is rejected, and a flipped takeback cannot hide behind a correct contact',()=>{
  const a=read('motion/anim3d/sl.backhand'), halfTurn=new Quaternion(0,1,0,0)
  const turn=a.phases.find(p=>p.name==='unit_turn'), hit=a.phases.find(p=>p.name==='contact')
  // Roll the hand and racket together. The mount still has zero drift.
  const grip=new Quaternion().fromArray(turn.racket).normalize()
  turn.pose.rot.hand_r=new Quaternion().fromArray(turn.pose.rot.hand_r)
    .multiply(grip).multiply(halfTurn).multiply(grip.invert()).toArray()
  const report=check(a,a.id)
  assert.ok(report.info.motion.striking_face.mount_drift_deg.value<.01)
  assert.ok(report.racket.some(e=>e.kind==='face' && e.what.startsWith('min_ball_dot')))
  hit.racket=new Quaternion().fromArray(hit.racket).multiply(halfTurn).toArray()
  assert.throws(()=>build(a,a.id),/reversed striking face/)
})

test('the played ball approaches and leaves the intended material side at every impact',()=>{
  // Independent of the generator's normal, the review overlay and the stored phase ball.
  const backhands=new Set([
    'bh.one_handed','bh.two_handed','bh.passing','bh.defensive','sl.backhand','sl.approach',
    'vo.backhand','vo.approach_bh','vo.drop_volley','rt.backhand','rt.chip',
    'rt.chip_charge','lb.backhand','dr.backhand',
  ])
  for(const {id} of read('motion/anim3d/index')){
    const a=read('motion/anim3d/'+id), motion=new Motion(a), rig=new Rig(a), side=backhands.has(id)?-1:1
    assert.equal(motion.hits.length,a.ball_spec?.hits.length??0,id)
    for(const hit of motion.hits){
      const local=ms=>{
        const pose=motion.at(hit.t+ms/a.duration_ms)
        rig.pose(pose)
        return rig.racket.worldToLocal(pose.ball.clone())
      }
      const p=local(0)
      // Stored ball positions are quantized to tenths of a centimetre.
      assert.ok(Math.abs(side*p.x-BALL_R)<.1 && Math.hypot(p.y+rig.bones.racket,p.z)<.1,id)
      for(const ms of [-.5,.5])assert.ok(side*(local(ms).x-p.x)>0,`${id} at ${ms} ms`)
    }
  }
})

test('the forearm leads the last 10 ms of a serve instead of an isolated wrist snap',()=>{
  for(const {id} of read('motion/anim3d/index').filter(row=>row.id.startsWith('sv.'))){
    const {a,at,rig}=sample(id), hit=a.phases.find(p=>p.name==='contact').t*a.duration_ms
    at(hit-10)
    const fore=rig.j.forearm_r.getWorldQuaternion(new Quaternion()), wrist=rig.j.hand_r.quaternion.clone()
    at(hit)
    const armTurn=fore.angleTo(rig.j.forearm_r.getWorldQuaternion(new Quaternion()))
    const wristTurn=wrist.angleTo(rig.j.hand_r.quaternion)
    assert.ok(armTurn>wristTurn && wristTurn<9*Math.PI/180,id)
  }
})

test('slice elbows stay on one continuous arc and the supporting wrist follows the opening palm',()=>{
  for(const id of ['sl.backhand','sl.forehand','sl.approach','rt.chip']){
    const {a,at,rig,figure}=sample(id), hit=a.phases.find(p=>p.name==='contact').t*a.duration_ms
    let pole, palm
    for(let ms=0;ms<=a.duration_ms;ms+=5){
      const {weight}=at(ms), hand=figure.opening[0].getWorldQuaternion(new Quaternion())
      if(palm)assert.ok(palm.angleTo(hand)<6*Math.PI/180,`${id} left hand at ${ms}`)
      palm=hand
      if(weight>0){
        const bridge=figure.holds[rig.support.mode].link
        assert.ok(bridge.scale.y<(id==='rt.chip'?10:8),`${id} left wrist at ${ms}`)
      }
      if(ms<hit-250 || ms>hit+140)continue
      const e=rig.at('forearm_r',0,0,0), fore=rig.at('hand_r',0,0,0).sub(e)
      const upper=e.sub(rig.at('upper_arm_r',0,0,0))
      assert.ok(upper.angleTo(fore)>8*Math.PI/180,`${id} straight elbow at ${ms}`)
      const normal=upper.cross(fore).normalize()
      if(pole)assert.ok(normal.dot(pole)>.99,`${id} elbow switch at ${ms}`)
      pole=normal
    }
  }
})

test('near-coincident volley keys cannot hide a jump between 5 ms samples',()=>{
  const {a,motion,at,rig}=sample('sv.serve_volley')
  const hit=motion.phases.find(p=>p.name==='volley').t*a.duration_ms
  const index=Math.round(hit*a.frames.fps/1000)
  at(index*1000/a.frames.fps)
  const elbow=rig.at('forearm_r',0,0,0)
  at(hit)
  assert.ok(elbow.distanceTo(rig.at('forearm_r',0,0,0))<.01)
  const rot=a.frames.samples[index].rot
  rot.forearm_r=new Quaternion().fromArray(rot.forearm_r).multiply(new Quaternion(0,.15,0,.989)).toArray()
  assert.ok(check(a,a.id).jitter.some(e=>e.kind==='key_jump' && e.what.startsWith('forearm_r')))
})

test('the first volley has its own short, steady drive after the serve and split',()=>{
  const a=read('motion/anim3d/sv.serve_volley'), step=a.phases.find(p=>p.name==='step')
  const f=check(a,a.id).info.motion.volley_face
  assert.equal(f.start_ms,Math.round(step.t*a.duration_ms))
  assert.equal(f.side,1)
  assert.ok(f.min_ball_dot.value>.9 && f.min_net_dot.value>.9 && f.pre_hit_roll_range_deg<25)
  assert.ok(f.bridge_deg.value<60 && f.wrist_100ms_deg.value<10 && f.wrist_step_deg.value<1)
  // Spoil the second preparation only. A passing serve must not mask this.
  step.pose.rot.hand_r=new Quaternion().fromArray(step.pose.rot.hand_r)
    .multiply(new Quaternion(0,1,0,0)).toArray()
  const bad=check(a,a.id)
  assert.ok(bad.info.motion.striking_face.min_ball_dot.value>0)
  assert.ok(bad.racket.some(e=>e.kind==='face' && e.what.startsWith('min_ball_dot')))
})

test('backhand slices spread the arms while the hoop still trails the hand',()=>{
  for(const id of ['sl.backhand','sl.approach']){
    const {a,at,rig}=sample(id), hit=a.phases.find(p=>p.name==='contact').t*a.duration_ms
    at(hit)
    const left=()=>rig.at('hand_l',0,0,0)
    assert.ok(left().y>rig.at('upper_arm_l',0,0,0).y-15,id)
    at(hit+150)
    const wrist=rig.at('hand_r',0,0,0)
    assert.ok(wrist.distanceTo(left())>132,id)
    assert.ok(rig.at('racket',0,-rig.bones.racket,0).y<wrist.y-15,id)
  }
})

test('slice releases forward below impact without an early rebound, including the approach',()=>{
  for(const id of ['sl.backhand','sl.forehand','sl.approach']){
    const {a,at,rig}=sample(id), hit=a.phases.find(p=>p.name==='contact').t*a.duration_ms
    const head=()=>rig.at('racket',0,-rig.bones.racket,0)
    at(hit)
    const start=head()
    let last=start
    for(let dt=5;dt<=110;dt+=5){
      at(hit+dt)
      const p=head(), face=new Vector3(1,0,0).transformDirection(rig.racket.matrixWorld)
      assert.ok(p.x>last.x && p.y<start.y+1 && Math.abs(face.y)<.45,`${id} +${dt}`)
      last=p
    }
    assert.ok(last.x>start.x+40 && last.y<start.y-3,id)
  }
})

test('the lob and slice swings share turn with the forearm and retain the impact peak',()=>{
  for(const id of ['lb.forehand','lb.backhand','sl.forehand','sl.backhand','sl.approach']){
    const {info}=check(read('motion/anim3d/'+id),id)
    // Degrees per 5 ms on these authored clips, not a limit on human wrist motion.
    assert.ok(info.motion.max_local_hand_step_deg<6,id)
    for(const hit of info.racket)assert.ok(hit.share>.9 && Math.abs(hit.peak_ms)<=10,id)
  }
})

test('chip return finishes low and ahead before resetting, without the full slice drive',()=>{
  const {a,at,rig}=sample('rt.chip')
  const hit=a.phases.find(p=>p.name==='contact').t*a.duration_ms
  const head=()=>rig.at('racket',0,-rig.bones.racket,0)
  at(hit)
  const start=head()
  let prev=start
  for(let dt=5;dt<=125;dt+=5){
    at(hit+dt)
    const p=head()
    assert.ok(p.x>prev.x && p.y<start.y,`chip at +${dt} ms`)
    prev=p
  }
  at(hit+200)
  const travel=head().sub(start)
  assert.ok(travel.x>20 && travel.x<35 && travel.y<0)
})

test('the butt rim clears the supporting forearm on the two-handed finish',()=>{
  const {at,rig,figure}=sample('bh.two_handed')
  const arm=rig.j.forearm_l.children.find(o=>o.isGroup).getObjectByProperty('isMesh',true)
  const geo=arm.geometry, cap=figure.gripVolumes[1], tri=new Triangle(), ray=new Ray(), hit=new Vector3()
  cap.computeBoundingBox()
  // The rim can pierce the middle of a forearm triangle without enclosing any of its vertices.
  const toArm=v=>arm.worldToLocal(rig.racket.localToWorld(v))
  for(let ms=1856;ms<=1862;ms+=.5){
    at(ms)
    const center=toArm(cap.boundingBox.getCenter(new Vector3()))
    for(let i=0;i<cap.attributes.position.count;i++){
      const corner=toArm(new Vector3().fromBufferAttribute(cap.attributes.position,i))
      ray.set(center,corner.clone().sub(center).normalize())
      for(let j=0;j<geo.index.count;j+=3){
        tri.setFromAttributeAndIndices(geo.attributes.position,geo.index.getX(j),geo.index.getX(j+1),geo.index.getX(j+2))
        if(ray.intersectTriangle(tri.a,tri.b,tri.c,false,hit))
          assert.ok(center.distanceTo(hit)>center.distanceTo(corner),`butt cap at ${ms} ms`)
      }
    }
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
  for(const id of ['sl.approach','vo.approach_bh','vo.approach_fh','lb.forehand','lb.backhand','rt.block','rt.forehand','rt.attack','sv.serve_volley','sl.backhand','dr.backhand','fw.recovery']){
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
  for(const [id,speed] of [['sv.pinpoint',78],['lb.forehand',56],['lb.backhand',54],
                          ['oh.retreat',100],['oh.bounce',89],['sl.forehand',56]]){
    const {info}=check(read('motion/anim3d/'+id),id)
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
  for(const [id,side,start,end] of [['fh.topspin','r',570,690],['fh.topspin','r',1490,2120],['fw.recovery','l',1530,1650],['fw.adjust','r',1200,1390],['lb.forehand','l',2180,2360],['lb.backhand','r',2290,2490]]){
    const {at,sole}=sample(id)
    for(let ms=start;ms<=end;ms+=5){
      at(ms)
      assert.ok(sole(side)>.45,`${id} swing shoe ${ms}`)
      assert.ok(sole(side==='r'?'l':'r')<1,`${id} support shoe ${ms}`)
    }
  }
})

test('the right forefoot supports the bounce overhead until the left foot lands',()=>{
  const {at,sole}=sample('oh.bounce')
  for(let ms=365;ms<=397;ms++){
    at(ms)
    assert.ok(sole('r')<=.5,`lost right support at ${ms} ms`)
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
  const a=read('motion/anim3d/fh.flat')
  assert.deepEqual(check(a,a.id).jitter,[])
  a.frames.samples.at(-1).root[0]+=8
  assert.ok(check(a,a.id).jitter.some(e=>e.kind==='stop'||e.kind==='spike'))
})

test('both feet support the serve stance; the pinpoint landing stays planted',()=>{
  for(const id of ['sv.kick','sv.slice','sv.serve_volley','sv.pinpoint']){
    const {at,sole,a}=sample(id)
    for(let ms=0;ms<=1400;ms+=5){
      at(ms)
      assert.ok(Math.max(sole('l'),sole('r'))<.5,`${id}: hovering at ${ms}`)
    }
    if(id==='sv.pinpoint'){
      for(let ms=3260;ms<=a.duration_ms;ms+=5){
        at(ms)
        assert.ok(Math.abs(sole('l'))<.25,`${id}: front foot at ${ms}`)
      }
    }
  }
})

test('review windows distinguish both hits, landings and the following step',()=>{
  for (const [id,expected] of [['sv.serve_volley',[2810,3060,4580]],['sl.approach',[1230,3200]],['fw.recovery',[1200,1740]]]){
    const a=read('motion/anim3d/'+id),{windows,events}=check(a,id).info.motion
    const motion=new Motion(a), times=filmSamples(a.duration_ms,motion.phases)
    let frame=0
    for(const [i,event] of events.entries()){
      assert.equal(event.film_range[0],frame)
      for(;frame<=event.film_range[1];frame++)assert.equal(motion.phaseAt(times[frame]),i)
      if(['contact','volley'].includes(event.phase))assert.equal(event.film_sample_ms,event.phase_ms)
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

test('every 30 fps contact frame exposes the exact whole pose, without skipping or doubling a step',()=>{
  let hits=0
  for(const {id} of read('motion/anim3d/index')){
    const a=read('motion/anim3d/'+id), ms=a.duration_ms, times=filmSamples(ms,a.phases)
    assert.equal(times.length,Math.ceil(ms*30/1000))
    assert.equal(times[0],0)
    assert.equal(times.at(-1),(times.length-1)/(ms*30/1000))
    for(const [i,t] of times.entries()){
      assert.equal(filmFrameAt(t*ms,ms),i,`${id} outside frame ${i}`)
      if(i)assert.ok(Math.abs((t-times[i-1])*ms*30/1000-1)<.08,`${id} uneven step ${i}`)
    }
    for(const {phase} of a.ball_spec?.hits??[]){
      const hit=a.phases.find(p=>p.name===phase), frame=Math.floor(hit.t*ms*30/1000)
      assert.equal(times[frame],hit.t,`${id} ${phase}`)
      for(let d=-3;d<=3;d++)assert.ok(Math.abs((times[frame+d]-hit.t)*ms-d*1000/30)<1e-5,id)
      hits++
    }
  }
  assert.equal(hits,38) // 36 strokes with ball contact, plus both first volleys
})

test('one fixed serve-and-volley view separates the strings from the head and shows both steps',()=>{
  const {a,motion,rig,at}=sample('sv.serve_volley'), axis=flatView(a)
  const projected=(p,q)=>p.sub(q).projectOnPlane(axis).length()
  for(const p of motion.phases){
    at(p.t*a.duration_ms)
    if(['trophy','contact','volley','volley_settle'].includes(p.name)){
      const hoop=rig.at('racket',0,-rig.bones.racket,0), head=rig.at('head',0,15,0)
      assert.ok(projected(hoop,head)>rig.bones.head[0]+rig.bones.face[0],p.name)
    }
    if(['landing','run','split','step','volley'].includes(p.name))
      assert.ok(projected(rig.at('foot_l',0,0,0),rig.at('foot_r',0,0,0))>20,p.name)
  }
})

test('flat cut views stay on the same side through extension, even in the detail crop',()=>{
  for(const id of ['sl.backhand','sl.approach','sl.forehand','dr.backhand']){
    const {a,at,rig}=sample(id), side=id==='sl.forehand'?1:-1
    const phase=name=>a.phases.find(p=>p.name===name)?.t*a.duration_ms
    const hit=phase('contact'), start=phase('unit_turn') || phase('move')
    const full=cutView(id), detail=detailView(id,'contact')
    if(phase('through'))assert.deepEqual(detail,detailView(id,'through'),id)
    const horizontal=new Vector3(0,1,0).cross(detail).normalize()
    for(let ms=start;ms<=hit+110;ms+=5){
      at(ms)
      const face=new Vector3(side,0,0).transformDirection(rig.racket.matrixWorld)
      assert.ok(face.dot(full)>.1,`${id} crossed edge-on at ${ms}`)
      if(ms<hit)continue
      const shaft=new Vector3(0,-1,0).transformDirection(rig.racket.matrixWorld)
      assert.ok(face.dot(detail)>.5 && side*shaft.dot(horizontal)<0,`${id} reversed inset at ${ms}`)
    }
  }
})

test('paired arm insets keep one viewing direction from the set or contact to the next stop',()=>{
  for(const [id,first,last] of [
    ['sv.pinpoint','trophy','contact'],['sv.serve_volley','volley','volley_settle'],
    ['sl.approach','volley','volley_settle'],['vo.backhand','contact','follow'],
    ['vo.drop_volley','contact','follow'],['dr.backhand','forward','contact'],['dr.forehand','forward','contact'],
  ]){
    const {a,at,rig}=sample(id), view=detailView(id,first)
    assert.deepEqual(detailView(id,last),view,id)
    for(const name of [first,last]){
      at(a.phases.find(p=>p.name===name).t*a.duration_ms)
      const side=['sl.approach','vo.backhand','vo.drop_volley','dr.backhand'].includes(id)?-1:1
      const face=new Vector3(side,0,0).transformDirection(rig.racket.matrixWorld)
      assert.ok(face.dot(view)>.25,`${id} ${name}`)
    }
  }
})

// Bounds below describe the cartoon, not target angles or distances for players.
test('the heel covers the butt and the little finger reaches the flared rim on every grip',()=>{
  for(const id of ['sv.kick','fh.flat','fh.topspin','bh.one_handed','bh.two_handed','vo.forehand']){
    const {figure}=sample(id), hand=figure.gripHand.children[0], part=hand.geometry.attributes.part
    const cap=figure.gripVolumes[1], point=new Vector3(), near=new Vector3(), tri=new Triangle()
    cap.computeBoundingBox()
    let heel=-Infinity, gap=Infinity
    for(let j=0;j<part.count;j++){
      hand.getVertexPosition(j,point)
      if(part.getX(j)===0)heel=Math.max(heel,point.y)
      if(part.getX(j)!==4)continue
      for(let i=0;i<cap.index.count;i+=3){
        tri.setFromAttributeAndIndices(cap.attributes.position,cap.index.getX(i),cap.index.getX(i+1),cap.index.getX(i+2))
        gap=Math.min(gap,tri.closestPointToPoint(point,near).distanceTo(point))
      }
    }
    assert.ok(heel>=cap.boundingBox.max.y && gap<.12,`${id}: heel ${heel}, little finger gap ${gap}`)
    assert.equal(gripProbe(figure)(hand),0,id)
  }
})

test('serve takebacks make one low arc before lifting, without a second windup',()=>{
  for(const {id} of read('motion/anim3d/index').filter(x=>x.id.startsWith('sv.'))){
    const {a,at,rig,figure}=sample(id), phase=n=>a.phases.find(p=>p.name===n).t*a.duration_ms
    const release=a.ball_spec.toss.release*a.duration_ms
    let low=Infinity, previous
    for(let ms=phase('ready');ms<phase('trophy');ms+=5){
      at(ms)
      const y=rig.at('racket',0,-rig.bones.racket,0).y
      if(ms<release){
        low=Math.min(low,y)
        assert.ok(y<rig.at('upper_arm_r',0,0,0).y,`${id} lifted before release at ${ms}`)
      }
      const wrist=figure.foreSkin.getWorldQuaternion(new Quaternion()).invert().multiply(rig.racket.getWorldQuaternion(new Quaternion()))
      if(previous)assert.ok(previous.angleTo(wrist)<1.5*Math.PI/180,`${id} wrist at ${ms}`)
      previous=wrist
    }
    assert.ok(low<52,id)
    at(release)
    assert.ok(rig.at('racket',0,-rig.bones.racket,0).y<rig.at('racket',0,0,0).y,id)
  }
})

test('five serves: palm outward, strings side-on and a quiet wrist during the trophy window',()=>{
  for(const {id} of read('motion/anim3d/index').filter(x=>x.id.startsWith('sv.'))){
    const {a,at,figure,rig}=sample(id), phase=n=>a.phases.find(p=>p.name===n)?.t*a.duration_ms
    const trophy=phase('trophy'), contact=phase('contact')
    // Use the rendered forearm: its tapered skin aims at the grip heel, not the joint centre.
    const wrist=()=>figure.foreSkin.getWorldQuaternion(new Quaternion()).invert().multiply(rig.racket.getWorldQuaternion(new Quaternion()))
    at(trophy)
    const reference=wrist()
    for(let ms=trophy-100;ms<=trophy+80;ms+=5){
      at(ms)
      const M=rig.racket.matrixWorld, shoulder=rig.at('upper_arm_r',0,0,0).sub(rig.at('upper_arm_l',0,0,0)).normalize()
      const palm=figure.hands.r.back.clone().negate().transformDirection(M)
      const face=new Vector3(1,0,0).transformDirection(M), shaft=new Vector3(0,-1,0).transformDirection(M)
      assert.ok(palm.dot(shoulder)>.4 && palm.z>.25 && Math.abs(face.x)<.35 && shaft.y>.93,`${id} at ${ms}`)
      assert.ok(reference.angleTo(wrist())<5*Math.PI/180,`${id} wrist at ${ms}`)
    }
    const drop=Number.isFinite(phase('drop'))?phase('drop'):contact-120
    // Don't straighten the arm, fold it again for the drop, then extend a second time.
    for(let ms=trophy;ms<drop;ms+=5){
      at(ms)
      const elbow=rig.at('forearm_r',0,0,0)
      const bend=rig.at('upper_arm_r',0,0,0).sub(elbow).angleTo(rig.at('hand_r',0,0,0).sub(elbow))
      assert.ok(bend<110*Math.PI/180,`${id} early extension at ${ms}`)
    }
    at(drop)
    assert.ok(rig.at('forearm_r',0,0,0).y>rig.at('upper_arm_r',0,0,0).y,id)
    assert.ok(rig.at('racket',0,-43,0).y<rig.at('hand_r',0,0,0).y-30,id)
    at(contact)
    assert.ok(new Vector3(1,0,0).transformDirection(rig.racket.matrixWorld).x>.9,id)
  }
})

test('both topspin takes settle over the moving left shoulder without a second swing',()=>{
  for(const variant of [undefined,'turn_short']){
    const {at,rig,a}=sample('fh.topspin',variant)
    const offset=()=>rig.at('racket',0,-43,0).sub(rig.at('upper_arm_l',0,0,0))
    at(a.phases.find(p=>p.name==='follow').t*a.duration_ms)
    const start=offset(), face=rig.racket.getWorldQuaternion(new Quaternion())
    for(let ms=1900;ms<=a.duration_ms;ms+=5){
      at(ms)
      assert.ok(offset().distanceTo(start)<10 && face.angleTo(rig.racket.getWorldQuaternion(new Quaternion()))<.05,`${variant??'main'} at ${ms}`)
    }
  }
})

test('forehand slice keeps cutting forward without rolling the strings skyward; volley stays high',()=>{
  for(const id of ['sl.forehand','vo.forehand']){
    const {at,rig,a}=sample(id), hit=a.phases.find(p=>p.name==='contact').t*a.duration_ms
    let prev=-Infinity
    for(let dt=-50;dt<=110;dt+=5){
      at(hit+dt)
      const face=new Vector3(1,0,0).transformDirection(rig.racket.matrixWorld), head=rig.at('racket',0,-43,0)
      assert.ok(head.x>prev,`${id} reversed at ${dt}`);prev=head.x
      if(id==='sl.forehand')assert.ok(face.y<.5 && face.x>.6,`flipped slice at ${dt}`)
      else {
        const wrist=rig.at('hand_r',0,0,0), fore=wrist.clone().sub(rig.at('forearm_r',0,0,0))
        const angle=fore.angleTo(head.sub(rig.at('racket',0,0,0)))*180/Math.PI
        assert.ok(angle>40 && angle<50 && rig.at('racket',0,-43,0).y>wrist.y+20,`volley at ${dt}`)
      }
    }
  }
})
