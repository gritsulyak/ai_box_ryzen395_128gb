/* =========================================================================
 * Mario — Level 1 · Mushroom Plains
 * -------------------------------------------------------------------------
 * A tiny 8-bit-style side-scrolling platformer in one vanilla JS file.
 * No assets: every sprite and the whole background are baked at load,
 * every note is synthesized. Dark-fantasy-free, trademark-clean fan tribute.
 *
 * Canvas is 256x240 (16px tiles, 15 rows), integer-scaled to the window.
 * ======================================================================== */
(function () {
'use strict';

/* ================= CONFIG ================================================ */
const TILE = 16, VIEW_W = 256, VIEW_H = 240, ROWS = 15, COLS = 16;
const GROUND_TOP = 13;            /* ground tiles occupy rows 13..14 */
const LEVEL_W = 108;              /* tiles */
const STEP = 1000 / 60;           /* fixed 60 Hz sim */
const JUMP_V = -5.2;
const WALK = 1.15;                /* top speed, px/frame */
const GRAV_RISE_HELD = 0.215;
const GRAV_RISE_FREE = 0.42;
const GRAV_FALL = 0.5;
const MAX_FALL = 2.6;
const PLAYER_SMALL_W = 14, PLAYER_SMALL_H = 16;
const PLAYER_BIG_W = 18, PLAYER_BIG_H = 32;
const TIME_LIMIT = 300;
const CAM_LEAD = 96;              /* camera offset: how far ahead of the player */

/* movement & physics */
const ACCEL_GROUND = 0.12, ACCEL_AIR = 0.075;
const FRICTION_IDLE_SPEED = 0.08, FRICTION_DECAY = 0.09, AIR_DRAG = 0.99;
const SKID_MIN_SPEED = 0.5, SKID_BOOST = 0.4, SKID_FRAMES = 12;
const VY_RELEASE_CUT = -1.2;
const RUN_FRAME_INTERVAL = 7, RUN_FRAME_COUNT = 3, RUN_MIN_SPEED = 0.2;

/* frame loop */
const MAX_FRAME_DELTA = 200;      /* max catch-up dt per frame, ms */

/* animation timing (frames) */
const QUESTION_ANIM_INTERVAL = 20, COIN_SPIN_INTERVAL = 6, COIN_BOB_INTERVAL = 14;
const ENEMY_ANIM_INTERVAL = 10, WING_FLAP_INTERVAL = 4, INVULN_BLINK_INTERVAL = 6;

/* enemies */
const ENEMY_SPEED_SHROOM = 0.4, ENEMY_SPEED_SHROOM_FAST = 0.45, ENEMY_SPEED_HOPPER = 0.35;
const HOPPER_JUMP_VY = -3.6, HOPPER_REST_BASE = 70, HOPPER_REST_JITTER = 50, HOPPER_SPEED_JUMP = 0.4, HOPPER_SPEED_WALK = 0.35;
const HOPPER_INIT_TIMER_BASE = 50, HOPPER_INIT_TIMER_JITTER = 40;
const STOMP_FEET_TOLERANCE = 5, STOMP_BOUNCE_VY = -3.6, STOMP_ANIM_FRAMES = 26;
const ENEMY_DEACTIVATE_Y = 280;

/* item mushroom */
const MUSHROOM_RISE_SPEED = 0.8, MUSHROOM_RISE_FRAMES = 22, MUSHROOM_SPEED = 0.5, MUSHROOM_ACCEL = 0.35, MUSHROOM_MAX_FALL = 2.5;
const MUSHROOM_GROUND_DROP = 16;

/* scoring */
const SCORE_BLOCK = 100, SCORE_HIDDEN_BLOCK = 50, SCORE_COIN = 100, SCORE_STOMP = 100, SCORE_HOPPER_STOMP = 200, SCORE_BIG_MUSHROOM = 1000;
const SCORE_FLAG_BASE = 400, SCORE_TIME_BONUS_PER_TICK = 10;
const ONE_UP_COIN_THRESHOLD = 100;

/* lives / timer / death */
const HURT_FRAMES = 40, INVULN_FRAMES = 70, HURT_VY = -3;
const DEATH_RISE_VY = -4.4, DEATH_GRAVITY = 0.32, DEATH_MAX_FALL = 3, DEATH_ANIM_FRAMES = 55;
const FALL_KILL_Y = 260, DEATH_KILL_Y = 275;
const TIME_TICK_EVERY = 60;      /* frames between TIME decrements (real seconds) */
const START_LIVES = 3;

/* flag */
const FLAG_SLIDE_SPEED = 2.4, FLAG_PLAYER_OFFSET = 3, FLAG_HALF_WIDTH = 4;
const FLAG_TOP_OFFSET = 6, FLAG_BOTTOM_MARGIN = 18, FLAG_END_TOLERANCE = 0.5;
const FLAG_POLE_TOP_ROWS = 2, FLAG_POLE_BASE_ROWS = 2;
const SPAWN_X = 24;
const ENEMY_PIT_DEAD = 99999;   /* sentinel: enemy eliminated, skip drawing/updating */

/* particles */
const PARTICLE_GRAVITY = 0.45;
const POOF_COUNT = 6, POOF_SPEED = 0.9, POOF_VY_OFFSET = 0.6, POOF_LIFE_BASE = 16, POOF_LIFE_STEP = 2;
const SPARKLE_COUNT = 5, SPARKLE_SPEED = 0.7, SPARKLE_VY_OFFSET = 0.8, SPARKLE_LIFE = 14;
const DEBRIS_COUNT = 3, DEBRIS_X_OFFSET = 4, DEBRIS_SPEED = 0.6, DEBRIS_VY = -2.6, DEBRIS_VY_STEP = 0.5, DEBRIS_LIFE = 34, DEBRIS_GRAVITY = 0.4;

/* music / audio plumbing */
const MUSIC_LOOKAHEAD = 0.25, MUSIC_STEP_SECONDS = 0.21, MUSIC_TIMER_MS = 60;
const TIME_WARN_THRESHOLD = 30;  /* HUD time turns danger-red below this */
const CAM_ACTIVATE_MARGIN = 80;   /* enemies activate this far outside the view */

/* palette — NES-flavoured, flat, few colours */
const PAL = {
  skyTop: '#5c94fc', skyBottom: '#9cecff',
  cloud: '#f4faff', cloudShade: '#d8e8f8',
  hill: '#46a840', hillDark: '#268c28',
  bush: '#3aa438',
  grass: '#18b840', grassHi: '#46f060', grassDark: '#0c7a28',
  ground: '#b8622a', groundDark: '#7a3a10',
  brick: '#b05c34', brickLine: '#58280e', brickHi: '#e08a54',
  qBorder: '#6a3808', qBody: '#f2a818', qBodyHi: '#ffd24a', qm: '#5a2a08',
  usedBorder: '#4a2c10', usedBody: '#8a5a24',
  stone: '#969696', stoneDark: '#4e4e4e', stoneHi: '#d0d0d0',
  pipe: '#12a032', pipeHi: '#8df058', pipeDark: '#0a5a1c', pipeCap: '#18b040',
  pole: '#e8e8e8', poleDark: '#8a8a8a', flag: '#e03818', flagDark: '#8a1c08',
  playerHat: '#f6b51c', playerHatDark: '#b07014', playerSkin: '#f0b88a',
  playerMustache: '#402410', playerShirt: '#c83818', playerOverall: '#2858c8',
  playerShoes: '#502810', playerEye: '#1a1a1a',
  shroomCap: '#6a3414', shroomCapHi: '#a86a3c', shroomBody: '#e6d6b2', shroomFeet: '#3a2010',
  hopperCap: '#2e9838', hopperCapHi: '#54c05a', wing: '#f4f4f4', wingShade: '#b8b8d0',
  mushCap: '#e03818', mushSpot: '#fff4e4', mushStem: '#f0e8d0',
  coin: '#ffd01c', coinDark: '#d87000', coinHi: '#fff0a0',
  ink: '#1a1a1a', white: '#f4f4f4',
  textShadow: '#0b1014'
};

/* ================= UTIL ================================================= */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function seededRand(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

/* ================= DOM ================================================== */
const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

const el = id => document.getElementById(id);
const overlays = {
  title: el('title'), paused: el('paused'), over: el('over'), win: el('win')
};
function showOverlay(name) {
  for (const k of Object.keys(overlays)) overlays[k].classList.toggle('hidden', k !== name);
  if (!name) for (const k of Object.keys(overlays)) overlays[k].classList.add('hidden');
}

/* integer-ish scaling: canvas stays 256x240, CSS scales it */
function resize() {
  const maxW = Math.min(window.innerWidth - 16, 620);
  const maxH = window.innerHeight - 190; /* header + footer */
  const scale = Math.max(1, Math.floor(Math.min(maxW / VIEW_W, maxH / VIEW_H)));
  canvas.style.width = (VIEW_W * scale) + 'px';
  canvas.style.height = (VIEW_H * scale) + 'px';
}
window.addEventListener('resize', resize);

/* ================= AUDIO ================================================ */
let audioCtx = null, masterGain = null, muted = localStorage.getItem('m1_mute') === '1';
let musicTimer = null, musicStep = 0, musicNextTime = 0;

function ensureAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = muted ? 0 : 1;
    masterGain.connect(audioCtx.destination);
  } catch (e) { audioCtx = null; }
  return audioCtx;
}

function blip(freq, dur, type, vol, delay, slideTo) {
  if (muted) return;
  const ac = ensureAudio(); if (!ac || ac.state !== 'running') return;
  try {
    const t = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(masterGain);
    osc.start(t); osc.stop(t + dur + 0.02);
  } catch (e) { /* audio is decorative */ }
}

function sfx(name) {
  switch (name) {
    case 'coin':    blip(988, 0.07, 'square', 0.10); blip(1319, 0.18, 'square', 0.10, 0.07); break;
    case 'jump':    blip(420, 0.18, 'square', 0.10, 0, 900); break;
    case 'bump':    blip(180, 0.12, 'triangle', 0.22, 0, 70); break;
    case 'stomp':   blip(520, 0.12, 'triangle', 0.20, 0, 120); break;
    case 'powerup': blip(392, 0.12, 'square', 0.12); blip(494, 0.12, 'square', 0.12, 0.09); blip(587, 0.30, 'square', 0.12, 0.18); break;
    case 'shrink':  blip(587, 0.12, 'square', 0.10); blip(392, 0.24, 'square', 0.10, 0.10); break;
    case 'die':     blip(500, 0.5, 'sawtooth', 0.12, 0, 90); break;
    case 'flag':    blip(659, 0.1, 'square', 0.11); blip(784, 0.1, 'square', 0.11, 0.09); blip(988, 0.35, 'square', 0.12, 0.18); break;
    case '1up':     blip(784, 0.1, 'square', 0.12); blip(988, 0.1, 'square', 0.12, 0.09); blip(1319, 0.3, 'square', 0.12, 0.18); break;
  }
}

/* little original loop — a bouncy plains tune (original composition) */
const MELODY = [
  76, 0, 79, 76, 72, 0, 76, 0, 74, 72, 0, 74, 69, 0, 72, 0,
  73, 0, 74, 76, 72, 0, 76, 0, 74, 0, 71, 0, 67, 0, 64, 69
];
const BASS = [ 55, 0, 55, 0, 52, 0, 52, 0, 55, 0, 55, 0, 62, 0, 59, 0,
                55, 0, 55, 0, 65, 0, 65, 0, 55, 0, 52, 0, 53, 0, 55, 0 ];

function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }
function musicStepFn() {
  const ac = ensureAudio(); if (!ac) return;
  const t = ac.currentTime + 0.02;
  const m = MELODY[musicStep % MELODY.length];
  const b = BASS[musicStep % BASS.length];
  if (!muted && m) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'square'; o.frequency.value = midi(m);
    g.gain.setValueAtTime(0.045, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g); g.connect(masterGain);
    o.start(t); o.stop(t + 0.24);
  }
  if (!muted && b && (musicStep % 2 === 0)) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = midi(b);
    g.gain.setValueAtTime(0.10, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.20);
    o.connect(g); g.connect(masterGain);
    o.start(t); o.stop(t + 0.22);
  }
  musicStep++;
  musicNextTime = t + MUSIC_STEP_SECONDS; /* ~114 bpm 8ths */
}
function startMusic() {
  ensureAudio();
  if (musicTimer) return;
  musicStep = 0;
  musicNextTime = 0;
  musicTimer = setInterval(function () {
    if (!audioCtx || muted) return;
    if (audioCtx.state !== 'running') return;
    while (musicNextTime < audioCtx.currentTime + MUSIC_LOOKAHEAD) musicStepFn();
  }, MUSIC_TIMER_MS);
}
function stopMusic() {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}

