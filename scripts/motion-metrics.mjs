// Geometry observations, not estimates of ground reaction forces or anatomically calibrated angles.
import { Box3, Matrix4, Plane, Quaternion, Ray, Vector3 } from '../docs/design/v3/viewer3d/vendor/three.module.min.js'
import { Figure, gripOf } from '../docs/design/v3/viewer3d/figure.js'
import { JOINTS, PARENT, trackedFace, filmFrameAt, filmSamples } from '../docs/design/v3/viewer3d/rig.js'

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
  return (side, regions) => {
    const e=figure.rig.j['foot_'+side].matrixWorld.elements
    let low=Infinity, heel=Infinity, forefoot=Infinity
    for (const p of vertices.values()) {
      const y=e[1]*p.x+e[5]*p.y+e[9]*p.z+e[13]
      low=Math.min(low,y)
      // In shoe coordinates the ankle is at zero and the toe ends at x=17.5.
      if(p.x<=0)heel=Math.min(heel,y)
      if(p.x>=10)forefoot=Math.min(forefoot,y)
    }
    if(regions){
      regions.heel_cm=round(heel)
      regions.forefoot_cm=round(forefoot)
      regions.near_ground=heel<=.5 ? (forefoot<=.5?'both':'heel') : (forefoot<=.5?'forefoot':'neither')
    }
    return low
  }
}

// The handle, collar, butt cap and two rails are convex. Test the actual morphed vertices,
// not the wrist joint, which can be clear even when a finger passes through a rail.
function facePlanes(geometry) {
  geometry.computeBoundingBox()
  const center=geometry.boundingBox.getCenter(new Vector3())
  const vertex=i=>new Vector3().fromBufferAttribute(geometry.attributes.position,geometry.index.getX(i))
  const planes=[]
  for(let i=0;i<geometry.index.count;i+=3){
    const plane=new Plane().setFromCoplanarPoints(vertex(i),vertex(i+1),vertex(i+2))
    if(plane.normal.lengthSq()<.99)continue
    if(plane.distanceToPoint(center)>0)plane.negate()
    planes.push(plane)
  }
  if(planes.length<4)throw Error('Incomplete grip volume')
  return planes
}

// Positive depth means a vertex lies inside a convex part, in centimetres.
// Work in racket coordinates so rotation and world translation cancel out.
export function gripProbe(figure) {
  const bars=figure.gripVolumes.map(facePlanes)
  const local=new Matrix4(), point=new Vector3()
  return mesh=>{
    mesh.updateWorldMatrix(true,false)
    local.copy(figure.rig.racket.matrixWorld).invert().multiply(mesh.matrixWorld)
    // Only hands have this bound. The elbow can be outside it when the wrist isn't.
    const e=local.elements
    if(mesh.geometry.attributes.part && (Math.abs(e[12])>28 || e[13]>35 || e[13]<-60 || Math.abs(e[14])>36))return 0
    let max=0
    for(let j=0;j<mesh.geometry.attributes.position.count;j++){
      mesh.getVertexPosition(j,point).applyMatrix4(local)
      for(const planes of bars){
        let depth=Infinity
        for(const p of planes){
          depth=Math.min(depth,-p.distanceToPoint(point))
          if(depth<=max)break
        }
        max=Math.max(max,depth)
      }
    }
    return max
  }
}

