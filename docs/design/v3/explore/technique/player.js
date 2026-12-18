// The player shares production pose interpolation, shading and impact sampling. Load WebGL only on request.
const viewers = new Map()
async function createViewer() {
  const [T, { Rig, Motion }, { Figure, Outline, gripOf, themeColors, outlined }] =
    await Promise.all(['three', 'rig', 'figure'].map(id => import(id)))
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(540, 540, false)
  const canvas = renderer.domElement, outline = new Outline(), scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 5000)
  const sun = new T.DirectionalLight(0xffffff, Math.PI * .76)
  sun.position.set(1,2,2); camera.add(sun)
  const ball = outlined(new T.Mesh(new T.SphereGeometry(4.2, 20, 16), new T.MeshBasicMaterial()), 254)
  scene.add(camera, ball, new T.AmbientLight(0xffffff, Math.PI * .38))
  let figure, rig, motion, id, radius, center, angle, elevation
  const v = (...a) => new T.Vector3(...a)
  function pose(t) {
    const p = motion.at(t)
    rig.pose(p); figure.setFreeHand(motion.freeHandAt(t)); figure.update()
    ball.visible = !!p.ball
    if (p.ball) ball.position.copy(p.ball)
  }
  function mount(host, { motion: anim, view: [x,y,z] }) {
    host.prepend(canvas)
    if (anim.id !== id) {
      if (figure) {
        scene.remove(figure.group)
        const used = new Set()
        figure.group.traverse(o => { if(o.isMesh) for (const res of [o.geometry, o.material, o.userData.idm, o.material.map]) used.add(res) })
        for (const res of used) res?.dispose()
      }
      id = anim.id; rig = new Rig(anim); motion = new Motion(anim)
      figure = new Figure(rig, pack.style, gripOf(anim, id)); scene.add(figure.group)
      // One fixed frame for the whole take, including a player's step and recovery.
      const box = new T.Box3()
      for (let i=0; i<=30; i++) {
        rig.pose(motion.at(i/30))
        for (const key of Object.keys(rig.j)) box.expandByPoint(rig.at(key, 0, 0, 0))
        box.expandByPoint(rig.at('head',0,rig.bones.head[1]+10,0))
        box.expandByPoint(rig.at('racket',0,-rig.bones.racket-rig.bones.face[0],0))
      }
      center = box.getCenter(v()); const size = box.getSize(v())
      radius = Math.max(size.y, Math.hypot(size.x, size.z) * .87)/2 + 23
      Object.assign(camera, {left:-radius, right:radius, top:radius, bottom:-radius})
      camera.updateProjectionMatrix()
    }
    angle = Math.atan2(x,z) * 180 / Math.PI
    elevation = y / Math.hypot(x,z)
    paint()
  }
  function paint() {
    const colors = themeColors(pack.style, theme)
    figure.setColors(colors); ball.material.color.set(colors.ball)
  }
  function draw(t, yaw = 0) {
    pose(t); angle += yaw
    const a = angle * Math.PI / 180
    camera.position.copy(center).addScaledVector(v(Math.sin(a),elevation,Math.cos(a)), 900); camera.lookAt(center)
    renderer.render(scene,camera); outline.render(renderer,scene,camera,new T.Color(theme === 'light' ? 0x1e3228 : 0x000000))
  }
  return { mount, draw, paint }
}

