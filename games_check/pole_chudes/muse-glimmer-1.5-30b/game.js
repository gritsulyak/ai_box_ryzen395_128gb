'use strict';
/* Поле чудес — game logic. Rules researched from 1tv.ru / Wikipedia
   (The Field of Wonders): spin -> name a letter, points x occurrences,
   Bankrupt wipes the score, Prize = take a gift and leave or +750,
   wrong whole-word guess = out of the round, final + super game. */

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[randInt(0, arr.length - 1)];
const normalize = s => (s || '').toUpperCase().replace(/Ё/g, 'Е').replace(/[^\p{L}\p{N}]/gu, '');
const fmt = (key, vars) => {
  let s = (I18N[key] && I18N[key][S.lang]) || key;
  for (const k in (vars || {})) s = s.replaceAll('{' + k + '}', vars[k]);
  return s;
};

const S = {
  lang: localStorage.getItem('pole-lang') || 'ru',
  sound: localStorage.getItem('pole-sound') !== '0',
  mode: 'full', themeId: 'dictionary', playerName: 'Вы',
  gen: 0, phase: 'setup', round: 0, isFinal: false,
  players: [], current: 0, answer: '', revealed: [],
  used: new Set(), letterState: {}, streak: 0,
  awaiting: null, busy: false, roundWins: {}, seenWords: [],
  finalScore: 0, bought: [], superPrize: null, superTimer: null,
  wheelAngle: 0, stats: JSON.parse(localStorage.getItem('pole-stats') || '{"games":0,"wins":0,"best":0}'),
};

const saveStats = () => localStorage.setItem('pole-stats', JSON.stringify(S.stats));
const botById = id => BOTS.find(b => b.id === id);
const curPlayer = () => S.players[S.current];
const activePlayers = () => S.players.filter(p => !p.out);
const themeNow = () => THEMES.find(t => t.id === S.themeId)[S.lang];
const alphabet = () => [...ALPHABETS[S.lang]];

/* ---------- sound (WebAudio, no files) ---------- */
let AC = null;
function beep(freq, dur = .12, type = 'sine', delay = 0, vol = .12) {
  if (!S.sound) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    const t = AC.currentTime + delay;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* audio unavailable */ }
}
const sfx = {
  tick: () => beep(700, .03, 'square', 0, .04),
  good: () => { beep(660, .12); beep(880, .15, 'sine', .1); },
  bad:  () => beep(180, .25, 'sawtooth', 0, .08),
  win:  () => [523, 659, 784, 1047].forEach((f, i) => beep(f, .18, 'sine', i * .12)),
  bankrupt: () => [400, 320, 240, 140].forEach((f, i) => beep(f, .16, 'sawtooth', i * .11, .07)),
  prize: () => [880, 1100, 1320].forEach((f, i) => beep(f, .12, 'sine', i * .09)),
};

/* ---------- UI helpers ---------- */
function showScreen(id) {
  ['setupScreen', 'gameScreen', 'prizesScreen', 'superScreen', 'overScreen']
    .forEach(x => $('#' + x).classList.toggle('hidden', x !== id));
  document.body.classList.toggle('in-game', id === 'gameScreen');
  window.scrollTo({ top: 0 });
}

/* Pixel portraits (12×12 sprites from data.js) drawn to a canvas.
   blink frame: eye pixels (E) are replaced by the surrounding face colour. */
function blinkRows(sprite) {
  return sprite.rows.map((row, y) => [...row].map((ch, x) => {
    if (ch !== 'E') return ch;
    for (const dy of [-1, 1]) {
      const c = sprite.rows[y + dy] && sprite.rows[y + dy][x];
      if (c && c !== 'E' && c !== 'K' && sprite.palette[c]) return c;
    }
    for (const dx of [-1, 1]) {
      const c = row[x + dx];
      if (c && c !== 'E' && c !== 'K' && sprite.palette[c]) return c;
    }
    return ch;
  }).join(''));
}
function drawPixel(canvas, sprite, blink = false) {
  if (!canvas || !sprite) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const rows = blink ? blinkRows(sprite) : sprite.rows;
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const color = sprite.palette[ch];
    if (!color) return;
    ctx.fillStyle = color; ctx.fillRect(x, y, 1, 1);
  }));
}
function blinkSprite(canvas) {
  const sprite = SPRITES[canvas.dataset.sprite];
  if (!sprite) return;
  drawPixel(canvas, sprite, true);
  clearTimeout(canvas._blinkT);
  canvas._blinkT = setTimeout(() => drawPixel(canvas, sprite, false), 150);
}
function scheduleBlinks() {
  setInterval(() => {
    $$('canvas.sprite').forEach(c => {
      if (c.offsetParent === null) return;
      if (Math.random() < .7) setTimeout(() => blinkSprite(c), randInt(0, 650));
    });
  }, 1900);
}
function renderCast() {
  const el = $('#castPreview'); if (!el) return;
  el.innerHTML = BOTS.map((b, i) => `
    <div class="cast-card" style="--bot-color:${b.color};--i:${i}">
      <canvas class="sprite" width="12" height="12" data-sprite="${b.id}"></canvas>
      <span>${b[S.lang].name}</span>
    </div>`).join('');
  $$('#castPreview canvas.sprite').forEach(c => drawPixel(c, SPRITES[c.dataset.sprite]));
}
function mountHosts() {
  const tpl = $('#hostTpl');
  if (!tpl) return;
  $$('[data-host]').forEach(el => { if (!el.firstElementChild) el.appendChild(tpl.content.cloneNode(true)); });
}
function hostTalk(ms) {
  $$('.host-svg').forEach(svg => {
    svg.classList.add('talking');
    clearTimeout(svg._talkT);
    svg._talkT = setTimeout(() => svg.classList.remove('talking'), ms || 1200);
  });
}
function hostSay(text) {
  const el = $('#hostSpeech'); if (el) el.textContent = text;
  hostTalk(Math.min(4200, Math.max(900, (text || '').length * 55)));
}
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('hidden'), 2200);
}
function showModal(html) {
  $('#modalBox').innerHTML = html; $('#modalBack').classList.remove('hidden');
  const f = $('#modalBox .modal-input, #modalBox .choice-btn, #modalBox .chest'); if (f) setTimeout(() => f.focus(), 50);
}
function closeModal() { $('#modalBack').classList.add('hidden'); $('#modalBox').innerHTML = ''; }
function modalPromise(html) {
  return new Promise(res => {
    showModal(html);
    $('#modalBox').querySelectorAll('[data-res]').forEach(b =>
      b.addEventListener('click', () => {
        const inp = $('#modalBox input'); if (inp) S._lastModalValue = inp.value;
        const v = b.dataset.res; closeModal(); res(v);
      }));
    const inp = $('#modalBox input');
    const btn = $('#modalBox [data-res="ok"]');
    if (inp && btn) inp.addEventListener('keydown', e => { if (e.key === 'Enter') btn.click(); });
  });
}