/* ================= SPRITES (baked once) ================================= */
function bake(w, h, fn) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  fn(g);
  return c;
}
function rect(g, x, y, w, h, color) { g.fillStyle = color; g.fillRect(x, y, w, h); }

function drawPlayerBody(g, o) {
  /* o = { y0, h, scale, frame, jump, skid, run, dead } */
  const y0 = o.y0, s = o.scale;
  const px = (x, y, w, h, color) => rect(g, Math.round(x * s), y0 + Math.round(y * s), Math.round(w * s), Math.round(h * s), color);
  /* torso and head are horizontal-ish lines; keep simple and chunky */
  /* hat */
  px(3, 0, 10, 2, PAL.playerHat); px(2, 2, 12, 1, PAL.playerHatDark);
  /* face */
  px(3, 3, 10, 3, PAL.playerSkin);
  /* mustache */
  px(4, 6, 8, 1, PAL.playerMustache);
  /* eye (facing right) */
  px(9, 4, 2, 2, PAL.playerEye);
  /* shirt */
  px(4, 7, 8, 2, PAL.playerShirt);
  /* overalls */
  px(4, 9, 8, 3, PAL.playerOverall);
  px(5, 7, 2, 2, PAL.playerOverall);   /* strap */
  px(9, 7, 2, 2, PAL.playerOverall);
  /* legs */
  if (o.frame === 'jump') {
    px(4, 12, 4, 2, PAL.playerOverall); px(9, 12, 4, 2, PAL.playerOverall);
  } else if (o.frame === 'run1') {
    px(3, 12, 4, 3, PAL.playerOverall); px(9, 12, 4, 2, PAL.playerOverall);
  } else if (o.frame === 'run2') {
    px(5, 12, 4, 3, PAL.playerOverall); px(8, 13, 4, 2, PAL.playerOverall);
  } else if (o.frame === 'skid') {
    px(2, 12, 4, 3, PAL.playerOverall); px(10, 12, 4, 3, PAL.playerOverall);
  } else { /* stand */
    px(4, 12, 3, 3, PAL.playerOverall); px(9, 12, 3, 3, PAL.playerOverall);
  }
  /* shoes */
  px(3, 14, 4, 2, PAL.playerShoes); px(9, 14, 4, 2, PAL.playerShoes);
}

function drawBigPlayerBody(g, o) {
  /* 16x32 — same theme, doubled */
  const px = (x, y, w, h, color) => rect(g, x, y, w, h, color);
  px(3, 1, 10, 3, PAL.playerHat); px(2, 4, 12, 1, PAL.playerHatDark);
  px(3, 5, 10, 4, PAL.playerSkin);
  px(4, 9, 8, 2, PAL.playerMustache);
  px(9, 6, 2, 2, PAL.playerEye);
  px(4, 11, 8, 3, PAL.playerShirt);
  px(4, 14, 8, 6, PAL.playerOverall);
  px(5, 12, 2, 3, PAL.playerOverall); px(9, 12, 2, 3, PAL.playerOverall);
  if (o.frame === 'jump') {
    px(3, 20, 5, 3, PAL.playerOverall); px(8, 20, 5, 3, PAL.playerOverall);
  } else if (o.frame === 'run1') {
    px(2, 20, 5, 6, PAL.playerOverall); px(9, 20, 5, 5, PAL.playerOverall);
  } else if (o.frame === 'run2') {
    px(4, 20, 5, 6, PAL.playerOverall); px(8, 21, 5, 5, PAL.playerOverall);
  } else if (o.frame === 'skid') {
    px(1, 20, 5, 6, PAL.playerOverall); px(10, 20, 5, 6, PAL.playerOverall);
  } else {
    px(4, 20, 4, 6, PAL.playerOverall); px(8, 20, 4, 6, PAL.playerOverall);
  }
  px(2, 26, 5, 3, PAL.playerShoes); px(9, 26, 5, 3, PAL.playerShoes);
}

