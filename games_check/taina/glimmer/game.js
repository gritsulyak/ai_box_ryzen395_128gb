'use strict';
/* OCTOPUS — a fan remake of the 1981 Nintendo Game & Watch (Wide Screen).
   Dive from the boat, grab treasure from the chest, dodge the octopus.
   +10 per gem, +30 for returning to the boat, 3 divers, extra diver at 200/500. */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

const W = 320, H = 240;
const BOAT = { x: 160, y: 34 };          // boat deck / diver start
const CHEST = { x: 48, y: 208 };         // treasure chest, bottom-left
const OCTO = { x: 262, y: 212 };         // octopus head, bottom-right

const PAL = {
  lcd:   { bg:'#a8c09a', bg2:'#9db68c', dark:'#1c2b1c', mid:'#5d7a4e', light:'#d6e4c6',
           sand:'#8fa67d', water:'#a8c09a', diver:'#1c2b1c', suit:'#5d7a4e', gem:'#1c2b1c',
           octo:'#1c2b1c', octoLight:'#6d8a5e', ink:'#1c2b1c', boat:'#1c2b1c', chest:'#1c2b1c', red:'#1c2b1c', gold:'#1c2b1c' },
  color: { bg:'#7ed0f2', bg2:'#4db2e8', dark:'#12324a', mid:'#2a7db0', light:'#cfeefb',
           sand:'#f2d38a', water:'#7ed0f2', diver:'#12324a', suit:'#e8452c', gem:'#ffd93b',
           octo:'#8b4fd8', octoLight:'#b48cf0', ink:'#1a1030', boat:'#e8452c', chest:'#8a5a2a', red:'#e8452c', gold:'#ffd93b' }
};
let colorMode = false;
const pal = () => PAL[colorMode ? 'color' : 'lcd'];

/* ---------------- state ---------------- */
let state = 'title';            // title | playing | paused | gameover | clock
let mode = 'A';                 // 'A' slow | 'B' fast
let lastMode = 'A';
let score = 0, hiScore = 0, lives = 3, level = 1;
try { hiScore = parseInt(localStorage.getItem('octopus_hi') || '0', 10) || 0; } catch (e) { hiScore = 0; }
let time = 0, elapsed = 0;
let restored200 = false, restored500 = false;
let banner = null;              // {text, until}
let soundOn = true;
let dying = 0;                  // >0 while diver is "grabbed"
let respawnAt = 0;
let gemTimer = 0.4, inkTimer = 5, fishTimer = 3, bubbleTimer = 0.2;
let floaters = [];              // floating score text
let bubbles = [], gems = [], inks = [], fishes = [];

const diver = { x: BOAT.x, y: 52, frame: 0, anim: 0, carried: 0, invuln: 0, facing: 1 };
const input = { left:false, right:false, up:false, down:false };

function tentacle(i, count) {
  // Fan of arms from the head, pointing up and to the left.
  const spread = [-2.65, -2.3, -1.95, -1.6, -1.25, -0.95];
  return {
    angle: spread[i % spread.length],
    baseAngle: spread[i % spread.length],
    reach: 70 + Math.random() * 60,
    target: 70 + Math.random() * 60,
    phase: Math.random() * Math.PI * 2,
    waveSpeed: 1.6 + Math.random() * 1.2,
    amp: 14 + Math.random() * 12,
    curve: (Math.random() - 0.5) * 0.6,
    retarget: 1.2 + Math.random() * 1.6,
    points: []
  };
}
let tentacles = [tentacle(0), tentacle(1), tentacle(2), tentacle(3), tentacle(4)];
function buildTentacles() {
  const n = mode === 'B' ? 6 : 5;
  tentacles = Array.from({ length: n }, (_, i) => tentacle(i, n));
}

function speedFactor() {
  return (mode === 'B' ? 1.35 : 1) * (1 + (level - 1) * 0.13);
}
function diverSpeed() {
  return (mode === 'B' ? 108 : 94) * (1 - 0.07 * diver.carried) * Math.min(speedFactor(), 1.5) ** 0.3;
}