function applyLang() {
  document.documentElement.lang = S.lang;
  $$('[data-i18n]').forEach(el => {
    const v = I18N[el.dataset.i18n] && I18N[el.dataset.i18n][S.lang];
    if (v) el.innerHTML = v;
  });
  $('#langBtn').textContent = S.lang === 'ru' ? '🇷🇺 RU' : '🇬🇧 EN';
  $('#soundBtn').textContent = S.sound ? '🔊' : '🔇';
  $('#playerNameInput').value = S.playerName;
  renderThemes(); renderStats(); renderCast();
  if (S.phase === 'playing') renderAll();
}

function renderStats() {
  $('#statGames').textContent = `🎮 ${S.stats.games}`;
  $('#statWins').textContent = `🏆 ${S.stats.wins}`;
  $('#statBest').textContent = `⭐ ${S.stats.best}`;
}
function renderThemes() {
  $('#themeGrid').innerHTML = THEMES.map(t => {
    const sub = t.dictionary
      ? `${(S.lang === 'ru' ? DICT_RU.length : DICT_EN.length).toLocaleString(S.lang === 'ru' ? 'ru-RU' : 'en-US')} ${fmt('dictWords')}`
      : `${t[S.lang].words.length} ${fmt('themeWords')}`;
    return `
    <button class="theme-card ${t.id === S.themeId ? 'sel' : ''}" data-theme="${t.id}">
      <span class="t-icon">${t.icon}</span>${t[S.lang].name}
      <small>${sub}</small>
    </button>`;
  }).join('');
  $$('#themeGrid .theme-card').forEach(b => b.addEventListener('click', () => {
    S.themeId = b.dataset.theme; beep(600, .08); renderThemes();
  }));
}

/* ---------- wheel ---------- */
function sectorColor(sec) {
  if (typeof sec === 'number') return sec >= 600 ? '#f4a261' : sec >= 300 ? '#457b9d' : '#2a6f97';
  return { '0': '#888', BANKRUPT: '#e63946', PRIZE: '#2a9d8f', PLUS: '#ffb703', CHANCE: '#9b5de5', X2: '#ef476f' }[sec];
}
function sectorLabel(sec) {
  if (typeof sec === 'number') return fmt('sectorPoints', { n: sec });
  return { '0': fmt('sectorZero'), BANKRUPT: fmt('sectorBankrupt'), PRIZE: fmt('sectorPrize'),
           PLUS: fmt('sectorPlus'), CHANCE: fmt('sectorChance'), X2: fmt('sectorX2') }[sec];
}
function drawWheel(angleDeg) {
  const cv = $('#wheelCanvas'), ctx = cv.getContext('2d');
  const cx = cv.width / 2, cy = cv.height / 2, r = cx - 4;
  const step = 360 / WHEEL_SECTORS.length;
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(angleDeg * Math.PI / 180);
  WHEEL_SECTORS.forEach((sec, i) => {
    const a0 = (-90 + i * step) * Math.PI / 180, a1 = (-90 + (i + 1) * step) * Math.PI / 180;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, a0, a1); ctx.closePath();
    ctx.fillStyle = sectorColor(sec); ctx.fill();
    ctx.strokeStyle = '#fff8e7'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save(); ctx.rotate((a0 + a1) / 2); ctx.textAlign = 'right';
    ctx.fillStyle = typeof sec === 'number' ? '#fff' : '#14213d';
    ctx.font = `900 ${typeof sec === 'number' ? 20 : 15}px system-ui`;
    ctx.fillText(typeof sec === 'number' ? sec : sec.replace('BANKRUPT', S.lang === 'ru' ? 'БАНКРОТ' : 'BANKRUPT')
      .replace('PRIZE', S.lang === 'ru' ? 'ПРИЗ' : 'PRIZE').replace('CHANCE', S.lang === 'ru' ? 'ШАНС' : 'CHANCE'),
      r - 12, 7);
    ctx.restore();
  });
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 6; ctx.stroke();
}
function spinWheel(duration = 3600) {
  return new Promise(res => {
    const target = randInt(0, WHEEL_SECTORS.length - 1);
    const step = 360 / WHEEL_SECTORS.length;
    const targetR = (360 - ((target * step + step / 2) % 360)) % 360;
    const start = S.wheelAngle, cur = ((start % 360) + 360) % 360;
    const end = start + 360 * 5 + ((targetR - cur + 360) % 360);
    const t0 = performance.now(); let lastSector = -1;
    (function frame(now) {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      S.wheelAngle = start + (end - start) * eased;
      drawWheel(S.wheelAngle);
      const under = Math.floor(((((-S.wheelAngle) % 360) + 360) % 360) / step);
      if (under !== lastSector) { lastSector = under; sfx.tick(); }
      if (p < 1) requestAnimationFrame(frame);
      else { S.wheelAngle = end; drawWheel(end); res(WHEEL_SECTORS[target]); }
    })(t0);
  });
}

