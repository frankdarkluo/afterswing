// Standalone training films, not tennis strokes. Run: node tools/training-films.cjs [ft-01|ft-06]
// Reuses the viewer's rig, skin, hands and shoes; no camera capture or external model/data.
const fs = require('node:fs'), path = require('node:path'), {spawn} = require('node:child_process'), {once} = require('node:events');
const root = path.resolve(process.env.AFTERSWING_ROOT || path.join(__dirname,'..')), out = path.resolve(process.env.TRAINING_OUT || path.join(root,'content/media/flat'));
const tools = process.env.OT_TOOLS || path.resolve(root,'../tools'); process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(tools,'ms-playwright');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || path.join(tools,'render/node_modules/playwright'));
const FPS = 30, seconds = {'ft-01':5.4,'ft-06':3.7};

async function setup({id,theme,style}) {
  const dir='/docs/design/v3/viewer3d/', T=await import(dir+'vendor/three.module.min.js');
  const {Rig,BONES:B}=await import(dir+'rig.js'), {Figure,themeColors}=await import(dir+'figure.js');
  const rig=new Rig({free_hand_rest_spread:.32}), fig=new Figure(rig,style,'none'), scene=new T.Scene();
  const dark=theme==='dark', gym=id==='ft-06', V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), deg=Math.PI/180;
  const Y=V(0,1,0), DOWN=V(0,-1,0), Z=V(0,0,1), q=(y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(0,y*deg,z*deg,'YXZ'));
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,stencil:true}); renderer.setSize(640,384,false);
  const bg=dark?0x15241f:0xeeeee5; scene.background=new T.Color(bg);scene.fog=new T.Fog(bg,670,1050);
  fig.setColors(themeColors(style,theme)); scene.add(fig.group);
  const cam=new T.PerspectiveCamera(26,640/384,1,1500); cam.position.copy(gym?V(340,165,245):V(277,136,331));cam.lookAt(gym?V(8,83,-33):V(14,86,-1));scene.add(cam);
  const sun=new T.DirectionalLight(0xfff3e3,1.9);sun.position.set(260,380,155);scene.add(sun,new T.HemisphereLight(0xf4f8ff,0xd1c4b0,1.14));
  const mesh=(g,c,pos)=>{const a=new T.Mesh(g,new T.MeshStandardMaterial({color:c,roughness:.87})); a.position.copy(pos); scene.add(a); return a;};
  const box=(w,h,d,c,x,y,z)=>mesh(new T.BoxGeometry(w,h,d),c,V(x,y,z));
  box(850,1,760,dark?0x23372f:0xd9ded1,0,-.55,0);
  const guide=dark?0x50665c:0xa7b7aa;
  for(const x of [-105,-45,15,75,135,195]) box(.55,.06,310,guide,x,.01,-5);
  for(const z of [-115,-55,5,65,125]) box(330,.06,.55,guide,20,.02,z);
  const shadows=[0,1].map(()=>{const s=new T.Mesh(new T.CircleGeometry(1,40),new T.MeshBasicMaterial({color:dark?0x070c0a:0x5c7063,transparent:true,opacity:.22,depthWrite:false}));s.rotation.x=-Math.PI/2;s.scale.set(18,9,1);scene.add(s);return s;});
  let ball;
  const radius=12, wallZ=-130;
  if(gym){
    box(142,174,3,dark?0x364b48:0xb1c3ba,13,87,wallZ-1.5);
    // Simple target painted on the front plane of the gym wall (not on the ball's path).
    for (const [w,h,x,y] of [[43,1.8,23,94],[43,1.8,23,130],[1.8,36,2,112],[1.8,36,44,112]]) box(w,h,.8,dark?0x9caea3:0xe9e9cc,x,y,wallZ+.7);
    ball=mesh(new T.SphereGeometry(radius,36,24),dark?0xe39c69:0xc87749,V());
    const seam=new T.Mesh(new T.TorusGeometry(radius,.35,6,56),new T.MeshBasicMaterial({color:0x74422e}));ball.add(seam); const other=seam.clone();other.rotation.y=Math.PI/2;ball.add(other);
  }
  const J=rig.j, pos=k=>J[k].getWorldPosition(V()), world=(k,rot)=>{const n=J[k];n.quaternion.copy(n.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(rot));n.updateWorldMatrix(false,true);};
  const orient=(k,dir)=>world(k,new T.Quaternion().setFromUnitVectors(DOWN,dir.normalize()));
  const mix=(t,a,b)=>{const x=Math.min(1,Math.max(0,(t-a)/(b-a)));return x*x*(3-2*x);};
  const arc=(t,a,b)=>{const x=Math.min(1,Math.max(0,(t-a)/(b-a)));return 4*x*(1-x);};
  const bone=(a,b,c,goal,pole,l1,l2)=>{ // two bones, fixed lengths and a directed knee/elbow bend plane
    const A=pos(a), dir=goal.clone().sub(A), dist=dir.length();dir.normalize();const d=Math.min(l1+l2-.001,Math.max(Math.abs(l1-l2)+.001,dist));
    const along=(l1*l1-l2*l2+d*d)/(2*d);pole.addScaledVector(dir,-pole.dot(dir)).normalize();
    const E=A.clone().addScaledVector(dir,along).addScaledVector(pole,Math.sqrt(Math.max(0,l1*l1-along*along)));
    orient(a,E.clone().sub(A));orient(b,goal.clone().sub(E));return pos(c).distanceTo(goal);
  };
  const shoeVerts=Array.from(J.foot_r.children.at(-1).geometry.attributes.position.array),toe=V(17.5,-6.5,0);
  const meshes=[fig.relaxed,J.hand_r.children.find(c=>c.isMesh)], probe=V();
  // Position the sphere against the curved fingers rather than centring it inside a fist.
  const holdMorph=.34, palmY=-3.6;
  fig.poseFingers(holdMorph);
  const span={};for(const [i,k] of [[0,-1],[1,1]]){const mesh=meshes[i];let h=0;
    for(let n=0;n<mesh.geometry.attributes.position.count;n++){const {x,y,z}=mesh.getVertexPosition(n,probe),r2=radius*radius-x*x-(y-palmY)**2;
      if(r2>=0) h=Math.max(h,Math.sqrt(r2)-k*z);}
    span[k]=h-.12;
  }
  const bodyMeshes=[J.pelvis,J.spine,J.chest].flatMap(o=>o.children.filter(c=>c.isMesh));
  const audit={maxTrunkOverlap:0,maxFingerOverlap:0,maxSurfaceGap:0,worstWrist:null,maxSoleError:0,maxAnkleMiss:0,maxWristMiss:0,maxPalmError:0,maxBallPenetration:0,maxPlantedToeDrift:0, minBodyBallClearance:gym?1e4:null};
  function foot(s,x,z,yaw,heel,up,i){
    const rot=q(yaw,-heel), tip=toe.clone().applyQuaternion(rot);let low=Infinity;
    for(let n=0;n<shoeVerts.length;n+=3) low=Math.min(low,V(...shoeVerts.slice(n,n+3)).applyQuaternion(rot).y);
    const A=V(x+toe.x-tip.x,up-low,z-tip.z);audit.maxAnkleMiss=Math.max(audit.maxAnkleMiss,bone('thigh_'+s,'shin_'+s,'foot_'+s,A,V(1,0,0).applyAxisAngle(Y,yaw*deg),B.thigh,B.shin));world('foot_'+s,rot);
    const actual=pos('foot_'+s), actualToe=rig.at('foot_'+s,...toe.toArray()); if(up<.02)audit.maxPlantedToeDrift=Math.max(audit.maxPlantedToeDrift,Math.hypot(actualToe.x-x-toe.x,actualToe.z-z));
    audit.maxSoleError=Math.max(audit.maxSoleError,Math.abs(actual.y+low-up));shadows[i].position.set(actual.x+4,.12,actual.z);shadows[i].material.opacity=.21*(1-Math.min(.7,up/16));
  }
  const herm=(p0,p1,v0,v1,u,d)=>p0.clone().multiplyScalar(2*u**3-3*u*u+1).addScaledVector(v0,d*(u**3-2*u*u+u)).addScaledVector(p1,-2*u**3+3*u*u).addScaledVector(v1,d*(u**3-u*u));
  const launch=2.04, release=V(28.6,110,-27), vel=V(-8,150,-250), hit=(wallZ+radius-release.z)/vel.z;
  const fly=(t)=>release.clone().addScaledVector(vel,t).addScaledVector(Y,-490*t*t);
  function medicine(t){
    const start=V(28,108,0),load=V(22,103,23),cock=mix(t,.18,1.22),u=Math.max(0,Math.min(1,(t-1.38)/(launch-1.38)));
    if(t<1.38)return start.lerp(load,cock);if(t<=launch)return herm(load,release,V(),vel,u,launch-1.38);
    const f=t-launch;if(f<=hit)return fly(f);
    const impact=fly(hit), after=f-hit, vy=vel.y-980*hit;
    const floor=(vy+Math.sqrt(vy*vy+1960*(impact.y-radius)))/980;
    const a=Math.min(floor,after),b=Math.max(0,after-floor);
    const vAfter=V(-7,vy,59); const v=impact.addScaledVector(vAfter,a).addScaledVector(Y,-490*a*a);
    // A soft, low-rebound gym ball drops, then rolls a short distance. No player catches the rebound.
    return v.addScaledVector(V(-7,0,59),.28*(1-Math.exp(-b/.28)));
  }
  window.frame=(t,capture=true)=>{
    const turn=mix(t,1.55,2.38)*(1-mix(t,2.53,3.24)),step=mix(t,.38,1.12)*(1-mix(t,3.14,3.93));
    const cock=mix(t,.18,1.22),hip=mix(t,1.20,1.90),chest=mix(t,1.36,2.08),hands=mix(t,1.51,2.18), relax=mix(t,2.45,3.5);
    const dip=mix(t,1.22,1.62)*(1-mix(t,1.62,2.04)); const split=arc(t,4.36,4.76),wide=mix(t,4.36,4.76),land=mix(t,4.66,4.91)*(1-mix(t,5.02,5.36));
    const rootPos=gym?V(0,85-10*cock+10*hip-4*dip,8*cock-19*hip):V(24*step,88-24*step+6*split-11*land-5*mix(t,4.13,4.33)*(1-mix(t,4.33,4.45)),0);
    const pelvis=gym?-22*cock+67*hip-20*relax:-7*turn, upper=gym?-48*cock+107*chest-33*relax:-47*turn;
    J.pelvis.position.copy(rootPos);J.pelvis.quaternion.copy(q(pelvis));rig.root.updateMatrixWorld(true);
    world('spine',q(pelvis+(upper-pelvis)*.45,gym?-5:-5*step));world('chest',q(upper,gym?-7:-6*step));world('head',q(gym?-16*cock+73*hands-20*relax:-23*turn,-3));
    foot('r',gym?-6:54*step,gym?29:13+9*wide,gym?-6+48*hip-14*relax:-3, gym?13*hip:3*land,gym?0:15*(arc(t,.38,1.12)+arc(t,3.14,3.93))+6*split,0);
    foot('l',gym?5:-7,gym?-27:-14-9*wide,gym?13:1,gym?0:17*step+3*land,gym?0:6*split,1);
    const ballPos=gym?medicine(t):null;let gripCenter=ballPos;
    if(gym && t>launch){const a=Math.min(.14,t-launch),follow=release.clone().addScaledVector(vel,(1-Math.exp(-a/.055))*.055);gripCenter=follow.lerp(V(25,94,-15),mix(t,2.20,3.30));}
    for(const [s,k] of [['r',1],['l',-1]]){
      let hand,rot,palm;
      if(gym){const yaw=-35*cock+84*hands-20*relax;rot=q(yaw,78); const axis=Z.clone().applyQuaternion(rot);
        // The wall-side hand opens out of the flight line as the ball leaves it.
        const clear=k<0 ? 16*mix(t,launch,launch+.14)*(1-mix(t,2.20,3.30)) : 0;
        palm=gripCenter.clone().addScaledVector(axis,k*(span[k]+clear+6*mix(t,launch,2.3)+4*relax));hand=palm.clone().sub(V(0,palmY,0).applyQuaternion(rot));
      } else {const forward=25+4*turn-6*wide;hand=rootPos.clone().add(V(forward,27,k*(9+6*wide)).applyAxisAngle(Y,upper*deg));rot=q(upper+k*6,48-6*wide);}
      const miss=bone('upper_arm_'+s,'forearm_'+s,'hand_'+s,hand,V(-.49,-1,k*.76).applyAxisAngle(Y,upper*deg),B.upper,B.fore);if(miss>audit.maxWristMiss){audit.worstWrist=[t,s];audit.maxWristMiss=miss;}world('hand_'+s,rot);
      if(gym && t<=launch){const socket=rig.at('hand_'+s,0,palmY,-k*span[k]);audit.maxPalmError=Math.max(audit.maxPalmError,socket.distanceTo(ballPos));}
    }
    if(gym){ball.position.copy(ballPos);ball.rotation.x=.8*cock-1.1*hands-Math.max(0,t-launch)*5.3;
      audit.maxBallPenetration=Math.max(audit.maxBallPenetration,radius-ballPos.y,wallZ-(ballPos.z-radius));
      audit.minBodyBallClearance=Math.min(audit.minBodyBallClearance,Math.hypot(ballPos.x-pos('chest').x,ballPos.z-pos('chest').z)-radius);
    }
    rig.eyeYaw=0;rig.eyePitch=0;fig.update();
    if(gym) fig.poseFingers(holdMorph+mix(t,launch,2.35)*(.85-holdMorph)-.42*relax);
    if(gym) for(const hand of meshes){const c=hand.worldToLocal(ballPos.clone()), vs=hand.geometry.attributes.position;let closest=Infinity;
      for(let i=0;i<vs.count;i+=3) closest=Math.min(closest,hand.getVertexPosition(i,probe).distanceTo(c));
      audit.maxFingerOverlap=Math.max(audit.maxFingerOverlap,radius-closest);
      if(t<=launch)audit.maxSurfaceGap=Math.max(audit.maxSurfaceGap,closest-radius);
    }
    if(gym) for(const m of bodyMeshes){const c=m.worldToLocal(ballPos.clone()), vs=m.geometry.attributes.position; for(let i=0;i<vs.count;i+=3){probe.fromBufferAttribute(vs,i);audit.maxTrunkOverlap=Math.max(audit.maxTrunkOverlap,radius-probe.distanceTo(c));}}
    if(!capture)return;
    // Cut on the recovered stance: a side view shows the lunge, a front view shows both feet leave and land.
    if(!gym){cam.position.copy(t<4.02?V(165,129,400):V(420,122,78));cam.lookAt(V(14,86,-1));}
    renderer.render(scene,cam);
    return renderer.domElement.toDataURL('image/jpeg',.91).split(',')[1];
  };
  window.measures=audit;
}
(async()=>{
  const ids=process.argv.slice(2);if(ids.some(id=>!seconds[id]))throw Error('expected ft-01 or ft-06');
  fs.mkdirSync(out,{recursive:true});const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
  try {const style=JSON.parse(fs.readFileSync(path.join(root,'content/media/figure/flat/style.json')));
    for(const id of ids.length?ids:Object.keys(seconds))for(const theme of ['light','dark']){
      const page=await browser.newPage();await page.route('**/*',async r=>{const f=new URL(r.request().url());if(f.hostname!=='gym.local')return r.abort();
        if(f.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'});
        if(!/^\/docs\/design\/v3\/viewer3d\/(rig|figure|vendor\/three\.module\.min)\.js$/.test(f.pathname))return r.abort();return r.fulfill({path:path.join(root,f.pathname),contentType:'text/javascript'});});
      await page.goto('http://gym.local/');await page.evaluate(setup,{id,theme,style});
      const qa=await page.evaluate(sec=>{for(let i=0;i<sec*120;i++)frame(i/120,false);return measures;},seconds[id]);
      console.log(id,theme,JSON.stringify(qa));if(Math.max(qa.maxAnkleMiss,qa.maxWristMiss,qa.maxSoleError,qa.maxPalmError,qa.maxBallPenetration,qa.maxPlantedToeDrift)>.12 || qa.maxTrunkOverlap>.20 || qa.maxFingerOverlap>.35 || qa.maxSurfaceGap>.4)throw Error('Training rig missed a target (cm); inspect the logged maxima.');
      const dest=path.join(out,`${id}-training-${theme}.mp4`),enc=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate',String(FPS),'-i','pipe:0','-c:v','libx264','-threads','2','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',dest],{stdio:['pipe','ignore','inherit']});
      const done=once(enc,'close');try{for(let i=0;i<Math.round(seconds[id]*FPS);i++){const data=Buffer.from(await page.evaluate(t=>frame(t),i/FPS),'base64');if(!enc.stdin.write(data))await once(enc.stdin,'drain');}}finally{enc.stdin.end();}
      if((await done)[0]!==0)throw Error('ffmpeg failed');await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
