import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Figure, gripOf } from '../docs/design/v3/viewer3d/figure.js'
import { Motion, Rig } from '../docs/design/v3/viewer3d/rig.js'
import { Quaternion, Vector3 } from '../docs/design/v3/viewer3d/vendor/three.module.min.js'
import { clothingProbe, gripProbe } from './motion-metrics.mjs'

const read = name => JSON.parse(readFileSync(new URL(`../content/${name}.json`,import.meta.url)))
const style = read('media/figure/flat/style')
function take(id) {
  const a=read('motion/anim3d/'+id), rig=new Rig(a), motion=new Motion(a)
  const figure=new Figure(rig,style,gripOf(a,id),{color:0,opacity:1})
  const left=figure.opening[0], right=figure.gripHand.children[0]
  function at(ms) {
    rig.pose(motion.at(ms/a.duration_ms))
    figure.update()
    left.updateWorldMatrix(true,false)
    right.updateWorldMatrix(true,false)
  }
  return {a,rig,figure,left,right,at}
}

// Reuse the clothing ray test on a closed mesh. Put the support hand in both
// query slots so the lower hand is never tested against itself. An exit along
// +X flags an interior vertex, not the shortest penetration distance.
function intrusion(figure,node) {
  const probe=clothingProbe({opening:figure.opening,gripHand:figure.relaxed,
    garments:[{node,geo:node.geometry,key:'obstacle'}]})
  return () => {
    node.updateWorldMatrix(true,false)
    return probe().depth
  }
}

test('on all three double-grip bevels the upper palm rests beside, not inside, the lower fingers',()=>{
  for(const id of ['bh.two_handed','rt.forehand','rt.block']){
    const {at,rig,figure,left,right}=take(id)
    at(0)
    assert.equal(rig.support.mode,'handle',id)
    assert.equal(figure.holdWeight,1,id)
    assert.ok(intrusion(figure,right)()<1e-5,id)
    assert.ok(gripProbe(figure)(left)<1e-5,id)
    // Pulling the upper hand away also clears the collision, but loses the
    // stacked grip. Bound a sampled gap, not the exact surface minimum.
    const local=right.matrixWorld.clone().invert().multiply(left.matrixWorld)
    const fingers=[], part=right.geometry.attributes.part
    for(let i=0;i<part.count;i++){
      if(part.getX(i)===1 || part.getX(i)===5)fingers.push(right.getVertexPosition(i,new Vector3()))
    }
    const palm=left.geometry.attributes.part, p=new Vector3()
    let gap=Infinity
    for(let i=0;i<palm.count;i++){
      if(palm.getX(i)!==0)continue
      left.getVertexPosition(i,p).applyMatrix4(local)
      for(const q of fingers)gap=Math.min(gap,p.distanceTo(q))
    }
    assert.ok(gap<.35,`${id}: separated palms (${gap} cm)`)
  }
})

test('the released arm clears the head, hoop and striking arm through former close passes',()=>{
  for(const [id,part,from,to,dt=5] of [
    ['fh.passing','head',1060,1120], ['fh.flat','hoop',430,500], ['fh.defensive','hoop',730,870],
    ['bh.one_handed','hoop',1020,1050,1], ['vo.half_volley','hoop',510,600],
    ['rt.block','forearm',1260,2040], ['sv.pinpoint','forearm',3120,3180],
    ['sv.kick','forearm',3380,3610], ['sv.flat','hand',3440,3560],
    ['sv.pinpoint','hand',3630,3900], ['sv.kick','hand',3825,3832,.25],
  ]){
    const {at,rig,figure,right}=take(id)
    const obstacle={
      hand:right, head:rig.j.head.getObjectByProperty('isMesh',true),
      forearm:figure.foreSkin.getObjectByProperty('isMesh',true),
      hoop:rig.racket.getObjectsByProperty('isMesh',true).find(o=>o.geometry.type==='TubeGeometry'),
    }[part]
    const inside=intrusion(figure,obstacle)
    for(let ms=from;ms<=to;ms+=dt){
      at(ms)
      assert.ok(inside()<1e-5,`${id}: support hand inside ${part} at ${ms} ms`)
    }
  }
})

test('the free arm does not whip, roll or abruptly double back during a volley, drive or return',()=>{
  for(const id of ['vo.half_volley','vo.drop_volley','vo.backhand','vo.forehand','vo.first_recovery',
    'fh.flat','fh.defensive','fh.passing','rt.forehand','rt.attack','bh.one_handed','oh.retreat',
    'dr.forehand','dr.backhand']){
    const {a,rig,figure,left,at}=take(id), arc=[]
    let previous, travel=0
    for(let ms=0;ms<=a.duration_ms;ms+=5){
      at(ms)
      // The fingers take a separate arc around the fork during a catch/release.
      if(figure.holdWeight>0){arc.length=0; previous=null; continue}
      const palm=rig.j.chest.worldToLocal(left.localToWorld(new Vector3(0,-4.6,0)))
      const hand=left.getWorldQuaternion(new Quaternion()), elbow=rig.j.forearm_l.quaternion.clone()
      const where=`${id} at ${ms} ms`
      if(previous){
        const step=palm.distanceTo(previous.palm)
        assert.ok(step<3,`palm jump: ${where}`)
        assert.ok(hand.angleTo(previous.hand)<Math.PI/30,`palm roll: ${where}`)
        assert.ok(elbow.angleTo(previous.elbow)<Math.PI/32,`elbow snap: ${where}`)
        travel+=step
      }
      previous={palm,hand,elbow}
      // Compare the two 40 ms chords in chest axes. Ignore small settling
      // movements; these bounds apply to the illustrated takes, not players.
      arc.push(palm)
      if(arc.length===17){
        const before=arc[8].clone().sub(arc[0]), after=palm.clone().sub(arc[8])
        if(Math.min(before.length(),after.length())>3)
          assert.ok(before.angleTo(after)<5*Math.PI/6,`reversal: ${id} at ${ms-40} ms`)
        arc.shift()
      }
    }
    assert.ok(travel>20,`${id}: missing counterbalance`)
  }
})

test('the free palm follows the forearm through the drop and starts to gather after the touch',()=>{
  for(const id of ['dr.forehand','dr.backhand','lb.forehand']){
    const {a,at,rig,figure}=take(id), last=a.frames.samples.length-1
    for(let ms=0;ms<=a.duration_ms;ms+=5){
      at(ms)
      if(figure.holdWeight>0)continue
      const wrist=rig.at('hand_l',0,0,0)
      const arm=wrist.clone().sub(rig.at('forearm_l',0,0,0))
      assert.ok(arm.angleTo(rig.at('hand_l',0,-8,0).sub(wrist))<Math.PI/6,`${id}: folded wrist at ${ms}`)
    }
    if(id==='dr.backhand'){
      const local=ms=>{at(ms);return rig.j.chest.worldToLocal(rig.at('hand_l',0,0,0))}
      const extended=local(1550), finish=local(last*1000/a.frames.fps)
      assert.ok(finish.x>extended.x+15 && finish.z>extended.z+5,id)
    }
  }
})