/* ---------- round setup ---------- */
function pickWord() {
  const theme = THEMES.find(t => t.id === S.themeId);
  if (theme.dictionary) {
    /* 25 000-word downloaded dictionary (6–11 letters, no trivial short
       words): no definitions exist, so the clue gives length + first letter,
       which is pre-revealed on the board. */
    const w = pick(S.lang === 'ru' ? DICT_RU : DICT_EN);
    return { w, h: fmt('dictHint', { len: w.length, first: w[0] }), revealFirst: true };
  }
  const pool = themeNow().words.filter(w => !S.seenWords.includes(w.w));
  const entry = pick(pool.length ? pool : themeNow().words);
  S.seenWords.push(entry.w);
  return entry;
}
function makePlayer(id, botDef) {
  if (id === 'you') return { id, isBot: false, name: S.playerName, emoji: '🧑', color: '#ffd166', score: 0, out: false, gift: null };
  return { id, isBot: true, bot: botDef, name: botDef[S.lang].name, emoji: botDef.emoji, color: botDef.color, score: 0, out: false, gift: null };
}
function startGame() {
  S.gen++; S.seenWords = []; S.roundWins = {}; S.bought = []; S.finalScore = 0; S.superPrize = null;
  S.mode = document.querySelector('input[name="mode"]:checked')?.value || 'full';
  S.playerName = $('#playerNameInput').value.trim() || (S.lang === 'ru' ? 'Вы' : 'You');
  localStorage.setItem('pole-name', S.playerName);
  S.stats.games++; saveStats(); renderStats();
  showScreen('gameScreen');
  if (S.mode === 'quick') startRound(1, false); else startRound(1, false);
}
function startRound(n, isFinal) {
  const gen = S.gen;
  S.round = n; S.isFinal = isFinal; S.phase = 'playing'; S.streak = 0; S.used = new Set(); S.letterState = {};
  const botIds = isFinal ? finalists() : (ROUND_ROSTERS[n - 1] || ROUND_ROSTERS[0]);
  S.players = [makePlayer('you'), ...botIds.map(id => makePlayer(id, botById(id)))];
  const entry = pickWord(); S.answer = entry.w; S.entry = entry;
  S.revealed = [...S.answer].map(ch => ch === ' ' || ch === '-' ? true : false);
  if (entry.revealFirst) S.revealed[0] = true;
  S.current = 0; S.awaiting = null; S.busy = false;
  $('#spinBtn').disabled = false; $('#guessWordBtn').disabled = false;
  $('#pickArea').classList.add('hidden'); $('#sectorResult').textContent = '—';
  const clueBox = $('#gameScreen .clue-box');
  if (clueBox) clueBox.classList.remove('hidden');
  $('#roundResult').classList.add('hidden'); $('#roundResult').innerHTML = '';
  renderAll();
  const welcome = isFinal ? fmt('hostFinal') : fmt('hostWelcome');
  hostSay(welcome);
  $('#players').animate?.({ opacity: [.3, 1] }, { duration: 400 });
  botIntro(gen);
  setTimeout(() => { if (gen === S.gen) runTurn(); }, 700);
}
function botIntro(gen) {
  S.players.filter(p => p.isBot).forEach((p, i) =>
    setTimeout(() => { if (gen === S.gen && S.phase === 'playing') hostSay(p.bot[S.lang].intro); }, 900 + i * 1100));
}
function finalists() {
  const scored = BOTS.map(b => ({ b, wins: S.roundWins[b.id] || 0 }))
    .sort((a, c) => (c.wins - a.wins) || (c.b.skill - a.b.skill));
  return scored.slice(0, 2).map(x => x.b.id);
}