function bindPlayer(node, initial) {
  const key = node === drawer ? 'detail' : 'main'
  let viewer = viewers.get(key)
  const player = node.querySelector('.player'), stage = player.querySelector('.stage')
  const take = current(), film = player.querySelector('video'), still = player.querySelector('.pose')
  const range = player.querySelector('input'), buttons = [...player.querySelectorAll('[data-step]')]
  const play = player.querySelector('[data-play]'), pace = player.querySelector('[data-speed]')
  const note = player.querySelector('.focus-text'), cue = player.querySelector('.focus-cue')
  let pos = initial, ratio = take.times[pos], running = false, speed = .5, mode = '2D', last, frame, startX, cover = true
  const show = (t, exact = false) => {
    ratio = t
    const i = take.times.reduce((best, time, j) => Math.abs(time-t) < Math.abs(take.times[best]-t) ? j : best, 0)
    if (exact || pos !== i) {
      pos = i
      buttons.forEach((b, j) => b.setAttribute('aria-pressed',j === i))
      note.textContent = current().tips[i]; cue.textContent = current().heads[i]
    }
    range.value = Math.round(t*1000); range.style.setProperty('--played', `${t*100}%`)
    range.setAttribute('aria-valuetext', `${take.labels[i]}附近，${Math.round(t*100)}%`)
    if (mode === '3D') viewer.draw(t)
    else if (exact) {
      if (t === take.times[i]) { still.hidden = false; still.src = take[theme].frames[i] }
      else still.hidden = true
      film.currentTime = Math.min(t*take.motion.duration_ms/1000, (film.duration || Infinity)-.001)
    }
  }
  function pause() {
    running = false; film.pause(); cancelAnimationFrame(frame)
    play.innerHTML = icon('play'); play.setAttribute('aria-label','播放动作')
  }
  function tick(now) {
    if (!running) return
    const t = mode === '3D' ? ratio + speed * (now-last) / take.motion.duration_ms : film.currentTime * 1000 / take.motion.duration_ms
    last = now; show(Math.min(1,t))
    if (t >= 1 || (mode === '2D' && film.ended)) pause()
    else frame = requestAnimationFrame(tick)
  }
  play.onclick = async () => {
    if (running) return pause()
    if (ratio > .995 || cover) show(0,true)
    cover = false
    running = true; play.innerHTML = icon('pause'); play.setAttribute('aria-label','暂停动作')
    if (mode === '2D') {
      film.playbackRate = speed
      try { await film.play(); if(running) still.hidden = true }
      catch { if(running) {pause(); note.textContent = '这台设备无法播放影片，仍可点选下方三个动作。'}; return }
    }
    last = performance.now(); frame = requestAnimationFrame(tick)
  }
  pace.onclick = () => { speed = speed===.5 ? .25 : speed===.25 ? 1 : .5; film.playbackRate = speed; pace.textContent = speed+'×' }
  range.oninput = () => {cover=false; pause(); show(+range.value/1000,true)}
  buttons.forEach((b,i) => b.onclick = () => {cover=false; pause(); show(take.times[i],true)})
  const orbit = player.querySelector('.orbit')
  const modes = [...player.querySelectorAll('[data-dim]')]
  for (const button of modes) button.onclick = async () => {
    pause()
    if (button.dataset.dim === mode) return
    if (mode === '2D') {
      try {
        if (!viewer) {
          viewer = await createViewer()
          viewers.set(key, viewer)
        }
        if (!node.isConnected || !player.isConnected) return
        viewer.mount(stage, take); viewer.draw(ratio)
      } catch {note.textContent = '这台设备未开启 3D。仍可用 2D 逐步看动作。'; return}
    }
    mode = button.dataset.dim
    for (const b of modes) b.setAttribute('aria-pressed',b === button)
    stage.dataset.dim = mode; orbit.hidden = mode !== '3D'; show(ratio,true)
  }
  for (const b of orbit.querySelectorAll('button')) b.onclick = () => viewer.draw(ratio, Number(b.dataset.angle) * (left ? -1 : 1))
  stage.onpointerdown = e => {
    if (mode !== '3D' || e.target.closest('button')) return
    startX = e.clientX; stage.setPointerCapture(e.pointerId)
  }
  stage.onpointermove = e => {
    if (startX == null) return
    viewer.draw(ratio, (e.clientX - startX) * (left ? 1 : -1)); startX = e.clientX
  }
  stage.onlostpointercapture = () => {startX = null}
  player.refresh = () => {
    pause()
    film.src = take[theme].film
    if (mode === '3D') viewer.paint()
    show(ratio,true)
  }
  player.refresh()
  return pause
}