// Cast through each garment along its local X axis. The nearest surface in
// front of an interior vertex is an exit (outward-facing). Report distance
// along the ray, not the shortest normal distance or a cloth simulation.
function garmentProbe({node,geo,key},hands) {
  const pos=geo.attributes.position, idx=geo.index.array
  const v=new Vector3(), hit=new Vector3(), ray=new Ray(v,new Vector3(1,0,0))
  const inv=new Matrix4(), local=new Matrix4(), bounds=new Box3()
  const vertices=Array.from({length:pos.count},()=>new Vector3())
  // Only test triangles in the same 4 cm height bin. Rebuild lazily because
  // the mesh bends every frame but most hands are outside its bounding box.
  const rows=new Map()
  function prepare(){
    rows.clear()
    for(let i=0;i<pos.count;i++)vertices[i].fromBufferAttribute(pos,i)
    for(let i=0;i<idx.length;i+=3){
      const a=vertices[idx[i]], b=vertices[idx[i+1]], c=vertices[idx[i+2]]
      const end=Math.floor(Math.max(a.y,b.y,c.y)/4)
      for(let y=Math.floor(Math.min(a.y,b.y,c.y)/4);y<=end;y++){
        if(!rows.has(y))rows.set(y,[])
        rows.get(y).push(i)
      }
    }
  }
  return () => {
    inv.copy(node.matrixWorld).invert()
    bounds.setFromBufferAttribute(pos)
    let ready=false, deepest=0, side=null
    for(const mesh of hands){
      local.multiplyMatrices(inv,mesh.matrixWorld)
      // Same conservative reach as the handle probe; a closed fist is shorter.
      if(bounds.distanceToPoint(v.setFromMatrixPosition(local))>25)continue
      for(let j=0;j<mesh.geometry.attributes.position.count;j++){
        mesh.getVertexPosition(j,v).applyMatrix4(local)
        if(!bounds.containsPoint(v))continue
        if(!ready){prepare();ready=true}
        let distance=Infinity, inside=false
        for(const i of rows.get(Math.floor(v.y/4))??[]){
          const a=vertices[idx[i]], b=vertices[idx[i+1]], c=vertices[idx[i+2]]
          if(v.z<Math.min(a.z,b.z,c.z)||v.z>Math.max(a.z,b.z,c.z))continue
          if(ray.intersectTriangle(a,b,c,false,hit)&&hit.x-v.x<distance){
            distance=hit.x-v.x
            inside=(b.y-a.y)*(c.z-a.z)>(b.z-a.z)*(c.y-a.y)
          }
        }
        if(inside && distance>deepest){deepest=distance;side=mesh===hands[0]?'l':'r'}
      }
    }
    return {depth:deepest,side,part:key}
  }
}

export function clothingProbe(fig) {
  const hands=[fig.opening[0],(fig.openRight??fig.gripHand).children[0]]
  const probes=fig.garments.map(part=>garmentProbe(part,hands))
  return () => {
    for(const mesh of hands)mesh.updateWorldMatrix(true,false)
    let worst={depth:0,side:null,part:null}
    for(const probe of probes){
      const hit=probe()
      if(hit.depth>worst.depth)worst=hit
    }
    return worst
  }
}