/* ---------- rendering ---------- */
function renderAll() { renderBoard(); renderKeyboard(); renderPlayers(); renderMeta(); renderUsed(); }
function renderMeta() {
  $('#roundLabel').textContent = S.isFinal ? fmt('finalRound') : fmt('round', { n: S.round });
  $('#themeLabel').textContent = fmt('themeIs', { theme: themeNow().name });
  const p = curPlayer();
  $('#turnLabel').textContent = p ? (p.isBot ? fmt('turnOf', { name: p.name }) : fmt('yourTurn')) : '';
  $('#turnLabel').classList.toggle('gold', !!p && !p.isBot);
  $('#clueTheme').textContent = fmt('themeIs', { theme: themeNow().name });
  $('#clueHint').textContent = fmt('hintIs', { hint: S.entry ? S.entry.h : '' });
}
function renderBoard() {
  $('#board').innerHTML = [...S.answer].map((ch, i) => {
    if (ch === ' ') return '<div class="tile space"></div>';
    if (ch === '-') return '<div class="tile hyphen">–</div>';
    return `<div class="tile ${S.revealed[i] ? 'revealed' : ''}">${S.revealed[i] ? ch : ''}</div>`;
  }).join('');
}
function renderKeyboard() {
  $('#keyboard').innerHTML = alphabet().map(ch => {
    const st = S.letterState[ch];
    const dis = !S.awaiting || S.awaiting.player.id !== 'you' || S.busy;
    return `<button class="key ${st || ''}" data-letter="${ch}" ${dis ? 'disabled' : ''}>${ch}</button>`;
  }).join('');
  $$('#keyboard .key').forEach(b => b.addEventListener('click', () => humanLetter(b.dataset.letter)));
}
function renderUsed() {
  $('#usedLetters').textContent = S.used.size ? `${S.lang === 'ru' ? 'Использовано:' : 'Used:'} ${[...S.used].join(' ')}` : '';
}
function renderPlayers() {
  $('#players').innerHTML = S.players.map((p, i) => `
    <div class="player-card ${i === S.current && !p.out ? 'active' : ''} ${p.out ? 'out' : ''}" style="--i:${i}">
      ${p.isBot
        ? `<canvas class="sprite p-sprite" width="12" height="12" data-sprite="${p.id}" aria-hidden="true"></canvas>`
        : `<span class="p-emoji">${p.emoji}</span>`}
      <span class="p-info"><span class="p-name">${p.name}</span><br>
      <span class="p-status">${p.out ? (p.gift ? `🎁 ${p.gift}` : (S.lang === 'ru' ? 'выбыл из тура' : 'out of the round'))
        : (i === S.current ? (S.lang === 'ru' ? 'ходит сейчас' : 'playing now') : (S.lang === 'ru' ? 'ждёт' : 'waiting'))}</span></span>
      <span class="p-score">${p.score}</span>
    </div>`).join('');
  $$('#players canvas.sprite').forEach(c => drawPixel(c, SPRITES[c.dataset.sprite]));
}
function setSector(text) { $('#sectorResult').textContent = text; }