function buildSprites() {
  const S = {};
  const smallFrames = ['stand', 'run1', 'run2', 'jump', 'skid'];
  S.player = {};
  for (const f of smallFrames) {
    S.player[f] = bake(16, 16, g => drawPlayerBody(g, { y0: 0, scale: 1, frame: f }));
  }
  S.playerBig = {};
  for (const f of smallFrames) {
    S.playerBig[f] = bake(16, 32, g => drawBigPlayerBody(g, { frame: f }));
  }

  /* shroom — walks, turns at edges */
  S.shroom = [0, 1].map(i => bake(16, 16, g => {
    rect(g, 2, 2, 12, 5, PAL.shroomCap);
    rect(g, 1, 5, 14, 2, PAL.shroomCap);
    rect(g, 3, 3, 3, 2, PAL.shroomCapHi);
    rect(g, 10, 4, 3, 2, PAL.shroomCapHi);
    rect(g, 3, 7, 10, 6, PAL.shroomBody);
    rect(g, 5, 8, 2, 2, PAL.ink); rect(g, 9, 8, 2, 2, PAL.ink);
    if (i === 0) { rect(g, 3, 13, 4, 2, PAL.shroomFeet); rect(g, 9, 13, 4, 2, PAL.shroomFeet); }
    else { rect(g, 4, 13, 4, 2, PAL.shroomFeet); rect(g, 8, 13, 4, 2, PAL.shroomFeet); }
  }));

  /* hopper — hops; wings flap */
  S.hopper = [0, 1].map(i => bake(16, 16, g => {
    rect(g, 2, 2, 12, 6, PAL.hopperCap);
    rect(g, 3, 3, 3, 2, PAL.hopperCapHi);
    rect(g, 3, 8, 10, 5, PAL.shroomBody);
    rect(g, 5, 9, 2, 2, PAL.ink); rect(g, 9, 9, 2, 2, PAL.ink);
    /* wings */
    if (i === 0) {
      rect(g, 0, 6, 2, 4, PAL.wing); rect(g, 14, 6, 2, 4, PAL.wing);
      rect(g, 0, 7, 1, 2, PAL.wingShade); rect(g, 15, 7, 1, 2, PAL.wingShade);
    } else {
      rect(g, 0, 3, 2, 4, PAL.wing); rect(g, 14, 3, 2, 4, PAL.wing);
      rect(g, 0, 4, 1, 2, PAL.wingShade); rect(g, 15, 4, 1, 2, PAL.wingShade);
    }
    if (i === 0) { rect(g, 4, 13, 3, 2, PAL.shroomFeet); rect(g, 9, 13, 3, 2, PAL.shroomFeet); }
    else { rect(g, 5, 13, 3, 2, PAL.shroomFeet); rect(g, 8, 13, 3, 2, PAL.shroomFeet); }
  }));

  /* mushroom — grows the player */
  S.mushroom = bake(16, 16, g => {
    rect(g, 1, 1, 14, 5, PAL.mushCap);
    rect(g, 0, 4, 16, 2, PAL.mushCap);
    rect(g, 4, 1, 3, 2, PAL.mushSpot); rect(g, 10, 2, 3, 2, PAL.mushSpot);
    rect(g, 5, 6, 6, 6, PAL.mushStem);
    rect(g, 5, 12, 6, 2, PAL.mushStem);
    rect(g, 5, 13, 6, 2, PAL.playerShoes);
  });

  /* coin — 4 spin frames */
  const coinW = [11, 7, 3, 7];
  S.coin = coinW.map(w => bake(12, 14, g => {
    rect(g, (12 - w) / 2, 1, w, 12, PAL.coin);
    rect(g, (12 - w) / 2, 1, w, 2, PAL.coinHi);
    rect(g, (12 - w) / 2, 11, w, 2, PAL.coinDark);
    if (w >= 7) rect(g, (12 - w) / 2 + 2, 5, w - 4, 4, PAL.coinDark);
  }));

  /* flag pole + flag — drawn raw at render; baked pieces for the flag */
  S.flag = bake(11, 9, g => {
    rect(g, 0, 0, 11, 8, PAL.flag);
    rect(g, 0, 0, 3, 8, PAL.flagDark);
    rect(g, 7, 3, 4, 2, PAL.white);
  });

  /* tiles */
  S.ground = bake(16, 16, g => {
    rect(g, 0, 0, 16, 16, PAL.ground);
    rect(g, 0, 0, 16, 3, PAL.grass);
    rect(g, 0, 0, 16, 1, PAL.grassHi);
    rect(g, 0, 2, 16, 1, PAL.grassDark);
    rect(g, 2, 6, 2, 2, PAL.groundDark); rect(g, 10, 8, 2, 2, PAL.groundDark);
    rect(g, 4, 12, 2, 2, PAL.groundDark); rect(g, 13, 13, 2, 2, PAL.groundDark);
  });

  S.brick = bake(16, 16, g => {
    rect(g, 0, 0, 16, 16, PAL.brick);
    rect(g, 0, 0, 16, 1, PAL.brickLine); rect(g, 0, 15, 16, 1, PAL.brickLine);
    rect(g, 0, 7, 16, 1, PAL.brickLine);
    rect(g, 8, 1, 1, 6, PAL.brickLine);
    rect(g, 4, 8, 1, 7, PAL.brickLine); rect(g, 11, 8, 1, 7, PAL.brickLine);
    rect(g, 2, 2, 2, 2, PAL.brickHi); rect(g, 10, 9, 2, 2, PAL.brickHi);
  });

  S.question = [0, 1].map(i => bake(16, 16, g => {
    rect(g, 0, 0, 16, 16, PAL.qBorder);
    rect(g, 1, 1, 14, 14, PAL.qBody);
    rect(g, 1, 1, 14, 2, PAL.qBodyHi);
    g.fillStyle = PAL.qm;
    g.font = 'bold 11px monospace';
    g.textAlign = 'center';
    g.fillText('?', 8, 13 + (i ? 1 : 0));
  }));

  S.used = bake(16, 16, g => {
    rect(g, 0, 0, 16, 16, PAL.usedBorder);
    rect(g, 1, 1, 14, 14, PAL.usedBody);
    rect(g, 4, 4, 2, 2, PAL.stoneDark); rect(g, 10, 9, 2, 2, PAL.stoneDark);
  });

  S.stone = bake(16, 16, g => {
    rect(g, 0, 0, 16, 16, PAL.stone);
    rect(g, 0, 0, 16, 1, PAL.stoneDark); rect(g, 0, 15, 16, 1, PAL.stoneDark);
    rect(g, 0, 0, 1, 16, PAL.stoneDark); rect(g, 15, 0, 1, 16, PAL.stoneDark);
    rect(g, 3, 4, 2, 2, PAL.stoneDark); rect(g, 10, 8, 2, 2, PAL.stoneHi);
    rect(g, 5, 12, 2, 2, PAL.stoneDark);
  });

  S.stoneTop = bake(16, 16, g => { /* stone with grass cap — used at staircase tops */
    rect(g, 0, 0, 16, 16, PAL.stone);
    rect(g, 0, 0, 16, 3, PAL.grass);
    rect(g, 0, 0, 16, 1, PAL.grassHi);
    rect(g, 3, 6, 2, 2, PAL.stoneDark); rect(g, 10, 10, 2, 2, PAL.stoneDark);
  });

  S.pipeCap = bake(32, 16, g => {
    rect(g, 0, 0, 32, 16, PAL.pipeDark);
    rect(g, 2, 1, 28, 13, PAL.pipeCap);
    rect(g, 3, 0, 3, 16, PAL.pipeHi);
    rect(g, 26, 2, 3, 11, PAL.pipeDark);
    rect(g, 2, 0, 28, 1, PAL.pipeHi);
  });

  S.pipeBody = bake(16, 16, g => {
    rect(g, 0, 0, 16, 16, PAL.pipe);
    rect(g, 0, 0, 2, 16, PAL.pipeDark);
    rect(g, 14, 0, 2, 16, PAL.pipeDark);
    rect(g, 3, 0, 3, 16, PAL.pipeHi);
  });

  return S;
}

/* scenery: flat, scrolls 1:1 with the world (as in the 1985 original) */
const DECOR = [
  { kind: 'hill', x: 60, w: 96, h: 42 },
  { kind: 'hill', x: 420, w: 88, h: 36 },
  { kind: 'hill', x: 940, w: 76, h: 30 },
  { kind: 'bush', x: 150, w: 48, h: 15 },
  { kind: 'bush', x: 340, w: 40, h: 13 },
  { kind: 'bush', x: 640, w: 48, h: 15 },
  { kind: 'bush', x: 1010, w: 40, h: 13 },
  { kind: 'cloud', x: 120, y: 24, w: 56, h: 22 },
  { kind: 'cloud', x: 450, y: 40, w: 48, h: 18 },
  { kind: 'cloud', x: 760, y: 22, w: 64, h: 22 },
  { kind: 'cloud', x: 1150, y: 38, w: 48, h: 18 }
];

/* ================= LEVEL ================================================ */
let tiles, qContent, level, enemies, coins, particles, player, camera, game;

