// Geometry observations, not estimates of ground reaction forces or anatomically calibrated angles.
import { Vector3 } from '../docs/design/v3/viewer3d/vendor/three.module.min.js'
import { Figure, gripOf } from '../docs/design/v3/viewer3d/figure.js'
import { JOINTS, PARENT } from '../docs/design/v3/viewer3d/rig.js'

const round = x => Number(x.toFixed(3))
const degrees = angle => angle * 180 / Math.PI
const sides = ['l', 'r']

// Compare events, not normalized film percentages. These are rig-space observations:
// a fast distal point need not imply a fast local wrist joint or high joint loading.
export function eventWindow(anim, phase, dt, pos, quat, head) {
  const ms = dt * 1000, zero = Math.round(phase.t * anim.duration_ms / ms)
  const span = Math.round(20 / ms)
  const index = Object.fromEntries(JOINTS.map((name,i) => [name,i]))
  const at = (i,j) => j === 'racket' ? head[i] : pos[i][index[j]]
  const peak = {}, jerk = {}
  const start = Math.max(span, zero - Math.round(500/ms))
  const end = Math.min(pos.length - span - 1, zero + Math.round(500/ms))
  for (const j of ['pelvis','upper_arm_r','forearm_r','hand_r','racket','foot_l','foot_r']) {
    let best = -1, time
    for (let i=start; i<=end; i++) {
      const speed = at(i+span,j).distanceTo(at(i-span,j)) / (2*span*dt*100)
      if (speed>best) { best=speed; time=i }
    }
    if (time!=null) peak[j]={m_s:round(best), offset_ms:round((time-zero)*ms)}
    // Use a full source-key interval, not the 5 ms interpolation step. A peak is
    // a location for slow review, not a failure: contact and landing can be abrupt.
    const diff = new Vector3()
    for (let i=start+span; i<=end; i++) {
      diff.copy(at(i+span,j)).addScaledVector(at(i,j),-3)
        .addScaledVector(at(i-span,j),3).sub(at(i-2*span,j))
      const magnitude = diff.length() / (100*(span*dt)**3)
      if (!jerk[j] || magnitude>jerk[j].m_s3) {
        jerk[j]={m_s3:round(magnitude),offset_ms:round((i-span/2-zero)*ms)}
      }
    }
  }
  const frames = []
  for (const delta of [-500,-300,-200,-150,-100,-50,-25,0,25,50,100,150,200,300,500]) {
    const i = zero + Math.round(delta/ms)
    if (i<0 || i>=pos.length) continue
    const knee = sides.map(s => {
      const shin = at(i,'shin_'+s)
      return round(degrees(shin.clone().sub(at(i,'thigh_'+s)).angleTo(at(i,'foot_'+s).clone().sub(shin))))
    })
    // Relative rotation in the parent's frame. Decompose about its long (Y) axis.
    // The local hand track also carries axial roll in retargeted captures.
    const q = quat[i][index.hand_r].clone().multiply(quat[zero][index.hand_r].clone().invert())
    const twist = 2*Math.atan2(q.y,q.w)
    const swing = 2*Math.acos(Math.min(1,Math.hypot(q.y,q.w)))
    frames.push({offset_ms:round((i-zero)*ms),pelvis_y_cm:round(at(i,'pelvis').y),knee_bend_deg:knee,
      hand_roll_deg:round(degrees(Math.atan2(Math.sin(twist), Math.cos(twist)))),hand_swing_deg:round(degrees(swing))})
  }
  return {phase:phase.name,anchor_ms:round(zero*ms),speed_span_ms:round(2*span*ms),peak,jerk,frames}
}

// Use the same beveled sole as Figure. The old four points tested a flat rectangle inside it.
export function soleProbe(figure) {
  const vertices = new Map()
  figure.rig.j.foot_l.traverse(o => {
    if (!o.isMesh) return
    const pos=o.geometry.attributes.position
    for(let i=0;i<pos.count;i++) {
      const p=new Vector3().fromBufferAttribute(pos,i)
      vertices.set(p.toArray().join(','),p)
    }
  })
  if (!vertices.size) throw Error('Missing shoe geometry')
  return side => {
    const e=figure.rig.j['foot_'+side].matrixWorld.elements
    let low=Infinity
    for (const p of vertices.values()) low=Math.min(low,e[1]*p.x+e[5]*p.y+e[9]*p.z+e[13])
    return low
  }
}