/* ---------- turn flow ---------- */
function runTurn() {
  if (S.phase !== 'playing' || S.gen !== S.gen) return;
  const p = curPlayer(); if (!p || p.out) return passTurn();
  renderAll();
  $('#spinBtn').disabled = p.isBot || S.busy;
  $('#guessWordBtn').disabled = p.isBot || S.busy;
  if (p.isBot) {
    const gen = S.gen;
    setTimeout(() => { if (gen === S.gen && S.phase === 'playing' && curPlayer() === p) botPlay(p, gen); }, 1000);
  }
}
function passTurn() {
  if (activePlayers().length <= 1) {
    const last = activePlayers()[0];
    if (last) endRound(last, true);
    return;
  }
  S.streak = 0; S.awaiting = null; S.busy = false;
  do { S.current = (S.current + 1) % S.players.length; } while (curPlayer().out);
  renderAll(); runTurn();
}
async function botPlay(p, gen) {
  if (S.phase !== 'playing' || gen !== S.gen) return;
  const hidden = [...S.answer].filter((ch, i) => !S.revealed[i] && ch !== ' ' && ch !== '-').length;
  const total = [...S.answer].filter(ch => ch !== ' ' && ch !== '-').length;
  const ratio = 1 - hidden / total;
  if (ratio >= p.bot.wordGuessAt && hidden >= 1 && Math.random() < .55 + p.bot.skill * .4) {
    const ok = Math.random() < Math.min(.9, .35 + p.bot.skill * .45 + ratio * .2);
    await new Promise(r => setTimeout(r, 700));
    if (gen !== S.gen || S.phase !== 'playing') return;
    if (ok) { S.revealed = S.revealed.map(() => true); renderBoard(); endRound(p, false); }
    else {
      p.out = true; hostSay(fmt('wordWrong', { name: p.name })); sfx.bad();
      renderAll(); passTurn();
    }
    return;
  }
  S.busy = true; renderAll();
  hostSay(fmt('turnOf', { name: p.name }));
  const sec = await spinWheel(3000);
  if (gen !== S.gen || S.phase !== 'playing') return;
  setSector(fmt('wheelSector', { sector: sectorLabel(sec) }));
  await applySector(sec, p, gen);
  if (gen !== S.gen || S.phase !== 'playing') return;
  /* applySector either passed (it calls passTurn) or ended; if it returned 'stay', loop again */
  if (S.awaiting && S.awaiting.player === p && !p.isBot) return;
  /* bot stays only via applySector returning; detect: still current & not busy-flagged */
  if (curPlayer() === p && !p.out && S.phase === 'playing' && !S._passed) botPlay(p, gen);
  S._passed = false;
}
async function applySector(sec, p, gen) {
  S._passed = false;
  const stay = () => { S.busy = false; if (p.isBot) { /* looped by caller */ } else runTurn(); };
  const pass = () => { S._passed = true; passTurn(); };
  if (typeof sec === 'number') {
    if (p.isBot) {
      const letter = botPickLetter(p);
      await new Promise(r => setTimeout(r, 500));
      if (gen !== S.gen || S.phase !== 'playing') return;
      const r = await revealLetter(letter, p, sec);
      r === 'stay' ? stay() : pass();
    } else {
      S.awaiting = { player: p, value: sec, kind: 'points' };
      hostSay(fmt('pickLetter')); renderKeyboard();
    }
    return;
  }
  if (sec === '0') { hostSay(fmt('zeroMsg', { name: p.name })); pass(); return; }
  if (sec === 'BANKRUPT') {
    p.score = 0; S.streak = 0; sfx.bankrupt(); hostSay(fmt('bankruptMsg', { name: p.name }));
    renderAll(); pass(); return;
  }
  if (sec === 'X2') { p.score *= 2; hostSay(fmt('x2Msg', { name: p.name })); sfx.prize(); renderAll(); pass(); return; }
  if (sec === 'PRIZE') {
    sfx.prize();
    if (p.isBot) {
      if (p.score < 400 && Math.random() < p.bot.prizeLust + .3) {
        p.out = true; p.gift = pick(GIFTS); hostSay(fmt('botTookPrize', { name: p.name }));
        renderAll(); pass();
      } else {
        p.score += 750; hostSay(fmt('botKeptPrize', { name: p.name })); renderAll(); stay();
      }
    } else {
      const choice = await modalPromise(`<h2>🎁 ${fmt('prizeMsg', { name: p.name })}</h2>
        <button class="choice-btn" data-res="take">${fmt('takePrize')}<small>${fmt('takePrizeDesc')}</small></button>
        <button class="choice-btn" data-res="continue">${fmt('continuePrize')}<small>${fmt('continuePrizeDesc')}</small></button>`);
      if (gen !== S.gen || S.phase !== 'playing') return;
      if (choice === 'take') {
        p.out = true; p.gift = fmt(pick(GIFTS)); hostSay(fmt('yourGift', { gift: p.gift }));
        renderAll(); pass();
      } else { p.score += 750; hostSay(fmt('letterHit', { pts: 750, name: p.name })); renderAll(); stay(); }
    }
    return;
  }
  if (sec === 'PLUS') {
    if (p.isBot) {
      const idx = [...S.answer].findIndex((ch, i) => !S.revealed[i] && ch !== ' ' && ch !== '-');
      await new Promise(r => setTimeout(r, 500));
      if (gen !== S.gen) return;
      const r = await revealLetter(S.answer[idx], p, 0);
      r === 'stay' ? stay() : pass();
    } else {
      const idx = await humanPickPosition();
      if (idx == null || gen !== S.gen || S.phase !== 'playing') return;
      const r = await revealLetter(S.answer[idx], p, 0);
      r === 'stay' ? stay() : pass();
    }
    return;
  }
  if (sec === 'CHANCE') {
    if (p.isBot) {
      const letter = botPickLetter(p);
      await new Promise(r => setTimeout(r, 500));
      if (gen !== S.gen) return;
      const r = await revealLetter(letter, p, 0);
      r === 'stay' ? stay() : pass();
    } else {
      S.awaiting = { player: p, value: 0, kind: 'chance' };
      hostSay(fmt('freeLetter')); renderKeyboard();
    }
  }
}
function botPickLetter(p) {
  const cands = alphabet().filter(ch => !S.used.has(ch));
  if (!cands.length) return null;
  if (Math.random() < (1 - p.bot.skill) * .45) return pick(cands);
  const vowels = VOWELS[S.lang];
  return cands.map(ch => ({
    ch, score: (FREQ[S.lang][ch] || 0) + (p.bot.vowelBias ? (vowels.has(ch) ? 3 : -1) : (vowels.has(ch) ? -1 : 1)) + rand(0, 2),
  })).sort((a, b) => b.score - a.score)[0].ch;
}
async function revealLetter(letter, p, value) {
  if (!letter || S.used.has(letter)) return 'stay';
  S.used.add(letter);
  const occ = [...S.answer].filter(ch => ch === letter).length;
  if (occ) {
    S.letterState[letter] = 'good';
    S.revealed = S.revealed.map((r, i) => S.answer[i] === letter ? true : r);
    p.score += value * occ; S.streak++;
    sfx.good(); hostSay(fmt('letterHit', { pts: value * occ, name: p.name }));
    renderAll();
    if ([...S.answer].every((ch, i) => S.revealed[i] || ch === ' ' || ch === '-')) {
      hostSay(fmt('lastLetter')); endRound(p, false); return 'ended';
    }
    if (S.streak >= 3) { S.streak = 0; await chestBonus(p); }
    return 'stay';
  }
  S.letterState[letter] = 'bad'; S.streak = 0;
  sfx.bad(); hostSay(fmt('letterMiss', { name: p.name })); toast(fmt('toastMiss'));
  renderAll();
  return 'pass';
}
async function chestBonus(p) {
  if (p.isBot) {
    if (Math.random() < .5) { p.score += 500; hostSay(fmt('streakWin')); }
    else hostSay(fmt('streakLose'));
    renderAll(); return;
  }
  const winChest = randInt(0, 1);
  const choice = await modalPromise(`<h2>🌟 ${fmt('streakBonus')}</h2>
    <div class="chest-row">
      <button class="chest" data-res="0">🧰</button><button class="chest" data-res="1">🧰</button>
    </div>`);
  if (choice == null) return;
  if (Number(choice) === winChest) { p.score += 500; toast(fmt('streakWin')); sfx.prize(); }
  else toast(fmt('streakLose'));
  renderAll();
}
function humanLetter(letter) {
  if (!S.awaiting || S.awaiting.player.id !== 'you' || S.busy) return;
  const { value, kind } = S.awaiting; S.awaiting = null;
  beep(500, .07);
  revealLetter(letter, curPlayer(), kind === 'points' ? value : 0).then(r => {
    if (S.phase !== 'playing') return;
    if (r === 'stay') runTurn(); else if (r === 'pass') passTurn();
  });
}
function humanPickPosition() {
  return new Promise(res => {
    const area = $('#pickArea'); area.classList.remove('hidden');
    area.innerHTML = `<div class="pick-title">${fmt('pickPosition')}</div><div class="pick-row">` +
      [...S.answer].map((ch, i) => !S.revealed[i] && ch !== ' ' && ch !== '-'
        ? `<button class="pick-btn" data-idx="${i}">${i + 1}</button>` : '').join('') + '</div>';
    area.querySelectorAll('.pick-btn').forEach(b => b.addEventListener('click', () => {
      area.classList.add('hidden'); area.innerHTML = ''; res(Number(b.dataset.idx));
    }));
  });
}
$('#spinBtn').addEventListener('click', async () => {
  if (S.phase !== 'playing' || S.busy || curPlayer()?.isBot) return;
  const gen = S.gen; S.busy = true; S.awaiting = null; renderAll();
  hostSay(fmt('hostSpin'));
  const sec = await spinWheel();
  if (gen !== S.gen || S.phase !== 'playing') return;
  S.busy = false;
  setSector(fmt('wheelSector', { sector: sectorLabel(sec) }));
  await applySector(sec, curPlayer(), gen);
});
$('#guessWordBtn').addEventListener('click', async () => {
  if (S.phase !== 'playing' || S.busy || curPlayer()?.isBot) return;
  const gen = S.gen;
  const res = await modalPromise(`<h2>💡 ${fmt('guessWordTitle')}</h2>
    <p>${fmt('guessWordPrompt')}</p>
    <input class="text-input modal-input" id="wordInput" maxlength="24" autocomplete="off">
    <div class="row-gap"><button class="big-btn" data-res="ok">${fmt('confirmGuess')}</button>
    <button class="alt-btn" data-res="cancel">${fmt('cancel')}</button></div>`);
  if (gen !== S.gen || S.phase !== 'playing') return;
  if (res !== 'ok') return;
  const val = normalize(S._lastModalValue || '');
  if (val && val === normalize(S.answer)) {
    S.revealed = S.revealed.map(() => true); renderBoard(); sfx.win();
    endRound(curPlayer(), false);
  } else {
    curPlayer().out = true; hostSay(fmt('wordWrong', { name: curPlayer().name })); sfx.bad();
    renderAll(); passTurn();
  }
});