function buildLevel() {
  const rnd = seededRand(1337);
  tiles = [];
  for (let y = 0; y < ROWS; y++) tiles.push(new Array(LEVEL_W).fill('.'));
  qContent = new Map();

  const set = (x, y, c) => { if (x >= 0 && x < LEVEL_W && y >= 0 && y < ROWS) tiles[y][x] = c; };

  /* ground with two pits */
  const ground = (x0, x1) => {
    for (let x = x0; x <= x1; x++)
      for (let y = GROUND_TOP; y < ROWS; y++) set(x, y, 'G');
  };
  ground(0, 47); ground(50, 74); ground(77, LEVEL_W - 1);

  /* blocks — all reachable with a decent hop over a pit */
  const q = (x, y, c) => { set(x, y, 'Q'); qContent.set(x + ',' + y, c); };
  q(8, 9, 'coin');
  set(12, 9, 'B'); q(13, 9, 'mushroom'); set(14, 9, 'B');
  set(18, 9, 'X');                 /* hidden block */
  q(20, 9, 'coin');

  /* pipe — decor + a climbable perch */
  const pipe = (x, topRow) => {
    set(x, topRow, 'L'); set(x + 1, topRow, 'R');
    for (let y = topRow + 1; y < ROWS; y++) { set(x, y, 'l'); set(x + 1, y, 'r'); }
  };
  pipe(26, 10);

  q(38, 9, 'coin');
  q(40, 8, 'coin');

  /* flagpole + staircase — the steps rise to the right, toward the pole */
  const flagX = 101 * TILE + 8;
  for (let i = 0; i < 4; i++) {
    const h = i + 1;
    for (let y = GROUND_TOP - h; y < GROUND_TOP; y++) set(97 + i, y, 'S');
  }

  /* floating coin arc (row 7-8) */
  const coinSpots = [
    { tx: 32, ty: 8 }, { tx: 33, ty: 7 }, { tx: 34, ty: 8 }
  ];

  enemies = [
    { kind: 'shroom', x: 9 * TILE, y: (GROUND_TOP - 1) * TILE, vx: -ENEMY_SPEED_SHROOM, vy: 0, onGround: false, dead: 0, blink: 0, active: false, w: 16, h: 16, phase: 0 },
    { kind: 'shroom', x: 28 * TILE, y: (GROUND_TOP - 1) * TILE, vx: -ENEMY_SPEED_SHROOM, vy: 0, onGround: false, dead: 0, blink: 0, active: false, w: 16, h: 16, phase: 0 },
    { kind: 'hopper', x: 44 * TILE, y: (GROUND_TOP - 1) * TILE, vx: -ENEMY_SPEED_HOPPER, vy: 0, onGround: false, dead: 0, blink: 0, active: false, w: 16, h: 16, hopTimer: HOPPER_INIT_TIMER_BASE + Math.floor(rnd() * HOPPER_INIT_TIMER_JITTER), phase: 0 },
    { kind: 'shroom', x: 55 * TILE, y: (GROUND_TOP - 1) * TILE, vx: -ENEMY_SPEED_SHROOM_FAST, vy: 0, onGround: false, dead: 0, blink: 0, active: false, w: 16, h: 16, phase: 0 },
    { kind: 'shroom', x: 84 * TILE, y: (GROUND_TOP - 1) * TILE, vx: -ENEMY_SPEED_SHROOM, vy: 0, onGround: false, dead: 0, blink: 0, active: false, w: 16, h: 16, phase: 0 }
  ];

  coins = coinSpots.map(c => ({ x: c.tx * TILE + 2, y: c.ty * TILE + 1, w: 12, h: 14, spin: 0 }));

  level = {
    tiles, qContent, flagX, flagTopY: FLAG_POLE_TOP_ROWS * TILE, flagBottomY: GROUND_TOP * TILE,
    spawn: { x: SPAWN_X, y: (GROUND_TOP - 1) * TILE }
  };

  particles = [];
  game = {
    state: 'title',
    frame: 0,
    score: 0,
    coins: 0,
    lives: START_LIVES,
    time: TIME_LIMIT,
    best: parseInt(localStorage.getItem('m1_best') || '0', 10) || 0,
    flagSlide: 0,
    flagStartY: 0,
    deadTimer: 0,
    invuln: 0,
    oneUpDone: false
  };

  resetPlayer();
  camera = { x: 0 };
}

function resetPlayer() {
  player = {
    x: level.spawn.x, y: level.spawn.y,
    vx: 0, vy: 0,
    w: PLAYER_SMALL_W, h: PLAYER_SMALL_H,
    onGround: false,
    big: false,
    face: 1,
    runFrame: 0, runTime: 0,
    jumpHeld: false,
    skidTimer: 0,
    hurtTime: 0,
    prevFeetY: 0,
    deadRise: 0
  };
}

/* ================= INPUT ================================================ */
const input = { left: false, right: false, jump: false, jumpQueued: false };
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'jump', KeyZ: 'jump', KeyJ: 'jump', ArrowUp: 'jump', KeyW: 'jump'
};

window.addEventListener('keydown', e => {
  ensureAudio();
  const k = KEYMAP[e.code];
  if (k) {
    e.preventDefault();
    if (k === 'jump') { if (!input.jump) input.jumpQueued = true; input.jump = true; }
    else input[k] = true;
    return;
  }
  if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); confirmPressed(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { e.preventDefault(); togglePause(); return; }
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (e.code === 'KeyC') { toggleScan(); return; }
  if (e.code === 'KeyR') { restartFromTitle(); return; }
});

window.addEventListener('keyup', e => {
  const k = KEYMAP[e.code];
  if (k) { e.preventDefault(); if (k === 'jump') input.jump = false; else input[k] = false; }
});

function confirmPressed() {
  if (game.state === 'title') startGame();
  else if (game.state === 'over' || game.state === 'win') restartFromTitle();
  else if (game.state === 'pause') togglePause();
}

/* touch controls */
function bindTouch(id, on, off) {
  const btn = el(id);
  if (!btn) return;
  const start = e => { e.preventDefault(); ensureAudio(); on(); };
  const end = e => { e.preventDefault(); off && off(); };
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointerleave', end);
  btn.addEventListener('pointercancel', end);
  btn.addEventListener('contextmenu', e => e.preventDefault());
}
bindTouch('t-left', () => { input.left = true; }, () => { input.left = false; });
bindTouch('t-right', () => { input.right = true; }, () => { input.right = false; });
bindTouch('t-jump', () => { if (!input.jump) input.jumpQueued = true; input.jump = true; }, () => { input.jump = false; });

/* tap canvas to start / resume */
canvas.addEventListener('pointerdown', () => {
  ensureAudio();
  if (game.state === 'title') startGame();
  else if (game.state === 'over' || game.state === 'win') restartFromTitle();
});

/* buttons */
function onBtn(id, fn) { const b = el(id); if (b) b.addEventListener('click', fn); }
onBtn('btn-start', () => { ensureAudio(); startGame(); });
onBtn('btn-resume', () => togglePause());
onBtn('btn-quit', () => { resetAndShowTitle(); });
onBtn('btn-retry', () => { ensureAudio(); restartFromTitle(); });
onBtn('btn-next', () => { ensureAudio(); restartFromTitle(); });
onBtn('btn-mute', () => toggleMute());
onBtn('btn-scan', () => toggleScan());

/* toggles */
function toggleMute() {
  muted = !muted;
  localStorage.setItem('m1_mute', muted ? '1' : '0');
  if (masterGain) masterGain.gain.value = muted ? 0 : 1;
  const b = el('btn-mute'); if (b) b.textContent = 'SOUND: ' + (muted ? 'OFF' : 'ON');
}
function toggleScan() {
  const s = el('scanlines');
  const on = s.classList.toggle('off') === false;
  localStorage.setItem('m1_scan', on ? '1' : '0');
  const b = el('btn-scan'); if (b) b.textContent = 'SCANLINES: ' + (on ? 'ON' : 'OFF');
}
function togglePause() {
  if (game.state === 'play') { game.state = 'pause'; showOverlay('paused'); stopMusic(); }
  else if (game.state === 'pause') { game.state = 'play'; showOverlay(null); startMusic(); }
}

/* ================= STATE ================================================ */
function resetAndShowTitle() {
  game.state = 'title';
  stopMusic();
  resetGame();
  el('best-score-title').textContent = String(game.best).padStart(6, '0');
  showOverlay('title');
}

function resetGame() {
  buildLevel();
  resetPlayer();
  camera = { x: 0 };
  el('best-score-title').textContent = String(game.best).padStart(6, '0');
}

function startGame() {
  if (muted && ensureAudio()) {}
  game.state = 'play';
  resetGame();
  game.state = 'play';
  showOverlay(null);
  startMusic();
}

function restartFromTitle() {
  resetGame();
  game.state = 'play';
  showOverlay(null);
  startMusic();
}

/* ================= GEOMETRY ============================================= */
function chAt(tx, ty) {
  if (tx < 0 || tx >= LEVEL_W || ty < 0 || ty >= ROWS) return '.';
  return tiles[ty][tx];
}
function solidAt(tx, ty) {
  const c = chAt(tx, ty);
  return c !== '.' && c !== 'X';
}