/* ---------------- audio (tiny beeper) ---------------- */
let actx = null;
function audio() {
  if (!soundOn) return null;
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function beep(freq, dur, type, vol, slideTo, delay) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + (delay || 0);
  const o = a.createOscillator(), g = a.createGain();
  o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 20), t + dur);
  g.gain.setValueAtTime(vol || 0.06, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  bubble() { beep(300 + Math.random() * 200, 0.08, 'sine', 0.03, 700); },
  pickup() { beep(880, 0.07, 'square', 0.05); beep(1320, 0.1, 'square', 0.05, null, 0.07); },
  deposit() { [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.11, 'square', 0.06, null, i * 0.09)); },
  hit() { beep(220, 0.35, 'sawtooth', 0.09, 55); },
  extra() { [659, 784, 1046, 1318].forEach((f, i) => beep(f, 0.12, 'square', 0.06, null, i * 0.1)); },
  start() { [392, 523, 659].forEach((f, i) => beep(f, 0.1, 'square', 0.05, null, i * 0.08)); },
  over() { [659, 523, 392, 262].forEach((f, i) => beep(f, 0.22, 'triangle', 0.07, null, i * 0.18)); },
  ink() { beep(160, 0.2, 'sawtooth', 0.05, 90); }
};

/* ---------------- helpers ---------------- */
function rect(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function circle(x, y, r, c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function line(x1, y1, x2, y2, w, c) {
  ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}
function text(str, x, y, size, c, align) {
  ctx.fillStyle = c || pal().dark;
  ctx.font = 'bold ' + size + 'px "Courier New", monospace';
  ctx.textAlign = align || 'left'; ctx.textBaseline = 'top';
  ctx.fillText(str, x, y);
}
function distSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function showBanner(t) { banner = { text: t, until: time + 2.2 }; }
function addFloater(x, y, t) { floaters.push({ x, y, text: t, life: 1.1 }); }

/* ---------------- game flow ---------------- */
function startGame(m) {
  mode = m; lastMode = m;
  score = 0; lives = 3; level = 1; restored200 = restored500 = false;
  diver.x = BOAT.x; diver.y = 52; diver.carried = 0; diver.invuln = 1.2; diver.facing = 1;
  gems = []; inks = []; bubbles = []; floaters = []; dying = 0;
  gemTimer = 0.4; inkTimer = mode === 'B' ? 3.5 : 6; fishTimer = 3;
  buildTentacles();
  state = 'playing'; elapsed = 0;
  document.getElementById('modeLabel').textContent = 'MODE: ' + m;
  sfx.start();
}
function gameOver() {
  state = 'gameover';
  if (score > hiScore) {
    hiScore = score;
    try { localStorage.setItem('octopus_hi', String(hiScore)); } catch (e) {}
  }
  sfx.over();
}
function hitDiver() {
  if (diver.invuln > 0 || dying > 0) return;
  lives--; diver.carried = 0; dying = 1.0; respawnAt = time + 1.0;
  for (let i = 0; i < 8; i++) bubbles.push({ x: diver.x, y: diver.y, vy: -30 - Math.random() * 30, wob: Math.random() * 6 });
  sfx.hit();
  if (lives <= 0) { dying = 1.4; respawnAt = time + 1.4; }
}
function deposit() {
  if (diver.carried <= 0) return;
  score += 30;
  addFloater(BOAT.x, 46, '+30 RETURN!');
  showBanner('TREASURE DELIVERED! +30');
  diver.carried = 0;
  checkBonuses();
  sfx.deposit();
}
function checkBonuses() {
  const newLevel = Math.min(8, 1 + Math.floor(score / 100));
  if (newLevel > level) { level = newLevel; showBanner('LEVEL ' + level + ' — FASTER!'); }
  if (!restored200 && score >= 200) { restored200 = true; lives = 3; showBanner('200 PTS — EXTRA DIVERS!'); sfx.extra(); }
  else if (!restored500 && score >= 500) { restored500 = true; lives = 3; showBanner('500 PTS — EXTRA DIVERS!'); sfx.extra(); }
}

/* ---------------- update ---------------- */
function updateTentacle(t, dt) {
  t.retarget -= dt;
  if (t.retarget <= 0) {
    t.target = 60 + Math.random() * (mode === 'B' ? 150 : 130) * Math.min(1 + (level - 1) * 0.08, 1.4);
    t.retarget = (1.6 + Math.random() * 1.8) / speedFactor();
    t.curve = (Math.random() - 0.5) * 0.7;
  }
  t.reach += (t.target - t.reach) * Math.min(1, dt * (1.4 * speedFactor()));
  const pts = [];
  const N = 6;
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    const ang = t.baseAngle + t.curve * k + Math.sin(time * t.waveSpeed * speedFactor() + t.phase + k * 2.4) * 0.22;
    const r = t.reach * k + Math.sin(time * 2.2 + t.phase + k * 4) * t.amp * k * 0.35;
    pts.push({ x: OCTO.x + Math.cos(ang) * r, y: OCTO.y - 8 + Math.sin(ang) * r });
  }
  t.points = pts;
}
function spawnInk() {
  const n = (level >= 4 || mode === 'B') ? 2 : 1;
  for (let i = 0; i < n; i++) inks.push({ x: OCTO.x - 14 - i * 8, y: OCTO.y - 24, vx: -38 - Math.random() * 22, vy: -68 - Math.random() * 22, life: 4 });
  sfx.ink();
}
function update(dt) {
  time += dt;
  tentacles.forEach(t => updateTentacle(t, dt));
  // ambient life runs in every state
  bubbleTimer -= dt;
  if (bubbleTimer <= 0) {
    bubbleTimer = 0.25;
    bubbles.push({ x: diver.x + (Math.random() * 6 - 3), y: diver.y - 9, vy: -38, wob: Math.random() * 6 });
    if (state !== 'playing') bubbles.push({ x: CHEST.x + (Math.random() * 16 - 8), y: CHEST.y - 14, vy: -26, wob: Math.random() * 6 });
    if (Math.random() < 0.5) sfx.bubble();
  }
  bubbles = bubbles.filter(b => { b.y += b.vy * dt; b.x += Math.sin(time * 4 + b.wob) * 8 * dt; return b.y > 28; });
  fishTimer -= dt;
  if (fishTimer <= 0) {
    fishTimer = 4 + Math.random() * 4;
    const dir = Math.random() < 0.5 ? 1 : -1;
    fishes.push({ x: dir > 0 ? -18 : W + 18, y: 80 + Math.random() * 95, vx: dir * (26 + Math.random() * 22), dir });
  }
  fishes = fishes.filter(f => { f.x += f.vx * dt; return f.x > -25 && f.x < W + 25; });
  floaters.forEach(f => { f.y -= 14 * dt; f.life -= dt; });
  floaters = floaters.filter(f => f.life > 0);
  if (banner && time > banner.until) banner = null;

  if (state !== 'playing') return;
  elapsed += dt;
  if (diver.invuln > 0) diver.invuln -= dt;

  if (dying > 0) {
    dying -= dt;
    if (dying <= 0) {
      if (lives <= 0) gameOver();
      else { diver.x = BOAT.x; diver.y = 52; diver.carried = 0; diver.invuln = 1.5; }
    }
    return;
  }

  // --- diver movement ---
  const sp = diverSpeed() * dt;
  if (input.left)  { diver.x -= sp; diver.facing = -1; }
  if (input.right) { diver.x += sp; diver.facing = 1; }
  if (input.up)    diver.y -= sp;
  if (input.down)  diver.y += sp;
  diver.x = Math.max(13, Math.min(W - 13, diver.x));
  diver.y = Math.max(48, Math.min(224, diver.y));
  diver.anim += dt * (input.left || input.right || input.up || input.down ? 10 : 3);
  diver.frame = Math.floor(diver.anim) % 2;

  // --- return to boat ---
  if (diver.y < 56 && Math.abs(diver.x - BOAT.x) < 52 && diver.carried > 0) deposit();

  // --- gems ---
  gemTimer -= dt;
  if (gemTimer <= 0) {
    gemTimer = 1.1;
    if (gems.length < 3) gems.push({ x: CHEST.x + (Math.random() * 26 - 13), y: CHEST.y - 20 - Math.random() * 12, phase: Math.random() * 6 });
  }
  gems = gems.filter(g => {
    const gy = g.y + Math.sin(time * 3 + g.phase) * 2;
    if (Math.hypot(diver.x - g.x, diver.y - gy) < 12 && diver.carried < 3) {
      diver.carried++; score += 10; addFloater(g.x, gy - 10, '+10'); checkBonuses(); sfx.pickup();
      return false;
    }
    return true;
  });

  // --- ink ---
  if (level >= 2 || mode === 'B') {
    inkTimer -= dt;
    if (inkTimer <= 0) { inkTimer = Math.max(3.2, 6.5 - level * 0.4) / speedFactor(); spawnInk(); }
  }
  inks = inks.filter(ink => {
    ink.x += ink.vx * dt; ink.y += ink.vy * dt; ink.life -= dt;
    if (Math.hypot(diver.x - ink.x, diver.y - ink.y) < 11) { hitDiver(); return false; }
    return ink.life > 0 && ink.y > 24 && ink.x > 8;
  });

  // --- tentacle collision ---
  if (diver.invuln <= 0) {
    for (const t of tentacles) {
      for (let i = 0; i < t.points.length - 1; i++) {
        if (distSeg(diver.x, diver.y, t.points[i].x, t.points[i].y, t.points[i + 1].x, t.points[i + 1].y) < 13) { hitDiver(); break; }
      }
      if (dying > 0) break;
    }
  }
}

/* ---------------- drawing ---------------- */
function drawWater() {
  const p = pal();
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, p.bg); g.addColorStop(1, p.bg2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (!colorMode) {
    ctx.strokeStyle = p.light; ctx.lineWidth = 1;
    for (let y = 62; y < 210; y += 26) {
      ctx.beginPath();
      for (let x = 8; x < W; x += 16) { const yy = y + Math.sin(time * 1.5 + x * 0.05) * 1.5; x === 8 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy); }
      ctx.stroke();
    }
  }
  // sand
  rect(0, 222, W, 18, p.sand);
  rect(0, 222, W, 2, p.dark);
  if (colorMode) { rect(0, 230, W, 2, 'rgba(0,0,0,.15)'); rect(40, 230, 10, 2, '#d9b25c'); rect(200, 233, 14, 2, '#d9b25c'); }
  // seaweed
  const sway = Math.sin(time * 1.6) * 3;
  ctx.strokeStyle = p.mid; ctx.lineWidth = 3; ctx.lineCap = 'round';
  [[18, 222], [28, 222], [296, 222]].forEach(([x, y], i) => {
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + sway * (i + 1), y - 18, x + sway * 2 * (i + 1), y - 34 - i * 4); ctx.stroke();
  });
}
function drawBoat() {
  const p = pal(), x = BOAT.x, y = BOAT.y;
  // waiting divers on deck (lives remaining)
  for (let i = 0; i < lives; i++) {
    const dx = x - 34 + i * 12;
    circle(dx, y - 6, 4, p.dark);
    rect(dx - 2, y - 4, 4, 4, p.dark);
    circle(dx, y - 6, 1.4, p.bg);
  }
  // hull
  ctx.fillStyle = p.boat;
  ctx.beginPath(); ctx.moveTo(x - 46, y + 4); ctx.lineTo(x + 46, y + 4); ctx.lineTo(x + 34, y + 16); ctx.lineTo(x - 34, y + 16); ctx.closePath(); ctx.fill();
  rect(x - 46, y + 4, 92, 2, p.light);
  // cabin + mast + flag
  rect(x - 14, y - 12, 28, 12, p.boat);
  rect(x - 12, y - 10, 5, 5, p.light); rect(x + 4, y - 10, 5, 5, p.light);
  line(x, y - 12, x, y - 26, 2, p.dark);
  ctx.fillStyle = p.red; ctx.beginPath(); ctx.moveTo(x, y - 26); ctx.lineTo(x + 12, y - 22); ctx.lineTo(x, y - 18); ctx.closePath(); ctx.fill();
  // bobbing
  const bob = Math.sin(time * 1.8) * 1.5;
  rect(x - 52, y + 15 + bob, 4, 4, p.mid); rect(x + 48, y + 15 - bob, 4, 4, p.mid);
}
function drawChest() {
  const p = pal(), x = CHEST.x, y = CHEST.y;
  rect(x - 14, y - 12, 28, 14, p.chest);
  ctx.fillStyle = p.chest;
  ctx.beginPath(); ctx.moveTo(x - 14, y - 12); ctx.quadraticCurveTo(x, y - 24, x + 14, y - 12); ctx.closePath(); ctx.fill();
  rect(x - 14, y - 13, 28, 2, p.light);
  rect(x - 14, y + 1, 28, 2, p.light);
  rect(x - 3, y - 12, 6, 8, p.gold); rect(x - 1, y - 8, 2, 2, p.dark);
  // sparkles
  if (Math.sin(time * 4) > 0.5) { rect(x - 20, y - 22, 2, 2, p.gold); rect(x + 18, y - 18, 2, 2, p.gold); }
}
function drawGem(g) {
  const p = pal(), y = g.y + Math.sin(time * 3 + g.phase) * 2;
  ctx.fillStyle = p.gem;
  ctx.beginPath(); ctx.moveTo(g.x, y - 6); ctx.lineTo(g.x + 5, y); ctx.lineTo(g.x, y + 6); ctx.lineTo(g.x - 5, y); ctx.closePath(); ctx.fill();
  if (colorMode) { rect(g.x - 2, y - 3, 2, 2, '#fff'); rect(g.x + 1, y + 1, 2, 2, '#e8a91c'); }
  else rect(g.x - 2, y - 3, 2, 2, p.bg);
}
function drawDiver() {
  if (dying > 0) return;
  if (diver.invuln > 0 && Math.floor(time * 10) % 2 === 0) ctx.globalAlpha = 0.35; // blink
  const p = pal(), x = Math.round(diver.x), y = Math.round(diver.y), f = diver.frame;
  // fins
  rect(x - 8 + (f ? 1 : 0), y + 5, 5, 3, p.dark);
  rect(x + 3 - (f ? 1 : 0), y + 5, 5, 3, p.dark);
  // legs / body
  rect(x - 4, y + 1, 8, 5, p.suit);
  rect(x - 3, y + 6, 2, 4, p.dark); rect(x + 1, y + 6, 2, 4, p.dark);
  // oxygen tank
  rect(x - 7, y - 3, 3, 7, p.mid);
  // helmet
  circle(x, y - 5, 7, p.dark);
  rect(x - 6, y - 8, 12, 6, p.dark);
  rect(x - 4, y - 7, 8, 5, colorMode ? '#bfe9ff' : p.bg);
  // face + eyes (look toward facing)
  rect(x - 3 + diver.facing, y - 6, 2, 2, p.dark);
  rect(x + 1 + diver.facing, y - 6, 2, 2, p.dark);
  // carried treasure
  for (let i = 0; i < diver.carried; i++) {
    ctx.fillStyle = p.gold;
    const gx = x - 5 + i * 5, gy = y - 15;
    ctx.beginPath(); ctx.moveTo(gx, gy - 3); ctx.lineTo(gx + 2.5, gy); ctx.lineTo(gx, gy + 3); ctx.lineTo(gx - 2.5, gy); ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawOctopus() {
  const p = pal();
  tentacles.forEach(t => {
    if (!t.points.length) return;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = p.octo; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); t.points.forEach((pt, i) => i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)); ctx.stroke();
    ctx.strokeStyle = p.octoLight; ctx.lineWidth = 4;
    ctx.beginPath(); t.points.forEach((pt, i) => i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)); ctx.stroke();
    // suckers on the tip half
    ctx.fillStyle = colorMode ? '#fff' : p.bg;
    t.points.slice(3).forEach(pt => circle(pt.x, pt.y, 1.6, ctx.fillStyle));
  });
  // head
  ctx.fillStyle = p.octo;
  ctx.beginPath(); ctx.ellipse(OCTO.x, OCTO.y - 4, 26, 18, 0, Math.PI, 0); ctx.fill();
  rect(OCTO.x - 26, OCTO.y - 6, 52, 10, p.octo);
  // eyes
  [[-10, -10], [10, -10]].forEach(([dx, dy]) => {
    circle(OCTO.x + dx, OCTO.y + dy, 6, colorMode ? '#fff' : p.bg);
    circle(OCTO.x + dx + (dying > 0 ? 0 : Math.sin(time * 1.2) * 1.2), OCTO.y + dy, 2.6, p.dark);
  });
  // mouth + spots
  ctx.strokeStyle = p.dark; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(OCTO.x - 8, OCTO.y + 2);
  ctx.quadraticCurveTo(OCTO.x, OCTO.y + 6 + Math.sin(time * 3) * 1, OCTO.x + 8, OCTO.y + 2); ctx.stroke();
  ctx.fillStyle = p.octoLight;
  [[-16, -2], [0, -16], [17, -1]].forEach(([dx, dy]) => circle(OCTO.x + dx, OCTO.y + dy, 2.4, p.octoLight));
}
function drawBubblesAndMisc() {
  const p = pal();
  ctx.strokeStyle = p.mid; ctx.lineWidth = 1;
  bubbles.forEach(b => { ctx.beginPath(); ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2); ctx.stroke(); });
  fishes.forEach(f => {
    ctx.fillStyle = p.mid;
    ctx.beginPath(); ctx.ellipse(f.x, f.y, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(f.x - f.dir * 8, f.y); ctx.lineTo(f.x - f.dir * 13, f.y - 4); ctx.lineTo(f.x - f.dir * 13, f.y + 4); ctx.closePath(); ctx.fill();
    circle(f.x + f.dir * 4, f.y - 1, 1.2, p.dark);
  });
  inks.forEach(ink => {
    ctx.fillStyle = p.ink;
    ctx.beginPath(); ctx.arc(ink.x, ink.y, 5.5 + Math.sin(time * 10 + ink.x) * 1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = colorMode ? 'rgba(255,255,255,.25)' : p.bg;
    ctx.beginPath(); ctx.arc(ink.x - 1.5, ink.y - 1.5, 1.6, 0, Math.PI * 2); ctx.fill();
  });
}
function drawHUD() {
  const p = pal();
  // top bar
  rect(0, 0, W, 18, p.dark);
  text('SCORE ' + String(score).padStart(4, '0'), 6, 4, 11, colorMode ? '#ffe97a' : p.bg);
  text('HI ' + String(hiScore).padStart(4, '0'), 108, 4, 11, colorMode ? '#7ed0f2' : p.bg);
  text('LV ' + level, 186, 4, 11, colorMode ? '#7ed0f2' : p.bg);
  text('GAME ' + mode, 222, 4, 11, colorMode ? '#ff9d8a' : p.bg);
  // lives as helmets
  for (let i = 0; i < 3; i++) {
    const x = 276 + i * 14, y = 9;
    ctx.fillStyle = i < lives ? (colorMode ? '#ffd93b' : p.bg) : (colorMode ? 'rgba(255,255,255,.25)' : p.mid);
    ctx.beginPath(); ctx.arc(x, y, 5, Math.PI, 0); ctx.fill();
    rect(x - 5, y, 10, 2, ctx.fillStyle);
  }
  if (banner) text('★ ' + banner.text + ' ★', W / 2, 30, 12, p.dark, 'center');
  floaters.forEach(f => text(f.text, f.x, f.y, 10, p.dark, 'center'));
  if (dying > 0 && lives > 0) text('OOPS! −1 DIVER', W / 2, 110, 12, p.dark, 'center');
}
function drawTitle() {
  const p = pal();
  text('OCTOPUS', W / 2, 52, 34, p.dark, 'center');
  text('G A M E   &   W A T C H', W / 2, 96, 12, p.dark, 'center');
  text('WIDE SCREEN  •  1981', W / 2, 114, 11, p.dark, 'center');
  text('Dive for treasure. Dodge the tentacles!', W / 2, 150, 11, p.dark, 'center');
  text('PRESS ENTER  or  GAME A / GAME B', W / 2, 184, 12, p.dark, 'center');
  text('A = slow   •   B = fast + ink', W / 2, 202, 11, p.dark, 'center');
  if (hiScore > 0) text('HI SCORE  ' + hiScore, W / 2, 218, 11, p.dark, 'center');
}
function drawGameOver() {
  const p = pal();
  rect(0, 92, W, 58, p.dark);
  text('GAME OVER', W / 2, 102, 22, colorMode ? '#ffe97a' : p.bg, 'center');
  text('SCORE  ' + score, W / 2, 132, 13, colorMode ? '#fff' : p.bg, 'center');
  text('HI SCORE  ' + hiScore, W / 2, 150, 11, colorMode ? '#7ed0f2' : p.bg, 'center');
  text('ENTER / START to play again', W / 2, 168, 11, p.dark, 'center');
}
function drawClock() {
  const p = pal();
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  text('CLOCK', W / 2, 42, 16, p.dark, 'center');
  text(pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()), W / 2, 78, 38, p.dark, 'center');
  text(['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'][d.getDay()], W / 2, 132, 13, p.dark, 'center');
  text(pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(), W / 2, 152, 12, p.dark, 'center');
  text('PRESS CLOCK to go back', W / 2, 200, 11, p.dark, 'center');
}
function draw() {
  drawWater();
  drawChest();
  gems.forEach(drawGem);
  if (state !== 'title') drawOctopus(); // keep the title screen readable
  drawBoat();
  drawBubblesAndMisc();
  if (state !== 'clock' && state !== 'title') drawDiver();
  if (state === 'title') drawTitle();
  else if (state === 'gameover') drawGameOver();
  else if (state === 'clock') drawClock();
  else {
    drawHUD();
    if (state === 'paused') {
      rect(0, 100, W, 40, pal().dark);
      text('⏸ PAUSED', W / 2, 112, 18, colorMode ? '#ffe97a' : pal().bg, 'center');
      text('ENTER / START to resume', W / 2, 134, 10, colorMode ? '#fff' : pal().bg, 'center');
    }
  }
  // LCD scanline grain (very subtle)
  if (!colorMode) {
    ctx.fillStyle = 'rgba(0,0,0,0.03)';
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
  }
}

