// Offline 2D artwork. Orthographic projection and unlit fills keep the palm, wrist and
// occlusion exactly on the rig without baking the 3D court, perspective or lighting.
import { Box3, CircleGeometry, Color, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Scene, SphereGeometry, Vector3, WebGLRenderer } from "../docs/design/v3/viewer3d/vendor/three.module.min.js";
import { Figure, Outline, gripOf, outlined, themeColors } from "../docs/design/v3/viewer3d/figure.js";
import { JOINTS, Motion, NECK, Rig } from "../docs/design/v3/viewer3d/rig.js";
import { footDetail } from "../docs/design/v3/viewer3d/study.js";

// Fixed views, not a camera that orbits to keep the strings facing us.
// Separate the shoes on the turn. Use the same inset angle through release.
export function cutView(id, inset = false) {
  // Separate the free hand at the turn without crossing the string bed in the short push.
  if (id === "dr.forehand") return new Vector3(1, .32, .15).normalize();
  if (!id.startsWith("sl.") && id !== "dr.backhand") return null;
  const side = id === "sl.forehand" ? 1 : -1;
  if (inset) return new Vector3(1, .18, side * .15).normalize();
  return id === "sl.backhand" || id === "sl.approach"
    ? new Vector3(1, .45, -.74).normalize() : new Vector3(1, .30, side * .35).normalize();
}

export function flatView(anim) {
  // Behind the hitting shoulder the toss, split and both contacts stay apart from the face.
  if (anim.id === "sv.serve_volley") return new Vector3(-.6, .18, 1).normalize();
  if (["fw.adjust", "fw.side_shuffle"].includes(anim.id)) return new Vector3(-1, .13, .22).normalize();
  if (anim.id === "fw.recovery") return new Vector3(1, .14, .45).normalize();
  const left = (anim.side_view ?? (anim.id.startsWith("bh.") ? "left" : "right")) === "left";
  return cutView(anim.id) ?? new Vector3(anim.id.startsWith("sv.") ? .35 : .9, .07, left ? -1 : 1).normalize();
}

// A change of crop must not turn the camera around the grip between adjacent stills.
export function detailView(id, phase) {
  if (phase === "landing") return new Vector3(.22, .09, 1).normalize();
  if (id === "sv.pinpoint" && (phase === "trophy" || phase === "contact"))
    return new Vector3(.62, .15, 1).normalize();
  if (phase === "volley" || phase === "volley_settle")
    return new Vector3(1, .2, -.15).normalize();
  const cut = (phase === "contact" || phase === "through" || id.startsWith("dr.")) && cutView(id, true);
  return cut || new Vector3(1, footDetail(id, phase) ? .12 : .23,
    ["bh.two_handed", "vo.backhand", "lb.backhand", "vo.drop_volley"].includes(id) ? -1 : .65).normalize();
}