function collidePlayer() {
  /* X axis */
  let ty0 = Math.floor((player.y + 1) / TILE), ty1 = Math.floor((player.y + player.h - 1) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) {
    let tx0 = Math.floor(player.x / TILE), tx1 = Math.floor((player.x + player.w - 1) / TILE);
    for (let tx = tx0; tx <= tx1; tx++) {
      if (!solidAt(tx, ty)) continue;
      const tileL = tx * TILE, tileR = tileL + TILE;
      if (player.vx > 0 && player.x < tileR && player.x + player.w > tileL) {
        player.x = tileL - player.w; player.vx = 0;
      } else if (player.vx < 0 && player.x + player.w > tileL && player.x < tileR) {
        player.x = tileR; player.vx = 0;
      }
    }
  }
  /* Y axis */
  player.onGround = false;
  player.hitBlock = null;
  let tx0 = Math.floor((player.x + 1) / TILE), tx1 = Math.floor((player.x + player.w - 1) / TILE);
  for (let tx = tx0; tx <= tx1; tx++) {
    let ty0 = Math.floor(player.y / TILE), ty1 = Math.floor((player.y + player.h) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) {
      if (!solidAt(tx, ty)) continue;
      const tileT = ty * TILE, tileB = tileT + TILE;
      if (player.vy > 0 && player.y < tileB && player.y + player.h > tileT) {
        player.y = tileT - player.h; player.vy = 0; player.onGround = true; player.groundedTile = ty;
      } else if (player.vy < 0 && player.y + player.h > tileT && player.y < tileB) {
        player.y = tileB; player.vy = 0;
        player.hitBlock = { tx: tx, ty: ty };
      }
    }
  }
}

function collideEnemy(e) {
  /* X axis */
  let ty0 = Math.floor((e.y + 1) / TILE), ty1 = Math.floor((e.y + e.h - 1) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) {
    let tx0 = Math.floor(e.x / TILE), tx1 = Math.floor((e.x + e.w - 1) / TILE);
    for (let tx = tx0; tx <= tx1; tx++) {
      if (!solidAt(tx, ty)) continue;
      const tileL = tx * TILE, tileR = tileL + TILE;
      if (e.vx > 0 && e.x < tileR && e.x + e.w > tileL) {
        e.x = tileL - e.w; e.vx = 0; e.wall = true;
      } else if (e.vx < 0 && e.x + e.w > tileL && e.x < tileR) {
        e.x = tileR; e.vx = 0; e.wall = true;
      }
    }
  }
  /* Y axis */
  e.onGround = false;
  let tx0 = Math.floor((e.x + 1) / TILE), tx1 = Math.floor((e.x + e.w - 1) / TILE);
  for (let tx = tx0; tx <= tx1; tx++) {
    let ty0 = Math.floor(e.y / TILE), ty1 = Math.floor((e.y + e.h) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) {
      if (!solidAt(tx, ty)) continue;
      const tileT = ty * TILE, tileB = tileT + TILE;
      if (e.vy > 0 && e.y < tileB && e.y + e.h > tileT) {
        e.y = tileT - e.h; e.vy = 0; e.onGround = true;
      } else if (e.vy < 0 && e.y + e.h > tileT && e.y < tileB) {
        e.y = tileB; e.vy = 0;
      }
    }
  }
}

function edgeAhead(e) {
  const aheadX = e.x + (e.vx > 0 ? e.w + 2 : -2);
  const tx = Math.floor(aheadX / TILE);
  const ty = Math.floor((e.y + e.h + 3) / TILE);
  return !solidAt(tx, ty);
}

/* ================= GAME FLOW ============================================ */
function update() {
  game.frame++;
  switch (game.state) {
    case 'title': break;
    case 'play': updatePlay(); break;
    case 'dead': updateDead(); break;
    case 'flag': updateFlag(); break;
    case 'pause': case 'win': case 'over': break;
  }
  input.jumpQueued = false;
}

function updatePlay() {
  /* --- player physics --- */
  player.prevFeetY = player.y + player.h;

  const ax = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (ax !== 0) {
    player.face = ax;
    const accel = player.onGround ? ACCEL_GROUND : ACCEL_AIR;
    player.vx = clamp(player.vx + ax * accel, -WALK, WALK);
    if (ax !== 0 && player.onGround && Math.abs(player.vx) > SKID_MIN_SPEED && Math.sign(player.vx) !== ax) {
      /* reversal skid */
      player.skidTimer = SKID_FRAMES;
      player.vx = clamp(player.vx + ax * SKID_BOOST, -WALK, WALK);
    }
  } else {
    player.vx = player.onGround
      ? Math.abs(player.vx) < FRICTION_IDLE_SPEED ? 0 : player.vx - Math.sign(player.vx) * FRICTION_DECAY
      : player.vx * AIR_DRAG;
  }

  if (player.onGround && input.jumpQueued) {
    player.vy = JUMP_V;
    player.onGround = false;
    sfx('jump');
  }
  if (!input.jump && player.vy < VY_RELEASE_CUT) player.vy = VY_RELEASE_CUT; /* release cut */

  const rise = player.vy < 0;
  player.vy += rise ? (input.jump ? GRAV_RISE_HELD : GRAV_RISE_FREE) : GRAV_FALL;
  if (player.vy > MAX_FALL) player.vy = MAX_FALL;

  /* horizontal movement */
  player.x += player.vx;
  /* vertical movement */
  player.y += player.vy;

  collidePlayer();

  /* block bonking */
  if (player.hitBlock) triggerBlock(player.hitBlock.tx, player.hitBlock.ty);

  /* keep in level bounds */
  player.x = clamp(player.x, -2, LEVEL_W * TILE - player.w + 2);
  if (player.y > FALL_KILL_Y) startDeath();

  /* enemies */
  for (const e of enemies) {
    if (e.dead > 0) { e.dead--; continue; }
    e.blink = Math.max(0, e.blink - 1);
    /* activation: near camera */
    const nearCam = e.x + e.w >= camera.x - CAM_ACTIVATE_MARGIN && e.x <= camera.x + VIEW_W + CAM_ACTIVATE_MARGIN;
    if (!e.active && nearCam) e.active = true;
    if (!e.active) continue;

    if (e.kind === 'hopper') {
      e.hopTimer--;
      if (e.hopTimer <= 0 && e.onGround) {
        e.vy = HOPPER_JUMP_VY; e.onGround = false; e.hopTimer = HOPPER_REST_BASE + Math.floor(Math.random() * HOPPER_REST_JITTER); e.hop = 1;
      }
      e.hop = Math.max(0, (e.hop || 0) - 1);
    }

    /* walk — preserve the direction, tune the speed over time */
    if (e.onGround) {
      const dir = e.vx < 0 ? -1 : 1;
      const speed = e.kind === 'hopper' ? (e.hop > 0 ? HOPPER_SPEED_JUMP : HOPPER_SPEED_WALK) : Math.abs(e.vx) || HOPPER_SPEED_WALK;
      e.vx = dir * speed;
    }

    /* horizontal movement */
    e.wall = false;
    e.x += e.vx;
    e.vy += GRAV_FALL; if (e.vy > MAX_FALL) e.vy = MAX_FALL;
    e.y += e.vy;
    collideEnemy(e);

    /* turn at walls / edges */
    if (e.wall || edgeAhead(e)) {
      e.vx = e.vx > 0 ? -Math.abs(e.vx) : Math.abs(e.vx);
      /* if right at an edge facing the pit, just reverse */
    }

    if (e.y > ENEMY_DEACTIVATE_Y) { e.dead = ENEMY_PIT_DEAD; /* fell into pit */ continue; }

    /* stomp / hurt */
    if (overlap(player, e) && e.dead <= 0) {
      if (player.vy >= 0 && player.prevFeetY <= e.y + STOMP_FEET_TOLERANCE && player.hurtTime <= 0) {
        /* stomp */
        e.dead = STOMP_ANIM_FRAMES;
        player.vy = STOMP_BOUNCE_VY;
        player.onGround = false;
        const pts = e.kind === 'hopper' ? SCORE_HOPPER_STOMP : SCORE_STOMP;
        game.score += pts;
        addPoof(e.x + e.w / 2, e.y + e.h / 2);
        sfx('stomp');
      } else if (player.hurtTime <= 0) {
        hurtPlayer();
      }
    }
  }

  /* mushroom item */
  if (game.mushroom) {
    const m = game.mushroom;
    if (m.rise > 0) { m.rise--; m.y -= MUSHROOM_RISE_SPEED; }
    else {
      m.x += MUSHROOM_SPEED;
      m.vy = Math.min((m.vy || 0) + MUSHROOM_ACCEL, MUSHROOM_MAX_FALL);
      m.y += m.vy;
      collideMushroom(m);
      /* falls into pit? it disappears */
      if (m.y > FALL_KILL_Y) game.mushroom = null;
    }
    if (game.mushroom && overlap(player, m)) {
      if (player.big) game.score += SCORE_BIG_MUSHROOM;
      else { player.big = true; player.y -= MUSHROOM_GROUND_DROP; player.h = PLAYER_BIG_H; player.w = PLAYER_BIG_W; }
      game.mushroom = null;
      sfx('powerup');
      addPoof(player.x + player.w / 2, player.y + player.h / 2);
    }
  }

  /* coins floating */
  for (const c of coins) {
    if (c.spin === undefined) c.spin = 0;
    c.spin++;
    if (c.dead) continue;
    if (overlap(player, c)) {
      c.dead = true;
      game.score += SCORE_COIN;
      game.coins++;
      addSparkle(c.x + c.w / 2, c.y + c.h / 2);
      sfx('coin');
    }
  }

  /* particles */
  for (const p of particles) {
    p.vy += PARTICLE_GRAVITY; p.y += p.vy; p.x += p.vx; p.life--;
  }
  particles = particles.filter(p => p.life > 0);

  /* 100 coins = 1 up */
  if (!game.oneUpDone && game.coins >= ONE_UP_COIN_THRESHOLD) { game.oneUpDone = true; game.lives++; sfx('1up'); }

  /* flag — reached the pole? */
  const poleLeft = level.flagX - FLAG_HALF_WIDTH, poleRight = level.flagX + FLAG_HALF_WIDTH;
  if (player.x + player.w >= poleLeft && player.x <= poleRight && player.y + player.h >= level.flagTopY && player.y < level.flagBottomY) {
    startFlag();
  }

  /* camera */
  camera.x = clamp(player.x - CAM_LEAD, 0, LEVEL_W * TILE - VIEW_W);

  /* invuln countdown */
  if (game.invuln > 0) game.invuln--;

  /* run timer */
  if (game.frame % TIME_TICK_EVERY === 0) {
    game.time--;
    if (game.time <= 0) { game.time = 0; startDeath(); }
  }

  /* helper timers */
  if (player.skidTimer > 0) player.skidTimer--;
  if (player.hurtTime > 0) player.hurtTime--;

  /* player run animation */
  if (player.onGround && Math.abs(player.vx) > RUN_MIN_SPEED) {
    player.runTime++;
    if (player.runTime >= RUN_FRAME_INTERVAL) { player.runTime = 0; player.runFrame = (player.runFrame + 1) % RUN_FRAME_COUNT; }
  } else if (player.onGround) player.runFrame = 0;
}

