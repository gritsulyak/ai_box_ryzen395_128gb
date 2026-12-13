/* =====================================================================
   НУ, ПОГОДИ! — Волк ловит яйца
   Ретро-игра в стиле Nintendo Game & Watch «Egg» (1981)
   и советской ЖК-игры «Ну, погоди!» (1984).
   Одностраничное приложение без сборки: canvas + WebAudio.
   ===================================================================== */
(() => {
  'use strict';

  /* ---------------- Константы ---------------- */
  const W = 320, H = 240;
  const GROUND_Y = 206;                 // линия земли
  const HOUSE = { x: 128, y: 12, w: 64, h: 48 };
  const WINDOW = { x: HOUSE.x + 44, y: HOUSE.y + 14, w: 15, h: 15 };

  // 4 наклонные доски — яйца скатываются от курятника к полу
  const SLOPES = [
    { from: { x: 126, y: 24 }, to: { x: 42,  y: GROUND_Y - 2 } },  // левая дальняя
    { from: { x: 130, y: 50 }, to: { x: 100, y: GROUND_Y - 2 } },  // левая ближняя
    { from: { x: 190, y: 50 }, to: { x: 222, y: GROUND_Y - 2 } },  // правая ближняя
    { from: { x: 194, y: 24 }, to: { x: 280, y: GROUND_Y - 2 } },  // правая дальняя
  ];

  const COLORS = {
    bg:      '#b3c893',
    skyShade:'#8ea973',
    ground:  '#42523a',
    groundDk:'#2f3c2b',
    ink:     '#1f3020',
    inkSoft: '#6f8a5c',
    light:   '#d8e2bd',
    cream:   '#e7e1bd',
    accent:  '#e8c94a',
  };

  const GRAV = 0; // яйца движутся вдоль досок, без гравитации

  /* ---------------- DOM ---------------- */
  const canvas   = document.getElementById('game');
  const ctx      = canvas.getContext('2d');
  const hudScore = document.getElementById('hud-score');
  const hudBest  = document.getElementById('hud-best');
  const titleScr = document.getElementById('title-screen');
  const pauseScr = document.getElementById('pause-screen');
  const overScr  = document.getElementById('gameover-screen');
  const finalScore = document.getElementById('final-score');
  const finalCaught = document.getElementById('final-caught');
  const finalBest = document.getElementById('final-best');
  const startBtn = document.getElementById('start-btn');
  const restartBtn = document.getElementById('restart-btn');
  const resumeBtn = document.getElementById('resume-btn');
  const quitBtn = document.getElementById('quit-btn');
  const menuBtn = document.getElementById('menu-btn');
  const pauseBtn = document.getElementById('pause-btn');
  const soundBtn = document.getElementById('sound-btn');
  const modeA = document.getElementById('mode-a');
  const modeB = document.getElementById('mode-b');
  const btnLeft = document.getElementById('btn-left');
  const btnRight = document.getElementById('btn-right');

  ctx.imageSmoothingEnabled = false;

  /* ---------------- Звук (WebAudio, без файлов) ---------------- */
  const audio = {
    ctx: null, muted: false,
    ensure() {
      if (!this.ctx) {
        try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
        catch (e) { this.ctx = null; }
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },
    tone(freq, dur, type = 'square', vol = 0.1, delay = 0) {
      if (this.muted || !this.ctx) return;
      try {
        const t0 = this.ctx.currentTime + delay;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(vol, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        o.connect(g).connect(this.ctx.destination);
        o.start(t0);
        o.stop(t0 + dur + 0.03);
      } catch (e) { /* ignore */ }
    },
    catchEgg()  { this.tone(880, .06, 'square', .09); this.tone(1320, .08, 'square', .08, .05); },
    miss()      { this.tone(170, .20, 'sawtooth', .13); this.tone(96, .26, 'sawtooth', .12, .05); },
    halfMiss()  { this.tone(420, .09, 'square', .10); this.tone(190, .16, 'sawtooth', .11, .06); },
    bonus()     { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, .11, 'square', .10, i * .07)); },
    over()      { [392, 311, 247, 165].forEach((f, i) => this.tone(f, .26, 'sawtooth', .12, i * .20)); },
    peek()      { this.tone(1150, .05, 'square', .06); this.tone(1500, .05, 'square', .05, .06); },
    start()     { this.tone(660, .08, 'square', .10); this.tone(880, .12, 'square', .10, .09); },
  };

  /* ---------------- Хранение ---------------- */
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v === null ? fallback : v; }
      catch (e) { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* ignore */ } },
  };

  /* ---------------- Состояние игры ---------------- */
  const state = {
    mode: 'title',          // 'title' | 'playing' | 'paused' | 'over'
    gameMode: store.get('nuPogodi_mode', 'a'),   // 'a' | 'b'
    score: 0,
    best: Number(store.get('nuPogodi_best', '0')) || 0,
    lives: 3,
    misses: 0,
    caught: 0,
    time: 0,
    spawnTimer: 0,
    eggs: [],               // {slope, t, speed, wobble}
    particles: [],
    popups: [],             // {x, y, text, life, size, color}
    chicks: [],             // {x, y, dir, life}
    bubble: null,           // {text, life}
    wolf: { x: 160, vx: 0, facing: 1, walk: 0, happyT: 0 },
    hare: { visible: false, nextPeek: 4.5, peekT: 0, bob: 0 },
    shake: 0,
    flash: 0,
    slowTimer: 0,
    milestonesHit: [],      // пройденные рубежи 100/200/500...
    blink: 0,
    overTimer: 0,
  };

  const input = { left: false, right: false, drag: false, dragX: null };

  /* ---------------- Хранилище фона ---------------- */
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = W; bgCanvas.height = H;
  (function paintBackground() {
    const b = bgCanvas.getContext('2d');
    b.fillStyle = COLORS.bg;
    b.fillRect(0, 0, W, H);
    // солнце в углу
    b.fillStyle = COLORS.light;
    b.beginPath();
    b.arc(34, 36, 13, 0, Math.PI * 2);
    b.fill();
    b.strokeStyle = 'rgba(216,226,189,0.45)';
    b.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      b.beginPath();
      b.moveTo(34 + Math.cos(a) * 17, 36 + Math.sin(a) * 17);
      b.lineTo(34 + Math.cos(a) * 23, 36 + Math.sin(a) * 23);
      b.stroke();
    }
    // дальний холм
    b.fillStyle = COLORS.skyShade;
    b.beginPath();
    b.moveTo(0, GROUND_Y - 8);
    b.quadraticCurveTo(60, GROUND_Y - 34, 140, GROUND_Y - 12);
    b.quadraticCurveTo(210, GROUND_Y - 30, 320, GROUND_Y - 10);
    b.lineTo(320, GROUND_Y);
    b.lineTo(0, GROUND_Y);
    b.closePath();
    b.fill();
    // чуть тёмная полоса внизу небосвода
    b.fillStyle = COLORS.skyShade;
    b.fillRect(0, GROUND_Y - 4, W, 4);
    // пунктирные доски (координаты досок)
    b.strokeStyle = 'rgba(31,48,32,0.55)';
    b.lineWidth = 1;
    b.setLineDash([3, 5]);
    for (const s of SLOPES) {
      b.beginPath();
      b.moveTo(s.from.x, s.from.y);
      b.lineTo(s.to.x, s.to.y);
      b.stroke();
    }
    b.setLineDash([]);
    // земля
    b.fillStyle = COLORS.ground;
    b.fillRect(0, GROUND_Y, W, H - GROUND_Y);
    b.fillStyle = COLORS.groundDk;
    b.fillRect(0, GROUND_Y, W, 3);
    // камешки / травинки
    b.fillStyle = 'rgba(31,48,32,0.5)';
    const speckles = [
      [14, 224], [30, 216], [52, 226], [78, 222], [104, 216], [128, 227],
      [152, 221], [176, 227], [204, 216], [228, 226], [252, 220], [278, 226],
      [296, 216], [10, 230], [88, 230], [192, 230], [262, 232],
    ];
    for (const [sx, sy] of speckles) b.fillRect(sx, sy, 3, 2);
    // сканлайны
    b.fillStyle = 'rgba(20,32,18,0.055)';
    for (let y = 0; y < H; y += 3) b.fillRect(0, y, W, 1);
    // виньетка
    const g = b.createRadialGradient(W / 2, H / 2, H / 3.2, W / 2, H / 2, H / 1.05);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(20,28,16,0.13)');
    b.fillStyle = g;
    b.fillRect(0, 0, W, H);
  })();

  /* ---------------- Утилиты ---------------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const ease = t => t * t * (3 - 2 * t);

  function slopePos(slope, t) {
    return {
      x: lerp(slope.from.x, slope.to.x, t),
      y: lerp(slope.from.y, slope.to.y, t),
    };
  }

  function worldSpeed() {
    let mult;
    if (state.gameMode === 'b') mult = 1 + Math.min(state.caught / 140, 1.9);
    else mult = 1 + Math.min(state.caught / 165, 1.6);
    if (state.slowTimer > 0) mult *= state.gameMode === 'b' ? 0.72 : 0.62;
    return mult;
  }

  function activeSlopes() {
    if (state.gameMode === 'b') return SLOPES.map((_, i) => i);
    // Game A: 3 доски, неактивная зависит от текущего числа пропусков
    const inactive = state.misses % 4;
    return [0, 1, 2, 3].filter(i => i !== inactive);
  }

  /* ---------------- Начальные значения ---------------- */
  function resetGame() {
    state.score = 0;
    state.lives = 3;
    state.misses = 0;
    state.caught = 0;
    state.time = 0;
    state.spawnTimer = 0.7;
    state.eggs = [];
    state.particles = [];
    state.popups = [];
    state.chicks = [];
    state.bubble = null;
    state.wolf = { x: 160, vx: 0, facing: 1, walk: 0, happyT: 0 };
    state.hare = { visible: false, nextPeek: 3.6, peekT: 0, bob: 0 };
    state.shake = 0;
    state.flash = 0;
    state.slowTimer = 0;
    state.milestonesHit = [];
    state.blink = 0;
    state.overTimer = 0;
    state.overlayShown = false;
  }

  function startGame() {
    audio.ensure();
    resetGame();
    state.mode = 'playing';
    titleScr.classList.add('hidden');
    overScr.classList.add('hidden');
    pauseScr.classList.add('hidden');
    audio.start();
    syncHud();
  }

  function toTitle() {
    state.mode = 'title';
    titleScr.classList.remove('hidden');
    overScr.classList.add('hidden');
    pauseScr.classList.add('hidden');
    syncHud();
  }

  function pauseGame() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    pauseScr.classList.remove('hidden');
  }

  function resumeGame() {
    if (state.mode !== 'paused') return;
    state.mode = 'playing';
    pauseScr.classList.add('hidden');
  }

  function gameOver() {
    state.mode = 'over';
    state.overTimer = 1.15;
    state.overlayShown = false;
    audio.over();
    const isBest = state.score > state.best;
    if (isBest) {
      state.best = state.score;
      store.set('nuPogodi_best', String(state.best));
    }
    finalScore.textContent = String(state.score);
    finalCaught.textContent = String(state.caught);
    finalBest.textContent = String(state.best);
    syncHud();
  }

  function scheduleGameOverOverlay() {
    if (state.overlayShown) return;
    state.overlayShown = true;
    setTimeout(() => {
      if (state.mode === 'over') {
        overScr.classList.remove('hidden');
      }
    }, 350);
  }

  /* ---------------- Логика ---------------- */
  function spawnEgg() {
    const active = activeSlopes();
    const idx = active[randi(0, active.length - 1)];
    const base = state.gameMode === 'b' ? 0.50 : 0.40;
    state.eggs.push({
      slope: SLOPES[idx],
      slopeIdx: idx,
      t: 0,
      base: base,
      wobble: rand(0, Math.PI * 2),
    });
  }

  function nextSpawnDelay() {
    const base = state.gameMode === 'b'
      ? Math.max(0.44, 0.92 - state.caught / 330)
      : Math.max(0.55, 1.08 - state.caught / 380);
    return base * rand(0.75, 1.15);
  }

  function addPopup(x, y, text, size = 8, life = 0.8) {
    state.popups.push({ x, y, text, life, max: life, size });
  }

  function addBurst(x, y, count, color) {
    for (let i = 0; i < count; i++) {
      const a = rand(-Math.PI, 0);
      const sp = rand(24, 72);
      state.particles.push({
        x, y,
        vx: Math.cos(a) * sp * rand(0.4, 1),
        vy: Math.sin(a) * sp,
        life: rand(0.3, 0.6), max: 0.6,
        size: rand(1.5, 3),
        color: color || COLORS.cream,
      });
    }
  }

  function checkMilestones() {
    const last = state.milestonesHit.length ? state.milestonesHit[state.milestonesHit.length - 1] : 0;
    const next = last + 100;
    if (state.caught >= next) {
      state.milestonesHit.push(next);
      state.slowTimer = 1.7;
      addPopup(160, 96, next + '!', 13, 1.1);
      if (next === 200 || next === 500) {
        state.lives = 3;
        state.misses = 0;
        addPopup(160, 44, 'БОНУС!', 11, 1.4);
        audio.bonus();
      } else {
        audio.tone(700, .09, 'square', .09);
        audio.tone(1050, .11, 'square', .09, .07);
      }
    }
  }

  function catchEgg(egg) {
    const pos = slopePos(egg.slope, egg.t);
    state.caught++;
    state.score++;
    state.wolf.happyT = 0.45;
    addPopup(pos.x, pos.y - 12, '+1', 8, 0.7);
    addBurst(pos.x, pos.y, 5, COLORS.cream);
    audio.catchEgg();
    checkMilestones();
    syncHud();
  }

  function missEgg(egg) {
    const pos = slopePos(egg.slope, 1);
    const half = state.hare.visible;
    state.lives = Math.max(0, state.lives - (half ? 0.5 : 1));
    state.misses++;
    state.flash = 0.22;
    state.shake = half ? 4 : 7;
    if (half) {
      // Яйцо освобождает цыплёнка, который убегает
      const dir = egg.slope.to.x < 160 ? -1 : 1;
      state.chicks.push({ x: pos.x, y: GROUND_Y - 4, dir, life: 3.2, wob: rand(0, 6) });
      audio.halfMiss();
      addPopup(pos.x, pos.y - 14, '½!', 10, 0.8);
    } else {
      audio.miss();
      addPopup(pos.x, pos.y - 14, '✕', 10, 0.8);
    }
    state.bubble = { text: 'НУ, ПОГОДИ!', life: 0.85, max: 0.85 };
    // черепки
    addBurst(pos.x, GROUND_Y - 2, 4, COLORS.ink);
    syncHud();
    if (state.lives <= 0) gameOver();
  }

  function update(dt) {
    state.time += dt;
    if (state.slowTimer > 0) state.slowTimer -= dt;
    if (state.flash > 0) state.flash -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 26);
    if (state.wolf.happyT > 0) state.wolf.happyT -= dt;
    state.blink += dt;

    /* --- Волк --- */
    const wolf = state.wolf;
    const speed = 196;
    let move = 0;
    if (input.drag && input.dragX !== null) {
      const dx = input.dragX - wolf.x;
      if (Math.abs(dx) > 3) move = clamp(dx * 0.12, -1, 1);
      if (Math.abs(dx) > 4) wolf.facing = dx > 0 ? 1 : -1;
    } else {
      if (input.left) move -= 1;
      if (input.right) move += 1;
      if (move !== 0) wolf.facing = move > 0 ? 1 : -1;
    }
    const effSpeed = speed * (input.drag ? 1.35 : 1);
    wolf.vx = move * effSpeed;
    wolf.x += wolf.vx * dt;
    wolf.x = clamp(wolf.x, 26, W - 26);
    if (Math.abs(move) > 0.05) wolf.walk += dt;

    /* --- Курица/Заяц в окошке --- */
    const hare = state.hare;
    if (hare.visible) {
      hare.peekT -= dt;
      hare.bob += dt * 6;
      if (hare.peekT <= 0) {
        hare.visible = false;
        hare.nextPeek = state.gameMode === 'b' ? rand(4.5, 7.5) : rand(5.5, 9);
      }
    } else {
      hare.nextPeek -= dt;
      if (hare.nextPeek <= 0) {
        hare.visible = true;
        hare.peekT = 2.1;
        audio.peek();
      }
    }

    /* --- Спавн яиц --- */
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0 && state.eggs.length < 4) {
      spawnEgg();
      state.spawnTimer = nextSpawnDelay();
    }

    /* --- Яйца --- */
    const ws = worldSpeed();
    const newEggs = [];
    for (const egg of state.eggs) {
      egg.t += egg.base * ws * dt;
      egg.wobble += dt * 8;
      // скорость частично привязана к worldSpeed — пересчитываем
      if (egg.t >= 1) {
        missEgg(egg);
      } else {
        const pos = slopePos(egg.slope, egg.t);
        // поймано?
        if (pos.y > GROUND_Y - 26 && Math.abs(pos.x - wolf.x) < 19) {
          catchEgg(egg);
        } else {
          newEggs.push(egg);
        }
      }
    }
    state.eggs = newEggs;

    /* --- Черепки --- */
    for (const p of state.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 220 * dt;
    }
    state.particles = state.particles.filter(p => p.life > 0);

    /* --- Выноски --- */
    for (const p of state.popups) {
      p.life -= dt;
      p.y -= 26 * dt;
    }
    state.popups = state.popups.filter(p => p.life > 0);

    /* --- Цыплята --- */
    for (const c of state.chicks) {
      c.life -= dt;
      c.x += c.dir * 46 * dt;
      c.wob += dt * 9;
    }
    state.chicks = state.chicks.filter(c => c.life > 0 && c.x > -20 && c.x < W + 20);

    /* --- Реплика --- */
    if (state.bubble) {
      state.bubble.life -= dt;
      if (state.bubble.life <= 0) state.bubble = null;
    }
  }

  /* ---------------- Рисование ---------------- */
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawHouse(c) {
    const h = HOUSE;
    c.save();
    // стена
    c.fillStyle = COLORS.inkSoft;
    roundRect(c, h.x + 3, h.y + 14, h.w - 6, h.h - 14, 3);
    c.fill();
    c.strokeStyle = COLORS.ink;
    c.lineWidth = 2;
    c.stroke();
    // крыша
    c.fillStyle = COLORS.ink;
    c.beginPath();
    c.moveTo(h.x - 5, h.y + 15);
    c.lineTo(h.x + h.w / 2, h.y - 4);
    c.lineTo(h.x + h.w + 5, h.y + 15);
    c.closePath();
    c.fill();
    // черепица
    c.strokeStyle = 'rgba(216,226,189,0.35)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(h.x + 2, h.y + 9);
    c.lineTo(h.x + h.w - 2, h.y + 9);
    c.moveTo(h.x + 9, h.y + 4);
    c.lineTo(h.x + h.w - 9, h.y + 4);
    c.stroke();
    // дверь
    c.fillStyle = COLORS.light;
    roundRect(c, h.x + h.w / 2 - 7, h.y + h.h - 16, 14, 16, 3);
    c.fill();
    c.fillStyle = COLORS.ink;
    c.fillRect(h.x + h.w / 2 + 3, h.y + h.h - 8, 2, 2);
    // окошко (дверца) — Заяц смотрит отсюда
    const win = WINDOW;
    c.fillStyle = COLORS.ink;
    roundRect(c, win.x - 2, win.y - 2, win.w + 4, win.h + 4, 3);
    c.fill();
    c.fillStyle = '#060f08';
    c.fillRect(win.x, win.y, win.w, win.h);
    // яйцо-эмблема на стене
    c.strokeStyle = COLORS.light;
    c.lineWidth = 1.5;
    c.beginPath();
    c.ellipse(h.x + 14, h.y + 27, 4, 5.5, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  function drawHare(c) {
    if (!state.hare.visible) return;
    const win = WINDOW;
    const cx = win.x + win.w / 2;
    const bobY = Math.sin(state.hare.bob) * 1.4;
    c.save();
    c.translate(cx, win.y + win.h - 1 + bobY * 0.3);
    // уши
    c.fillStyle = COLORS.ink;
    c.fillRect(-6, -16 + bobY * 0.5, 3, 9);
    c.fillRect(3, -16 + bobY * 0.5, 3, 9);
    // голова
    c.beginPath();
    c.ellipse(0, -5, 6, 5, 0, 0, Math.PI * 2);
    c.fill();
    // глаза
    c.fillStyle = COLORS.cream;
    c.fillRect(-3, -7, 2, 2);
    c.fillRect(2, -7, 2, 2);
    // нос
    c.fillStyle = COLORS.cream;
    c.fillRect(-1, -4, 2, 1.5);
    // лапки на подоконнике
    c.fillStyle = COLORS.ink;
    c.fillRect(-4, -1.5, 3, 2);
    c.fillRect(2, -1.5, 3, 2);
    c.restore();
  }

  function drawWolf(c) {
    const wolf = state.wolf;
    const t = timeNow();
    const happy = wolf.happyT > 0;
    const hop = happy ? Math.sin(Math.min((0.45 - wolf.happyT) / 0.45, 1) * Math.PI) * 6 : 0;
    const speedAbs = Math.abs(wolf.vx);
    const moving = Math.abs(speedAbs) > 0.05 || (input.left || input.right || (input.drag && input.dragX !== null));
    const swing = moving ? Math.sin(wolf.walk * 13) * 2.6 : 0;
    const x = wolf.x;
    const feetY = GROUND_Y - 2 - hop;
    c.save();
    c.translate(x, feetY);

    // хвост (сбоку, колеблется)
    const tailSway = Math.sin((moving ? t * 8 : t * 2.4)) * 2;
    const tailSide = wolf.facing >= 0 ? -1 : 1;
    c.fillStyle = COLORS.ink;
    c.beginPath();
    c.moveTo(tailSide * 7, -12);
    c.quadraticCurveTo(tailSide * (15 + tailSway), -16, tailSide * (17 + tailSway), -22);
    c.quadraticCurveTo(tailSide * (10 + tailSway * 0.4), -17, tailSide * 6, -9);
    c.closePath();
    c.fill();

    // ноги
    c.fillRect(-6 + swing * 0.4, -7, 5, 7);
    c.fillRect(2 - swing * 0.4, -7, 5, 7);
    // туловище
    c.beginPath();
    c.ellipse(0, -15, 9.5, 7.5, 0, 0, Math.PI * 2);
    c.fill();
    // голова
    c.beginPath();
    c.ellipse(0, -24, 8, 6.5, 0, 0, Math.PI * 2);
    c.fill();
    // уши
    c.beginPath(); c.moveTo(-7, -27); c.lineTo(-4.5, -34); c.lineTo(-2, -27); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(7, -27); c.lineTo(4.5, -34); c.lineTo(2, -27); c.closePath(); c.fill();
    // морда
    c.fillStyle = COLORS.cream;
    roundRect(c, -4.5, -22, 9, 5, 2);
    c.fill();
    // нос
    c.fillStyle = COLORS.ink;
    c.fillRect(-1.5, -21.2, 3, 2);
    // глаза
    c.fillStyle = COLORS.cream;
    c.fillRect(-5.5, -27.5, 2.4, 2.4);
    c.fillRect(3.1, -27.5, 2.4, 2.4);
    // усы
    c.strokeStyle = 'rgba(31,48,32,0.75)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(-9.5, -19.5); c.lineTo(-4, -19);
    c.moveTo(9.5, -19.5); c.lineTo(4, -19);
    c.stroke();
    c.restore();
  }

  function drawEgg(c, x, y, wobble, cracked) {
    c.save();
    c.translate(x, y);
    c.rotate(Math.sin(wobble) * 0.25);
    if (cracked) {
      // разбитое яйцо: куски скорлупы
      c.fillStyle = COLORS.cream;
      c.beginPath(); c.moveTo(-5, 1); c.lineTo(-2.5, -3); c.lineTo(0, 1); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(0.5, 1); c.lineTo(3, -4); c.lineTo(5, 1); c.closePath(); c.fill();
      c.strokeStyle = COLORS.ink; c.lineWidth = 1;
      c.beginPath(); c.moveTo(-5, 1); c.lineTo(5, 1); c.stroke();
    } else {
      c.fillStyle = COLORS.cream;
      c.beginPath();
      c.ellipse(0, 0, 3.6, 4.8, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = COLORS.ink;
      c.lineWidth = 1.2;
      c.stroke();
      c.fillStyle = 'rgba(31,48,32,0.35)';
      c.fillRect(-1.2, 0.5, 1.6, 2.6);
      c.fillStyle = COLORS.bg;
      c.fillRect(-1.6, -2.6, 1.2, 1.4);
    }
    c.restore();
  }

  function drawChick(c, ch) {
    const bob = Math.sin(ch.wob) * 1.5;
    c.save();
    c.translate(ch.x, ch.y - 5 + bob * 0.4);
    if (ch.dir < 0) c.scale(-1, 1);
    // тело
    c.fillStyle = COLORS.cream;
    c.beginPath();
    c.ellipse(0, 0, 4.5, 4, 0, 0, Math.PI * 2);
    c.fill();
    // голова+клюв
    c.fillStyle = COLORS.cream;
    c.beginPath(); c.ellipse(3.4, -3.4, 2.8, 2.4, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = COLORS.accent;
    c.beginPath(); c.moveTo(5.6, -3.6); c.lineTo(8.2, -2.9); c.lineTo(5.6, -2.2); c.closePath(); c.fill();
    // глаз
    c.fillStyle = COLORS.ink;
    c.fillRect(3.6, -4.2, 1.4, 1.4);
    // лапки
    c.fillRect(-2.2, 3.2, 1.4, 2);
    c.fillRect(1.6, 3.2, 1.4, 2);
    c.restore();
  }

  function drawHeart(c, x, y, fill) {
    const hw = 5, hh = 4.5;
    c.save();
    c.translate(x, y);
    const path = new Path2D();
    path.moveTo(0, 2);
    path.bezierCurveTo(-1.5, -1.2, -6, -0.4, -6, 2.4);
    path.bezierCurveTo(-6, 5.4, -1.4, 7.4, 0, 9.4);
    path.bezierCurveTo(1.4, 7.4, 6, 5.4, 6, 2.4);
    path.bezierCurveTo(6, -0.4, 1.5, -1.2, 0, 2);
    c.fillStyle = 'rgba(31,48,32,0.28)';
    c.fill(path);
    c.save();
    c.beginPath();
    c.rect(-7, -2.4 + (1 - fill) * 12, 14, 12 * fill + 2);
    c.clip();
    c.fillStyle = fill > 0.02 ? '#e8c94a' : 'rgba(31,48,32,0.0)';
    c.fill(path);
    c.restore();
    c.strokeStyle = COLORS.ink;
    c.lineWidth = 1.6;
    c.stroke(path);
    c.restore();
  }

  function drawBubble(c) {
    const b = state.bubble;
    if (!b) return;
    const a = clamp(b.life / b.max, 0, 1);
    const x = clamp(state.wolf.x, 84, W - 84);
    const y = GROUND_Y - 64;
    c.save();
    c.globalAlpha = a;
    c.font = '8px "Press Start 2P", monospace';
    const w = c.measureText(b.text).width + 16;
    const h = 18;
    c.fillStyle = COLORS.light;
    roundRect(c, x - w / 2, y - h, w, h, 6);
    c.fill();
    c.strokeStyle = COLORS.ink;
    c.lineWidth = 1.5;
    c.stroke();
    // хвостик
    c.beginPath();
    c.moveTo(x - 4, y);
    c.lineTo(x + 1, y);
    c.lineTo(x - 2, y + 6);
    c.closePath();
    c.fillStyle = COLORS.light;
    c.fill();
    c.strokeStyle = COLORS.ink;
    c.beginPath(); c.moveTo(x - 3.4, y); c.lineTo(x - 2, y + 5); c.lineTo(x + 0.4, y); c.stroke();
    c.fillStyle = COLORS.ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(b.text, x, y - h / 2 + 1);
    c.restore();
  }

  function drawHudInCanvas(c) {
    // счёт слева
    c.save();
    c.font = '7px "Press Start 2P", monospace';
    c.fillStyle = COLORS.ink;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText('СЧЁТ ' + String(state.score).padStart(3, '0'), 6, 6);
    // половина — мигающий значок
    if (state.hare.visible && Math.floor(state.blink * 5) % 2 === 0) {
      c.fillText('½', 6, 18);
    } else {
      c.fillText(' ', 6, 18);
    }
    // сердца справа
    for (let i = 0; i < 3; i++) {
      const fill = clamp(state.lives - i, 0, 1);
      drawHeart(c, W - 14 - i * 15, 5, fill);
    }
    c.restore();
  }

  function render() {
    const c = ctx;
    const t = timeNow();

    c.save();
    // тряска
    if (state.shake > 0.2) {
      const m = state.shake;
      c.translate(rand(-m, m) * 0.6, rand(-m, m) * 0.6);
    }

    // фон
    c.drawImage(bgCanvas, 0, 0);

    // дома и доски
    drawHouse(c);
    drawHare(c);

    // яйца
    for (const egg of state.eggs) {
      const pos = slopePos(egg.slope, egg.t);
      drawEgg(c, pos.x, pos.y, egg.wobble, false);
    }

    // цыплята
    for (const ch of state.chicks) drawChick(c, ch);

    // волк
    drawWolf(c);

    // частицы
    for (const p of state.particles) {
      c.globalAlpha = clamp(p.life / p.max, 0, 1);
      c.fillStyle = p.color;
      c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    c.globalAlpha = 1;

    // выноски
    for (const p of state.popups) {
      const a = clamp(p.life / p.max, 0, 1);
      c.globalAlpha = a;
      c.font = p.size + 'px "Press Start 2P", monospace';
      c.textAlign = 'center';
      c.fillStyle = COLORS.ink;
      c.fillText(p.text, p.x, p.y);
    }
    c.globalAlpha = 1;

    // реплика
    drawBubble(c);

    // HUD
    drawHudInCanvas(c);

    // вспышка при пропуске
    if (state.flash > 0) {
      c.globalAlpha = clamp(state.flash / 0.22, 0, 1) * 0.32;
      c.fillStyle = '#fff';
      c.fillRect(0, 0, W, H);
      c.globalAlpha = 1;
    }

    c.restore();

    // время показа оценки в DOM
    if (state.mode === 'playing' || state.mode === 'paused') {
      syncHud();
    }
  }

  /* ---------------- Время ---------------- */
  let rafId = 0;
  let lastTs = 0;
  function now() { return performance.now() / 1000; }
  function timeNow() { return performance.now() / 1000; }

  function loop(ts) {
    rafId = requestAnimationFrame(loop);
    if (!lastTs) lastTs = ts;
    const dt = Math.min((ts - lastTs) / 1000, 0.05);
    lastTs = ts;
    if (state.mode === 'playing') update(dt);
    else if (state.mode === 'over') {
      // продолжить анимацию после конца игры
      state.time += dt;
      if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 26);
      if (state.flash > 0) state.flash -= dt;
      for (const p of state.particles) {
        p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 220 * dt;
      }
      state.particles = state.particles.filter(p => p.life > 0);
      for (const p of state.popups) { p.life -= dt; p.y -= 26 * dt; }
      state.popups = state.popups.filter(p => p.life > 0);
      for (const ch of state.chicks) { ch.life -= dt; ch.x += ch.dir * 46 * dt; ch.wob += dt * 9; }
      state.chicks = state.chicks.filter(ch => ch.life > 0 && ch.x > -20 && ch.x < W + 20);
      if (state.bubble) { state.bubble.life -= dt; if (state.bubble.life <= 0) state.bubble = null; }
      if (state.overTimer > 0) {
        state.overTimer -= dt;
        if (state.overTimer <= 0) scheduleGameOverOverlay();
      }
    } else if (state.mode === 'title') {
      // мягкая анимация за карточкой меню
      state.blink += dt;
      state.hare.bob += dt * 6;
      state.wolf.walk += dt * 0.4;
    }
    render();
  }

  /* ---------------- HUD ---------------- */
  function syncHud() {
    hudScore.textContent = String(state.score);
    hudBest.textContent = String(state.best);
  }

  /* ---------------- Ввод ---------------- */
  function setModeButtons() {
    modeA.classList.toggle('active', state.gameMode === 'a');
    modeB.classList.toggle('active', state.gameMode === 'b');
  }
  setModeButtons();

  function selectGameMode(m) {
    state.gameMode = m;
    store.set('nuPogodi_mode', m);
    setModeButtons();
  }

  modeA.addEventListener('click', () => selectGameMode('a'));
  modeB.addEventListener('click', () => selectGameMode('b'));

  function pressStart() {
    if (state.mode === 'playing') return;
    startGame();
  }

  startBtn.addEventListener('click', pressStart);
  restartBtn.addEventListener('click', () => { if (state.mode === 'over' || state.mode === 'done') startGame(); });
  resumeBtn.addEventListener('click', resumeGame);
  quitBtn.addEventListener('click', toTitle);
  menuBtn.addEventListener('click', toTitle);
  pauseBtn.addEventListener('click', () => {
    if (state.mode === 'playing') pauseGame();
    else if (state.mode === 'paused') resumeGame();
  });
  soundBtn.addEventListener('click', () => {
    audio.muted = !audio.muted;
    soundBtn.textContent = audio.muted ? '🔇' : '🔊';
  });

  /* --- Клавиатура --- */
  window.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'ф' || k === 'Ф') { input.left = true; e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D' || k === 'в' || k === 'В') { input.right = true; e.preventDefault(); }
    else if (k === ' ' || k === 'Enter') {
      e.preventDefault();
      audio.ensure();
      if (state.mode === 'title') pressStart();
      else if (state.mode === 'over' || state.mode === 'done') startGame();
      else if (state.mode === 'paused') resumeGame();
    } else if (k === 'p' || k === 'P' || k === 'Escape' || k === 'з' || k === 'З') {
      if (state.mode === 'playing') pauseGame();
      else if (state.mode === 'paused') resumeGame();
    } else if (k === 'm' || k === 'M' || k === 'ь' || k === 'Ь') {
      audio.muted = !audio.muted;
      soundBtn.textContent = audio.muted ? '🔇' : '🔊';
    }
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'ф' || k === 'Ф') input.left = false;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D' || k === 'в' || k === 'В') input.right = false;
  });

  /* --- Захват canvas --- */
  function pointerToLogical(clientX) {
    const rect = canvas.getBoundingClientRect();
    return (clientX - rect.left) / rect.width * W;
  }

  canvas.addEventListener('pointerdown', (e) => {
    audio.ensure();
    if (state.mode === 'title') { pressStart(); return; }
    if (state.mode !== 'playing') return;
    input.drag = true;
    input.dragX = pointerToLogical(e.clientX);
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!input.drag) return;
    input.dragX = pointerToLogical(e.clientX);
    e.preventDefault();
  });
  const endDrag = () => { input.drag = false; input.dragX = null; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  /* --- Кнопки направления --- */
  function holdBtn(btn, setFlag) {
    const on = (e) => {
      e.preventDefault();
      audio.ensure();
      setFlag(true);
      btn.classList.add('held');
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    };
    const off = (e) => {
      e.preventDefault();
      setFlag(false);
      btn.classList.remove('held');
    };
    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('lostpointercapture', off);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  holdBtn(btnLeft, v => { input.left = v; });
  holdBtn(btnRight, v => { input.right = v; });

  /* --- Запрет прокрутки / зум на экране --- */
  const frame = document.getElementById('frame');
  frame.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => {
    if (e.target.closest('#frame')) e.preventDefault();
  });

  /* --- Автопауза при потере вкладки --- */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.mode === 'playing') pauseGame();
  });

  /* ---------------- Управление заголовком ---------------- */
  function setupAttractScene() {
    // в меню — спокойная сцена за карточкой
    resetGame();
    state.mode = 'title';
    state.hare.visible = true;
    state.hare.peekT = 0.0001; // сразу скрывается и начнёт просто наблюдать
    state.hare.nextPeek = 2.2;
  }

  setupAttractScene();
  syncHud();
  requestAnimationFrame(loop);

  /* Автозапуск (для демонстрации и проверки) */
  if (new URLSearchParams(location.search).has('autoplay') || location.hash.indexOf('autoplay') !== -1) {
    setTimeout(() => startGame(), 60);
  }


/* конец */
})();