/* ---------- round / show end ---------- */
function showRoundResult(winner, actionLabel, onNext) {
  const clueBox = $('#gameScreen .clue-box');
  if (clueBox) clueBox.classList.add('hidden');
  const box = $('#roundResult');
  box.innerHTML = `<div class="result-title">${fmt('roundWinner', { name: winner ? winner.name : '' })}</div>
    <div class="result-line">${fmt('roundWinnerBonus')} — ${winner ? winner.name : ''}: ${winner ? winner.score : 0} ${fmt('points')}</div>
    <button class="big-btn" id="roundNextBtn">${actionLabel}</button>`;
  box.classList.remove('hidden');
  box.querySelector('#roundNextBtn').addEventListener('click', onNext, { once: true });
}
function endRound(winner, byElimination) {
  if (S.phase !== 'playing') return;
  S.phase = 'roundEnd'; S.awaiting = null; S.busy = false;
  $('#spinBtn').disabled = true; $('#guessWordBtn').disabled = true;
  S.revealed = S.revealed.map(() => true); renderBoard();
  if (winner) { winner.score += 1000; S.roundWins[winner.id] = (S.roundWins[winner.id] || 0) + 1; }
  S.stats.best = Math.max(S.stats.best, winner ? winner.score : 0); saveStats(); renderStats();
  sfx.win(); hostSay(fmt('roundWinner', { name: winner ? winner.name : '' }));
  /* Show the winner panel inside the board column (no modal backdrop),
     so the guessed word stays visible on the board. */
  if (S.mode === 'quick') {
    showRoundResult(winner, fmt('toResults'), () => endShow(!!winner && winner.id === 'you'));
    return;
  }
  if (S.isFinal) {
    if (winner && winner.id === 'you') {
      S.finalScore = winner.score;
      showRoundResult(winner, fmt('toPrizes'), () => openPrizes());
    } else {
      showRoundResult(winner, fmt('toResults'),
        () => endShow(false, fmt('finalWinnerBot', { name: winner ? winner.name : '' })));
    }
    return;
  }
  if (S.round >= 3) {
    if ((S.roundWins.you || 0) >= 1) {
      showRoundResult(winner, fmt('nextBtn'), () => startRound(4, true));
    } else {
      showRoundResult(winner, fmt('toResults'), () => endShow(false, fmt('notAdvanced')));
    }
    return;
  }
  showRoundResult(winner, fmt('nextBtn'), () => startRound(S.round + 1, false));
}
function endShow(won, extraText) {
  S.phase = 'over'; S.stats.wins += won ? 1 : 0; saveStats(); renderStats();
  showScreen('overScreen');
  $('#overEmoji').textContent = won ? '🏆' : '🎭';
  $('#overTitle').textContent = won ? fmt('youWonShow') : fmt('youLostShow');
  $('#overText').textContent = extraText || '';
  $('#overStats').innerHTML = `
    <span>🎮 ${fmt('gamesPlayed')}: ${S.stats.games}</span>
    <span>🏆 ${fmt('showsWon')}: ${S.stats.wins}</span>
    <span>⭐ ${fmt('bestScore')}: ${S.stats.best}</span>`;
}