export function motionMetrics(anim, rig, style, dt) {
  // Non-textured materials keep this available to Node without a WebGL context.
  const fig=new Figure(rig,style,gripOf(anim,anim.id),{color:0,opacity:1})
  const height=soleProbe(fig), feet={l:[],r:[]}, events=[]
  const joints=JOINTS.flatMap((name,i)=>PARENT[name]?[[i,JOINTS.indexOf(PARENT[name]),rig.j[name].position.length()]]:[])
  let boneError=0, prev, maxPalm=0, atPalm=null, turn=0, holdChange=0
  function sample(t,points) {
    fig.update()
    const ms=Math.round(t*anim.duration_ms)
    for(const [i,j,len] of joints) boneError=Math.max(boneError,Math.abs(points[i].distanceTo(points[j])-len))
    const mesh=fig.opening[0]
    mesh.updateWorldMatrix(true,false)
    // Midpoint of opposite poles of the morphing palm slab (28 longitudinal segments, 20 bands).
    const palm=mesh.getVertexPosition(0,new Vector3()).lerp(mesh.getVertexPosition(20*29,new Vector3()),.5).applyMatrix4(mesh.matrixWorld)
    const weight=fig.holdWeight
    if(prev && weight!==prev.weight) {
      const shift=palm.distanceTo(prev.palm)
      if(shift>maxPalm){maxPalm=shift;atPalm=ms}
      holdChange=Math.max(holdChange,Math.abs(weight-prev.weight))
    }
    const hand=rig.j.hand_r.quaternion
    if(prev)turn=Math.max(turn,degrees(hand.angleTo(prev.hand)))
    prev={palm,weight,hand:hand.clone()}
    for(const s of sides) {
      const toe=rig.at('foot_'+s,17.5,-6.5,0),heel=rig.at('foot_'+s,-6.4,-6.5,0)
      feet[s].push({ms,low:height(s),toe,yaw:Math.atan2(toe.z-heel.z,toe.x-heel.x)})
    }
    for (const p of anim.phases) if(!p.fade_ms && Math.abs(t-p.t)*anim.duration_ms<dt*500) {
      const forearm=rig.at('hand_r',0,0,0).sub(rig.at('forearm_r',0,0,0))
      const shaft=rig.at('racket',0,-rig.bones.racket,0).sub(rig.at('racket',0,0,0))
      events.push({phase:p.name,timeMs:ms,sole_cm:sides.map(s=>round(feet[s].at(-1).low)),
        pelvis_cm:round(rig.j.pelvis.position.y),forearm_shaft_deg:round(degrees(forearm.angleTo(shaft))),support_grip:round(weight)})
    }
    return weight>=.5
  }
  function result() {
    const step=Math.round(.12/dt)
    const shoes={}
    for(const side of sides) {
      const rows=feet[side]
      let best=0, start=null
      // A low toe with little yaw is a review candidate, not necessarily a planted foot (e.g. pinpoint slide).
      for(let i=step;i<rows.length;i++) {
        const a=rows[i-step],b=rows[i],dist=Math.hypot(a.toe.x-b.toe.x,a.toe.z-b.toe.z)
        if(dist<=best)continue
        const slice=rows.slice(i-step,i+1)
        if(slice.some(p=>p.toe.y>.5))continue
        const yaw=slice.map(p=>Math.atan2(Math.sin(p.yaw-a.yaw),Math.cos(p.yaw-a.yaw)))
        if(degrees(Math.max(...yaw)-Math.min(...yaw))>10)continue
        best=dist;start=a.ms
      }
      const lowest=rows.reduce((a,b)=>a.low<b.low?a:b)
      shoes[side]={min_cm:round(lowest.low),min_ms:lowest.ms,end_cm:round(rows.at(-1).low),low_toe_120ms_cm:round(best),start_ms:start}
    }
    return {samples:feet.l.length,interval_ms:round(dt*1000),max_bone_error_cm:round(boneError),
      max_support_step:round(holdChange),max_switch_palm_step_cm:round(maxPalm),switch_time_ms:atPalm,
      max_local_hand_step_deg:round(turn),shoes,events}
  }
  return {sample,result}
}
