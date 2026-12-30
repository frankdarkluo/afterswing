import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Figure, gripOf } from '../docs/design/v3/viewer3d/figure.js'
import { Motion, Rig } from '../docs/design/v3/viewer3d/rig.js'
import { Box3, Quaternion, Ray, Triangle, Vector3 } from '../docs/design/v3/viewer3d/vendor/three.module.min.js'
import { clothingProbe, gripProbe } from './motion-metrics.mjs'
import { BALL_R } from './anim3d-ball.mjs'

const read = name => JSON.parse(readFileSync(new URL(`../content/${name}.json`,import.meta.url)))
const style = read('media/figure/flat/style')
function take(id,variant) {
  const a=read('motion/anim3d/'+id), rig=new Rig(a), motion=new Motion(a,variant)
  const figure=new Figure(rig,style,gripOf(a,id),{color:0,opacity:1})
  const left=figure.opening[0], right=figure.gripHand.children[0]
  function at(ms) {
    rig.pose(motion.at(ms/a.duration_ms))
    figure.update()
    left.updateWorldMatrix(true,false)
    right.updateWorldMatrix(true,false)
  }
  return {a,rig,motion,figure,left,right,at}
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

// Each digit ends in three identical lathe grids (the thumb starts with a pad).
// Their end poles include the caps, so compare each span to itself in the held pose.
function fingerBones(left){
  const part=left.geometry.attributes.part.array, size=(part.indexOf(2)-part.indexOf(1))/3
  return [1,2,3,4,5].flatMap(digit=>[3,2,1].map(fromTip=>{
    const start=part.lastIndexOf(digit)+1-fromTip*size
    return {digit,fromTip,start,end:start+size-1}
  }))
}

function triangles(g,points,start=0,end=points.length-1){
  const idx=g.index.array, faces=[]
  for(let i=0;i<idx.length;i+=3)if(idx[i]>=start&&idx[i]<=end)
    faces.push(new Triangle(points[idx[i]],points[idx[i+1]],points[idx[i+2]]))
  return faces
}

function crosses(a,b){
  if(!a.box.intersectsBox(b.box))return false
  const ray=new Ray(), hit=new Vector3(), box=new Box3()
  for(const {a:p,b:q,c:r} of a.faces)for(const [u,v] of [[p,q],[q,r],[r,p]]){
    if(u.equals(v)||!box.setFromPoints([u,v]).intersectsBox(b.box))continue
    ray.origin.copy(u)
    ray.direction.subVectors(v,u).normalize()
    for(const face of b.faces)
      if(ray.intersectTriangle(face.a,face.b,face.c,false,hit)&&u.distanceToSquared(hit)<=u.distanceToSquared(v))return true
  }
  return false
}

function fingerSurfaces(hand){
  const bones=fingerBones(hand)
  const points=Array.from({length:hand.geometry.attributes.position.count},()=>new Vector3())
  for(const b of bones){
    b.points=points.slice(b.start,b.end+1)
    b.box=new Box3()
    b.faces=triangles(hand.geometry,points,b.start,b.end)
  }
  return local=>{
    for(const b of bones){
      for(let i=b.start;i<=b.end;i++){
        hand.getVertexPosition(i,points[i])
        if(local)points[i].applyMatrix4(local)
      }
      b.box.setFromPoints(b.points)
    }
    return bones
  }
}

test('middle and end segments of the supporting fingers do not cross another digit',()=>{
  for(const id of ['fh.topspin','bh.one_handed','lb.forehand','bh.two_handed','rt.forehand','rt.block']){
    const {motion,at,left}=take(id), sample=fingerSurfaces(left)
    function check(ms){
      at(ms)
      const bones=sample()
      for(const a of bones)for(const b of bones){
        // Only the two roots can share the web at the palm. Test edges both ways.
        if(a.digit===b.digit||(a.fromTip===3&&b.fromTip===3))continue
        assert.ok(!crosses(a,b),`${id}: digits ${a.digit}/${b.digit} at ${ms} ms`)
      }
    }
    check(0)
    for(const key of motion.handModes.slice(1))for(let d=-75;d<=75;d+=5)check(key.t*motion.ms+d)
  }
})

test('the supporting digits clear the forearm and handle even between mesh vertices',()=>{
  for(const [id,part,start,end] of [
    ['oh.standing','arm',95,175], ['oh.retreat','arm',95,175], ['vo.backhand','arm',1495,1540],
    ['bh.defensive','arm',1990,2115], ['rt.forehand','arm',765,805],
    ['rt.attack','handle',730,750], ['rt.block','handle',782,790],
  ]){
    const {rig,at,figure,left}=take(id), sample=fingerSurfaces(left)
    const arm=rig.j.forearm_l.children.find(o=>o.isGroup).getObjectByProperty('isMesh',true)
    const node=part==='arm'?arm:rig.racket, g=part==='arm'?arm.geometry:figure.gripVolumes[0]
    const pos=g.attributes.position, points=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i))
    const target={faces:triangles(g,points),box:new Box3().setFromPoints(points)}
    for(let ms=start;ms<=end;ms+=part==='arm'?1:.25){
      at(ms)
      node.updateWorldMatrix(true,false)
      const local=node.matrixWorld.clone().invert().multiply(left.matrixWorld)
      for(const b of sample(local)){
        if(part==='arm'&&b.digit===5&&b.fromTip===3)continue // thumb base joins the wrist
        assert.ok(!crosses(b,target)&&!crosses(target,b),`${id}: digit ${b.digit} in ${part} at ${ms} ms`)
      }
    }
  }
})