/* ---------- prizes & super game ---------- */
function openPrizes() {
  S.phase = 'prizes'; showScreen('prizesScreen');
  $('#prizesInfo').textContent = `${fmt('finalWinnerYou')} — ${fmt('yourScore', { score: S.finalScore })}`;
  renderPrizes();
}
function renderPrizes() {
  $('#prizeGrid').innerHTML = PRIZES.map((pr, i) => {
    const owned = S.bought.includes(i);
    return `<div class="prize-card ${owned ? 'owned' : ''}"><span class="p-icon">${pr.icon}</span>
      <b>${pr[S.lang]}</b><div class="p-cost">${pr.cost} ${fmt('points')}</div>
      <button class="alt-btn" data-buy="${i}" ${owned || S.finalScore < pr.cost ? 'disabled' : ''}>${owned ? fmt('bought') : fmt('buyPrize')}</button></div>`;
  }).join('');
  $$('#prizeGrid [data-buy]').forEach(b => b.addEventListener('click', () => {
    const pr = PRIZES[Number(b.dataset.buy)];
    if (S.finalScore >= pr.cost) {
      S.finalScore -= pr.cost; S.bought.push(Number(b.dataset.buy));
      sfx.prize(); toast(`${pr.icon} ${pr[S.lang]} — ${fmt('bought')}`); renderPrizes();
    } else toast(fmt('insufficient'));
  }));
  $('#prizesInfo').textContent = `${fmt('yourScore', { score: S.finalScore })} · ${S.bought.length
    ? fmt('yourPrizes', { list: S.bought.map(i => PRIZES[i].icon + ' ' + PRIZES[i][S.lang]).join(', ') })
    : fmt('noPrizes')}`;
}
$('#superBtn').addEventListener('click', () => {
  S.phase = 'super'; showScreen('superScreen');
  $('#superArea').classList.add('hidden');
  $('#superPick').innerHTML = `<h2>${fmt('superSpinTitle')}</h2>
    <div id="superCards" style="display:grid;gap:.5rem">
      ${SUPER_PRIZES.map((p, i) => `<div class="super-card" data-i="${i}">${p.icon} <b>${p[S.lang]}</b></div>`).join('')}
    </div><button class="big-btn" id="superSpinBtn" style="margin-top:1rem">${fmt('superSpinBtn')}</button>`;
  $('#superSpinBtn').addEventListener('click', () => {
    const cards = $$('#superCards .super-card'); let ticks = 0;
    const iv = setInterval(() => {
      cards.forEach(c => c.classList.remove('winner'));
      cards[randInt(0, cards.length - 1)].classList.add('winner'); sfx.tick();
      if (++ticks > 16) {
        clearInterval(iv);
        S.superPrize = pick(SUPER_PRIZES);
        cards.forEach(c => c.classList.toggle('winner', c.querySelector('b').textContent === S.superPrize[S.lang]));
        startSuperWord();
      }
    }, 130);
  });
});
function startSuperWord() {
  const entry = pickWord(); S.superAnswer = entry.w; S.superEntry = entry;
  S.superRevealed = [...S.superAnswer].map(ch => ch === ' ' || ch === '-' ? true : false);
  if (entry.revealFirst) S.superRevealed[0] = true;
  S.superPicks = 4; S.superUsed = new Set(); S.phase = 'superPlay';
  $('#superTheme').textContent = fmt('themeIs', { theme: themeNow().name });
  $('#superHint').textContent = fmt('hintIs', { hint: entry.h });
  $('#superArea').classList.remove('hidden');
  renderSuper();
  let left = 60;
  clearInterval(S.superTimer);
  S.superTimer = setInterval(() => {
    left--; const el = $('#superTimer');
    el.textContent = `⏱ ${left}`; el.classList.toggle('low', left <= 10);
    if (left <= 0) { clearInterval(S.superTimer); endSuper(false, fmt('timeUp')); }
  }, 1000);
  $('#superTimer').textContent = '⏱ 60';
}
function renderSuper() {
  $('#superBoard').innerHTML = [...S.superAnswer].map((ch, i) =>
    ch === ' ' ? '<div class="tile space"></div>' : ch === '-' ? '<div class="tile hyphen">–</div>'
      : `<div class="tile ${S.superRevealed[i] ? 'revealed' : ''}">${S.superRevealed[i] ? ch : ''}</div>`).join('');
  $('#superKeyboard').innerHTML = alphabet().map(ch =>
    `<button class="key ${S.superUsed.has(ch) ? 'used' : ''}" data-letter="${ch}" ${S.superPicks <= 0 ? 'disabled' : ''}>${ch}</button>`).join('');
  $$('#superKeyboard .key').forEach(b => b.addEventListener('click', () => superPick(b.dataset.letter)));
  const label = [...$('#superArea').querySelectorAll('p')].pop();
  if (label) label.textContent = `${fmt('superPicks')} ${fmt('picksLeft', { n: S.superPicks })}`;
}
function superPick(letter) {
  if (S.superPicks <= 0 || S.superUsed.has(letter) || S.phase !== 'superPlay') return;
  S.superUsed.add(letter); S.superPicks--;
  S.superRevealed = S.superRevealed.map((r, i) => S.superAnswer[i] === letter ? true : r);
  sfx.good(); renderSuper();
}
$('#superSubmitBtn').addEventListener('click', () => {
  if (S.phase !== 'superPlay') return;
  const val = normalize($('#superAnswerInput').value);
  if (val && val === normalize(S.superAnswer)) endSuper(true);
  else endSuper(false, S.lang === 'ru' ? 'Слово не угадали…' : 'The word wasn\'t guessed…');
});
function endSuper(won, reason) {
  if (S.phase !== 'superPlay' && S.phase !== 'super') return;
  clearInterval(S.superTimer); S.phase = 'over';
  if (won) { S.stats.wins++; saveStats(); renderStats(); endShow(true, fmt('superWon', { prize: S.superPrize ? `${S.superPrize.icon} ${S.superPrize[S.lang]}` : '' })); }
  else {
    const lost = S.bought.length ? ` ${fmt('superLost')}` : '';
    endShow(false, `${reason || ''}${lost}`);
    S.bought = [];
  }
}