// Use a fixed material face, not the nearer of two indistinguishable string-bed
// normals. A serve can circle behind the head. Record the set separately
// from the drive: the toss can cross the extended plane well away from the hoop.
function faceProbe(anim, rig, fig, motion, dt, phase='contact') {
  const side=trackedFace(anim.id)
  if(!side)return
  const volley=phase==='volley', serve=!volley && anim.id.startsWith('sv.'), slice=anim.id.startsWith('sl.')
  const times=Object.fromEntries(motion.phases.map(p=>[p.name,Math.round(p.t*anim.duration_ms)]))
  // During the split the player is still carrying the racket in both hands.
  // Check the next strike independently, from its own step into the volley.
  const hit=times[phase], start=volley?(times.volley_step??times.step):serve?times.ready:slice?0:times.unit_turn
  const approach=serve?(times.drop??hit-120):start
  const span=Math.round(.1/dt), wrists=[]
  const result={side,start_ms:start,approach_ms:approach,contact_ms:hit,end_ms:hit+200}
  const peaks={}
  let mount,prev,roll=0,lo=0,hi=0
  function sample(ms) {
    if(ms<start || ms>result.end_ms)return
    const observe=(key,value,min=false)=>{
      const last=peaks[key]?.value
      if(last==null || (min?value<last:value>last))peaks[key]={value,time_ms:ms}
    }
    const racket=rig.racket.getWorldQuaternion(new Quaternion())
    const face=new Vector3(side,0,0).applyQuaternion(racket)
    const shaft=new Vector3(0,-1,0).applyQuaternion(racket)
    mount??=rig.racket.quaternion.clone()
    observe('mount_drift_deg',degrees(mount.angleTo(rig.racket.quaternion)))
    if(ms>=approach && ms<=hit)observe('min_net_dot',face.x,true)
    if(rig.ball && ms>=(serve?times.trophy:approach) && ms<=hit){
      const head=rig.at('racket',0,-rig.bones.racket,0)
      const towardBall=face.dot(rig.ball.clone().sub(head).normalize())
      if(serve)observe('min_trophy_to_hit_ball_dot',towardBall,true)
      if(ms>=approach)observe('min_ball_dot',towardBall,true)
    }
    // The drawn wrist joins the end of the tapered forearm to the heel of
    // the palm. The invisible skeleton's hand quaternion alone misses a fold.
    const fore=fig.foreSkin.getWorldQuaternion(new Quaternion())
    const wrist=fore.clone().invert().multiply(racket)
    const bridge=new Vector3(0,-1,0).applyQuaternion(fig.hands.r.link.quaternion).applyQuaternion(racket)
    observe('bridge_deg',degrees(bridge.angleTo(new Vector3(0,-1,0).applyQuaternion(fore))))
    if(prev){
      // Parallel transport removes the swing of the shaft. Integrate the
      // remaining signed twist: many small steps can hide a half revolution.
      const carried=prev.face.applyQuaternion(new Quaternion().setFromUnitVectors(prev.shaft,shaft))
      const twist=degrees(Math.atan2(shaft.dot(new Vector3().crossVectors(carried,face)),carried.dot(face)))
      observe('shaft_roll_step_deg',Math.abs(twist))
      if(ms<=hit){
        roll+=twist
        lo=Math.min(lo,roll); hi=Math.max(hi,roll)
      }
      observe('wrist_step_deg',degrees(prev.wrist.angleTo(wrist)))
    }
    if(wrists.length===span)observe('wrist_100ms_deg',degrees(wrists.shift().angleTo(wrist)))
    wrists.push(wrist)
    prev={face,shaft,wrist}
  }
  function summary() {
    const values={...result,pre_hit_roll_range_deg:round(hi-lo)}
    for(const [key,{value,time_ms}] of Object.entries(peaks))values[key]={value:round(value),time_ms}
    return values
  }
  return {sample,summary}
}