/* ---------------- loop ---------------- */
let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.033);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* ---------------- input ---------------- */
const KEYMAP = {
  ArrowLeft: 'left', a: 'left', A: 'left',
  ArrowRight: 'right', d: 'right', D: 'right',
  ArrowUp: 'up', w: 'up', W: 'up',
  ArrowDown: 'down', s: 'down', S: 'down'
};
window.addEventListener('keydown', e => {
  if (KEYMAP[e.key]) { input[KEYMAP[e.key]] = true; e.preventDefault(); }
  else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (state === 'title' || state === 'gameover') startGame(lastMode);
    else if (state === 'playing') state = 'paused';
    else if (state === 'paused') state = 'playing';
    else if (state === 'clock') state = 'title';
  }
  else if (e.key === 'p' || e.key === 'P') { if (state === 'playing') state = 'paused'; else if (state === 'paused') state = 'playing'; }
  else if (e.key === '1') startGame('A');
  else if (e.key === '2') startGame('B');
  else if (e.key === 'c' || e.key === 'C') toggleClock();
  else if (e.key === 'm' || e.key === 'M') toggleSound();
});
window.addEventListener('keyup', e => { if (KEYMAP[e.key]) input[KEYMAP[e.key]] = false; });

function toggleSound() {
  soundOn = !soundOn;
  document.getElementById('soundLabel').textContent = soundOn ? 'SOUND ON' : 'SOUND OFF';
  document.getElementById('btnSound').style.opacity = soundOn ? '1' : '0.55';
  if (soundOn) sfx.start();
}
function toggleClock() { state = state === 'clock' ? 'title' : 'clock'; }
function toggleColor() {
  colorMode = !colorMode;
  document.getElementById('btnColor').innerHTML = colorMode ? 'COLOR<br><small>LCD</small>' : 'COLOR<br><small>ON</small>';
  document.getElementById('btnColor').style.background = colorMode ? 'linear-gradient(#3a9e4f,#2a7a3a)' : '';
}