function triggerBlock(tx, ty) {
  const ch = chAt(tx, ty);
  if (ch === 'B') {
    tiles[ty][tx] = '.';
    game.score += SCORE_BLOCK;
    addDebris(tx * TILE + 8, ty * TILE + 8);
    sfx('bump');
  } else if (ch === 'Q') {
    const content = qContent.get(tx + ',' + ty);
    tiles[ty][tx] = 'U';
    if (content === 'coin') {
      game.score += SCORE_COIN;
      game.coins++;
      addSparkle(tx * TILE + 8, ty * TILE - 6);
      sfx('coin');
    } else if (content === 'mushroom') {
      addMushroom(tx * TILE + 2, ty * TILE - MUSHROOM_GROUND_DROP);
      sfx('powerup');
    }
  } else if (ch === 'X') {
    tiles[ty][tx] = 'B';
    game.score += SCORE_HIDDEN_BLOCK;
    sfx('bump');
  }
}

function collideMushroom(m) {
  const ty0 = Math.max(0, Math.floor((m.y + 1) / TILE)), ty1 = Math.min(ROWS - 1, Math.floor((m.y + m.h - 1) / TILE));
  /* vertical */
  for (let ty = ty0; ty <= ty1; ty++) {
    const tx0 = Math.floor(m.x / TILE), tx1 = Math.floor((m.x + m.w - 1) / TILE);
    for (let tx = tx0; tx <= tx1; tx++) {
      if (!solidAt(tx, ty)) continue;
      const tileT = ty * TILE, tileB = tileT + TILE;
      if (m.vy > 0 && m.y < tileB && m.y + m.h > tileT) { m.y = tileT - m.h; m.vy = 0; m.onGround = true; }
      else if (m.vy < 0 && m.y + m.h > tileT && m.y < tileB) { m.y = tileB; m.vy = 0; }
    }
  }
  /* horizontal — stop at solids it walks into */
  for (let ty = ty0; ty <= ty1; ty++) {
    const aheadTx = Math.floor((m.x + m.w) / TILE);
    if (solidAt(aheadTx, ty)) { m.x = aheadTx * TILE - m.w - 1; }
  }
}

function hurtPlayer() {
  if (game.invuln > 0 || player.hurtTime > 0) return;
  if (player.big) {
    player.big = false;
    player.y += MUSHROOM_GROUND_DROP; player.h = PLAYER_SMALL_H; player.w = PLAYER_SMALL_W;
    player.hurtTime = HURT_FRAMES;
    game.invuln = INVULN_FRAMES;
    player.vy = HURT_VY; player.onGround = false;
    sfx('shrink');
  } else {
    startDeath();
  }
}

function startDeath() {
  if (game.state !== 'play') return;
  game.state = 'dead';
  game.deadTimer = 0;
  player.vy = DEATH_RISE_VY;
  player.vx = 0;
  player.onGround = false;
  stopMusic();
  sfx('die');
}

function updateDead() {
  game.deadTimer++;
  player.vy += DEATH_GRAVITY; if (player.vy > DEATH_MAX_FALL) player.vy = DEATH_MAX_FALL;
  player.y += player.vy;
  if (game.deadTimer > DEATH_ANIM_FRAMES || player.y > DEATH_KILL_Y) {
    game.lives--;
    if (game.lives <= 0) {
      game.state = 'over';
      showGameOver();
    } else {
      respawnLevel();
    }
  }
  /* keep particles falling */
  for (const p of particles) { p.vy += PARTICLE_GRAVITY; p.y += p.vy; p.x += p.vx; p.life--; }
  particles = particles.filter(p => p.life > 0);
}

function respawnLevel() {
  /* keep score + coins + lives, reset everything else */
  const scoreKeep = game.score, coinsKeep = game.coins, livesKeep = game.lives;
  const best = game.best;
  buildLevel();
  game.score = scoreKeep; game.coins = coinsKeep; game.lives = livesKeep; game.best = best;
  game.state = 'play';
  showOverlay(null);
  startMusic();
}

function startFlag() {
  game.state = 'flag';
  game.flagSlide = 0;
  game.flagStartY = player.y;
  stopMusic();
  sfx('flag');
}

function updateFlag() {
  game.flagSlide += FLAG_SLIDE_SPEED;
  const targetY = level.flagBottomY - player.h;
  player.x = level.flagX - player.w - FLAG_PLAYER_OFFSET;
  player.y = Math.min(game.flagStartY + game.flagSlide, targetY);
  player.vx = 0; player.vy = 0;
  if (player.y >= targetY - FLAG_END_TOLERANCE) {
    finishLevel();
  }
  /* still update particles */
  for (const p of particles) { p.vy += PARTICLE_GRAVITY; p.y += p.vy; p.x += p.vx; p.life--; }
  particles = particles.filter(p => p.life > 0);
}

function finishLevel() {
  const timeBonus = game.time * SCORE_TIME_BONUS_PER_TICK;
  game.score += SCORE_FLAG_BASE + timeBonus;
  if (game.score > game.best) {
    game.best = game.score;
    localStorage.setItem('m1_best', String(game.best));
  }
  game.state = 'win';
  el('win-time').textContent = 'TIME BONUS +' + timeBonus;
  el('win-score').textContent = 'SCORE ' + String(game.score).padStart(6, '0');
  showOverlay('win');
}

function showGameOver() {
  if (game.score > game.best) {
    game.best = game.score;
    localStorage.setItem('m1_best', String(game.best));
  }
  el('over-score').textContent = 'SCORE ' + String(game.score).padStart(6, '0') + '  ·  COINS ' + game.coins;
  showOverlay('over');
}

/* ================= PARTICLES & ITEMS =================================== */
function addPoof(x, y) {
  for (let i = 0; i < POOF_COUNT; i++) {
    const a = (i / POOF_COUNT) * Math.PI * 2;
    particles.push({ x: x, y: y, vx: Math.cos(a) * POOF_SPEED, vy: Math.sin(a) * POOF_SPEED - POOF_VY_OFFSET, life: POOF_LIFE_BASE + i * POOF_LIFE_STEP, size: 3, color: '#d8d0c0' });
  }
}
function addSparkle(x, y) {
  for (let i = 0; i < SPARKLE_COUNT; i++) {
    const a = (i / SPARKLE_COUNT) * Math.PI * 2;
    particles.push({ x: x, y: y, vx: Math.cos(a) * SPARKLE_SPEED, vy: Math.sin(a) * SPARKLE_SPEED - SPARKLE_VY_OFFSET, life: SPARKLE_LIFE, size: 2, color: '#ffd24a' });
  }
}
function addDebris(x, y) {
  for (let i = 0; i < DEBRIS_COUNT; i++) {
    particles.push({ x: x - DEBRIS_X_OFFSET, y: y, vx: (i - 1) * DEBRIS_SPEED, vy: DEBRIS_VY - i * DEBRIS_VY_STEP, life: DEBRIS_LIFE, size: 5, color: PAL.brick, gravity: DEBRIS_GRAVITY, debris: true });
  }
}
function addMushroom(x, y) {
  game.mushroom = { x: x, y: y, w: 16, h: 16, rise: MUSHROOM_RISE_FRAMES, vy: 0 };
}

/* ================= RENDER =============================================== */
let SPRITES = null;