export function motionMetrics(anim, rig, style, dt, motion) {
  // Non-textured materials keep this available to Node without a WebGL context.
  const fig=new Figure(rig,style,gripOf(anim,anim.id),{color:0,opacity:1})
  const face=faceProbe(anim,rig,fig,motion,dt)
  const volley=anim.ball_spec?.hits.some(h=>h.phase==='volley') ? faceProbe(anim,rig,fig,motion,dt,'volley') : undefined
  const depth=gripProbe(fig), closed=new Set()
  // Ghost geometry has separate depth/colour meshes backed by the same buffer.
  const skin=node=>node.getObjectByProperty('isMesh',true)
  const fore=fig.foreSkin && skin(fig.foreSkin), wrist=skin(fig.hands.r.link)
  const cloth=clothingProbe(fig), clothing={max_exit_cm:0,side:null,part:null,time_ms:null}
  const grip={right_cm:round(depth(fig.gripHand.children[0])),left_closed_cm:0,left_open_cm:0,left_moving_cm:0,
    right_wrist_cm:0,right_wrist_ms:null,left_wrist_cm:0,left_wrist_ms:null,
    closed_ms:null,open_ms:null,moving_ms:null,max_palm_step_cm:0,max_palm_turn_deg:0,turn_ms:null}
  const height=soleProbe(fig), feet={l:[],r:[]}, events=[]
  // The viewer highlights the nearest phase. These are display ranges, not measured phase boundaries.
  const ranges=motion.phases.map(()=>null), samples=filmSamples(anim.duration_ms,motion.phases)
  for(const [i,t] of samples.entries()){
    const k=motion.phaseAt(t)
    ranges[k]??=[i,i]
    ranges[k][1]=i
  }
  const joints=JOINTS.flatMap((name,i)=>PARENT[name]?[[i,JOINTS.indexOf(PARENT[name]),rig.j[name].position.length()]]:[])
  let boneError=0, prev, maxPalm=0, atPalm=null, turn=0, holdChange=0
  function sample(t,points) {
    fig.update()
    const ms=Math.round(t*anim.duration_ms)
    face?.sample(ms)
    volley?.sample(ms)
    if(fore){
      const right=round(Math.max(depth(fore),depth(wrist)))
      if(right>grip.right_wrist_cm){grip.right_wrist_cm=right;grip.right_wrist_ms=ms}
      if(fig.holdWeight>0){
        const left=round(depth(skin(fig.holds[rig.support.mode].link)))
        if(left>grip.left_wrist_cm){grip.left_wrist_cm=left;grip.left_wrist_ms=ms}
      }
    }
    const contact=cloth()
    if(round(contact.depth)>clothing.max_exit_cm){
      clothing.max_exit_cm=round(contact.depth)
      clothing.side=contact.side
      clothing.part=contact.part
      clothing.time_ms=ms
    }
    for(const [i,j,len] of joints) boneError=Math.max(boneError,Math.abs(points[i].distanceTo(points[j])-len))
    const mesh=fig.opening[0]
    mesh.updateWorldMatrix(true,false)
    // Midpoint of opposite poles of the morphing palm slab (28 longitudinal segments, 20 bands).
    const palm=mesh.getVertexPosition(0,new Vector3()).lerp(mesh.getVertexPosition(20*29,new Vector3()),.5).applyMatrix4(mesh.matrixWorld)
    const weight=fig.holdWeight
    const orientation=mesh.getWorldQuaternion(new Quaternion())
    if(prev){
      grip.max_palm_step_cm=Math.max(grip.max_palm_step_cm,round(palm.distanceTo(prev.palm)))
      const change=round(degrees(orientation.angleTo(prev.orientation)))
      if(change>grip.max_palm_turn_deg){grip.max_palm_turn_deg=change;grip.turn_ms=ms}
    }
    // A closed pose is rigid in racket space; sample each grip once per take.
    if(weight!==1 || !closed.has(rig.support.mode)){
      if(weight===1)closed.add(rig.support.mode)
      const state=weight===1?'closed':weight===0?'open':'moving'
      const penetration=round(depth(mesh)),key=`left_${state}_cm`
      if(penetration>grip[key]){
        grip[key]=penetration
        grip[`${state}_ms`]=ms
      }
    }
    if(prev && weight!==prev.weight) {
      const shift=palm.distanceTo(prev.palm)
      if(shift>maxPalm){maxPalm=shift;atPalm=ms}
      holdChange=Math.max(holdChange,Math.abs(weight-prev.weight))
    }
    const hand=rig.j.hand_r.quaternion
    if(prev)turn=Math.max(turn,degrees(hand.angleTo(prev.hand)))
    prev={palm,weight,orientation,hand:hand.clone()}
    for(const s of sides) {
      const toe=rig.at('foot_'+s,17.5,-6.5,0),heel=rig.at('foot_'+s,-6.4,-6.5,0)
      feet[s].push({ms,low:height(s),toe,yaw:Math.atan2(toe.z-heel.z,toe.x-heel.x)})
    }
    for (const [i,p] of motion.phases.entries()) if(Math.round(p.t*anim.duration_ms/(dt*1000))===feet.l.length-1) {
      const forearm=rig.at('hand_r',0,0,0).sub(rig.at('forearm_r',0,0,0))
      const shaft=rig.at('racket',0,-rig.bones.racket,0).sub(rig.at('racket',0,0,0))
      const foot_l_r=sides.map(s=>{const regions={};height(s,regions);return regions})
      const frame=filmFrameAt(p.t*anim.duration_ms,anim.duration_ms)
      events.push({phase:p.name,timeMs:ms,phase_ms:round(p.t*anim.duration_ms),film_range:ranges[i],
        film_frame:frame,film_sample_ms:round(samples[frame]*anim.duration_ms),
        foot_l_r,sole_cm:sides.map(s=>round(feet[s].at(-1).low)),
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
      max_local_hand_step_deg:round(turn),grip,clothing,shoes,events,
      striking_face:face?.summary(),volley_face:volley?.summary()}
  }
  return {sample,result}
}
