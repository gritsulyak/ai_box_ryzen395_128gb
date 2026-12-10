/* =====================================================================
 * audio.js - tiny NES-flavoured synth + step sequencer
 * ---------------------------------------------------------------------
 * Voices mirror the 2A03: two pulse channels, one triangle bass, one
 * noise channel for percussion. All music here is original, written in
 * the same upbeat 8-bit idiom (the actual 1985 score is copyrighted).
 * ===================================================================== */
SMR.Audio = (function () {
  let ctx = null, master = null, musGain = null, sfxGain = null;
  let noiseBuf = null;
  let enabled = true, ready = false;
  let cur = null;          // current song state
  let nextStepTime = 0;
  let stepIdx = 0;

  const NOTE_RE = /^([a-g])(#?)([0-9])(?::(\d+))?$/;
  const SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

  function midi(name) {
    const m = NOTE_RE.exec(name);
    if (!m) return null;
    return 12 * (parseInt(m[3], 10) + 1) + SEMI[m[1]] + (m[2] ? 1 : 0);
  }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /* "c5:2 e5 -:1 ..." -> [{n,d}] expanded to one slot per 16th */
  function seq(str) {
    const out = [];
    str.trim().split(/\s+/).forEach(tok => {
      const r = /^-+(?::(\d+))?$/.exec(tok);
      if (r) { out.push({ n: null, d: r[1] ? parseInt(r[1], 10) : 1 }); return; }
      const m = NOTE_RE.exec(tok);
      if (!m) throw new Error('bad note "' + tok + '"');
      out.push({ n: midi(tok), d: m[4] ? parseInt(m[4], 10) : 1 });
    });
    /* expand to per-step grid */
    const grid = [];
    out.forEach(e => {
      grid.push({ n: e.n, d: e.d });
      for (let i = 1; i < e.d; i++) grid.push({ n: null, d: 0, cont: true });
    });
    return grid;
  }

  /* ---------------- songs (original tunes) ------------------------ */
  const SONGS = {};

  /* --- WORLD 1: bright, bouncy, I-vi-IV-V -------------------------- */
  SONGS.ground = {
    bpm: 152, loop: true,
    lead: seq(
      'e5:2 g5:2 c6:2 g5:1 e5:1 -:2 ' +
      'd5:2 e5:2 g5:2 e5:1 d5:1 -:2 ' +
      'c5:2 e5:2 a5:2 e5:1 c5:1 -:2 ' +
      'b4:2 d5:2 g5:2 f5:1 e5:1 -:2 ' +
      'e5:2 g5:2 c6:2 g5:1 e5:1 -:2 ' +
      'a5:2 g5:2 e5:2 g5:1 c6:1 -:2 ' +
      'd5:2 f5:2 a5:2 c6:1 a5:1 -:2 ' +
      'g5:1 e5:1 c5:1 -:1 g4:2 -:4'),
    harm: seq(
      'c4:4 e4:4 g4:4 e4:4 ' + 'b3:4 d4:4 g4:4 d4:4 ' +
      'a3:4 c4:4 e4:4 c4:4 ' + 'g3:4 b3:4 d4:4 b3:4 ' +
      'c4:4 e4:4 g4:4 e4:4 ' + 'e4:4 g4:4 c5:4 g4:4 ' +
      'f3:4 a3:4 c4:4 a3:4 ' + 'e4:4 c4:4 g3:4 -:4'),
    bass: seq(
      'c3:4 c3:2 c3:2 g2:4 ' + 'g2:4 g2:2 g2:2 d3:4 ' +
      'a2:4 a2:2 a2:2 e3:4 ' + 'g2:4 g2:2 g2:2 b2:4 ' +
      'c3:4 c3:2 c3:2 g2:4 ' + 'e3:4 e3:2 e3:2 c3:4 ' +
      'f2:4 f2:2 f2:2 c3:4 ' + 'g2:2 g2:2 c3:4 g2:4'),
    drum: 'x...s...x...s...x..ss...x.s.s.s.'
  };

  /* --- UNDERGROUND: sparse, minor, echoey -------------------------- */
  SONGS.cave = {
    bpm: 132, loop: true, gain: 0.8,
    lead: seq(
      'a4:3 -:1 f4:3 -:1 e4:2 -:2 a4:2 -:2 ' +
      'g4:3 -:1 e4:3 -:1 c4:2 -:2 f4:2 -:2 ' +
      'e4:2 g4:2 a4:4 -:4 c5:2 -:2 ' +
      'b4:2 a4:2 g4:4 -:4 -:4'),
    harm: seq(
      'a3:8 -:8 ' + 'f3:8 -:8 ' + 'c4:8 -:8 ' + 'e3:8 -:8'),
    bass: seq(
      'a2:4 a2:4 a2:4 a2:4 ' + 'f2:4 f2:4 f2:4 f2:4 ' +
      'c3:4 c3:4 c3:4 c3:4 ' + 'e2:4 e2:4 e2:4 e2:4'),
    drum: '................'
  };

  /* --- CASTLE: chromatic menace ------------------------------------ */
  SONGS.castle = {
    bpm: 146, loop: true, gain: 0.85,
    lead: seq(
      'd5:2 d#5:2 d5:2 c5:2 d5:2 g#4:2 a4:2 -:2 ' +
      'd5:2 d#5:2 f5:2 d#5:2 d5:2 c5:2 a#4:2 -:2 ' +
      'c6:1 b5:1 c6:1 g5:1 e5:1 c5:1 g4:1 e4:1 ' +
      'f5:2 e5:2 d#5:2 d5:2 c#5:2 c5:2 -:4'),
    harm: seq(
      'd4:4 d#4:4 d4:4 c4:4 ' + 'a#3:4 b3:4 a3:4 g#3:4 ' +
      'c5:4 b4:4 a#4:4 a4:4 ' + 'g#3:4 g3:4 f#3:4 f3:4'),
    bass: seq(
      'd2:2 d2:2 d#2:2 d2:2 d2:2 c2:2 d2:2 a#1:2 ' +
      'a1:2 a1:2 a#1:2 a1:2 a1:2 g1:2 a1:2 g#1:2 ' +
      'c2:2 c2:2 b1:2 c2:2 e2:2 c2:2 g1:2 c2:2 ' +
      'f1:2 f1:2 e2:2 d2:2 c#2:2 c2:2 b1:2 b1:2'),
    drum: 'x..x..x...x.x...'
  };

  /* --- STAR: frantic ------------------------------------------------ */
  SONGS.star = {
    bpm: 178, loop: true,
    lead: seq(
      'c5:1 c6:1 g5:1 c6:1 e6:1 c6:1 g5:1 e5:1 ' +
      'd5:1 d6:1 a5:1 d6:1 f6:1 d6:1 a5:1 f5:1 ' +
      'e5:1 e6:1 b5:1 e6:1 g6:1 e6:1 b5:1 g5:1 ' +
      'f5:1 f6:1 c6:1 f6:1 a6:1 f6:1 c6:1 a5:1'),
    harm: seq('c4:8 e4:8 ' + 'd4:8 f4:8 ' + 'e4:8 g4:8 ' + 'f4:8 a4:8'),
    bass: seq('c3:2 c3:2 c3:2 c3:2 ' + 'd3:2 d3:2 d3:2 d3:2 ' +
              'e3:2 e3:2 e3:2 e3:2 ' + 'f2:2 f2:2 f2:2 f2:2'),
    drum: 'x.x.x.x.x.x.x.x.'
  };

  /* --- BOSS: heavy march -------------------------------------------- */
  SONGS.boss = {
    bpm: 138, loop: true, gain: 0.95,
    lead: seq(
      'a4:2 c5:2 e5:2 a5:2 g5:2 e5:2 c5:2 -:2 ' +
      'f4:2 a4:2 c5:2 f5:2 e5:2 c5:2 a4:2 -:2 ' +
      'g4:2 b4:2 d5:2 g5:2 f5:2 d5:2 b4:2 -:2 ' +
      'e5:1 d#5:1 e5:1 f5:1 g5:2 -:2 a4:2 -:2'),
    harm: seq('a3:6 e4:2 a3:6 e4:2 ' + 'f3:6 c4:2 f3:6 c4:2 ' +
              'g3:6 d4:2 g3:6 d4:2 ' + 'e3:6 b3:2 e3:6 g3:2'),
    bass: seq('a1:4 a2:2 a1:2 a2:2 a1:4 e2:4 ' +
              'f1:4 f2:2 f1:2 f2:2 f1:4 c3:4 ' +
              'g1:4 g2:2 g1:2 g2:2 g1:4 d3:4 ' +
              'e2:4 e3:2 e2:2 e3:2 e2:4 b2:4'),
    drum: 'x.s.s.x.s.x.s.x.'
  };

  /* --- TITLE: fanfare loop ------------------------------------------ */
  SONGS.title = {
    bpm: 138, loop: true,
    lead: seq(
      'g4:2 c5:2 e5:2 g5:4 -:2 f5:2 e5:2 ' +
      'd5:4 -:2 c5:4 -:2 b4:2 d5:2 ' +
      'e5:4 -:4 g5:4 -:2 f5:2 e5:2 ' +
      'd5:2 c5:2 b4:2 a4:2 g4:4 -:4'),
    harm: seq('c4:4 e4:4 g4:4 e4:4 ' + 'a3:4 c4:4 e4:4 c4:4 ' +
              'c4:4 e4:4 g4:4 e4:4 ' + 'g3:4 b3:4 d4:4 b3:4'),
    bass: seq('c3:4 g2:4 c3:4 g2:4 ' + 'a2:4 e3:4 a2:4 e3:4 ' +
              'c3:4 g2:4 c3:4 g2:4 ' + 'g2:4 d3:4 g2:4 d3:4'),
    drum: 'x...s...x...s...'
  };

  /* jingles: play once, then stop */
  const JINGLES = {
    complete: { bpm: 150, seq: seq('c5:2 e5:2 g5:2 c6:2 g5:2 c6:4 -:4 ' +
      'e6:1 d6:1 c6:1 g5:1 c6:6 -:2') },
    gameover: { bpm: 110, seq: seq('c5:3 g4:3 e4:3 c4:4 -:2 a3:3 g3:3 f3:3 e3:4 -:4') },
    pipe: { bpm: 160, seq: seq('c5:1 g4:1 e4:1 c4:1 g3:1 e3:1 c3:2') },
    power: { bpm: 170, seq: seq('c5:1 e5:1 g5:1 c6:1 e6:1 g6:1 c7:2') },
    oneup: { bpm: 170, seq: seq('e5:1 g5:1 c6:1 e6:1 g6:2 e6:1 c6:1') },
    flag: { bpm: 160, seq: seq('c6:1 b5:1 a5:1 g5:1 f5:1 e5:1 d5:1 c5:1 b4:1 a4:1 g4:1 f4:1 e4:4') },
    boss: { bpm: 120, seq: seq('a4:1 a4:1 a4:2 f4:1 a4:1 c5:4 -:2 g4:2 e4:2') }
  };

  /* ---------------- engine ---------------------------------------- */
  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    musGain = ctx.createGain(); musGain.gain.value = 0.34; musGain.connect(master);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.5; sfxGain.connect(master);
    const len = ctx.sampleRate | 0;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    ready = true;
    return true;
  }

  function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }

  /* one blip of sound */
  function tone(opt) {
    if (!ready || !enabled) return;
    const t = opt.at || ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opt.type || 'square';
    osc.frequency.setValueAtTime(opt.f0, t);
    if (opt.f1 && opt.f1 !== opt.f0) {
      if (opt.exp) osc.frequency.exponentialRampToValueAtTime(Math.max(1, opt.f1), t + opt.dur);
      else osc.frequency.linearRampToValueAtTime(Math.max(1, opt.f1), t + opt.dur);
    }
    const peak = (opt.gain === undefined ? 0.5 : opt.gain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(0.012, opt.dur * 0.3));
    if (opt.hold) g.gain.setValueAtTime(peak, t + opt.dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0005, t + opt.dur);
    osc.connect(g); g.connect(opt.bus || sfxGain);
    osc.start(t); osc.stop(t + opt.dur + 0.02);
  }

  function noise(opt) {
    if (!ready || !enabled) return;
    const t = opt.at || ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = opt.rate || 1;
    const f = ctx.createBiquadFilter();
    f.type = opt.filter || 'highpass';
    f.frequency.value = opt.freq || 1200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(opt.gain === undefined ? 0.35 : opt.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + opt.dur);
    src.connect(f); f.connect(g); g.connect(opt.bus || sfxGain);
    src.start(t, Math.random() * 0.5); src.stop(t + opt.dur + 0.02);
  }

  /* ---------------- music sequencer -------------------------------- */
  function play(name, opts) {
    if (!ready) return;
    const song = SONGS[name];
    if (!song) { stop(); return; }
    if (cur && cur.name === name && cur.playing) return;
    stop();
    cur = { name: name, song: song, playing: true, opts: opts || {} };
    stepIdx = 0;
    nextStepTime = ctx.currentTime + 0.06;
  }
  function stop() { if (cur) cur.playing = false; cur = null; }
  function jingle(name) {
    if (!ready) return;
    const j = JINGLES[name];
    if (!j) return;
    if (cur) cur.muted = true;
    const step = 60 / j.bpm / 4;
    let t = ctx.currentTime + 0.03, i = 0;
    j.seq.forEach(e => {
      if (e.n && !e.cont) {
        tone({ at: t, f0: hz(e.n), dur: step * e.d * 0.92, type: 'square',
               gain: 0.42, bus: musGain, hold: true });
        tone({ at: t, f0: hz(e.n) / 2, dur: step * e.d * 0.9, type: 'triangle',
               gain: 0.3, bus: musGain, hold: true });
      }
      t += step * e.d; i += e.d;
    });
    setTimeout(() => { if (cur) cur.muted = false; }, (t - ctx.currentTime) * 1000 + 60);
  }

  function step() {
    if (!ready || !cur || !cur.playing || cur.muted || !enabled) return;
    const song = cur.song;
    const stepDur = 60 / song.bpm / 4;
    /* a suspended tab (or a paused AudioContext) can leave the cursor in
       the past; resync instead of dumping a whole bar of notes at once */
    if (nextStepTime < ctx.currentTime - 0.25) nextStepTime = ctx.currentTime + 0.02;
    const total = Math.max(song.lead.length, song.bass.length, song.drum.length);
    while (nextStepTime < ctx.currentTime + 0.12) {
      const i = stepIdx % total;
      const t = nextStepTime;
      const l = song.lead[i];
      if (l && l.n && !l.cont) {
        tone({ at: t, f0: hz(l.n), dur: stepDur * l.d * 0.86, type: 'square',
               gain: 0.34 * (song.gain || 1), bus: musGain, hold: true });
      }
      const h = song.harm && song.harm[i];
      if (h && h.n && !h.cont) {
        tone({ at: t, f0: hz(h.n), dur: stepDur * h.d * 0.7, type: 'square',
               gain: 0.13 * (song.gain || 1), bus: musGain, hold: true });
      }
      const b = song.bass && song.bass[i];
      if (b && b.n && !b.cont) {
        tone({ at: t, f0: hz(b.n), dur: stepDur * b.d * 0.8, type: 'triangle',
               gain: 0.5 * (song.gain || 1), bus: musGain, hold: true });
      }
      const dr = song.drum && song.drum[i % song.drum.length];
      if (dr === 'x') noise({ at: t, dur: 0.05, freq: 300, filter: 'lowpass', gain: 0.3, bus: musGain, rate: 0.6 });
      if (dr === 's') noise({ at: t, dur: 0.07, freq: 1800, filter: 'highpass', gain: 0.2, bus: musGain });
      nextStepTime += stepDur;
      stepIdx++;
    }
  }

  /* ---------------- sound effects ---------------------------------- */
  const SFX = {
    jump(v) { tone({ type: 'square', f0: 200 * (v || 1), f1: 640 * (v || 1), dur: 0.15, gain: 0.34, exp: true }); },
    bigjump() { SFX.jump(0.78); },
    stomp() { noise({ dur: 0.1, freq: 900, gain: 0.3 }); tone({ type: 'square', f0: 330, f1: 90, dur: 0.13, gain: 0.3, exp: true }); },
    bump() { tone({ type: 'square', f0: 150, f1: 90, dur: 0.09, gain: 0.32, exp: true }); },
    coin() {
      const t = ctx.currentTime;
      tone({ at: t, type: 'square', f0: 1318, dur: 0.06, gain: 0.3, hold: true });
      tone({ at: t + 0.06, type: 'square', f0: 1975, dur: 0.16, gain: 0.3, hold: true });
    },
    brick() { noise({ dur: 0.2, freq: 700, filter: 'bandpass', gain: 0.4, rate: 0.8 }); },
    hurt() { tone({ type: 'sawtooth', f0: 420, f1: 110, dur: 0.3, gain: 0.32, exp: true }); },
    fire() { tone({ type: 'square', f0: 900, f1: 180, dur: 0.12, gain: 0.24, exp: true }); noise({ dur: 0.06, freq: 2400, gain: 0.14 }); },
    kick() { noise({ dur: 0.12, freq: 1400, gain: 0.3 }); tone({ type: 'square', f0: 520, f1: 140, dur: 0.12, gain: 0.24, exp: true }); },
    die() {
      if (!ready) return;
      const t = ctx.currentTime;
      tone({ at: t, type: 'square', f0: 620, f1: 120, dur: 0.5, gain: 0.34, exp: true });
      tone({ at: t + 0.5, type: 'square', f0: 300, f1: 70, dur: 0.55, gain: 0.3, exp: true });
    },
    bossHit() { tone({ type: 'square', f0: 110, f1: 55, dur: 0.28, gain: 0.4, exp: true }); noise({ dur: 0.2, freq: 400, filter: 'lowpass', gain: 0.35 }); },
    blip() { tone({ type: 'square', f0: 880, dur: 0.05, gain: 0.22, hold: true }); },
    select() { tone({ type: 'square', f0: 660, f1: 1320, dur: 0.12, gain: 0.26, exp: true }); },
    pause() { tone({ type: 'triangle', f0: 520, f1: 260, dur: 0.12, gain: 0.3, exp: true }); }
  };
  function sfx(name, a) {
    if (!ready || !enabled) return;
    const f = SFX[name];
    if (f) f(a);
  }

  return {
    init() { return init(); },
    resume() { resume(); },
    get on() { return enabled; },
    set on(v) {
      enabled = v;
      if (master) master.gain.value = v ? 0.9 : 0;
    },
    play, stop, jingle, sfx, step,
    get song() { return cur && cur.playing ? cur.name : null; }
  };
})();