export function flatTake(anim, style, flight = false, view = flatView(anim)) {
  const rig = new Rig(anim), m = new Motion(anim), f = new Figure(rig, style, gripOf(anim, anim.id));
  const scene = new Scene(), gl = new WebGLRenderer({ alpha: true, antialias: true }), outline = new Outline();
  gl.setSize(384, 384);
  scene.add(f.group);
  const ball = outlined(new Mesh(new SphereGeometry(4.2, 16, 12), new MeshBasicMaterial()), 254);
  scene.add(ball);
  const floor = new CircleGeometry(1, 24).rotateX(-Math.PI / 2);
  const shadows = [15, 15, 5].map((r) => {
    const disk = new Mesh(floor, new MeshBasicMaterial({ transparent: true, depthWrite: false }));
    disk.scale.set(r, 1, r); scene.add(disk); return disk;
  });
  const cam = new OrthographicCamera(-1, 1, 1, -1, 1, 4000), B = rig.bones;
  const back = flight ? new Vector3(0, 0, 1) : view;
  const court = anim.id.startsWith("fw.") && anim.court;
  // A single stationary baseline and centre mark, in court space rather than glued to the player.
  const chalk = new MeshBasicMaterial({ transparent: true, opacity: .4, depthWrite: false });
  if (court) {
    for (const [width, depth, offset] of [[6, 1097, 0], [13, 5, -8]]) {
      const mark = new Mesh(new PlaneGeometry(width, depth).rotateX(-Math.PI / 2), chalk);
      mark.position.set(court.baseline + offset, 0, court.centre);
      scene.add(mark);
    }
  }
  const right = new Vector3().crossVectors(cam.up, back).normalize(), up = new Vector3().crossVectors(back, right);
  const pos = (t) => { const p = m.at(t); rig.pose(p); return p; };
  const track = anim.ball_spec?.hits.length > 1; // follow the approach, not the incoming ball
  const origin = (p) => track ? p.root.clone().setY(0) : new Vector3();
  const bounds = new Box3(), contact = anim.phases.find((p) => p.name === "contact");
  const bounce = flight && anim.phases.find(k=>k.name==="first_bounce");
  const arc = bounce && Array.from({length:65},(_,i)=>{
    const t = contact.t+(bounce.t-contact.t)*i/64; return {t,point:m.at(t).ball.clone()};
  });
  for (let i = 0; i <= 160; i++) {
    const t = i / 160, p = pos(t), o = origin(p), points = JOINTS.map((n) => rig.at(n, 0, 0, 0));
    points.push(rig.at("head", 0, B.head[1] - NECK + style.head.r, 0), rig.at("racket", 0, -B.racket - B.face[0], 0));
    points.push(rig.at("foot_r", 15, -7, 0), rig.at("foot_l", 15, -7, 0));
    if (p.ball && ((anim.ball_spec?.toss && t < contact.t) || (bounce && t >= contact.t && t <= bounce.t))) points.push(p.ball.clone());
    for (const q of points) { q.sub(o); bounds.expandByPoint(new Vector3(q.dot(right), q.dot(up), 0)); }
  }
  if (arc) for (const { point } of arc) bounds.expandByPoint(new Vector3(point.dot(right), point.dot(up), 0));
  const c = bounds.getCenter(new Vector3()), size = bounds.getSize(new Vector3()), half = Math.max(size.x, size.y * (flight ? 16/9 : 1)) / 2 + 19;
  const centre = right.clone().multiplyScalar(c.x).addScaledVector(up, c.y);
  const flat = Object.fromEntries(Object.keys(f.mats).map((k) => [k, new MeshBasicMaterial({ vertexColors: f.mats[k].vertexColors })]));
  f.group.traverse((o) => { const k = Object.keys(flat).find((k) => f.mats[k] === o.material); if (k) o.material = flat[k]; });
  const plate = flight && document.createElement("canvas");
  if (plate) { plate.width = 512; plate.height = 288; gl.setSize(512,288); }
  let ink, theme;
  return {
    theme(name) {
      theme = name;
      chalk.color.set(name === "dark" ? "#acb9a8" : "#687e70");
      const colors = themeColors(style, name); f.setColors(colors);
      for (const k of Object.keys(flat)) flat[k].color.copy(f.mats[k].color);
      ink = new Color(colors.ink); ball.material.color.set(colors.ball);
      for (const disk of shadows) disk.material.color.set(name === "dark" ? "#b3c2b6" : "#374e42");
    },
    frame(t, background, detailPhase) {
      const p = pos(t);
      f.setFreeHand(m.freeHandAt(t)); f.update();
      ball.visible = !!p.ball;
      if (p.ball) ball.position.copy(p.ball);
      [rig.at("foot_l", 5, -6.5, 0), rig.at("foot_r", 5, -6.5, 0), p.ball].forEach((q, i) => {
        const disk = shadows[i]; disk.visible = !!q && q.y < (i === 2 ? 110 : 50);
        if (disk.visible) { disk.position.copy(q).setY(0); disk.material.opacity = 0.4 * (1 - Math.min(1, q.y / (i === 2 ? 110 : 50))); }
      });
      let target = origin(p).add(centre), direction = back, extent = half;
      if (detailPhase) {
        const feet = footDetail(anim.id, detailPhase);
        const showReach = detailPhase === "volley_settle" || (detailPhase === "follow" && /^(lb|dr|vo)\./.test(anim.id));
        const serveArm = anim.id === "sv.pinpoint" && (detailPhase === "trophy" || detailPhase === "contact");
        const points = feet ? [rig.at("foot_l", 8,-4,0), rig.at("foot_r", 8,-4,0)] :
          [rig.at("hand_r",0,-6,0), rig.at("hand_l",0,-6,0), rig.at("racket",0,-20,0)];
        if (feet) points.push(points[0].clone().setY(0));
        if (detailPhase === "landing") points.push(rig.at("pelvis",0,6,0), rig.at("shin_r",0,0,0));
        if (detailPhase === "through" || showReach)
          points.splice(0,points.length,rig.at("upper_arm_r",0,0,0),rig.at("forearm_r",0,0,0),rig.at("hand_r",0,-6,0),rig.at("racket",0,-B.racket,0));
        if (showReach) {
          points.push(rig.at("racket",0,-B.racket-B.face[0],0));
          if (anim.id === "vo.backhand") points.push(rig.at("hand_l",0,-10,0));
        }
        if (anim.id.startsWith("dr.") && ["backswing","forward"].includes(detailPhase))
          points.push(rig.at("racket",0,-B.racket-B.face[0],0),rig.at("forearm_r",0,0,0));
        const impact = ["contact","volley"].includes(detailPhase) && anim.id !== "bh.two_handed" && p.ball;
        if (impact) {
          points[1] = p.ball; // impact inset: hitting heel and strings, not the distant counterbalancing arm
          if (anim.id === "vo.half_volley") points.push(p.ball.clone().setY(0));
        }
        if (detailPhase === "catch" && p.ball) points.splice(0,points.length,rig.at("hand_l",0,-6,0),p.ball);
        if (serveArm) points.splice(0,points.length,rig.at("upper_arm_l",0,0,0),rig.at("upper_arm_r",0,0,0),
          rig.at("forearm_r",0,0,0),rig.at("hand_r",0,0,0),rig.at("racket",0,-B.racket-B.face[0],0));
        if (anim.id === "fh.topspin" && detailPhase === "follow") points.splice(0,points.length,rig.at("forearm_l",0,0,0),rig.at("hand_l",0,-9,0),rig.at("pelvis",0,5,-12));
        const box = new Box3().setFromPoints(points);
        target = box.getCenter(new Vector3());
        // A hit framed on the ball needs room for the entire hoop, not just the strings' centre.
        const pad = (impact && !serveArm) || detailPhase === "through" ? B.face[0] + 2 : feet ? 14 : 9;
        extent = Math.max(19, ...points.map(q => q.distanceTo(target))) + pad;
        direction = detailView(anim.id, detailPhase);
      }
      Object.assign(cam, { left: -extent, right: extent, top: extent * (flight ? 9/16 : 1), bottom: -extent * (flight ? 9/16 : 1) }); cam.updateProjectionMatrix();
      cam.position.copy(target).addScaledVector(direction, 1600); cam.lookAt(target);
      scene.background = background ? new Color(background) : null;
      gl.render(scene, cam); outline.render(gl, scene, cam, ink);
      if (plate) {
        const ctx = plate.getContext("2d"), px = v => { const q = v.clone().project(cam); return [(1+q.x)*256,(1-q.y)*144]; };
        ctx.clearRect(0,0,512,288); ctx.drawImage(gl.domElement,0,0);
        const netX = anim.court.baseline + 1188.5, ground = px(new Vector3(netX,0,0)), tape = px(new Vector3(netX,91.4,0));
        ctx.strokeStyle = theme === "light" ? "#52695a" : "#b3c2b6"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0,ground[1]);ctx.lineTo(512,ground[1]);ctx.moveTo(...ground);ctx.lineTo(...tape);ctx.stroke();
        ctx.strokeStyle = theme==="light" ? "#7a842e" : "#c2cf63"; ctx.lineWidth=1.5;ctx.beginPath();
        for (const k of arc) { if(k.t>t) break;ctx.lineTo(...px(k.point)); }
        ctx.stroke();
        if (p.ball) { // At court scale a physical tennis ball is only two pixels wide.
          ctx.beginPath();ctx.arc(...px(p.ball),3.7,0,2*Math.PI);ctx.fillStyle="#d6ed51";ctx.fill();ctx.strokeStyle="#35452c";ctx.lineWidth=1;ctx.stroke();
        }
      }
      return (plate || gl.domElement).toDataURL(background ? "image/jpeg" : "image/png", 0.92).split(",")[1];
    },
  };
}
