/* =====================================================================
 * main.js - bootstrap: integer scaling, fixed-step loop, UI hooks
 * ===================================================================== */
(function () {
  function query(name) {
    return new RegExp('[?&]' + name + '\\b').test(location.search);
  }
  SMR.query = query;

  SMR.boot = function () {
    const cv = document.getElementById('screen');
    const stage = document.getElementById('stage');
    const bar = document.getElementById('bar');
    const scan = document.getElementById('scanlines');
    const loading = document.getElementById('loading');

    const game = new SMR.Game(cv, {
      onMute() { updateMuteBtn(); },
      onCrt() { scan.classList.toggle('off'); }
    });
    SMR.game = game;

    if (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) {
      document.body.classList.add('touch');
    }
    SMR.Input.bind(document);

    /* ---------- integer scaling, NES-accurate aspect ---------- */
    function resize() {
      const touchH = document.body.classList.contains('touch') ? 84 : 0;
      const availW = Math.max(160, window.innerWidth - 20);
      const availH = Math.max(150, window.innerHeight - (bar ? bar.offsetHeight : 0) - touchH - 26);
      let s = Math.floor(Math.min(availW / SMR.VIEW_W, availH / SMR.VIEW_H));
      if (!isFinite(s) || s < 1) s = 1;
      if (s > 6) s = 6;
      cv.style.width = SMR.VIEW_W * s + 'px';
      cv.style.height = SMR.VIEW_H * s + 'px';
    }
    window.addEventListener('resize', resize);
    resize();

    /* ---------- buttons ---------- */
    const bFull = document.getElementById('btn-full');
    const bMute = document.getElementById('btn-mute');
    function updateMuteBtn() { bMute.textContent = 'SOUND: ' + (SMR.Audio.on ? 'ON' : 'OFF'); }
    bMute.addEventListener('click', () => { unlock(); SMR.Audio.on = !SMR.Audio.on; updateMuteBtn(); });
    bFull.addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (stage.requestFullscreen) stage.requestFullscreen();
    });
    updateMuteBtn();

    /* ---------- audio needs a user gesture ---------- */
    let audioLive = false;
    function unlock() {
      if (audioLive) { SMR.Audio.resume(); return; }
      if (!SMR.Audio.init()) return;
      audioLive = true;
      SMR.Audio.resume();
      SMR.Audio.play(game.state === 'title' || game.state === 'howto' ? 'title' : game.themeSong());
      updateMuteBtn();
    }
    ['pointerdown', 'keydown', 'touchstart'].forEach(ev =>
      window.addEventListener(ev, unlock, { passive: true }));

    /* ---------- fixed-step loop ---------- */
    let acc = 0, last = performance.now(), booted = false, faults = 0;
    function frame(now) {
      let dt = (now - last) / 1000;
      last = now;
      if (dt > 0.25) dt = 0.25;
      acc += dt;
      try {
        let steps = 0;
        while (acc >= SMR.STEP && steps < 5) { game.step(); acc -= SMR.STEP; steps++; }
        if (acc > SMR.STEP * 5) acc = 0;
        game.render();
        faults = 0;
      } catch (err) {
        /* one bad frame must never black the screen out */
        SMR.frameErrors = (SMR.frameErrors || 0) + 1;
        if (++faults < 40) console.error('frame error', err);
      }
      if (!booted) { booted = true; loading.classList.add('gone'); resize(); }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && game.state === 'play') {
        game.state = 'pause'; game.stateT = 0; SMR.Audio.stop();
      }
    });
  };

  if (query('selftest')) {
    window.addEventListener('load', () => SMR.runSelftest());
  } else {
    SMR.boot();
  }
})();