test('the drawn palms do not fold back at the wrist during a hold, release or catch',()=>{
  for(const key of ['bh.two_handed','bh.passing','bh.defensive','bh.one_handed','fh.topspin','fh.topspin@turn_short',
    'dr.backhand','lb.forehand','lb.backhand','vo.backhand','vo.drop_volley','sl.approach','oh.standing','rt.attack','fw.split_step']){
    const {motion,at,rig,figure,left,right}=take(...key.split('@'))
    const starts=[1,2,3,4].map(d=>left.geometry.attributes.part.array.indexOf(d))
    for(let ms=0;ms<=motion.ms;ms+=5){
      at(ms)
      if(!figure.holdWeight)continue
      for(const [side,hand] of [['l',left],['r',right]]){
        // The first equator of each proximal segment lies in the knuckle plane.
        const center=new Vector3(), p=new Vector3()
        for(const i of starts)for(let j=0;j<12;j++)center.add(hand.getVertexPosition(i+10*j+4,p))
        center.multiplyScalar(1/48).applyMatrix4(hand.matrixWorld)
        const heel=side==='l'?left.getWorldPosition(p):p.copy(figure.hands.r.heel).applyMatrix4(rig.racket.matrixWorld)
        const fore=heel.clone().sub(rig.at('forearm_'+side,0,0,0))
        // Character-space checks, not anatomical limits or targets for a player.
        assert.ok(center.sub(heel).dot(fore)>0,`${key}: ${side} palm folded at ${ms} ms`)
        if(side==='l')assert.ok(fore.length()>rig.bones.fore-1,`${key}: retracted heel at ${ms} ms`)
      }
    }
  }
})

test('both thumb segments lie alongside the same throat rail',()=>{
  for(const id of ['fh.topspin','bh.one_handed','lb.forehand']){
    const {rig,at,figure,left}=take(id)
    at(0)
    assert.equal(figure.holdWeight,1,id)
    assert.ok(gripProbe(figure)(left)<1e-5,id)
    const local=rig.racket.matrixWorld.clone().invert().multiply(left.matrixWorld)
    const thumb=fingerBones(left).filter(b=>b.digit===5&&b.fromTip<3).map(({start,end})=>
      Array.from({length:end-start+1},(_,i)=>left.getVertexPosition(start+i,new Vector3()).applyMatrix4(local)))
    const axis=thumb[1].at(-1).clone().sub(thumb[0][0]).normalize(), near=new Vector3()
    assert.ok(figure.gripVolumes.some(g=>{
      // Only the two rails have tilted end caps. Follow one toward the hoop (within 10°).
      const cap=g.groups.find(x=>x.materialIndex===1)
      if(!cap)return false
      const rail=new Vector3().fromBufferAttribute(g.attributes.normal,g.index.getX(cap.start))
      if(Math.abs(rail.z)<1e-5||axis.dot(rail)<Math.cos(Math.PI/18))return false
      const pos=g.attributes.position
      const faces=triangles(g,Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i)))
      // Both surfaces must be within 2 mm of the same rail, not just parallel in projection.
      return thumb.every(points=>points.some(p=>faces.some(t=>t.closestPointToPoint(p,near).distanceTo(p)<.2)))
    }),id)
  }
})

