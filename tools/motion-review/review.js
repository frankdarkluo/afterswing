import * as T from '/docs/design/v3/viewer3d/vendor/three.module.min.js'
import {archiveClock} from '/compare.mjs'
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
  return { ...await import(dir+'rig.js'), ...await import(dir+'figure.js'), style: await json(root+'/content/media/figure/flat/style.json') }
}))
const {filmFrameAt,FILM_FPS}=versions[1]
const index = await json('/content/motion/anim3d/index.json'), audit = await json('/status.json')
const films = [...document.querySelectorAll('video')]
const renderers = [...document.querySelectorAll('canvas')].map((canvas,i) => {
  const gl = new T.WebGLRenderer({canvas, antialias:true, preserveDrawingBuffer:true})
  gl.setSize(576,576,false)
  return {gl, outline:new versions[i].Outline()}
})
let players = [], time = 0, duration = 0, run = false, last, generation = 0, frame, hold = 0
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
function make(anim,i,currentID) {
  const api=versions[i], rig=new api.Rig(anim), motion=new api.Motion(anim,on('variant')?'turn_short':undefined), fig=new api.Figure(rig,api.style,api.gripOf(anim,anim.id))
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,1,5000)
  const sun=new T.DirectionalLight(0xffffff,Math.PI*.76)
  sun.position.set(1,2,2); camera.add(sun)
  const floor = new T.GridHelper(1800,36,0x779487,0x9cae9f)
  floor.material.transparent=true; floor.material.opacity=.36
  const ball=api.outlined(new T.Mesh(new T.SphereGeometry(4.2,16,12),new T.MeshBasicMaterial()),254)
  scene.add(camera,fig.group,ball,floor,new T.AmbientLight(0xffffff,Math.PI*.38))
  const pane=document.querySelectorAll('main figure')[i], caption=pane.querySelector('figcaption')
  const relation=pane.querySelector('.relation'), clock=pane.querySelector('.clock'), empty=pane.querySelector('.empty')
  const label=i?'修后':anim.id===currentID?'修前':`修前 · ${anim.label}`
  pane.dataset.stroke=anim.id
  const samples=api.filmSamples(anim.duration_ms,motion.phases)
  // Track the same material side even if the old take had a different ID or no marks of its own.
  const side=versions[1].trackedFace(currentID), marks=side && faceMarks(rig,api.style,side,anim.id.startsWith('sv.'))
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
  function display(ms,gap) {
    const video=films[i], missing=ms===null
    video.hidden=missing || !film()
    renderers[i].gl.domElement.hidden=missing || film()
    pane.classList.toggle('blank',missing)
    empty.hidden=!missing
    if(missing){
      empty.textContent=gap==='event'?'上一版没有这个事件':'超出上一版片长'
      caption.textContent=label;relation.textContent='';clock.textContent='—'
      pane.dataset.gap=gap
      delete pane.dataset.ms;delete pane.dataset.frame
      return '—'
    }
    delete pane.dataset.gap
    const n=api.filmFrameAt(ms,anim.duration_ms)
    pane.dataset.ms=ms;pane.dataset.frame=n
    clock.textContent=`${ms.toFixed(2)} ms · 帧 ${n}`
    if(!film()){
      pose(ms);draw(framing(rig))
    }else if(video.readyState>=1){
      const wanted=Math.min(video.duration-.001,n/api.FILM_FPS+.001)
      if((!run || !video.seeking) && Math.abs(video.currentTime-wanted)>.0001) video.currentTime=wanted
    }
    return (samples[n]*anim.duration_ms).toFixed(2)
  }
  function dispose() {
    const objects=new Set(parts.flatMap(x=>x.slice(1)))
    scene.traverse(o=>{if(o.geometry){objects.add(o.geometry);objects.add(o.material);objects.add(o.material.map);objects.add(o.userData.idm)}})
    for(const o of objects)o?.dispose()
  }
  return {anim,rig,motion,style,pose,display,dispose,side,samples}
}
// Frame both versions against the same world-space box. Never track a drifting support foot.
function fit() {
  const angle=$('angle').value, top=angle==='top', az=Number(top?-90:angle)*Math.PI/180
  // Look over the brim during the backhand turn. Both takes share this fixed angle.
  const elevation=angle==='135'? .42 : players[1].side?0:.18
  const dir=top?v(0,1,0):v(Math.sin(az),elevation,Math.cos(az)).normalize()
  const right=v().crossVectors(top?v(1,0,0):v(0,1,0),dir).normalize(),up=v().crossVectors(dir,right)
  const box=new T.Box3()
  let footExtent=72
  for (const p of players) for(let i=0;i<=120;i++) {
    p.pose(i*p.anim.duration_ms/120)
    const r=p.rig, b=r.bones
    const left=r.at('foot_l',0,0,0),rightFoot=r.at('foot_r',0,0,0)
    footExtent=Math.max(footExtent,left.distanceTo(rightFoot)*.6+23,left.y+2,rightFoot.y+2)
    const pts=Object.keys(r.j).map(k=>r.at(k,0,0,0))
    pts.push(r.at('head',0,b.head[1]+10,0),r.at('racket',0,-b.racket-b.face[0],0))
    for(const s of ['l','r'])pts.push(r.at('foot_'+s,18,-7,0),r.at('hand_'+s,0,-16,0))
    if(p.anim.ball_spec?.toss && r.ball && i/120<p.motion.phases.find(k=>k.name==='contact').t)pts.push(r.ball)
    for(const q of pts)box.expandByPoint(v(q.dot(right),q.dot(up)))
  }
  const c=box.getCenter(v()),size=box.getSize(v())
  frame={dir,up,footExtent,center:right.multiplyScalar(c.x).addScaledVector(up,c.y),extent:Math.max(size.x,size.y)/2+24}
}
function framing(r) {
  const at=(n,y=0)=>r.at(n,0,y,0), mid=(a,b)=>a.lerp(b,.5)
  const focus=$('focus').value
  // Different run distances must not push a close-up of the old take offscreen.
  // Keep scale and orientation common, but frame each player's own joints.
  if(focus==='arm'){
    const box=new T.Box3()
    for(const joint of ['upper_arm_r','forearm_r','hand_r'])box.expandByPoint(at(joint))
    box.expandByPoint(at('racket',-r.bones.racket))
    return {...frame,center:box.getCenter(v()),extent:90}
  }
  const crops={hand_r:[at('racket',-4),32],hand_l:[at('hand_l',-5),34],elbow:[mid(at('upper_arm_r'),at('forearm_r')),50],
    hips:[mid(at('pelvis'),at('shin_r')),78],hit:[at('racket',-r.bones.racket),55],
    feet:[mid(at('foot_l'),at('foot_r')).setY(18),frame.footExtent]}
  return crops[focus]?{...frame,center:crops[focus][0],extent:crops[focus][1]}:frame
}
function show(ms) {
  if(!players.length)return
  time=Math.max(0,Math.min(ms,duration));$('scrub').value=time
  const n=filmFrameAt(time,duration)
  const offset=time-Number($('event').value), delta=Math.round(offset)
  const before=players[0], anchor=$('event').selectedOptions[0].dataset.phase
  const old=archiveClock(before.motion.phases,before.anim.duration_ms,anchor,offset)
  $('offset').value=String(delta)
  if($('offset').selectedIndex<0)$('offset').value=''
  $('time').textContent=`${Math.round(time)} / ${duration} ms　·　帧 ${n}　·　${delta>0?'+':''}${delta} ms`
  for (const button of document.querySelectorAll('nav button')) button.setAttribute('aria-pressed',Math.abs(time-Number(button.value))<1)
  const left=before.display(old.ms,old.gap), right=players[1].display(time)
  if(film())$('time').textContent+=`　·　取样（修前 / 修后）${left} / ${right} ms`
}
function appearance() {
  $('variant').disabled=film()
  $('face').disabled=film() || on('clean')
  $('face-help').hidden=!faceView()
  document.body.classList.toggle('trace',faceView())
  if(faceView()){
    const {anim,side}=players[1]
    $('tracked').textContent=`${anim.id==='sv.serve_volley'?'发球和正手截击都跟踪':anim.id==='sl.approach'?'反切和反手截击都跟踪':'固定跟踪'} ${faceName(side)} 面 · 正角朝上`
    $('face-note').textContent=$('focus').value==='grip'
      ? '此镜头随拍柄转动，选正面看 A，背后看 B。看拇指和护腕如何转动，请切换到「手腕与拍柄」。'
      : '拍框上的箭头垂直于跟踪面，不是球路。对照拍头、拍柄、拇指和护腕。镜头换侧或远处的球心跨过线床延长面，都不等于换面。'
  }
  for(const name of ['focus','angle']) $(name).disabled=film()
  players.forEach((p,i)=>{
    const video=films[i];p.style()
    const path=roots[i]+`/content/media/flat/${players[1].anim.id}-${dark()?'dark':'light'}.mp4`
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
    const data=await Promise.all(roots.map(base=>json(`${base}/content/motion/anim3d/${id}.json`)))
    if(token!==generation)return
    $('variant').hidden=!data.every(a=>a.variants?.turn_short)
    if(!keepTime || $('variant').hidden)$('variant').setAttribute('aria-pressed','false')
    $('mode').querySelector('[value="film"]').disabled=on('variant')
    players.forEach(p=>p.dispose());players=data.map((a,i)=>make(a,i,id))
    duration=data[1].duration_ms;$('scrub').max=duration
    $('face').hidden=!players.every(p=>p.side)
    if($('face').hidden)$('face').setAttribute('aria-pressed','false')
    const phases=players[1].motion.phases, nav=document.querySelector('nav');nav.replaceChildren()
    const events=versions[1].reviewAnchors(id,phases)
    for(const p of phases){
      const btn=document.createElement('button');btn.textContent=p.label||p.name;btn.value=p.t*duration
      btn.onclick=()=>{
        const closest=events.reduce((a,b)=>Math.abs(a.t-p.t)<=Math.abs(b.t-p.t)?a:b)
        $('event').selectedIndex=events.indexOf(closest);setOffsets();seek(+btn.value)
      }
      nav.append(btn)
    }
    $('event').replaceChildren(...events.map(p=>{
      const option=new Option(`${p.label||p.name} = 0`,String(p.t*duration))
      option.dataset.phase=p.name
      return option
    }))
    setOffsets()
    const status=audit.strokes.find(x=>x.stroke_id===id)
    const labels={automated_passed:'自动通过，待视觉复核',visual_reviewed:'已复看指定镜头',reference_missing:'待补真人参考',needs_revision:'待修正',completed:'已签收'}
    const previous=data[0].id===id?'':`　·　上一版：${data[0].label}（${data[0].id}）`
    $('state').textContent=`${id}${previous}　·　${labels[status?.status]??'待审阅'}${on('variant')?'　·　错误示范，不显示球路':''}`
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
// A named stop follows the actual candidate key even when the take has been retimed.
const picks=[
  ['启动转髋 · 背面裤缝','fw.first_step','hips','-90','pivot'],
  ['背面 · 短裤与腿根','fh.topspin','hips','-90','ready'],
  ['低位截击 · 屈髋与裤口','vo.half_volley','hips','-45','contact'],
  ['反切转肩 · 跟踪 B 面','sl.backhand','arm','135',550,true],
  ['正切转体 · 跟踪 A 面','sl.forehand','arm','90',510,true],
  ['反切手腕与拍柄','sl.backhand','hand_r','-135',550,true],
  ['正切握拍 · 跟拍柄','sl.forehand','grip','90',510,true],
  ['平发蓄力 · 跟踪 A 面','sv.flat','arm','-45',2540,true],
  ['上旋蓄力 · 跟踪 A 面','sv.kick','arm','0',2540,true],
  ['发球上网 · 连续跟进','sv.serve_volley','full','45','landing',false,'landing'],
  ['发球上网 · 落垫步','sv.serve_volley','feet','90','split',false,'volley'],
  ['发球上网 · 第二拍','sv.serve_volley','arm','90','step',true,'volley'],
  ['发球上网 · 重新扶拍','sv.serve_volley','hand_l','45','net_ready',false,'volley'],
  ['切削上网 · 第二拍','sl.approach','arm','135','volley_step',true,'volley'],
  ['切削上网 · 收拍再备','sl.approach','full','135','guard',false,'volley'],
  ['正手挑高 · 向前上方送','lb.forehand','arm','45','contact',true],
  ['反手挑高 · 单手随挥','lb.backhand','arm','135','follow',true],
  ['正手挑高 · 调步收拍','lb.forehand','full','45','adjust'],
  ['反手挑高 · 回到身前','lb.backhand','full','135','guard'],
  ['正手放短 · 拍面与球','dr.forehand','hit','90','contact',true],
  ['反手放短 · 拍面与球','dr.backhand','hit','135','contact',true],
  ['正手放短 · 空手平衡','dr.forehand','hand_l','45','unit_turn'],
  ['反手放短 · 扶拍离手','dr.backhand','hand_l','135','unit_turn'],
  ['反手切削拍面','sl.backhand','hit','180',1310,true],['切削上网拍面','sl.approach','hit','180',1230,true],
  ['正手切削拍面','sl.forehand','hit','0',1390,true],['切削双臂展开','sl.backhand','full','180',1100],
  ['平发分手引拍','sv.flat','arm','0',1400,true],['上步引拍','sv.pinpoint','arm','0',1450,true],
  ['上旋发球引拍','sv.kick','arm','0',1550,true],
  ['看握到底','vo.forehand','grip','-90',1100],['双反两手','bh.two_handed','grip','-90',1600],
  ['正截 · 非持拍手松开','vo.forehand','hand_l','90',400],
  ['反截 · 非持拍手平衡','vo.backhand','hand_l','135','contact'],
  ['第一截击后重新扶拍','vo.first_recovery','hand_l','45','guard'],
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
  const [,id,focus,angle,point,face=false,anchor]=picks[bookmarks.value]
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
  seek(typeof point==='number'?point:players[1].motion.phases.find(p=>p.name===point).t*duration)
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
  const {samples}=players[1]
  if(film())return seek(samples[Math.min(samples.length-1,Math.max(0,n+delta))]*duration)
  const previous=Math.ceil(time*FILM_FPS/1000-1e-7)-1
  seek((delta<0?previous:n+1)*1000/FILM_FPS)
}
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1)
$('scrub').oninput=e=>seek(+e.target.value)
window.onkeydown=e=>{if(e.target.matches('input,select,button')||e.altKey||e.ctrlKey||e.metaKey)return;const k={' ':'play',ArrowRight:'next',ArrowLeft:'prev'}[e.key];if(k){e.preventDefault();$(k).click()}}
list();const initial=new URLSearchParams(location.search).get('stroke');if(index.some(x=>x.id===initial))$('stroke').value=initial
await load();requestAnimationFrame(tick)