function drawSky() {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, PAL.skyTop);
  grad.addColorStop(1, PAL.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawDecor() {
  const cam = camera.x;
  for (const d of DECOR) {
    const sx = Math.round(d.x - cam);
    if (sx + d.w < -8 || sx > VIEW_W + 8) continue;
    if (d.kind === 'cloud') drawCloud(sx, d.y, d.w, d.h);
    else if (d.kind === 'hill') drawHill(sx, d.w, d.h);
    else if (d.kind === 'bush') drawBush(sx, d.w, d.h);
  }
}
function drawHill(sx, w, h) {
  const base = GROUND_TOP * TILE;
  ctx.fillStyle = PAL.hillDark;
  ctx.beginPath(); ctx.ellipse(sx + w / 2, base + 4, w / 2 + 2, h + 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PAL.hill;
  ctx.beginPath(); ctx.ellipse(sx + w / 2, base, w / 2, h, 0, 0, Math.PI * 2); ctx.fill();
}
function drawBush(sx, w, h) {
  const base = GROUND_TOP * TILE;
  ctx.fillStyle = PAL.bush;
  ctx.beginPath(); ctx.ellipse(sx + w / 2, base, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PAL.grassHi;
  ctx.fillRect(sx + 4, base - h / 2 - 1, 3, 2);
  ctx.fillRect(sx + w / 2 - 1, base - h / 2 - 2, 3, 2);
  ctx.fillRect(sx + w - 8, base - h / 2 - 1, 3, 2);
}
function drawCloud(sx, y, w, h) {
  ctx.fillStyle = PAL.cloudShade;
  ctx.fillRect(sx + 8, y + h * 0.45, w - 16, h * 0.55);
  ctx.fillStyle = PAL.cloud;
  ctx.fillRect(sx, y + h * 0.35, w, h * 0.55);
  ctx.fillRect(sx + w * 0.2, y, w * 0.4, h * 0.5);
  ctx.fillRect(sx + w * 0.5, y + h * 0.15, w * 0.35, h * 0.35);
}

function drawTiles() {
  const cam = camera.x;
  const x0 = Math.max(0, Math.floor(cam / TILE) - 1), x1 = Math.min(LEVEL_W - 1, Math.floor((cam + VIEW_W) / TILE) + 1);
  const qFrame = Math.floor(game.frame / QUESTION_ANIM_INTERVAL) % 2;
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const ch = tiles[ty][tx];
      if (ch === '.') continue;
      const sx = Math.round(tx * TILE - cam), sy = ty * TILE;
      if (sx > VIEW_W || sx + TILE < 0) continue;
      switch (ch) {
        case 'G': ctx.drawImage(SPRITES.ground, sx, sy); break;
        case 'B': ctx.drawImage(SPRITES.brick, sx, sy); break;
        case 'Q': ctx.drawImage(SPRITES.question[qFrame], sx, sy); break;
        case 'U': ctx.drawImage(SPRITES.used, sx, sy); break;
        case 'X': break; /* hidden */
        case 'S': {
          const above = ty > 0 ? tiles[ty - 1][tx] : '.';
          const top = above !== 'S'; /* stair cap: no stair above this cell */
          ctx.drawImage(top ? SPRITES.stoneTop : SPRITES.stone, sx, sy);
          break;
        }
        case 'L': if (ty === 10) { ctx.drawImage(SPRITES.pipeCap, sx - 1, sy); } break;
        case 'R': break; /* the cap is drawn by the 'L' cell */
        case 'l': ctx.drawImage(SPRITES.pipeBody, sx, sy); break;
        case 'r': ctx.drawImage(SPRITES.pipeBody, sx, sy); break;
      }
    }
  }
}

function drawFlag() {
  const cam = camera.x;
  const px = Math.round(level.flagX - cam);
  if (px < -20 || px > VIEW_W + 20) return;
  const top = level.flagTopY, bottom = level.flagBottomY;
  ctx.fillStyle = PAL.poleDark; ctx.fillRect(px + 1, top, 3, bottom - top);
  ctx.fillStyle = PAL.pole; ctx.fillRect(px, top, 3, bottom - top);
  /* base */
  ctx.fillStyle = PAL.poleDark; ctx.fillRect(px - 4, bottom - 2, 12, 3);
  ctx.fillStyle = PAL.pole; ctx.fillRect(px - 3, bottom - 3, 10, 3);
  /* flag triangle — slides down during the flag state */
  let flagY = top + FLAG_TOP_OFFSET;
  if (game.state === 'flag') {
    flagY = top + FLAG_TOP_OFFSET + Math.min(game.flagSlide, (level.flagBottomY - FLAG_BOTTOM_MARGIN) - (top + FLAG_TOP_OFFSET));
  }
  ctx.drawImage(SPRITES.flag, px + 3, flagY);
}

function drawCoins() {
  const cam = camera.x;
  const frame = Math.floor(game.frame / COIN_SPIN_INTERVAL) % 4;
  for (const c of coins) {
    if (c.dead) continue;
    const bob = Math.sin((game.frame + c.x * 2) / COIN_BOB_INTERVAL) * 2;
    const sx = Math.round(c.x - cam), sy = Math.round(c.y + bob);
    if (sx < -16 || sx > VIEW_W + 16) continue;
    ctx.drawImage(SPRITES.coin[frame], sx, sy);
  }
}

function drawEnemies() {
  const cam = camera.x;
  const frame = Math.floor(game.frame / ENEMY_ANIM_INTERVAL) % 2;
  for (const e of enemies) {
    if (e.dead === ENEMY_PIT_DEAD) continue; /* pitted */
    if (e.dead > 0) {
      /* squashed — flat blob */
      const sx = Math.round(e.x - cam), sy = Math.round(e.y + e.h - 4);
      ctx.fillStyle = e.kind === 'hopper' ? PAL.hopperCap : PAL.shroomCap;
      ctx.fillRect(sx + 1, sy, e.w - 2, 3);
      continue;
    }
    const sx = Math.round(e.x - cam), sy = Math.round(e.y);
    if (sx < -32 || sx > VIEW_W + 32) continue;
    if (e.kind === 'hopper') {
      const wingFrame = e.hop > 0 ? (Math.floor(game.frame / WING_FLAP_INTERVAL) % 2) : frame;
      ctx.drawImage(SPRITES.hopper[wingFrame], sx, sy);
    } else {
      ctx.drawImage(SPRITES.shroom[frame], sx, sy);
    }
  }
}

function drawPlayer() {
  const cam = camera.x;
  const sx = Math.round(player.x - cam), sy = Math.round(player.y);
  /* 1-invulnerability blink */
  if (game.invuln > 0 && Math.floor(game.frame / INVULN_BLINK_INTERVAL) % 2 === 0) return;
  let frame = 'stand';
  if (!player.onGround) frame = 'jump';
  else if (player.skidTimer > 0) frame = 'skid';
  else if (Math.abs(player.vx) > RUN_MIN_SPEED) frame = player.runFrame === 0 ? 'stand' : (player.runFrame === 1 ? 'run1' : 'run2');

  const set = player.big ? SPRITES.playerBig : SPRITES.player;
  const spr = set[frame];
  ctx.save();
  if (player.face < 0) {
    ctx.translate(sx + (player.big ? 9 : 7), sy);
    ctx.scale(-1, 1);
    ctx.drawImage(spr, player.big ? -8 : -8, 0);
  } else {
    ctx.drawImage(spr, sx - 1, sy);
  }
  ctx.restore();
}

function drawMushroom() {
  const m = game.mushroom;
  if (!m) return;
  const cam = camera.x;
  const sx = Math.round(m.x - cam), sy = Math.round(m.y);
  ctx.drawImage(SPRITES.mushroom, sx, sy);
}

function drawParticles() {
  const cam = camera.x;
  for (const p of particles) {
    const sx = Math.round(p.x - cam), sy = Math.round(p.y);
    ctx.fillStyle = p.color;
    ctx.fillRect(sx - p.size / 2, sy - p.size / 2, p.size, p.size);
  }
}

function drawHUD() {
  const text = (t, x, y, align, color) => {
    ctx.save();
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = align || 'left';
    ctx.lineWidth = 3;
    ctx.strokeStyle = PAL.textShadow;
    ctx.strokeText(t, x, y);
    ctx.fillStyle = color || '#f4f4f4';
    ctx.fillText(t, x, y);
    ctx.restore();
  };
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(0, 0, VIEW_W, 14);

  text('SCORE ' + String(game.score).padStart(6, '0'), 5, 10);
  text('x' + String(game.coins).padStart(2, '0'), VIEW_W / 2 - 9, 10, 'left', PAL.coin);
  const timeText = 'TIME ' + String(Math.max(0, game.time)).padStart(3, '0');
  text(timeText, VIEW_W - 5, 10, 'right', game.time <= TIME_WARN_THRESHOLD ? PAL.mushCap : '#f4f4f4');

  /* lives */
  text('LIVES x' + game.lives, 5, 24, 'left', PAL.white);
}

function drawDeadOverlayDim() {
  /* nothing — overlay handles it */
}

function render() {
  if (!SPRITES) SPRITES = buildSprites();
  drawSky();
  drawDecor();
  drawTiles();
  drawFlag();
  drawCoins();
  drawEnemies();
  drawMushroom();
  drawParticles();
  drawPlayer();
  drawHUD();
}

/* ================= MAIN LOOP ============================================ */
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = now - last; last = now;
  if (dt > MAX_FRAME_DELTA) dt = MAX_FRAME_DELTA;
  acc += dt;
  while (acc >= STEP) { update(); acc -= STEP; }
  render();
}