test('opening and regripping preserve every finger segment to within a millimetre',()=>{
  for(const id of ['fh.topspin','bh.one_handed','lb.forehand','rt.forehand','rt.block','rt.attack']){
    const {motion,at,left}=take(id), bones=fingerBones(left)
    const span=({start,end})=>left.getVertexPosition(start,new Vector3()).distanceTo(left.getVertexPosition(end,new Vector3()))
    at(0)
    assert.ok(motion.handModes.length>1,id)
    const held=bones.map(span)
    for(const key of motion.handModes.slice(1))for(let d=-75;d<=75;d++){
      const ms=key.t*motion.ms+d
      at(ms)
      bones.forEach((b,i)=>assert.ok(Math.abs(span(b)-held[i])<.1,`${id}: digit ${b.digit} at ${ms} ms`))
    }
  }
})

test('the upper little finger rests beside the lower index on two-handed drives',()=>{
  const pad=(mesh,digit)=>Array.from(mesh.geometry.attributes.part.array,(d,i)=>
    d===digit?mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld):null).filter(Boolean)
  for(const id of ['bh.two_handed','bh.passing','bh.defensive']){
    const {at,left,right}=take(id)
    at(0)
    const little=pad(left,4), index=pad(right,1)
    // The palms can touch while a full finger-width strip of grip is still exposed.
    assert.ok(little.some(p=>index.some(q=>p.distanceTo(q)<.8)),id)
  }
})

test('the medicine ball uses the same open fingers for calibration and playback',()=>{
  const rig=new Rig({free_hand_rest_spread:.32}), figure=new Figure(rig,style,'none',{color:0,opacity:1})
  const hand=figure.opening[0], bones=fingerBones(hand)
  const poles=()=>bones.map(({start,end})=>[start,end].map(i=>hand.getVertexPosition(i,new Vector3())))
  const rest=poles().map(([a,b])=>a.distanceTo(b))
  figure.poseFingers(.34)
  const held=poles()
  rig.root.updateMatrixWorld(true)
  for(const spread of [.34,.85,.43,.34]){
    figure.update()
    figure.poseFingers(spread)
    const current=poles()
    current.forEach(([a,b],i)=>assert.ok(Math.abs(a.distanceTo(b)-rest[i])<.1,`digit ${bones[i].digit} at ${spread}`))
    if(spread===.34)assert.deepEqual(current,held)
  }
})

test('the tossing fingers clear the visible ball without dropping it or closing again',()=>{
  for(const id of ['sv.flat','sv.slice','sv.kick','sv.pinpoint','sv.serve_volley']){
    const {a,at,rig,left}=take(id), fingers=fingerSurfaces(left), closest=new Vector3()
    const {bounce,release}=a.ball_spec.toss
    at(0)
    const cup=left.morphTargetInfluences.slice()
    let thumb=-Infinity
    for(const key of [release,bounce[0],bounce[2]])for(let d=-60;d<=90;d+=2){
      const ms=key*a.duration_ms+d, where=`${id} at ${ms} ms`
      at(ms)
      const center=left.worldToLocal(rig.ball.clone()), bones=fingers()
      let distance=Infinity
      for(const b of bones)for(const face of b.faces)
        distance=Math.min(distance,face.closestPointToPoint(center,closest).distanceTo(center))
      assert.ok(distance>=BALL_R-.2,`finger inside ball: ${where}`)
      if(!d){
        assert.ok(distance<=BALL_R+.4,`floating ball: ${where}`)
        if(key!==bounce[0])assert.deepEqual(left.morphTargetInfluences,cup,where)
      }
      if(key===release){
        const tip=bones.find(b=>b.digit===5&&b.fromTip===1).points.at(-1).x
        assert.ok(tip>=thumb-1e-5,`thumb curled back: ${where}`)
        thumb=tip
      }
    }
  }
})

test('the low support elbow stays below the shoulder–palm line without flipping',()=>{
  for(const id of ['bh.defensive','lb.backhand','dr.backhand']){
    const {rig,motion,at,left,figure}=take(id)
    let previous
    for(let ms=0;ms<=motion.ms;ms+=5){
      at(ms)
      const s=rig.at('upper_arm_l',0,0,0), q=rig.j.chest.getWorldQuaternion(new Quaternion()).invert()
      const arm=p=>p.sub(s).applyQuaternion(q), heel=arm(left.getWorldPosition(new Vector3()))
      const pole=arm(rig.at('forearm_l',0,0,0)).projectOnPlane(heel)
      // With a nearly straight arm the pole can change sign inside the elbow itself.
      if(!figure.holdWeight||heel.x<=0||arm(rig.at('hand_l',0,0,0)).y>=0||pole.length()<=style.width.arm/2){previous=null;continue}
      assert.ok(pole.y<0&&(!previous||pole.dot(previous)>0),`${id}: elbow reversal at ${ms} ms`)
      previous=pole
    }
  }
})