/* ---------- setup / header wiring ---------- */
$('#startBtn').addEventListener('click', startGame);
$('#againBtn').addEventListener('click', () => { showScreen('setupScreen'); S.phase = 'setup'; });
$('#overHomeBtn').addEventListener('click', () => { S.gen++; showScreen('setupScreen'); S.phase = 'setup'; });
$('#homeBtn').addEventListener('click', () => { S.gen++; clearInterval(S.superTimer); closeModal(); showScreen('setupScreen'); S.phase = 'setup'; });
$('#finishBtn').addEventListener('click', () => endShow(true));
$('#langBtn').addEventListener('click', () => {
  S.lang = S.lang === 'ru' ? 'en' : 'ru';
  localStorage.setItem('pole-lang', S.lang);
  applyLang();
});
$('#soundBtn').addEventListener('click', () => {
  S.sound = !S.sound; localStorage.setItem('pole-sound', S.sound ? '1' : '0');
  $('#soundBtn').textContent = S.sound ? '🔊' : '🔇';
});
$('#rulesBtn').addEventListener('click', () => {
  modalPromise(`<h2>${fmt('rulesTitle')}</h2>${fmt('rulesBody')}
    <button class="big-btn" data-res="ok" style="width:100%;margin-top:.8rem">${fmt('close')}</button>`);
});
document.addEventListener('keydown', e => {
  if (e.target.matches('input')) return;
  if ($('#modalBack').classList.contains('hidden') === false) return;
  if (S.phase === 'playing' && S.awaiting && S.awaiting.player.id === 'you' && alphabet().includes(e.key.toUpperCase())) {
    humanLetter(e.key.toUpperCase());
  }
  if (S.phase === 'superPlay' && alphabet().includes(e.key.toUpperCase())) superPick(e.key.toUpperCase());
});

/* init */
S.playerName = localStorage.getItem('pole-name') || (S.lang === 'ru' ? 'Вы' : 'You');
mountHosts();
drawWheel(0);
applyLang();
showScreen('setupScreen');
hostTalk(2400);
scheduleBlinks();