/* ================= BOOT ================================================== */
function boot() {
  ensureAudio();
  buildLevel();
  resize();
  el('best-score-title').textContent = String(game.best).padStart(6, '0');
  el('btn-mute').textContent = 'SOUND: ' + (muted ? 'OFF' : 'ON');
  el('btn-scan').textContent = 'SCANLINES: ' + (localStorage.getItem('m1_scan') === '1' ? 'ON' : 'OFF');
  const scan = el('scanlines');
  scan.classList.toggle('off', localStorage.getItem('m1_scan') !== '1');

  /* headless self-test: ?test=1 runs simulations and dumps results */
  const q = new URLSearchParams(window.location.search);
  if (q.get('play')) {
    game.state = 'play';
    showOverlay(null);
  } else {
    showOverlay('title');
  }

  if (q.get('test') === '1') runSelfTest();

  requestAnimationFrame(t => { last = t; acc = 0; requestAnimationFrame(frame); });
}

/* ================= HEADLESS SELF-TEST ==================================== */
function runSelfTest() {
  const outEl = document.getElementById('selftest-results') || (() => {
    const el2 = document.createElement('div');
    el2.id = 'selftest-results';
    document.body.appendChild(el2);
    return el2;
  })();
  const results = [];
  const log = (name, ok, extra) => { results.push({ name: name, ok: ok, extra: extra || '' }); };
  const assert = (name, cond, extra) => log(name, !!cond, extra);

  /* snapshot + restore so the test never mutates a real run */
  const saved = {
    state: game.state, score: game.score, coins: game.coins, lives: game.lives,
    best: game.best, time: game.time, oneUpDone: game.oneUpDone,
    player: { x: player.x, y: player.y, vx: player.vx, vy: player.vy, big: player.big, h: player.h, w: player.w }
  };

  /* 1. level builds */
  assert('level builds', level && tiles, 'w=' + LEVEL_W + ' h=' + ROWS);
  assert('spawns have no solid tile', !solidAt(Math.floor(player.x / TILE), Math.floor((player.y + 1) / TILE)), '(x=' + player.x + ', y=' + player.y + ')');

  /* 2. player lands and can run — the game must be in the play state.
     Enemies are parked so they cannot interfere with the movement tests. */
  game.state = 'play';
  enemies.forEach(e => { e.active = false; e.dead = ENEMY_PIT_DEAD; });
  let landed = false;
  for (let i = 0; i < 180; i++) { update(); if (player.onGround) landed = true; }
  assert('player lands', landed);
  const startX = player.x;
  input.right = true;
  for (let i = 0; i < 120; i++) update();
  input.right = false;
  assert('player moves right', player.x > startX + 8, 'dx=' + (player.x - startX).toFixed(1));

  /* 3. jump works */
  const preY = player.y;
  input.jumpQueued = true; input.jump = true;
  for (let i = 0; i < 5; i++) update();
  assert('jump rises', player.y < preY - 4, 'dy=' + (player.y - preY).toFixed(1));
  input.jump = false;
  for (let i = 0; i < 120; i++) update();

  /* 4. block bonk: teleport above the block, land, then jump into it */
  enemies.forEach(e => { e.active = false; e.dead = ENEMY_PIT_DEAD; });
  player.big = false; player.h = PLAYER_SMALL_H; player.w = PLAYER_SMALL_W;
  player.x = 13 * TILE + 2; player.y = (GROUND_TOP - 1) * TILE;
  player.vy = 0; player.vx = 0; player.onGround = false; player.big = false;
  player.y = Math.min(player.y, GROUND_TOP * TILE - player.h - 1);
  for (let i = 0; i < 40; i++) update(); /* land */
  input.jumpQueued = true; input.jump = true;
  let bonk = false;
  for (let i = 0; i < 90; i++) {
    update();
    if (player.hitBlock) { bonk = true; break; }
  }
  input.jump = false;
  assert('block bonk registered', bonk);

  /* 5. enemy stomp: teleport above an enemy in the air */
  enemies.forEach(e => { e.active = false; e.dead = ENEMY_PIT_DEAD; });
  enemies[0].x = player.x; enemies[0].active = true;
  enemies[0].dead = 0;
  const scoreBefore = game.score;
  player.y = enemies[0].y - player.h - 2;
  player.vy = 1.2; player.onGround = false; player.hurtTime = 0;
  input.jump = false;
  for (let i = 0; i < 20; i++) update();
  assert('stomp kills enemy', enemies[0].dead > 0, 'dead=' + enemies[0].dead);
  assert('stomp scores', game.score > scoreBefore, 'score=' + game.score);

  /* 6. flag triggers startFlag and the level completes */
  enemies.forEach(e => { e.active = false; e.dead = ENEMY_PIT_DEAD; });
  player.x = level.flagX - 6; player.y = 150; player.vy = 0; player.vx = 0; player.onGround = false; player.hurtTime = 0;
  input.jump = false; input.left = false; input.right = false;
  for (let i = 0; i < 4; i++) update();
  assert('flag triggers flag state', game.state === 'flag', 'state=' + game.state);
  for (let i = 0; i < 300 && game.state !== 'win'; i++) update();
  assert('flag slide completes the level', game.state === 'win', 'state=' + game.state);

  /* 7. death and respawn — lives must be kept through respawnLevel */
  stopMusic();
  buildLevel(); /* fresh world */
  game.state = 'play';
  enemies.forEach(e => { e.active = false; e.dead = ENEMY_PIT_DEAD; });
  const livesAfterDeath = game.lives;
  player.x = 48 * TILE + 6; player.y = 170; player.vx = 0; player.vy = 0; player.onGround = false; player.hurtTime = 0;
  for (let i = 0; i < 120 && game.state === 'play'; i++) update();
  assert('falls into a pit and enters the dead state', game.state === 'dead', 'state=' + game.state);
  let respawned = false;
  for (let i = 0; i < 200; i++) {
    update();
    if (game.state === 'play' && game.lives === livesAfterDeath - 1) { respawned = true; break; }
  }
  assert('respawn keeps the lost lives', respawned, 'state=' + game.state + ' lives=' + game.lives);

  /* 8. no NaN positions */
  assert('positions finite', isFinite(player.x) && isFinite(player.y) && isFinite(player.vy));

  /* restore the saved state — the self-test never mutates a real run */
  stopMusic();
  buildLevel();
  game.state = saved.state;
  game.score = saved.score; game.coins = saved.coins; game.lives = saved.lives;
  game.best = saved.best; game.time = saved.time; game.oneUpDone = saved.oneUpDone;
  player.x = saved.player.x; player.y = saved.player.y; player.vx = saved.player.vx;
  player.vy = saved.player.vy; player.big = saved.player.big; player.h = saved.player.h; player.w = saved.player.w;
  input.left = false; input.right = false; input.jump = false; input.jumpQueued = false;
  showOverlay(saved.state === 'title' ? 'title' : null);

  /* write results */
  const pass = results.filter(r => r.ok).length;
  const total = results.length;
  outEl.innerHTML = '<h1>SELF-TEST ' + pass + '/' + total + '</h1><ul>' +
    results.map(r => '<li class="' + (r.ok ? 'ok' : 'fail') + '">' + (r.ok ? 'PASS' : 'FAIL') + ' · ' + r.name + (r.extra ? ' <span>' + r.extra + '</span>' : '') + '</li>').join('') +
    '</ul>';
  outEl.style.cssText = 'position:fixed;left:8px;bottom:8px;max-width:min(95vw,560px);z-index:99;background:rgba(13,17,23,.92);border:1px solid #2a3542;border-radius:8px;padding:10px;font:12px/1.5 monospace;color:#e6edf3;max-height:50vh;overflow:auto;';
  outEl.querySelectorAll('li').forEach(li => { li.style.cssText = 'border-left:3px solid #3a4552;padding:2px 6px;margin:3px 0;'; });
  outEl.querySelectorAll('li.ok').forEach(li => li.style.borderColor = '#4fd455');
  outEl.querySelectorAll('li.fail').forEach(li => li.style.borderColor = '#ff5a3c');
  const h1 = outEl.querySelector('h1');
  h1.style.cssText = 'margin:0 0 8px;font-size:14px;color:' + (pass === total ? '#7ee06a' : '#ff9a3c') + ';';
}

/* expose debug/test helpers */
window.__m1 = {
  get game() { return game; },
  get player() { return player; },
  get enemies() { return enemies; },
  get state() { return game.state; },
  testUpdate: function() { update(); }
};

/* ================= GO ================================================== */
boot();

})();