document.getElementById('btnGameA').addEventListener('click', () => startGame('A'));
document.getElementById('btnGameB').addEventListener('click', () => startGame('B'));
document.getElementById('btnStart').addEventListener('click', () => {
  if (state === 'title' || state === 'gameover') startGame(lastMode);
  else if (state === 'playing') state = 'paused';
  else if (state === 'paused') state = 'playing';
  else if (state === 'clock') state = 'title';
});
document.getElementById('btnSound').addEventListener('click', toggleSound);
document.getElementById('btnClock').addEventListener('click', toggleClock);
document.getElementById('btnColor').addEventListener('click', toggleColor);

/* Test / deep-link helper: ?autostart=A or ?autostart=B */
try {
  const qs = new URLSearchParams(window.location.search);
  if (qs.get('autostart') === 'B') startGame('B');
  else if (qs.get('autostart') === 'A') startGame('A');
} catch (e) {}
window.OCTOPUS_DEBUG = { startGame, get state() { return state; }, get score() { return score; }, get lives() { return lives; }, diver, input };

document.querySelectorAll('.dpad-btn[data-dir]').forEach(btn => {
  const dir = btn.dataset.dir;
  const on = e => { e.preventDefault(); input[dir] = true; btn.classList.add('held'); audio(); };
  const off = e => { e.preventDefault(); input[dir] = false; btn.classList.remove('held'); };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off);
  btn.addEventListener('pointercancel', off);
});
