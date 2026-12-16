import * as T from '/docs/design/v3/viewer3d/vendor/three.module.min.js'
const $ = id => document.getElementById(id)
const bundle = $('bundle') && JSON.parse($('bundle').textContent)
const json = async path => {
  if(bundle)return bundle[path]
  const r = await fetch(path)
  if (!r.ok) throw Error(`无法读取 ${path}`)
  return r.json()
}
const roots = ['/before', '']
const versions = await Promise.all(roots.map(async root => {
  const dir = root + '/docs/design/v3/viewer3d/'
  return { ...await import(dir+'rig.js'), ...await import(dir+'figure.js'), style: await json(root+'/content/figure/flat/style.json') }
}))
const {filmFrameAt,filmSamples,FILM_FPS}=versions[1]
const index = await json('/content/anim3d/index.json'), audit = await json('/status.json')
const films = [...document.querySelectorAll('video')]
const renderers = [...document.querySelectorAll('canvas')].map((canvas,i) => {
  const gl = new T.WebGLRenderer({canvas, antialias:true, preserveDrawingBuffer:true})
  gl.setSize(576,576,false)
  return {gl, outline:new versions[i].Outline()}
})
let players = [], samples = [], time = 0, duration = 0, run = false, last, generation = 0, frame, hold = 0
const dark = () => document.body.classList.contains('dark')
const on = id => $(id).getAttribute('aria-pressed')==='true'
const film = () => $('mode').value==='film'
const faceView = () => on('face') && !film() && !on('clean')
const v = (x=0,y=0,z=0) => new T.Vector3(x,y,z)
const faceName = x => x>0?'A':'B'
function faceMarks(rig,style,side,serve) {
  const group=new T.Group(), {racket:L,face:[radius,width]}=rig.bones
  rig.racket.add(group)
  for(const sign of [1,-1]){
    const material=new T.MeshBasicMaterial({color:sign>0?0x008e89:0xab47d9,side:T.FrontSide})
    // One-sided decals: only the near side shows through the translucent strings.
    // The second mark is just above the index finger, on the same side of the grip.
    for(const [x,y,z,r,fold] of [[.05,-L-8.5,2.8,3.2,false],[style.width.grip/2+.05,-9.5,0,1.2,true]]){
      const geometry=new T.CircleGeometry(sign>0?r:r*1.15,sign>0?32:4)
      if(fold){
        // Fold the grip decal over the two bevels meeting at ±X.
        const p=geometry.attributes.position
        for(let i=0;i<p.count;i++)p.setZ(i,-Math.abs(p.getX(i))*Math.tan(Math.PI/8))
      }
      const decal=new T.Mesh(geometry,material)
      decal.rotation.y=sign*Math.PI/2
      decal.position.set(sign*x,y,z)
      group.add(decal)
    }
  }
  // Fixed rim anchors keep the arrow off the ball in the teaching views.
  // Never move the arrow to the currently visible face.
  const arrow=new T.Group(), ink=new T.MeshBasicMaterial()
  const a=serve?0:-2*Math.PI/3
  arrow.position.set(0,-L-(radius+1)*Math.cos(a),(width+1)*Math.sin(a))
  arrow.rotation.z=-side*Math.PI/2
  const stem=new T.Mesh(new T.CylinderGeometry(.58,.58,13,8),ink)
  const tip=new T.Mesh(new T.ConeGeometry(2.5,5,16),ink)
  stem.position.y=6.5;tip.position.y=15.5
  group.add(arrow.add(stem,tip))
  return {group,arrow,ink}
}
function make(anim,i) {
  const api=versions[i], rig=new api.Rig(anim), motion=new api.Motion(anim,on('variant')?'turn_short':undefined), fig=new api.Figure(rig,api.style,api.gripOf(anim,anim.id))
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,1,5000)
  const sun=new T.DirectionalLight(0xffffff,Math.PI*.76)
  sun.position.set(1,2,2); camera.add(sun)
  const floor = new T.GridHelper(1800,36,0x779487,0x9cae9f)
  floor.material.transparent=true; floor.material.opacity=.36
  const ball=api.outlined(new T.Mesh(new T.SphereGeometry(4.2,16,12),new T.MeshBasicMaterial()),254)
  scene.add(camera,fig.group,ball,floor,new T.AmbientLight(0xffffff,Math.PI*.38))
  const caption=document.querySelectorAll('figcaption')[i], label=i?'修后':'修前'
  const relation=document.querySelectorAll('.relation')[i]
  // Use the current material convention on both takes, even on older baseline rigs.
  const side=versions[1].trackedFace(anim.id), marks=side && faceMarks(rig,api.style,side,anim.id.startsWith('sv.'))
  const parts=[]
  fig.group.traverse(o=>{ if (o.isMesh && o.material.isMeshToonMaterial) parts.push([o,o.material,new T.MeshBasicMaterial({vertexColors:o.material.vertexColors})]) })
  // The grip camera rotates with the shaft. Legs, hat or torso can otherwise
  // fill the entire close-up. Preserve deliberately hidden meshes on exit.
  const hands=new Set()
  for(const arm of [rig.j.forearm_l,rig.j.forearm_r])arm.traverse(o=>hands.add(o))
  const body=parts.map(([o])=>o).filter(o=>!hands.has(o) && o.visible)
  function style() {
    if(!faceView()){caption.textContent=label;relation.textContent=''}
    if(marks){
      marks.group.visible=faceView()
      marks.arrow.visible=$('focus').value!=='grip'
      marks.ink.color.set(dark()?0xc8ebff:0x294c61)
    }
    const colors=api.themeColors(api.style,dark()?'dark':'light')
    fig.setColors(colors); ball.material.color.set(colors.ball)
    scene.background = new T.Color(dark()?0x101914:0xfaf9f3)
    for (const [o,lit,ink] of parts) {ink.color.copy(lit.color);o.material=$('mode').value==='ink'?ink:lit}
    floor.visible=!on('clean')
  }
  function pose(ms) {
    const t=Math.max(0,Math.min(1,ms/anim.duration_ms)),p=motion.at(t)
    rig.pose(p);fig.setFreeHand(motion.freeHandAt(t));fig.update();ball.visible=!!p.ball && !on('variant')
    if(p.ball) ball.position.copy(p.ball)
  }
  function draw({center,extent,dir,up}) {
    // Keep the grip upright and the two takes at equal scale. The normal
    // hand view remains world-aligned for judging wrist/forearm timing.
    const focus=$('focus').value, grip=focus==='grip'
    for(const o of body)o.visible=!grip
    floor.visible=!grip && !on('clean')
    if(grip){
      center=rig.at('racket',0,-5,0)
      extent=20
      const basis=rig.racket.matrixWorld
      dir=dir.clone().transformDirection(basis)
      up=up.clone().negate().transformDirection(basis)
    }
    // Pan each close-up, never turn it with the shaft or move it when toggling marks.
    if(focus==='hand_r' || focus==='hit')center=rig.at('racket',0,focus==='hit'?-rig.bones.racket:-4,0)
    if(marks && marks.group.visible){
      const normal=v(1).transformDirection(rig.racket.matrixWorld)
      const angle=Math.asin(side*normal.y)*180/Math.PI
      caption.textContent=`${label}　${faceName(side)} 面 ${angle>0?'+':''}${angle.toFixed(1)}°`
      // These are observations, not selectors. A distant ball can cross the
      // plane of the strings during a toss without touching the racket.
      const view=normal.dot(dir), offset=ball.visible?rig.racket.worldToLocal(ball.position.clone()).x:null
      relation.textContent=`镜头 ${Math.abs(view)<.025?'拍边':faceName(view)+' 侧'}　球心 ${offset===null?'—':Math.abs(offset)<.05?'平面上':faceName(offset)+' 侧'}`
    }
    Object.assign(camera,{left:-extent,right:extent,top:extent,bottom:-extent});camera.up.copy(up)
    camera.position.copy(center).addScaledVector(dir,1500);camera.lookAt(center);camera.updateProjectionMatrix()
    const {gl,outline}=renderers[i]
    gl.render(scene,camera);outline.render(gl,scene,camera,new T.Color(dark()?0x000000:0x1e3228))
  }
  function dispose() {
    const objects=new Set(parts.flatMap(x=>x.slice(1)))
    scene.traverse(o=>{if(o.geometry){objects.add(o.geometry);objects.add(o.material);objects.add(o.material.map);objects.add(o.userData.idm)}})
    for(const o of objects)o?.dispose()
  }
  return {anim,rig,motion,style,pose,draw,dispose,side}
}
// Frame both versions against the same world-space box. Never track a drifting support foot.
function fit() {
  const angle=$('angle').value, top=angle==='top', az=Number(top?-90:angle)*Math.PI/180
  // Look over the brim during the backhand turn. Both takes share this fixed angle.
  const elevation=angle==='135'? .42 : players[1].side?0:.18
  const dir=top?v(0,1,0):v(Math.sin(az),elevation,Math.cos(az)).normalize()
  const right=v().crossVectors(top?v(1,0,0):v(0,1,0),dir).normalize(),up=v().crossVectors(dir,right)
  const box=new T.Box3()
  for (const p of players) for(let i=0;i<=120;i++) {
    p.pose(i*p.anim.duration_ms/120)
    const r=p.rig, b=r.bones
    const pts=Object.keys(r.j).map(k=>r.at(k,0,0,0))
    pts.push(r.at('head',0,b.head[1]+10,0),r.at('racket',0,-b.racket-b.face[0],0))
    for(const s of ['l','r'])pts.push(r.at('foot_'+s,18,-7,0),r.at('hand_'+s,0,-16,0))
    if(p.anim.ball_spec?.toss && r.ball && i/120<p.motion.phases.find(k=>k.name==='contact').t)pts.push(r.ball)
    for(const q of pts)box.expandByPoint(v(q.dot(right),q.dot(up)))
  }
  const c=box.getCenter(v()),size=box.getSize(v())
  frame={dir,up,center:right.multiplyScalar(c.x).addScaledVector(up,c.y),extent:Math.max(size.x,size.y)/2+24}
}
function framing() {
  const r=players[1].rig, at=(n,y=0)=>r.at(n,0,y,0), mid=(a,b)=>a.lerp(b,.5)
  const focus=$('focus').value
  // A common centre and fixed scale keep hand, elbow and racket visible together.
  // The shaft-aligned grip camera alone cannot show which way the palm turns.
  if(focus==='arm'){
    const box=new T.Box3()
    for(const {rig} of players){
      for(const joint of ['upper_arm_r','forearm_r','hand_r'])box.expandByPoint(rig.at(joint,0,0,0))
      box.expandByPoint(rig.at('racket',0,-rig.bones.racket,0))
    }
    return {...frame,center:box.getCenter(v()),extent:90}
  }
  const crops={hand_r:[at('racket',-4),32],hand_l:[at('hand_l',-5),34],elbow:[mid(at('upper_arm_r'),at('forearm_r')),50],
    hips:[mid(at('pelvis'),at('shin_r')),78],hit:[at('racket',-r.bones.racket),55],
    feet:[mid(at('foot_l'),at('foot_r')).setY(18),Math.max(72,at('foot_l').distanceTo(at('foot_r'))*.6+23)]}
  return crops[focus]?{...frame,center:crops[focus][0],extent:crops[focus][1]}:frame
}
function show(ms) {
  if(!players.length)return
  time=Math.max(0,Math.min(ms,duration));$('scrub').value=time
  const n=filmFrameAt(time,duration)
  const delta=Math.round(time-Number($('event').value))
  $('offset').value=String(delta)
  if($('offset').selectedIndex<0)$('offset').value=''
  $('time').textContent=`${Math.round(time)} / ${duration} ms　·　帧 ${n}　·　${delta>0?'+':''}${delta} ms`
  for (const button of document.querySelectorAll('nav button')) button.setAttribute('aria-pressed',Math.abs(time-Number(button.value))<1)
  if (film()) {
    // The archive exposed every frame on its leading edge. Do not label it
    // with the candidate's shutter time even though the PTS are identical.
    $('time').textContent+=`　·　取样（修前 / 修后）${(n*1000/FILM_FPS).toFixed(2)} / ${(samples[n]*duration).toFixed(2)} ms`
    for (const video of films) if (video.readyState>=1) {
      const wanted=Math.min(video.duration-.001,n/FILM_FPS+.001)
      if ((!run || !video.seeking) && Math.abs(video.currentTime-wanted)>.0001) video.currentTime=wanted
    }
  } else {
    for(const p of players)p.pose(time)
    const view=framing();for(const p of players)p.draw(view)
  }
}
function appearance() {
  $('variant').disabled=film()
  $('face').disabled=film() || on('clean')
  $('face-help').hidden=!faceView()
  document.body.classList.toggle('trace',faceView())
  if(faceView()){
    const {anim,side}=players[1]
    $('tracked').textContent=`${anim.id==='sv.serve_volley'?'发球和正手截击都跟踪':'固定跟踪'} ${faceName(side)} 面 · 正角朝上`
    $('face-note').textContent=$('focus').value==='grip'
      ? '此镜头随拍柄转动，选正面看 A，背后看 B。看拇指和护腕如何转动，请切换到「手腕与拍柄」。'
      : '拍框上的箭头垂直于跟踪面，不是球路。对照拍头、拍柄、拇指和护腕。镜头换侧或远处的球心跨过线床延长面，都不等于换面。'
  }
  for(const name of ['focus','angle']) $(name).disabled=film()
  players.forEach((p,i)=>{
    const video=films[i];video.hidden=!film();renderers[i].gl.domElement.hidden=film();p.style()
    const path=roots[i]+`/docs/design/v3/flat/${p.anim.id}-${dark()?'dark':'light'}.mp4`
    if(film()&&video.dataset.path!==path){
      video.onloadedmetadata=()=>show(time)
      video.onerror=()=>$('error').textContent='成片加载失败，请核对导出文件'
      video.dataset.path=path
      video.src=bundle?bundle[path]:path
    }
  });show(time)
}
function play(value){run=value;last=performance.now();hold=0;$('play').textContent=run?'暂停':'播放';document.querySelector('main').style.opacity=1}
function seek(ms){play(false);show(ms)}
function tick(now){
  requestAnimationFrame(tick)
  if(!run||!players.length||document.hidden){last=now;return}
  const dt=Math.max(0,now-last);last=now
  if(time>=duration||hold){
    if(!on('loop'))return play(false)
    const prev=hold;hold+=dt
    if(prev<500&&hold>=500)show(0)
    document.querySelector('main').style.opacity=Math.min(1,Math.abs(hold-500)/200)
    if(hold>900)hold=0
  }else show(time+dt*Number($('speed').value))
}
async function load(keepTime=false){
  play(false);const token=++generation,id=$('stroke').value
  $('error').textContent='';document.body.dataset.ready=''
  try{
    const data=await Promise.all(roots.map(base=>json(`${base}/content/anim3d/${id}.json`)))
    if(token!==generation)return
    // All edits in this batch preserve the event clock. Refuse to present an unaligned pair.
    $('variant').hidden=!data.every(a=>a.variants?.turn_short)
    if(!keepTime || $('variant').hidden)$('variant').setAttribute('aria-pressed','false')
    $('mode').querySelector('[value="film"]').disabled=on('variant')
    const clock=a=>JSON.stringify([a.duration_ms,(on('variant')?a.variants.turn_short:a).phases.map(p=>[p.name,p.t])])
    if(clock(data[0])!==clock(data[1]))throw Error('两版事件时间不同，请先重新对齐。')
    players.forEach(p=>p.dispose());players=data.map(make);duration=data[1].duration_ms;$('scrub').max=duration
    $('face').hidden=!players.every(p=>p.side)
    if($('face').hidden)$('face').setAttribute('aria-pressed','false')
    const phases=players[1].motion.phases, nav=document.querySelector('nav');nav.replaceChildren()
    samples=filmSamples(duration,phases)
    for(const p of phases){const btn=document.createElement('button');btn.textContent=p.label||p.name;btn.value=p.t*duration;btn.onclick=()=>seek(+btn.value);nav.append(btn)}
    const events=versions[1].reviewAnchors(id,phases)
    $('event').replaceChildren(...events.map(p=>{
      const option=new Option(`${p.label||p.name} = 0`,String(p.t*duration))
      option.dataset.phase=p.name
      return option
    }))
    setOffsets()
    const status=audit.strokes.find(x=>x.stroke_id===id)
    const labels={automated_passed:'自动通过，待视觉复核',visual_reviewed:'已复看指定镜头',reference_missing:'待补真人参考',needs_revision:'待修正',completed:'已签收'}
    $('state').textContent=`${id}　·　${labels[status?.status]??'待审阅'}${on('variant')?'　·　错误示范，不显示球路':''}`
    $('change').textContent='修订：'+(status?.changes.join('；')||'尚未记录')
    $('issue').textContent='待复核：'+(status?.uncertainties.join('；')||'尚未记录')
    const refs=status?.reference_sources
    const partial=[...(refs?.context_only??[]),...(refs?.serve_preparation_only??[])]
    $('sources').textContent=refs?`教学：${refs.instructional.join('、')||'待补'}　职业：${refs.professional.join('、')||'待补'}　动捕：${refs.motion_capture.join('、')}`+(partial.length?`　仅对照局部：${partial.join('、')}`:''):''
    fit();if(!keepTime)time=Number($('event').value);appearance()
    document.body.dataset.ready=id
  }catch(e){$('error').textContent=e.message;console.error(e)}
}
function list(){const cat=$('category').value;$('stroke').replaceChildren(...index.filter(x=>!cat||x.category===cat).map(x=>new Option(x.label,x.id)))}
$('category').add(new Option('全部动作',''));for(const cat of new Set(index.map(x=>x.category)))$('category').add(new Option(cat,cat))
function setOffsets(){
  const anchor=Number($('event').value)
  const offsets=[-500,-300,-200,-150,-100,-50,-25,0,25,50,100,150,200,300,500]
  const between=new Option('自选时间','');between.disabled=true
  $('offset').replaceChildren(between,...offsets.filter(d=>anchor+d>=0 && anchor+d<=duration)
    .map(d=>new Option(`${d>0?'+':''}${d} ms`,String(d))))
}
$('event').onchange=()=>{setOffsets();seek(Number($('event').value))}
$('offset').onchange=()=>seek(Number($('event').value)+Number($('offset').value))
$('variant').onclick=()=>{$('variant').setAttribute('aria-pressed',!on('variant'));load(true)}
$('category').onchange=()=>{list();load()};$('stroke').onchange=()=>load()
// These bookmarks only choose the camera and clock. Both views still sample the same take.
const picks=[
  ['反切转肩 · 跟踪 B 面','sl.backhand','arm','135',550,true],
  ['正切转体 · 跟踪 A 面','sl.forehand','arm','90',510,true],
  ['反切手腕与拍柄','sl.backhand','hand_r','-135',550,true],
  ['正切握拍 · 跟拍柄','sl.forehand','grip','90',510,true],
  ['平发蓄力 · 跟踪 A 面','sv.flat','arm','-45',2540,true],
  ['上旋蓄力 · 跟踪 A 面','sv.kick','arm','0',2540,true],
  ['发球上网 · 第二拍','sv.serve_volley','arm','90',4790,true,'volley'],
  ['反手切削拍面','sl.backhand','hit','180',1310,true],['切削上网拍面','sl.approach','hit','180',1230,true],
  ['正手切削拍面','sl.forehand','hit','0',1390,true],['切削双臂展开','sl.backhand','full','180',1100],
  ['平发分手引拍','sv.flat','arm','0',1400,true],['上步引拍','sv.pinpoint','arm','0',1450,true],
  ['上旋发球引拍','sv.kick','arm','0',1550,true],
  ['看握到底','vo.forehand','grip','-90',1100],['双反两手','bh.two_handed','grip','-90',1600],
  ['侧身斜线','fh.run_around_io','full','45',1330],['侧身直线','fh.run_around_ii','full','45',1100],
  ['反手切穿','sl.backhand','full','180',1210],['正手切穿','sl.forehand','arm','0',1310],
  ['切削上网','sl.approach','arm','180',1130],['正手截击','vo.forehand','arm','90',1100],
  ['切削接发','rt.chip','full','180',1200],['反手放短','dr.backhand','arm','45',480],
  ['发球蓄力','sv.kick','arm','0',2540],['掉拍上挥','sv.kick','arm','-45',2830],
  ['收至左肩','fh.topspin','arm','90',1900],['正手放短','dr.forehand','arm','45',1508],
  ['回位换脚','fw.recovery','feet','-90',1200],
]
const bookmarks=document.createElement('select')
bookmarks.setAttribute('aria-label','重点复核')
bookmarks.add(new Option('重点复核…',''))
picks.forEach(([label],i)=>bookmarks.add(new Option(label,String(i))))
document.querySelector('header').append(bookmarks)
bookmarks.onchange=async()=>{
  if(!bookmarks.value)return
  const [,id,focus,angle,ms,face=false,anchor]=picks[bookmarks.value]
  $('face').setAttribute('aria-pressed',face)
  bookmarks.value=''
  $('category').value='';list();$('stroke').value=id
  $('angle').value=angle;$('focus').value=focus;$('mode').value='lit';$('speed').value='0.25'
  await load()
  if(document.body.dataset.ready!==id)return
  if(anchor){
    $('event').querySelector(`[data-phase="${anchor}"]`).selected=true
    setOffsets()
  }
  seek(ms)
}
$('face').onclick=()=>{$('face').setAttribute('aria-pressed',!on('face'));appearance()}
$('angle').onchange=()=>{fit();show(time)}
$('focus').onchange=$('mode').onchange=appearance
for(const [id,cls] of Object.entries({mirror:'left',night:'dark',clean:'clean',loop:null}))$(id).onclick=()=>{
  $(id).setAttribute('aria-pressed',!on(id));if(cls)document.body.classList.toggle(cls,on(id));appearance()
}
$('play').onclick=()=>{if(!run&&time>=duration)show(0);play(!run);if(!run)show(time)}
function step(delta){
  const n=filmFrameAt(time,duration)
  if(film())return seek(samples[Math.min(samples.length-1,Math.max(0,n+delta))]*duration)
  const previous=Math.ceil(time*FILM_FPS/1000-1e-7)-1
  seek((delta<0?previous:n+1)*1000/FILM_FPS)
}
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1)
$('scrub').oninput=e=>seek(+e.target.value)
window.onkeydown=e=>{if(e.target.matches('input,select,button')||e.altKey||e.ctrlKey||e.metaKey)return;const k={' ':'play',ArrowRight:'next',ArrowLeft:'prev'}[e.key];if(k){e.preventDefault();$(k).click()}}
list();const initial=new URLSearchParams(location.search).get('stroke');if(index.some(x=>x.id===initial))$('stroke').value=initial
await load();requestAnimationFrame(tick)
