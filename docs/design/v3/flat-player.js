// A 2D film, playable without WebGL. A card supplies just its teaching passage (seconds).
// Hold/fade in real time, not video time, so slow motion never stretches the replay.
customElements.define("flat-player", class extends HTMLElement {
  connectedCallback() {
    if (this.video) return;
    const v = this.video = document.createElement("video"), b = this.button = document.createElement("button");
    v.src = this.getAttribute("src");
    if (this.hasAttribute("poster")) v.poster = this.getAttribute("poster");
    v.preload = "none"; v.muted = true; v.playsInline = true;
    v.defaultPlaybackRate = v.playbackRate = Number(this.getAttribute("speed")) || 0.5;
    v.setAttribute("aria-label", this.getAttribute("label") || "2D 动作示范");
    this.lo = Number(this.getAttribute("begin")) || 0;
    const hi = Number(this.getAttribute("end")) || Infinity;
    b.type = "button"; b.textContent = "播放 2D 动画";
    const play = () => v.play().catch(() => { if (this.running) { this.stop(); b.textContent = "播放失败，点此重试"; } });
    const tick = (now) => {
      if (!this.running) return;
      if (this.rest != null) {
        const dt = now - this.rest;
        if (dt >= 750 && !this.reset) { v.currentTime = this.lo; this.reset = true; }
        v.style.opacity = Math.min(1, Math.abs(dt - 750) / 250);
        if (dt >= 1300) { this.rest = null; play(); }
      } else if (v.ended || v.currentTime >= hi) {
        v.pause(); if (v.currentTime > hi) v.currentTime = hi;
        this.rest = now; this.reset = false;
      }
      this.raf = requestAnimationFrame(tick);
    };
    b.onclick = () => {
      if (this.running) return this.stop();
      if (v.currentTime < this.lo || v.currentTime >= hi || v.ended) v.currentTime = this.lo;
      this.running = true; b.textContent = "暂停"; play(); this.raf = requestAnimationFrame(tick);
    };
    this.append(v, b);
    if (this.hasAttribute("rates")) {
      const speed = document.createElement("button");
      const label = () => { speed.textContent = `速度 · ${v.playbackRate}×`; };
      speed.type = "button";
      speed.onclick = () => { v.defaultPlaybackRate = v.playbackRate = v.playbackRate === 1 ? 0.5 : v.playbackRate === 0.5 ? 0.25 : 1; label(); };
      label(); this.append(speed);
    }
  }
  stop() {
    cancelAnimationFrame(this.raf); this.running = false; this.rest = null;
    this.video.pause(); this.video.style.opacity = 1; this.button.textContent = "播放 2D 动画";
  }
  disconnectedCallback() { if (this.video) this.stop(); }
});
