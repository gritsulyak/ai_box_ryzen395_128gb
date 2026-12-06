/* ==========================================================================
   Monopoly Classic — game engine and touch-first UI
   English / Russian, 2–4 players, pass-and-play or bots.
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     Setup constants and state
     ------------------------------------------------------------------------ */

  const STORAGE_LANG = 'monopoly-classic.lang';
  const STORAGE_SOUND = 'monopoly-classic.sound';
  const START_CASH = 1500;
  const JAIL_BAIL = 50;
  const GO_MONEY = 200;
  const MAX_PLAYERS = 4;
  const MIN_PLAYERS = 2;
  const GROUP_ORDER = ['brown', 'lightblue', 'pink', 'orange', 'red', 'yellow', 'green', 'darkblue', 'railroad', 'utility'];

  function readStorage(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (e) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* ignore */ }
  }

  const initialLang = (() => {
    const saved = readStorage(STORAGE_LANG, '');
    if (saved === 'en' || saved === 'ru') return saved;
    return (navigator.language || 'en').toLowerCase().startsWith('ru') ? 'ru' : 'en';
  })();

  const state = {
    lang: initialLang,
    sound: readStorage(STORAGE_SOUND, 'on') !== 'off',
    started: false,
    gameId: 0,
    players: [],
    ownership: [],
    current: 0,
    round: 1,
    phase: 'setup',
    dice: [1, 1],
    doubles: 0,
    jailFailed: false,
    busy: false,
    hint: null,
    log: [],
    decks: { chance: [], chest: [] },
    discards: { chance: [], chest: [] },
    winner: null,
    winnerShown: false,
    botTimer: 0,
    modalOpen: false
  };

  const setupState = {
    players: [
      { uid: 1, name: null, colorId: 'red', bot: false },
      { uid: 2, name: null, colorId: 'blue', bot: true }
    ],
    nextUid: 3
  };

  const refs = {
    app: document.getElementById('app'),
    board: document.getElementById('board'),
    boardCenter: document.getElementById('board-center'),
    boardHint: document.getElementById('board-hint'),
    playersList: document.getElementById('players-list'),
    playersTitle: document.getElementById('players-title'),
    gameLog: document.getElementById('game-log'),
    logTitle: document.getElementById('log-title'),
    clearLog: document.getElementById('clear-log-btn'),
    roundPill: document.getElementById('round-pill'),
    langBtn: document.getElementById('lang-btn'),
    langBtnText: document.getElementById('lang-btn-text'),
    soundBtn: document.getElementById('sound-btn'),
    soundIcon: document.getElementById('sound-icon'),
    soundText: document.getElementById('sound-text'),
    rulesBtn: document.getElementById('rules-btn'),
    rulesText: document.getElementById('rules-text'),
    newGameBtn: document.getElementById('new-game-btn'),
    newGameText: document.getElementById('new-game-text'),
    brandSub: document.getElementById('brand-sub'),
    setupScreen: document.getElementById('setup-screen'),
    setupPlayers: document.getElementById('setup-players'),
    setupPlayersTitle: document.getElementById('setup-players-title'),
    setupTouchNote: document.getElementById('setup-touch-note'),
    setupEyebrow: document.getElementById('setup-eyebrow'),
    setupTitle: document.getElementById('setup-title'),
    setupSub: document.getElementById('setup-sub'),
    setupFootnote: document.getElementById('setup-footnote'),
    addPlayerBtn: document.getElementById('add-player-btn'),
    addPlayerText: document.getElementById('add-player-text'),
    startBtn: document.getElementById('start-btn'),
    startText: document.getElementById('start-text'),
    setupRulesBtn: document.getElementById('setup-rules-btn'),
    setupRulesText: document.getElementById('setup-rules-text'),
    heroTagline: document.getElementById('hero-tagline'),
    chipTouch: document.getElementById('chip-touch'),
    chipBilingual: document.getElementById('chip-bilingual'),
    chipOffline: document.getElementById('chip-offline'),
    modalRoot: document.getElementById('modal-root'),
    toastRoot: document.getElementById('toast-root'),
    liveRegion: document.getElementById('live-region')
  };

  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;

  /* ------------------------------------------------------------------------
     Small utilities
     ------------------------------------------------------------------------ */

  function t(key, vars = {}) {
    const dict = I18N[state.lang] || I18N.en;
    let value = dict[key];
    if (value === undefined) value = I18N.en[key];
    if (value === undefined) return key;
    return String(value).replace(/\{(\w+)\}/g, (match, name) => {
      if (!Object.prototype.hasOwnProperty.call(vars, name)) return match;
      const replacement = vars[name];
      if (name === 'amount' && typeof replacement === 'number') return fmt(replacement);
      if (name === 'space' && typeof replacement === 'number') return spaceName(SPACES[replacement]);
      if (name === 'tax' && typeof replacement === 'string' && (I18N[state.lang] || I18N.en)[replacement]) return t(replacement);
      return String(replacement);
    });
  }

  const numberFormats = {
    en: new Intl.NumberFormat('en-US'),
    ru: new Intl.NumberFormat('ru-RU')
  };

  function fmt(value) {
    const n = Math.round(Number(value) || 0);
    const sign = n < 0 ? '−' : '';
    return sign + (state.lang === 'ru' ? '₽' : '$') + numberFormats[state.lang].format(Math.abs(n));
  }

  function formatDice(values) {
    return `${values[0]} + ${values[1]}`;
  }

  function esc(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function cleanName(value) {
    return String(value || '')
      .replace(/[<>&"'`\\]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 18);
  }

  function playerColor(player) {
    return PLAYER_COLORS.find(c => c.id === player.colorId) || PLAYER_COLORS[0];
  }

  function initialOf(name) {
    return Array.from(name || '?')[0].toUpperCase();
  }

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, reduceMotion ? Math.min(ms, 30) : ms));
  }

  function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  function groupColor(s) {
    if (s.type === 'property') return (GROUPS[s.group] || GROUPS.brown).color;
    if (s.type === 'railroad') return '#39463d';
    if (s.type === 'utility') return '#5c673e';
    return '#3a493e';
  }

  function groupName(s) {
    if (s.type === 'railroad') return t('railroads');
    if (s.type === 'utility') return t('utilities');
    if (!s.group) return '';
    const key = 'group' + s.group.charAt(0).toUpperCase() + s.group.slice(1);
    return t(key);
  }

  function spaceName(s, forBoard = false) {
    if (forBoard && s.board) return s.board[state.lang] || s.board.en;
    return s.name[state.lang] || s.name.en;
  }

  function housesLabel(count) {
    if (count >= 5) return t('hotelsCount');
    if (count === 1) return t('oneHouse');
    return t('housesCount', { n: count });
  }

  function railroadRentLabel(count) {
    return count === 1 ? t('railroadRentOne') : t('railroadRent', { n: count });
  }

  function currentPlayer() {
    return state.players[state.current] || null;
  }

  function playerById(id) {
    return state.players.find(p => p.id === id) || null;
  }

  function activePlayers() {
    return state.players.filter(p => !p.bankrupt);
  }

  function ownedIndices(player) {
    const result = [];
    state.ownership.forEach((own, index) => {
      if (own.owner === player.id) result.push(index);
    });
    return result;
  }

  function groupIndices(group) {
    return SPACES.map((s, i) => (s.group === group && (s.type === 'property' || s.type === 'railroad' || s.type === 'utility')) ? i : -1).filter(i => i >= 0);
  }

  function ownsGroup(player, group) {
    if (!player) return false;
    const ids = groupIndices(group);
    return ids.length > 0 && ids.every(i => state.ownership[i].owner === player.id);
  }

  function groupHouses(group) {
    return groupIndices(group).reduce((sum, i) => sum + state.ownership[i].houses, 0);
  }

  function netWorth(player) {
    let total = player.cash;
    ownedIndices(player).forEach(i => {
      const s = SPACES[i];
      const own = state.ownership[i];
      total += own.mortgaged ? s.price / 2 : s.price;
      if (s.type === 'property') total += own.houses * s.house;
    });
    return Math.round(total);
  }

  function setHint(key, vars = {}) {
    state.hint = { key, vars };
  }

  function announce(text) {
    if (refs.liveRegion) refs.liveRegion.textContent = '';
    setTimeout(() => {
      if (refs.liveRegion) refs.liveRegion.textContent = text;
    }, 20);
  }

  /* ------------------------------------------------------------------------
     Sound — tiny WebAudio synthesiser, no external files
     ------------------------------------------------------------------------ */

  let audioContext = null;

  function initAudio() {
    if (audioContext) {
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioContext = new Ctx();
    } catch (e) {
      audioContext = null;
    }
  }

  function tone(freq, duration = 0.08, type = 'sine', volume = 0.035, delay = 0) {
    if (!state.sound || !audioContext) return;
    try {
      const start = audioContext.currentTime + delay;
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(audioContext.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch (e) { /* ignore audio errors */ }
  }

  function sfx(name) {
    if (!state.sound) return;
    initAudio();
    switch (name) {
      case 'click':
        tone(540, 0.035, 'sine', 0.018);
        break;
      case 'dice':
        tone(210, 0.05, 'square', 0.022);
        tone(180, 0.05, 'square', 0.018, 0.09);
        tone(260, 0.06, 'square', 0.024, 0.18);
        break;
      case 'step':
        tone(430, 0.035, 'triangle', 0.012);
        break;
      case 'money':
        tone(660, 0.09, 'sine', 0.026);
        tone(880, 0.11, 'sine', 0.023, 0.08);
        break;
      case 'buy':
        tone(392, 0.09, 'triangle', 0.03);
        tone(523, 0.1, 'triangle', 0.03, 0.09);
        tone(659, 0.13, 'triangle', 0.028, 0.18);
        break;
      case 'card':
        tone(523, 0.08, 'sine', 0.024);
        tone(415, 0.11, 'sine', 0.022, 0.08);
        break;
      case 'jail':
        tone(120, 0.2, 'sawtooth', 0.026);
        tone(95, 0.28, 'sawtooth', 0.022, 0.18);
        break;
      case 'bad':
        tone(190, 0.12, 'square', 0.025);
        tone(140, 0.18, 'square', 0.02, 0.1);
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.24, 'triangle', 0.028, i * 0.13));
        break;
      case 'start':
        [392, 523, 659].forEach((f, i) => tone(f, 0.14, 'triangle', 0.026, i * 0.1));
        break;
      default:
        tone(440, 0.05, 'sine', 0.02);
    }
  }

  /* ------------------------------------------------------------------------
     Toasts
     ------------------------------------------------------------------------ */

  function toast(message, type = '') {
    if (!refs.toastRoot) return;
    const node = document.createElement('div');
    node.className = 'toast ' + type;
    node.textContent = message;
    refs.toastRoot.appendChild(node);
    while (refs.toastRoot.children.length > 3) refs.toastRoot.firstElementChild.remove();
    setTimeout(() => {
      node.style.opacity = '0';
      node.style.transform = 'translateY(6px)';
      node.style.transition = 'opacity .25s ease, transform .25s ease';
      setTimeout(() => node.remove(), 280);
    }, 2600);
  }

  /* ------------------------------------------------------------------------
     Chrome / language / setup
     ------------------------------------------------------------------------ */

  function renderChrome() {
    document.documentElement.lang = state.lang;
    document.title = `${t('appName')} · ${t('classic')}`;

    refs.brandSub.textContent = t('localizationNote');
    refs.langBtnText.textContent = state.lang === 'en' ? 'EN' : 'RU';
    refs.langBtn.title = t('language');
    refs.langBtn.setAttribute('aria-label', t('language'));
    refs.soundText.textContent = t('sound');
    refs.rulesText.textContent = t('rules');
    refs.rulesBtn.title = t('rules');
    refs.rulesBtn.setAttribute('aria-label', t('rules'));
    refs.newGameText.textContent = t('newGame');
    refs.newGameBtn.title = t('newGame');
    refs.newGameBtn.setAttribute('aria-label', t('newGame'));
    refs.boardHint.textContent = t('tapToInspect');
    refs.playersTitle.textContent = t('players');
    refs.logTitle.textContent = t('log');
    refs.clearLog.title = t('clearLog');
    refs.clearLog.setAttribute('aria-label', t('clearLog'));
    refs.soundBtn.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
    refs.soundIcon.textContent = state.sound ? '♪' : '♪';
    refs.soundIcon.style.opacity = state.sound ? '1' : '.35';
    refs.soundBtn.title = state.sound ? t('soundOn') : t('soundOff');
    refs.soundBtn.setAttribute('aria-label', state.sound ? t('soundOn') : t('soundOff'));

    refs.heroTagline.textContent = t('tagline');
    refs.chipTouch.textContent = t('touchReady');
    refs.chipBilingual.textContent = t('localizationNote');
    refs.chipOffline.textContent = t('offlineReady');
    refs.setupEyebrow.textContent = t('setupEyebrow');
    refs.setupTitle.textContent = t('setupTitle');
    refs.setupSub.textContent = t('setupSubtitle');
    refs.setupPlayersTitle.textContent = t('players');
    refs.setupTouchNote.textContent = t('useTouch');
    refs.addPlayerText.textContent = t('addPlayer');
    refs.startText.textContent = t('startGame');
    refs.setupRulesText.textContent = t('rules');
    refs.setupFootnote.textContent = t('setupFootnote');
    refs.setupScreen.setAttribute('aria-label', t('setupTitle'));

    document.querySelectorAll('.lang-switch').forEach(group => {
      group.setAttribute('aria-label', t('language'));
    });
    document.querySelectorAll('.lang-choice').forEach(btn => {
      const active = btn.dataset.lang === state.lang;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function effectiveSetupName(row) {
    const index = setupState.players.indexOf(row);
    return row.name || t('playerN', { n: index + 1 });
  }

  function renderSetup() {
    renderChrome();
    if (!refs.setupPlayers) return;

    refs.addPlayerBtn.disabled = setupState.players.length >= MAX_PLAYERS;
    refs.setupPlayers.innerHTML = setupState.players.map((row, index) => {
      const color = PLAYER_COLORS.find(c => c.id === row.colorId) || PLAYER_COLORS[0];
      const name = effectiveSetupName(row);
      return `
        <div class="setup-player-row" data-uid="${row.uid}" style="--p-color:${color.color};--p-text:${color.textColor || '#fff'}">
          <span class="setup-color" aria-hidden="true">${index + 1}</span>
          <input class="setup-name" type="text" maxlength="18" autocomplete="off"
                 aria-label="${esc(t('playerName'))}" data-name-input
                 value="${esc(name)}" placeholder="${esc(t('playerN', { n: index + 1 }))}">
          <div class="setup-type" role="group" aria-label="${esc(t('player'))}">
            <button type="button" class="type-choice ${row.bot ? '' : 'active'}" data-type="human" aria-pressed="${row.bot ? 'false' : 'true'}">${t('human')}</button>
            <button type="button" class="type-choice ${row.bot ? 'active' : ''}" data-type="bot" aria-pressed="${row.bot ? 'true' : 'false'}">${t('bot')}</button>
          </div>
          <button type="button" class="remove-player" data-remove-player
                  aria-label="${esc(t('removePlayer'))}" title="${esc(t('removePlayer'))}"
                  ${setupState.players.length <= MIN_PLAYERS ? 'disabled' : ''}>×</button>
        </div>`;
    }).join('');
  }

  function addSetupPlayer() {
    if (setupState.players.length >= MAX_PLAYERS) return;
    const used = new Set(setupState.players.map(r => r.colorId));
    const color = PLAYER_COLORS.find(c => !used.has(c.id)) || PLAYER_COLORS[0];
    setupState.players.push({ uid: setupState.nextUid++, name: null, colorId: color.id, bot: false });
    renderSetup();
    sfx('click');
  }

  function removeSetupPlayer(uid) {
    if (setupState.players.length <= MIN_PLAYERS) return;
    setupState.players = setupState.players.filter(r => r.uid !== uid);
    renderSetup();
    sfx('click');
  }

  function setLang(lang) {
    if (lang !== 'en' && lang !== 'ru') return;
    state.lang = lang;
    writeStorage(STORAGE_LANG, lang);
    if (refs.toastRoot) refs.toastRoot.innerHTML = '';
    renderChrome();
    if (state.started) {
      renderAll();
    } else {
      renderSetup();
    }
  }

  function toggleLang() {
    setLang(state.lang === 'en' ? 'ru' : 'en');
  }

  function toggleSound() {
    state.sound = !state.sound;
    writeStorage(STORAGE_SOUND, state.sound ? 'on' : 'off');
    if (state.sound) {
      initAudio();
      sfx('click');
    }
    renderChrome();
  }

  function startGame() {
    const rows = setupState.players.slice();
    if (rows.length < MIN_PLAYERS) {
      toast(t('needTwoPlayers'), 'bad');
      return;
    }

    state.gameId += 1;
    state.started = true;
    state.players = rows.map((row, index) => {
      const color = PLAYER_COLORS.find(c => c.id === row.colorId) || PLAYER_COLORS[index % PLAYER_COLORS.length];
      const name = cleanName(row.name) || t('playerN', { n: index + 1 });
      return {
        id: index,
        name,
        colorId: color.id,
        colorHex: color.color,
        colorDark: color.dark,
        bot: !!row.bot,
        cash: START_CASH,
        pos: 0,
        inJail: false,
        jailTurns: 0,
        jailCards: [],
        bankrupt: false
      };
    });
    state.ownership = SPACES.map(() => ({ owner: null, houses: 0, mortgaged: false }));
    state.current = 0;
    state.round = 1;
    state.phase = 'roll';
    state.dice = [1, 1];
    state.doubles = 0;
    state.jailFailed = false;
    state.busy = false;
    state.hint = { key: 'rollToStart' };
    state.log = [];
    state.winner = null;
    state.winnerShown = false;
    state.decks.chance = shuffle(CHANCE_CARDS.map(c => c.id));
    state.decks.chest = shuffle(CHEST_CARDS.map(c => c.id));
    state.discards.chance = [];
    state.discards.chest = [];
    clearTimeout(state.botTimer);

    refs.setupScreen.classList.add('hidden');
    document.body.classList.remove('modal-open');
    if (refs.modalRoot.classList.contains('open')) {
      refs.modalRoot.classList.remove('open');
      refs.modalRoot.innerHTML = '';
    }

    const first = currentPlayer();
    addLog('gameStarted', { player: first.name }, 'important');
    sfx('start');
    renderAll();
    announce(t('gameStarted', { player: first.name }));
    if (first.bot) queueBot(750);
  }

  /* ------------------------------------------------------------------------
     Board rendering
     ------------------------------------------------------------------------ */

  function gridPosition(index) {
    if (index <= 10) return { row: 11, col: 11 - index };
    if (index <= 20) return { row: 21 - index, col: 1 };
    if (index <= 30) return { row: 1, col: index - 19 };
    return { row: index - 29, col: 11 };
  }

  function sideClass(index) {
    if (index > 0 && index < 10) return 'edge-bottom';
    if (index > 10 && index < 20) return 'edge-left';
    if (index > 20 && index < 30) return 'edge-top';
    if (index > 30) return 'edge-right';
    return '';
  }

  function tokenHTMLFor(index) {
    const cur = currentPlayer();
    return state.players
      .filter(p => !p.bankrupt && p.pos === index)
      .map(p => {
        const color = playerColor(p);
        const active = cur && p.id === cur.id && state.started && state.phase !== 'gameover';
        return `<span class="token ${active ? 'active-token' : ''}" style="--token-color:${color.color};--token-text:${color.textColor || '#fff'}" title="${esc(p.name)}" aria-hidden="true">${p.id + 1}</span>`;
      }).join('');
  }

  function housesHTML(index) {
    const s = SPACES[index];
    const own = state.ownership[index];
    if (!s || s.type !== 'property') return '';
    if (own.houses >= 5) return '<div class="buildings"><i class="hotel">H</i></div>';
    if (own.houses > 0) {
      return `<div class="buildings">${'<i class="house"></i>'.repeat(own.houses)}</div>`;
    }
    return '';
  }

  function cornerHTML(index) {
    const s = SPACES[index];
    if (index === 0) {
      return `<div class="corner-body">
        <span class="go-arrow" aria-hidden="true">➜</span>
        <span class="corner-title">${t('go')}</span>
        <span class="corner-sub">${esc(s.sub[state.lang] || s.sub.en)}</span>
      </div>`;
    }
    if (index === 10) {
      return `<div class="corner-body">
        <span class="jail-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
        <span class="corner-title">${t('jail')}</span>
        <span class="corner-sub">${t('justVisiting')}</span>
      </div>`;
    }
    if (index === 20) {
      return `<div class="corner-body">
        <span class="car-icon" aria-hidden="true"></span>
        <span class="corner-title">${t('freeParking')}</span>
        <span class="corner-sub">${esc(s.sub[state.lang] || s.sub.en)}</span>
      </div>`;
    }
    return `<div class="corner-body">
      <span class="police-badge" aria-hidden="true">★</span>
      <span class="corner-title">${t('gotoJail')}</span>
      <span class="corner-sub">${esc(s.sub[state.lang] || s.sub.en)}</span>
    </div>`;
  }

  function specialCellHTML(s) {
    if (s.type === 'railroad') {
      return `<div class="space-body">
        <span class="rail-icon" aria-hidden="true">▦</span>
        <span class="space-name">${esc(spaceName(s, true))}</span>
        <span class="space-price">${fmt(s.price)}</span>
      </div>`;
    }
    if (s.type === 'utility') {
      return `<div class="space-body">
        <span class="util-icon" aria-hidden="true">${s.id === 12 ? '⌁' : '≈'}</span>
        <span class="space-name">${esc(spaceName(s, true))}</span>
        <span class="space-price">${fmt(s.price)}</span>
      </div>`;
    }
    if (s.type === 'chance') {
      return `<div class="space-body">
        <span class="deed-icon" aria-hidden="true">?</span>
        <span class="space-name">${t('chanceShort')}</span>
      </div>`;
    }
    if (s.type === 'community') {
      return `<div class="space-body">
        <span class="deed-icon" aria-hidden="true">▣</span>
        <span class="space-name">${t('chestShort')}</span>
      </div>`;
    }
    if (s.type === 'tax') {
      return `<div class="space-body">
        <span class="tax-icon" aria-hidden="true">%</span>
        <span class="space-name">${esc(spaceName(s))}</span>
        <span class="space-price">${fmt(s.amount)}</span>
      </div>`;
    }
    return `<div class="space-body"><span class="space-name">${esc(spaceName(s))}</span></div>`;
  }

  function boardSpaceHTML(index) {
    const s = SPACES[index];
    const own = state.ownership[index] || { owner: null, houses: 0, mortgaged: false };
    const isCorner = s.type === 'go' || s.type === 'jail' || s.type === 'freeparking' || s.type === 'gotojail';
    const isProperty = s.type === 'property';
    const side = sideClass(index);
    let classes = ['space', side, isCorner ? 'corner' : '', isProperty ? 'property' : 'special', 'type-' + s.type].filter(Boolean).join(' ');

    let content;
    let styles = '';
    if (isCorner) {
      content = cornerHTML(index);
      if (index === 30) classes += ' corner-goto';
      if (index === 20) classes += ' corner-free';
      if (index === 10) classes += ' corner-jail';
      if (index === 0) classes += ' corner-go';
    } else if (isProperty) {
      styles = `--group-color:${GROUPS[s.group].color};`;
      content = `<span class="color-bar" aria-hidden="true"></span>
        <div class="space-body">
          <span class="space-name">${esc(spaceName(s, true))}</span>
          <span class="space-price">${fmt(s.price)}</span>
        </div>`;
    } else {
      content = specialCellHTML(s);
      if (s.type === 'chance') classes += ' chance-space';
      if (s.type === 'community') classes += ' chest-space';
    }

    let extras = '';
    const owner = own.owner !== null ? playerById(own.owner) : null;
    if (owner) {
      styles += `--owner-color:${owner.colorHex};`;
      extras += `<span class="owner-dot" aria-hidden="true"></span>
        <span class="owner-flag" aria-hidden="true"></span>`;
    }
    if (own.mortgaged) {
      extras += `<span class="mortgage-badge" aria-hidden="true">${t('mortgagedShort')}</span>`;
      classes += ' mortgaged';
    }
    extras += housesHTML(index);
    extras += `<span class="tokens">${tokenHTMLFor(index)}</span>`;

    let label = spaceName(s);
    if (owner) label += ', ' + t('ownedBy', { player: owner.name });
    if (own.mortgaged) label += ', ' + t('mortgaged');
    if (isProperty && own.houses > 0) label += ', ' + housesLabel(own.houses);
    const here = state.players.filter(p => !p.bankrupt && p.pos === index).map(p => p.name);
    if (here.length) label += ', ' + t('playersHere', { players: here.join(', ') });

    return { classes, styles, content, extras, label };
  }

  function buildBoard() {
    if (!refs.board) return;
    refs.board.querySelectorAll('.space').forEach(node => node.remove());
    const fragment = document.createDocumentFragment();
    SPACES.forEach((s, index) => {
      const data = boardSpaceHTML(index);
      const pos = gridPosition(index);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = data.classes;
      btn.dataset.index = String(index);
      btn.style.gridRow = String(pos.row);
      btn.style.gridColumn = String(pos.col);
      btn.style.cssText += data.styles;
      btn.setAttribute('aria-label', data.label);
      btn.title = data.label;
      btn.innerHTML = data.content + data.extras;
      fragment.appendChild(btn);
    });
    refs.board.insertBefore(fragment, refs.boardCenter);
  }

  function refreshTokens() {
    if (!refs.board) return;
    refs.board.querySelectorAll('.space').forEach(el => {
      const index = Number(el.dataset.index);
      const tokens = el.querySelector('.tokens');
      if (tokens) tokens.innerHTML = tokenHTMLFor(index);
    });
  }

  /* ------------------------------------------------------------------------
     Sidebar: players + log
     ------------------------------------------------------------------------ */

  function propertyDotsHTML(player) {
    const indices = ownedIndices(player);
    if (!indices.length) return '';
    return indices.map(index => {
      const s = SPACES[index];
      const own = state.ownership[index];
      let color = '#8c8777';
      if (s.type === 'property') color = GROUPS[s.group].color;
      if (s.type === 'railroad') color = '#5a665c';
      if (s.type === 'utility') color = '#7d8548';
      return `<i class="prop-dot ${own.mortgaged ? 'mortgaged' : ''}" style="--dot-color:${color}" title="${esc(spaceName(s))}"></i>`;
    }).join('');
  }

  function renderPlayers() {
    if (!refs.playersList) return;
    refs.roundPill.textContent = t('roundN', { n: state.round });
    refs.playersList.innerHTML = state.players.map((p, index) => {
      const color = playerColor(p);
      const isCurrent = state.started && index === state.current && state.phase !== 'gameover';
      const props = ownedIndices(p);
      const statusBits = [];
      if (p.bankrupt) statusBits.push(`<span class="bankrupt-chip">${t('bankrupt')}</span>`);
      if (p.inJail) statusBits.push(`<span class="jail-chip">${t('inJailShort')}</span>`);
      statusBits.push(`<span>${t('properties')}: ${props.length}</span>`);
      if (p.bot) statusBits.push(`<span>· ${t('bot')}</span>`);
      return `
        <div class="player-card ${isCurrent ? 'current' : ''} ${p.bankrupt ? 'out' : ''}"
             style="--p-color:${color.color};--p-text:${color.textColor || '#fff'}" aria-current="${isCurrent ? 'true' : 'false'}">
          <div class="player-avatar ${p.bot ? 'bot' : ''}" aria-hidden="true">${index + 1}</div>
          <div class="player-info">
            <div class="player-name"><span>${esc(p.name)}</span></div>
            <div class="player-statuses">${statusBits.join('')}</div>
            <div class="player-props">${propertyDotsHTML(p)}</div>
          </div>
          <div class="player-money">
            <strong>${fmt(p.cash)}</strong>
            <small>${t('netWorth')} ${fmt(netWorth(p))}</small>
          </div>
        </div>`;
    }).join('');
  }

  function addLog(key, vars = {}, cls = '') {
    state.log.push({ key, vars, cls, at: Date.now() });
    if (state.log.length > 120) state.log.shift();
    if (state.started) renderLog();
  }

  function renderLog() {
    if (!refs.gameLog) return;
    if (!state.log.length) {
      refs.gameLog.innerHTML = `<li class="log-entry">${t('noLog')}</li>`;
      return;
    }
    refs.gameLog.innerHTML = state.log.slice(-80).map(entry => {
      return `<li class="log-entry ${entry.cls || ''}">${t(entry.key, entry.vars || {})}</li>`;
    }).join('');
    refs.gameLog.scrollTop = refs.gameLog.scrollHeight;
  }

  /* ------------------------------------------------------------------------
     Center dashboard
     ------------------------------------------------------------------------ */

  const PIP_MAP = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8]
  };

  function dieHTML(value, index) {
    const pips = PIP_MAP[value] || [];
    let cells = '';
    for (let i = 0; i < 9; i++) {
      cells += `<span class="pip-cell">${pips.includes(i) ? '<span class="pip"></span>' : ''}</span>`;
    }
    return `<div class="die" id="die-${index}" data-value="${value}" style="--die-rotate:${index === 0 ? '-2deg' : '2deg'}" role="img" aria-label="${value}">${cells}</div>`;
  }

  function updateDiePips(die, value) {
    if (!die) return;
    const pips = PIP_MAP[value] || [];
    const cells = die.querySelectorAll('.pip-cell');
    cells.forEach((cell, i) => {
      cell.innerHTML = pips.includes(i) ? '<span class="pip"></span>' : '';
    });
    die.dataset.value = String(value);
    die.setAttribute('aria-label', String(value));
  }

  function getCenterElements() {
    return {
      dice: refs.boardCenter ? Array.from(refs.boardCenter.querySelectorAll('.die')) : []
    };
  }

  async function animateDice() {
    const values = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
    sfx('dice');
    const { dice } = getCenterElements();
    dice.forEach(die => die.classList.add('rolling'));
    for (let step = 0; step < 7; step++) {
      dice.forEach(die => updateDiePips(die, 1 + Math.floor(Math.random() * 6)));
      await wait(62);
    }
    state.dice = values;
    dice.forEach(die => {
      die.classList.remove('rolling');
      updateDiePips(die, values[die.id === 'die-0' ? 0 : 1]);
    });
    await wait(150);
    return values;
  }

  function hintText() {
    if (!state.started) return t('splashHint');
    if (state.busy) return t('waiting');
    if (state.phase === 'gameover' && state.winner) return t('winnerMsg', { player: state.winner.name });
    if (state.hint && state.hint.cardId) {
      const card = CARD_BY_ID[state.hint.cardId];
      if (card) return card.title[state.lang] || card.title.en;
    }
    if (state.hint) return state.hint.text || t(state.hint.key, state.hint.vars || {});
    const p = currentPlayer();
    if (!p) return '';
    if (state.phase === 'jail') return t('jailHint');
    if (state.phase === 'roll') return t('rollToStart');
    if (state.phase === 'action') return t('chooseAction');
    return '';
  }

  function renderCenter() {
    if (!refs.boardCenter) return;
    if (!state.started) {
      refs.boardCenter.innerHTML = `
        <span class="center-watermark" aria-hidden="true">MONOPOLY</span>
        <div class="center-inner">
          <div class="center-logo">
            <span class="center-logo-word">${t('appName')}</span>
            <span class="center-logo-sub">${t('classic')}</span>
          </div>
          <div class="center-stage">
            <div class="center-message">${t('splashHint')}</div>
            <button type="button" class="roll-btn" data-center="setup">${t('startGame')}</button>
          </div>
          <div class="center-footer">${t('touchReady')}</div>
        </div>`;
      return;
    }

    const p = currentPlayer();
    if (!p) return;
    const gameOver = state.phase === 'gameover';
    const shown = gameOver && state.winner ? state.winner : p;
    const color = playerColor(shown);
    const isHuman = p.human !== false && !p.bot;
    const busy = state.busy;
    let mainAction = '';
    let mainLabel = '';
    let mainClass = '';
    let mainDisabled = false;
    let extraActions = [];
    let footer = '';

    if (gameOver) {
      mainAction = 'new-game';
      mainLabel = state.winner ? t('playAgain') : t('newGame');
      mainClass = '';
    } else if (busy) {
      mainLabel = t('waiting');
      mainDisabled = true;
    } else if (!isHuman) {
      mainLabel = t('botThinking');
      mainDisabled = true;
    } else if (state.phase === 'jail') {
      mainAction = 'jail-roll';
      mainLabel = t('rollForDoubles');
      extraActions.push({ action: 'bail', label: t('payBail', { amount: JAIL_BAIL }), disabled: p.cash < JAIL_BAIL });
      if (p.jailCards.length) extraActions.push({ action: 'use-card', label: t('useCard') });
      extraActions.push({ action: 'manage', label: t('manage') });
    } else if (state.phase === 'roll') {
      mainAction = 'roll';
      mainLabel = state.doubles > 0 ? t('rollAgain') : t('rollDice');
      extraActions.push({ action: 'manage', label: t('manage') });
      if (activePlayers().length > 1) extraActions.push({ action: 'trade', label: t('trade') });
    } else {
      mainAction = 'end';
      mainLabel = t('endTurn');
      mainClass = 'secondary';
      extraActions.push({ action: 'manage', label: t('manage') });
      if (activePlayers().length > 1) extraActions.push({ action: 'trade', label: t('trade') });
    }

    if (gameOver) {
      footer = `<span>${t('gameOver')}</span>`;
    } else if (p.inJail) {
      footer = `<span>${t('jailTurns', { n: Math.min(3, p.jailTurns + 1) })}</span>`;
      if (p.jailCards.length) footer += `<span class="jail-cards">${t('jailCards')}: ${p.jailCards.length}</span>`;
    } else if (p.jailCards.length) {
      footer = `<span class="jail-cards">${t('jailCards')}: ${p.jailCards.length}</span>`;
    } else {
      footer = `<span>${t('passGoHint', { amount: GO_MONEY })}</span>`;
    }

    const mainButton = mainAction
      ? `<button type="button" class="roll-btn ${mainClass}" data-center="${mainAction}" ${mainDisabled ? 'disabled' : ''}>${mainLabel}</button>`
      : `<button type="button" class="roll-btn" disabled>${mainLabel}</button>`;

    const subactions = extraActions.length
      ? `<div class="center-subactions">${extraActions.map(a =>
          `<button type="button" class="subaction ${a.gold ? 'gold' : ''}" data-center="${a.action}" ${a.disabled ? 'disabled' : ''}>${a.label}</button>`
        ).join('')}</div>`
      : '';

    const hint = hintText();
    const turnText = gameOver ? `${t('winner')}: ${shown.name}` : t('turnOf', { player: p.name });

    refs.boardCenter.innerHTML = `
      <span class="center-watermark" aria-hidden="true">MONOPOLY</span>
      <div class="center-inner">
        <div class="center-logo">
          <span class="center-logo-word">${t('appName')}</span>
          <span class="center-logo-sub">${t('classic')}</span>
        </div>
        <div class="turn-strip" style="--turn-color:${color.color}">
          <span class="dot" aria-hidden="true"></span>
          <span class="turn-name">${esc(turnText)}</span>
          <span class="turn-cash">${fmt(shown.cash)}</span>
        </div>
        <div class="center-stage">
          <div class="dice-row">
            ${dieHTML(state.dice[0], 0)}
            ${dieHTML(state.dice[1], 1)}
          </div>
          <div class="center-message">${esc(hint)}</div>
          <div class="center-main">
            ${mainButton}
            ${subactions}
          </div>
        </div>
        <div class="center-footer">${footer}</div>
      </div>`;
    announce(`${turnText}. ${hint}`);
  }

  function renderAll() {
    if (!state.started) return;
    buildBoard();
    renderPlayers();
    renderLog();
    renderCenter();
    renderChrome();
  }

  /* ------------------------------------------------------------------------
     Modals
     ------------------------------------------------------------------------ */

  let activeModal = null;

  function modalHeaderHTML(opts = {}) {
    const closeable = opts.closeable !== false;
    const classes = ['modal-header', opts.tint ? 'tinted-header' : '', opts.className || ''].filter(Boolean).join(' ');
    const style = opts.tint ? `--group-color:${opts.tint};` : '';
    return `<div class="${classes}" style="${style}">
      <div class="modal-title-wrap">
        ${opts.kicker ? `<span class="modal-kicker">${esc(opts.kicker)}</span>` : ''}
        <h2>${esc(opts.title || '')}</h2>
      </div>
      ${closeable ? `<button type="button" class="modal-close" data-modal-close aria-label="${esc(t('close'))}" title="${esc(t('close'))}">×</button>` : ''}
    </div>`;
  }

  function openModal(opts = {}) {
    if (activeModal && typeof activeModal.finish === 'function') {
      activeModal.finish(null);
    }

    const closeable = opts.closeable !== false;
    const className = opts.className || '';
    const header = opts.header || modalHeaderHTML({
      title: opts.title || '',
      kicker: opts.kicker || '',
      closeable
    });
    const body = opts.body || '';
    const footer = opts.footer || '';
    const label = opts.ariaLabel || opts.title || t('appName');

    document.body.classList.add('modal-open');
    state.modalOpen = true;
    refs.modalRoot.classList.add('open');
    refs.modalRoot.innerHTML = `
      <div class="modal-backdrop" data-modal-backdrop></div>
      <div class="modal-wrap">
        <div class="modal ${className}" role="dialog" aria-modal="true" aria-label="${esc(label)}" tabindex="-1">
          ${header}
          <div class="modal-body">${body}</div>
          ${footer ? `<div class="modal-footer">${footer}</div>` : ''}
        </div>
      </div>`;

    const modalEl = refs.modalRoot.querySelector('.modal');

    return new Promise(resolve => {
      let closed = false;

      const finish = value => {
        if (closed) return;
        closed = true;
        document.removeEventListener('keydown', onKey);
        refs.modalRoot.classList.remove('open');
        refs.modalRoot.innerHTML = '';
        state.modalOpen = false;
        document.body.classList.remove('modal-open');
        if (activeModal && activeModal.finish === finish) activeModal = null;
        resolve(value);
      };

      const onKey = event => {
        if (event.key === 'Escape' && closeable) finish(null);
      };

      document.addEventListener('keydown', onKey);
      refs.modalRoot.querySelectorAll('[data-modal-close]').forEach(btn => {
        btn.addEventListener('click', () => {
          sfx('click');
          finish(null);
        });
      });

      if (closeable) {
        const backdrop = refs.modalRoot.querySelector('[data-modal-backdrop]');
        if (backdrop) backdrop.addEventListener('click', () => finish(null));
      }

      activeModal = { finish };
      requestAnimationFrame(() => {
        if (!modalEl) return;
        try { modalEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      });

      if (typeof opts.onMount === 'function') opts.onMount(modalEl, finish);
    });
  }

  /* ------------------------------------------------------------------------
     Deed / property details
     ------------------------------------------------------------------------ */

  function ownerChipHTML(owner) {
    if (!owner) return `<span>${t('noOwner')}</span>`;
    return `<span class="owner-chip" style="--p-color:${owner.colorHex};--p-text:${(playerColor(owner).textColor || '#fff')}">
      <i>${owner.id + 1}</i>${esc(owner.name)}
    </span>`;
  }

  function rentRowsHTML(index) {
    const s = SPACES[index];
    const own = state.ownership[index];
    if (s.type === 'property') {
      const rows = [];
      rows.push({ label: t('baseRent'), value: s.rent[0], active: own.owner !== null && own.houses === 0 });
      for (let i = 1; i <= 4; i++) {
        rows.push({ label: i === 1 ? t('withHouse', { n: i }) : t('withHouses', { n: i }), value: s.rent[i], active: own.owner !== null && own.houses === i });
      }
      rows.push({ label: t('withHotel'), value: s.rent[5], active: own.owner !== null && own.houses >= 5 });
      return `<table class="rent-table">
        ${rows.map(row => `<tr class="${row.active ? 'highlight' : ''} ${own.mortgaged ? 'muted' : ''}">
          <th>${row.label}</th><td>${fmt(row.value)}</td>
        </tr>`).join('')}
      </table>`;
    }
    if (s.type === 'railroad') {
      const owner = own.owner !== null ? playerById(own.owner) : null;
      const count = owner ? ownedIndices(owner).filter(i => SPACES[i].type === 'railroad').length : 0;
      return `<table class="rent-table">
        ${[1, 2, 3, 4].map(n => `<tr class="${count === n && own.owner !== null ? 'highlight' : ''} ${own.mortgaged ? 'muted' : ''}">
          <th>${railroadRentLabel(n)}</th><td>${fmt(25 * Math.pow(2, n - 1))}</td>
        </tr>`).join('')}
      </table>`;
    }
    if (s.type === 'utility') {
      const owner = own.owner !== null ? playerById(own.owner) : null;
      const count = owner ? ownedIndices(owner).filter(i => SPACES[i].type === 'utility').length : 0;
      return `<table class="rent-table">
        <tr class="${count === 1 && own.owner !== null ? 'highlight' : ''} ${own.mortgaged ? 'muted' : ''}"><th>${t('utilityRent', { n: 4 })}</th><td>4 × ${t('diceTotal')}</td></tr>
        <tr class="${count === 2 && own.owner !== null ? 'highlight' : ''} ${own.mortgaged ? 'muted' : ''}"><th>${t('utilityRent', { n: 10 })}</th><td>10 × ${t('diceTotal')}</td></tr>
      </table>`;
    }
    return '';
  }

  function deedHTML(index) {
    const s = SPACES[index];
    const own = state.ownership[index];
    const owner = own.owner !== null ? playerById(own.owner) : null;
    const facts = [];
    facts.push({ label: t('price'), value: fmt(s.price) });
    if (s.type === 'property') {
      facts.push({ label: t('houseCost'), value: fmt(s.house) });
      facts.push({ label: t('mortgageValue'), value: fmt(Math.round(s.price / 2)) });
      facts.push({ label: t('unmortgageCost'), value: fmt(Math.round(s.price * 0.55)) });
    } else {
      facts.push({ label: t('mortgageValue'), value: fmt(Math.round(s.price / 2)) });
      facts.push({ label: t('unmortgageCost'), value: fmt(Math.round(s.price * 0.55)) });
    }

    const status = [];
    if (own.mortgaged) status.push(`<span class="status-pill danger">${t('mortgaged')}</span>`);
    if (s.type === 'property' && own.houses > 0) {
      status.push(`<span class="status-pill ${own.houses >= 5 ? 'good' : ''}">${housesLabel(own.houses)}</span>`);
    }
    if (s.type === 'property' && owner && ownsGroup(owner, s.group)) {
      status.push(`<span class="status-pill good">${t('monopolyShort')}</span>`);
    }
    if (s.type === 'railroad') {
      const count = owner ? ownedIndices(owner).filter(i => SPACES[i].type === 'railroad').length : 0;
      status.push(`<span class="status-pill">${t('railroadCount', { n: count })}</span>`);
    }
    if (s.type === 'utility') {
      const count = owner ? ownedIndices(owner).filter(i => SPACES[i].type === 'utility').length : 0;
      status.push(`<span class="status-pill">${t('utilityCount', { n: count })}</span>`);
    }

    return `<div class="deed-card">
      <div class="deed-body">
        <div class="deed-owner-line">
          <span>${t('owner')}</span>
          ${ownerChipHTML(owner)}
        </div>
        ${rentRowsHTML(index)}
        <div class="deed-facts">
          ${facts.map(f => `<div class="deed-fact"><span>${f.label}</span><strong>${f.value}</strong></div>`).join('')}
        </div>
        ${status.length ? `<div class="deed-status">${status.join('')}</div>` : ''}
        ${own.mortgaged ? `<p class="modal-note">${t('mortgageNote')}</p>` : ''}
        ${s.type === 'property' ? `<p class="modal-note">${t('buildNote')}</p>` : ''}
      </div>
    </div>`;
  }

  function specialSpaceNote(s) {
    switch (s.type) {
      case 'go': return t('goNote');
      case 'jail': return t('jailNote');
      case 'freeparking': return t('freeParkingNote');
      case 'gotojail': return t('gotoJailNote');
      case 'chance': return t('chanceNote');
      case 'community': return t('chestNote');
      case 'tax': return s.tax === 'income' ? t('incomeTaxNote') : t('luxuryTaxNote');
      default: return t('landedFree');
    }
  }

  async function inspectSpace(index) {
    if (!state.started || state.modalOpen) return;
    if (state.busy) {
      toast(t('waiting'));
      return;
    }
    const s = SPACES[index];
    const own = state.ownership[index];
    const isProperty = s.type === 'property' || s.type === 'railroad' || s.type === 'utility';
    const owner = own.owner !== null ? playerById(own.owner) : null;
    const cur = currentPlayer();
    const canManage = isProperty && owner && cur && owner.id === cur.id && !cur.bot && cur.human !== false && state.phase !== 'gameover';

    let body;
    if (isProperty) {
      body = deedHTML(index);
    } else {
      body = `<div class="fate-card ${s.type === 'community' ? 'chest' : ''}">
        <div class="fate-icon" aria-hidden="true">${s.type === 'chance' ? '?' : s.type === 'community' ? '▣' : s.type === 'tax' ? '%' : '★'}</div>
        <h3>${esc(spaceName(s))}</h3>
        <p>${esc(specialSpaceNote(s))}</p>
        ${s.type === 'tax' ? `<p class="landing-price" style="color:var(--red-dark)">${fmt(s.amount)}</p>` : ''}
      </div>`;
    }

    const header = modalHeaderHTML({
      title: spaceName(s),
      kicker: isProperty ? groupName(s) : t('board'),
      closeable: true,
      tint: isProperty ? groupColor(s) : '',
      className: isProperty ? 'property-header' : ''
    });

    const result = await openModal({
      header,
      body,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${t('close')}</button>
        ${canManage ? `<button type="button" class="btn btn-primary" data-inspect-manage>${t('manage')}</button>` : ''}`,
      closeable: true,
      ariaLabel: spaceName(s),
      onMount(root, finish) {
        const manage = root.querySelector('[data-inspect-manage]');
        if (manage) manage.addEventListener('click', () => finish('manage'));
      }
    });

    if (result === 'manage') openManage();
  }

  function openCardModal(card) {
    const deckKey = card.deck === 'chance' ? 'chanceCard' : 'chestCard';
    const header = modalHeaderHTML({
      title: card.title[state.lang] || card.title.en,
      kicker: t(deckKey),
      closeable: false
    });
    return openModal({
      header,
      closeable: false,
      body: `<div class="fate-card ${card.deck}">
        <div class="fate-icon" aria-hidden="true">${card.deck === 'chance' ? '?' : '▣'}</div>
        <h3>${esc(card.title[state.lang] || card.title.en)}</h3>
        <p>${esc(card.text[state.lang] || card.text.en)}</p>
      </div>`,
      footer: `<button type="button" class="btn btn-primary btn-block" data-modal-close>${t('cardDismiss')}</button>`,
      ariaLabel: card.title[state.lang] || card.title.en
    });
  }

  function openRulesModal() {
    const sections = RULES[state.lang] || RULES.en;
    openModal({
      header: modalHeaderHTML({ title: t('rules'), kicker: t('classicRules'), closeable: true }),
      body: `<div class="rules-list">${sections.map((rule, index) => `
        <section class="rule-item">
          <h3>${index + 1}. ${esc(rule.title)}</h3>
          <p>${esc(rule.text)}</p>
        </section>`).join('')}</div>`,
      footer: `<button type="button" class="btn btn-primary" data-modal-close>${t('close')}</button>`,
      closeable: true,
      ariaLabel: t('rules')
    });
  }

  function openNewGameConfirm() {
    openModal({
      header: modalHeaderHTML({ title: t('newGame'), kicker: t('confirmNew'), closeable: true }),
      body: `<p class="confirm-text">${t('newGameConfirm')}</p>`,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${t('cancel')}</button>
        <button type="button" class="btn btn-primary" data-confirm-new>${t('confirm')}</button>`,
      closeable: true,
      onMount(root, finish) {
        const yes = root.querySelector('[data-confirm-new]');
        if (yes) yes.addEventListener('click', () => {
          finish(true);
          window.location.reload();
        });
      }
    });
  }

  function openWinnerModal(winner) {
    if (!winner) return;
    if (refs.toastRoot) refs.toastRoot.innerHTML = '';
    const props = ownedIndices(winner).length;
    openModal({
      header: modalHeaderHTML({ title: t('gameOver'), kicker: t('winner'), closeable: true }),
      body: `<div class="winner-card">
        <div class="winner-crown" aria-hidden="true">♛</div>
        <h2 class="winner-name">${esc(winner.name)}</h2>
        <p class="winner-sub">${t('winnerMsg', { player: winner.name })}</p>
        <div class="winner-stats">
          <div class="winner-stat"><strong>${fmt(winner.cash)}</strong><span>${t('cash')}</span></div>
          <div class="winner-stat"><strong>${props}</strong><span>${t('properties')}</span></div>
          <div class="winner-stat"><strong>${fmt(netWorth(winner))}</strong><span>${t('netWorth')}</span></div>
        </div>
      </div>`,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${t('viewBoard')}</button>
        <button type="button" class="btn btn-primary" data-play-again>${t('playAgain')}</button>`,
      closeable: true,
      onMount(root, finish) {
        const again = root.querySelector('[data-play-again]');
        if (again) again.addEventListener('click', () => {
          finish(true);
          window.location.reload();
        });
      }
    });
  }

  /* ------------------------------------------------------------------------
     Game flow — turns, movement, rent, cards, jail
     ------------------------------------------------------------------------ */

  function queueBot(delay = 700) {
    clearTimeout(state.botTimer);
    const gameId = state.gameId;
    state.botTimer = setTimeout(() => {
      if (!state.started || state.gameId !== gameId) return;
      const p = currentPlayer();
      if (!p || !p.bot || p.bankrupt) return;
      if (state.modalOpen || state.busy) {
        queueBot(500);
        return;
      }
      runBotTurn().catch(err => {
        console.error('Bot turn failed:', err);
        state.busy = false;
        renderAll();
      });
    }, delay);
  }

  function maybeEndGame() {
    const alive = activePlayers();
    if (alive.length <= 1) {
      endGame(alive[0] || null);
      return true;
    }
    return false;
  }

  function beginTurn() {
    if (!state.started) return;
    if (maybeEndGame()) return;
    let p = currentPlayer();
    if (!p || p.bankrupt) {
      const next = nextAliveIndex(state.current);
      if (next < 0) {
        endGame(null);
        return;
      }
      state.current = next;
      p = currentPlayer();
    }
    state.busy = false;
    state.doubles = 0;
    state.jailFailed = false;
    state.phase = p.inJail ? 'jail' : 'roll';
    state.hint = { key: p.inJail ? 'jailHint' : 'rollToStart' };
    addLog('turnOf', { player: p.name }, 'turn');
    renderAll();
    announce(t('turnOf', { player: p.name }));
    if (p.bot) queueBot(750);
  }

  function nextAliveIndex(from) {
    const count = state.players.length;
    for (let step = 1; step <= count; step++) {
      const index = (from + step) % count;
      if (!state.players[index].bankrupt) return index;
    }
    return -1;
  }

  function endTurn() {
    if (!state.started || state.busy || state.phase === 'gameover') return;
    if (state.phase === 'roll' && state.doubles > 0) return;
    clearTimeout(state.botTimer);
    if (maybeEndGame()) return;
    const oldIndex = state.current;
    const next = nextAliveIndex(oldIndex);
    if (next < 0) {
      endGame(null);
      return;
    }
    if (next <= oldIndex) state.round += 1;
    state.current = next;
    state.doubles = 0;
    state.jailFailed = false;
    state.busy = false;
    beginTurn();
  }

  function endGame(winner) {
    if (state.phase === 'gameover') return;
    clearTimeout(state.botTimer);
    state.busy = false;
    state.phase = 'gameover';
    state.winner = winner || activePlayers()[0] || null;
    state.winnerShown = false;
    state.hint = winner ? { key: 'winnerMsg', vars: { player: winner.name } } : { key: 'gameOver' };
    if (winner) addLog('winnerMsg', { player: winner.name }, 'important log-good');
    sfx('win');
    renderAll();
    setTimeout(() => {
      if (!state.started || state.phase !== 'gameover' || state.winnerShown) return;
      state.winnerShown = true;
      openWinnerModal(state.winner);
    }, reduceMotion ? 50 : 700);
  }

  async function runBotTurn() {
    if (!state.started) return;
    for (let guard = 0; guard < 9; guard++) {
      const p = currentPlayer();
      if (!p || !p.bot || p.bankrupt || state.phase === 'gameover') return;
      if (state.modalOpen) {
        await wait(350);
        guard -= 1;
        continue;
      }
      if (state.busy) {
        await wait(250);
        guard -= 1;
        continue;
      }
      if (state.phase === 'jail') {
        if (p.jailCards.length) {
          useJailCard(true);
          await wait(350);
          continue;
        }
        if (p.cash >= JAIL_BAIL && p.jailTurns >= 1) {
          payBail(true);
          await wait(350);
          continue;
        }
        await rollDiceFlow();
        await wait(420);
        continue;
      }
      if (state.phase === 'roll') {
        await rollDiceFlow();
        await wait(450);
        continue;
      }
      if (state.phase === 'action') {
        await botManage(p);
        await wait(350);
        if (state.phase === 'action' && !state.busy) endTurn();
        return;
      }
    }
  }

  async function animateDiceFlow() {
    return animateDice();
  }

  async function rollDiceFlow() {
    if (!state.started || state.busy) return;
    const p = currentPlayer();
    if (!p || p.bankrupt || state.phase === 'gameover') return;
    if (state.phase === 'jail') {
      await jailRollFlow();
      return;
    }
    if (state.phase !== 'roll') return;

    state.busy = true;
    state.jailFailed = false;
    state.hint = { key: 'rolling' };
    renderCenter();

    const [d1, d2] = await animateDiceFlow();
    const total = d1 + d2;
    const isDouble = d1 === d2;
    state.doubles = isDouble ? state.doubles + 1 : 0;
    addLog('logRolled', { player: p.name, d1, d2, total }, 'money');

    if (isDouble && state.doubles >= 3) {
      addLog('logThirdDoubles', { player: p.name }, 'bad log-jail');
      state.hint = { key: 'thirdDoubles' };
      sendToJail(p);
      state.doubles = 0;
      state.busy = false;
      state.phase = 'action';
      renderAll();
      announce(t('thirdDoubles'));
      await wait(700);
      return;
    }

    await movePlayer(p, total);
    if (!state.started || state.phase === 'gameover') return;
    if (p.bankrupt) {
      state.busy = false;
      if (!maybeEndGame()) endTurn();
      return;
    }

    await landOn(p);
    if (!state.started || state.phase === 'gameover') return;

    if (p.bankrupt) {
      state.busy = false;
      if (!maybeEndGame()) endTurn();
      return;
    }
    if (maybeEndGame()) return;

    if (isDouble && !p.inJail) {
      state.phase = 'roll';
      state.hint = { key: 'doubles' };
      addLog('logDoubleTurn', { player: p.name }, 'good');
    } else {
      state.phase = 'action';
      if (!state.hint) state.hint = { key: 'chooseAction' };
      if (p.inJail) state.hint = { key: 'jailHint' };
    }
    state.busy = false;
    renderAll();
  }

  async function jailRollFlow() {
    if (!state.started || state.busy) return;
    const p = currentPlayer();
    if (!p || !p.inJail || state.phase !== 'jail') return;

    state.busy = true;
    state.hint = { key: 'rolling' };
    renderCenter();

    const [d1, d2] = await animateDiceFlow();
    const total = d1 + d2;
    const isDouble = d1 === d2;
    addLog('logRolled', { player: p.name, d1, d2, total }, 'money');
    state.doubles = 0;

    if (isDouble) {
      p.inJail = false;
      p.jailTurns = 0;
      addLog('released', { player: p.name }, 'good');
      state.hint = { key: 'jailFree' };
      await movePlayer(p, total);
      if (p.bankrupt) {
        state.busy = false;
        if (!maybeEndGame()) endTurn();
        return;
      }
      await landOn(p);
      if (!state.started || state.phase === 'gameover') return;
      if (p.bankrupt) {
        state.busy = false;
        if (!maybeEndGame()) endTurn();
        return;
      }
      state.phase = 'action';
      state.busy = false;
      if (maybeEndGame()) return;
      renderAll();
      return;
    }

    p.jailTurns += 1;
    if (p.jailTurns >= 3) {
      addLog('logJailAutoPay', { player: p.name }, 'jail');
      const paid = await settleDebt(p, JAIL_BAIL, null, 'bail');
      if (paid) {
        p.inJail = false;
        p.jailTurns = 0;
        addLog('paidBail', { player: p.name, amount: JAIL_BAIL }, 'money');
        state.hint = { key: 'jailAutoPay' };
        await movePlayer(p, total);
        if (!p.bankrupt) await landOn(p);
        state.phase = 'action';
      } else {
        state.hint = { key: 'cannotPayBail' };
        state.phase = 'action';
      }
    } else {
      state.phase = 'action';
      state.jailFailed = true;
      state.hint = { key: 'jailFail' };
      addLog('logJailFail', { player: p.name }, 'jail');
    }

    state.busy = false;
    if (p.bankrupt) {
      if (!maybeEndGame()) endTurn();
      return;
    }
    if (maybeEndGame()) return;
    renderAll();
  }

  function payBail(fromBot = false) {
    if (!state.started || state.busy || state.phase !== 'jail') return;
    const p = currentPlayer();
    if (!p || !p.inJail) return;
    if (p.cash < JAIL_BAIL) {
      if (!fromBot) toast(t('cannotPayBail'), 'bad');
      return;
    }
    p.cash -= JAIL_BAIL;
    p.inJail = false;
    p.jailTurns = 0;
    state.phase = 'roll';
    state.hint = { key: 'rollToStart' };
    addLog('paidBail', { player: p.name, amount: JAIL_BAIL }, 'money');
    sfx('money');
    renderAll();
  }

  function useJailCard(fromBot = false) {
    if (!state.started || state.busy || state.phase !== 'jail') return;
    const p = currentPlayer();
    if (!p || !p.inJail || !p.jailCards.length) {
      if (!fromBot) toast(t('noJailCard'), 'bad');
      return;
    }
    const cardId = p.jailCards.pop();
    p.inJail = false;
    p.jailTurns = 0;
    state.phase = 'roll';
    state.hint = { key: 'rollToStart' };
    const deck = cardId.startsWith('ch') ? state.decks.chance : state.decks.chest;
    deck.push(cardId);
    addLog('usedJailCard', { player: p.name }, 'good log-jail');
    sfx('card');
    renderAll();
  }

  function updateTurnCash() {
    const p = currentPlayer();
    if (!p || !refs.boardCenter) return;
    const cash = refs.boardCenter.querySelector('.turn-cash');
    if (cash) cash.textContent = fmt(p.cash);
  }

  async function movePlayer(p, steps) {
    const count = Math.max(0, Math.round(steps));
    for (let i = 0; i < count; i++) {
      p.pos = (p.pos + 1) % 40;
      if (p.pos === 0) {
        p.cash += GO_MONEY;
        addLog('logPassedGo', { player: p.name, amount: GO_MONEY }, 'good log-money');
        toast(p.bot
          ? t('logPassedGo', { player: p.name, amount: GO_MONEY })
          : t('passedGo', { amount: GO_MONEY }), 'money');
        sfx('money');
      }
      refreshTokens();
      updateTurnCash();
      sfx('step');
      await wait(92);
      if (!state.started) return;
    }
  }

  async function moveBy(p, steps) {
    const count = Math.abs(Math.round(steps));
    const direction = steps >= 0 ? 1 : -1;
    for (let i = 0; i < count; i++) {
      p.pos = (p.pos + direction + 40) % 40;
      refreshTokens();
      sfx('step');
      await wait(92);
      if (!state.started) return;
    }
  }

  async function moveTo(p, index) {
    const steps = (index - p.pos + 40) % 40;
    if (steps === 0) {
      p.pos = index;
      refreshTokens();
      return;
    }
    await movePlayer(p, steps);
  }

  function rentFor(index, opts = {}) {
    const s = SPACES[index];
    const own = state.ownership[index];
    if (own.owner === null || own.mortgaged) return 0;
    const owner = playerById(own.owner);
    if (!owner || owner.bankrupt) return 0;

    if (s.type === 'property') {
      let rent = s.rent[Math.min(5, own.houses)];
      if (own.houses === 0 && ownsGroup(owner, s.group)) rent *= 2;
      return rent;
    }
    if (s.type === 'railroad') {
      const count = ownedIndices(owner).filter(i => SPACES[i].type === 'railroad').length;
      let rent = 25 * Math.pow(2, Math.max(0, count - 1));
      if (opts.railroadDouble) rent *= 2;
      return rent;
    }
    if (s.type === 'utility') {
      const count = ownedIndices(owner).filter(i => SPACES[i].type === 'utility').length;
      const dice = opts.diceTotal || (state.dice[0] + state.dice[1]);
      const multiplier = opts.utilityTen ? 10 : (count >= 2 ? 10 : 4);
      return dice * multiplier;
    }
    return 0;
  }

  async function landOn(p, depth = 0, opts = {}) {
    if (depth > 6 || !state.started) return;
    const index = p.pos;
    const s = SPACES[index];
    const own = state.ownership[index];

    if (s.type === 'property' || s.type === 'railroad' || s.type === 'utility') {
      addLog('logLanded', { player: p.name, space: index }, '');
      if (own.owner === null) {
        state.hint = { key: 'landed', vars: { space: index } };
        await propertyOffer(p, index);
        return;
      }
      if (own.owner === p.id) {
        state.hint = { key: 'landedOwn' };
        if (own.mortgaged) state.hint = { key: 'noRentMortgaged' };
        return;
      }
      const owner = playerById(own.owner);
      if (!owner || owner.bankrupt) {
        own.owner = null;
        own.mortgaged = false;
        own.houses = 0;
        await propertyOffer(p, index);
        return;
      }
      if (own.mortgaged) {
        state.hint = { key: 'noRentMortgaged' };
        return;
      }
      const rent = rentFor(index, opts);
      if (rent > 0) {
        const paid = await settleDebt(p, rent, owner, 'rent');
        if (paid) {
          addLog('logRentPaid', {
            payer: p.name,
            owner: owner.name,
            amount: rent,
            space: index
          }, 'money');
          state.hint = p.bot
            ? { key: 'logRentPaid', vars: { payer: p.name, owner: owner.name, amount: rent, space: index } }
            : { key: 'paidRentTo', vars: { amount: rent, player: owner.name } };
          toast(p.bot
            ? t('logRentPaid', { payer: p.name, owner: owner.name, amount: rent, space: index })
            : t('paidRentTo', { amount: rent, player: owner.name }), 'money');
        } else {
          state.hint = { key: 'bankruptMsg', vars: { player: p.name } };
        }
      } else {
        state.hint = { key: 'noRentMortgaged' };
      }
      return;
    }

    if (s.type === 'tax') {
      const taxKey = s.tax === 'income' ? 'incomeTax' : 'luxuryTax';
      const taxName = t(taxKey);
      addLog('taxPaid', { player: p.name, amount: s.amount, tax: taxKey }, 'bad log-money');
      const paid = await settleDebt(p, s.amount, null, 'tax');
      state.hint = paid
        ? { key: 'taxPaid', vars: { player: p.name, amount: s.amount, tax: taxKey } }
        : { key: 'bankruptMsg', vars: { player: p.name } };
      if (paid) toast(t('taxPaid', { player: p.name, amount: s.amount, tax: taxName }), 'bad');
      return;
    }

    if (s.type === 'chance') {
      state.hint = { key: 'chanceNote' };
      await drawCard(p, 'chance', depth);
      return;
    }
    if (s.type === 'community') {
      state.hint = { key: 'chestNote' };
      await drawCard(p, 'chest', depth);
      return;
    }
    if (s.type === 'gotojail') {
      addLog('goToJailMsg', { player: p.name }, 'bad log-jail');
      state.hint = { key: 'goToJailMsg', vars: { player: p.name } };
      sendToJail(p);
      return;
    }
    if (s.type === 'freeparking') {
      addLog('freeParkingMsg', { player: p.name }, '');
      state.hint = { key: 'freeParkingHint' };
      return;
    }
    if (s.type === 'go') {
      state.hint = { key: 'goNote' };
      return;
    }
    if (s.type === 'jail') {
      state.hint = { key: 'justVisiting' };
      return;
    }
  }

  async function settleDebt(player, amount, creditor = null, reason = '') {
    amount = Math.max(0, Math.round(amount));
    if (!amount) return true;

    if (player.cash < amount) {
      const raised = autoRaise(player, amount);
      if (raised > 0) {
        addLog('raisedCash', { player: player.name }, 'money');
        toast(t('raisedCash', { player: player.name }), 'money');
      }
    }

    if (player.cash >= amount) {
      player.cash -= amount;
      if (creditor && creditor !== player && !creditor.bankrupt) creditor.cash += amount;
      sfx('money');
      return true;
    }

    bankrupt(player, creditor);
    return false;
  }

  function autoRaise(player, targetCash) {
    let raised = 0;
    const indices = ownedIndices(player);
    for (const index of indices) {
      const own = state.ownership[index];
      const s = SPACES[index];
      while (own.houses > 0 && player.cash < targetCash) {
        own.houses -= 1;
        const value = Math.floor(s.house / 2);
        player.cash += value;
        raised += value;
      }
      if (player.cash >= targetCash) break;
    }
    if (player.cash < targetCash) {
      for (const index of indices) {
        const own = state.ownership[index];
        if (own.mortgaged || own.houses > 0) continue;
        const s = SPACES[index];
        if (s.type !== 'property' && s.type !== 'railroad' && s.type !== 'utility') continue;
        own.mortgaged = true;
        const value = Math.round(s.price / 2);
        player.cash += value;
        raised += value;
        if (player.cash >= targetCash) break;
      }
    }
    return raised;
  }

  function bankrupt(player, creditor) {
    if (player.bankrupt) return;
    const indices = ownedIndices(player);
    if (creditor && creditor !== player && !creditor.bankrupt) {
      creditor.cash += Math.max(0, player.cash);
      indices.forEach(index => {
        state.ownership[index].owner = creditor.id;
      });
      addLog('bankruptTo', { player: player.name, creditor: creditor.name }, 'important log-bad');
    } else {
      indices.forEach(index => {
        state.ownership[index].owner = null;
        state.ownership[index].houses = 0;
        state.ownership[index].mortgaged = false;
      });
      addLog('bankruptMsg', { player: player.name }, 'important log-bad');
    }
    player.jailCards.forEach(id => {
      if (id.startsWith('ch')) state.decks.chance.push(id);
      else state.decks.chest.push(id);
    });
    player.jailCards = [];
    player.cash = 0;
    player.bankrupt = true;
    player.inJail = false;
    player.jailTurns = 0;
    player.pos = 10;
    state.doubles = 0;
    sfx('bad');
    toast(t('bankruptMsg', { player: player.name }), 'bad');
    renderAll();
  }

  async function propertyOffer(player, index) {
    const s = SPACES[index];
    let choice;
    if (player.bot) {
      await wait(500);
      choice = botBuyDecision(player, index) ? 'buy' : 'auction';
    } else {
      choice = await openBuyModal(player, index);
    }

    if (choice === 'buy' && player.cash >= s.price && state.ownership[index].owner === null) {
      purchaseProperty(player, index, s.price, false);
      return;
    }

    addLog('declinedBuy', { player: player.name, space: index }, '');
    await runAuction(index);
  }

  function botBuyDecision(player, index) {
    const s = SPACES[index];
    if (player.cash < s.price) return false;
    if (player.cash - s.price >= 180) return true;
    if (s.price <= 160 && player.cash >= s.price + 40) return true;
    return player.cash >= s.price + 80;
  }

  function purchaseProperty(player, index, price, viaAuction = false) {
    const s = SPACES[index];
    const own = state.ownership[index];
    if (!player || own.owner !== null || player.cash < price) return false;
    player.cash -= price;
    own.owner = player.id;
    if (viaAuction) {
      addLog('auctionWon', { player: player.name, space: index, amount: price }, 'important log-good');
      state.hint = { key: 'auctionWon', vars: { player: player.name, space: index, amount: price } };
    } else {
      addLog('bought', { player: player.name, space: index, amount: price }, 'good');
      if (player.bot) {
        state.hint = { key: 'bought', vars: { player: player.name, space: index, amount: price } };
      } else {
        state.hint = { key: 'youBought', vars: { space: index, amount: price } };
        toast(t('youBought', { space: index, amount: price }), 'money');
      }
    }
    sfx('buy');
    renderAll();
    return true;
  }

  function nextSpaceOfType(fromIndex, type) {
    for (let step = 1; step <= 40; step++) {
      const index = (fromIndex + step) % 40;
      if (SPACES[index].type === type) return index;
    }
    return fromIndex;
  }

  async function drawCard(player, deckName, depth) {
    let deck = state.decks[deckName];
    if (!deck.length) {
      state.decks[deckName] = shuffle(state.discards[deckName].slice());
      state.discards[deckName] = [];
      deck = state.decks[deckName];
    }
    if (!deck.length) {
      state.decks[deckName] = shuffle((deckName === 'chance' ? CHANCE_CARDS : CHEST_CARDS).map(c => c.id));
      deck = state.decks[deckName];
    }
    const cardId = deck.shift();
    const card = CARD_BY_ID[cardId];
    if (!card) return;

    sfx('card');
    addLog('cardDrawn', { player: player.name }, 'important');
    if (player.bot) {
      toast(`${t(card.deck === 'chance' ? 'chanceCard' : 'chestCard')}: ${card.title[state.lang] || card.title.en}`);
      state.hint = { cardId: card.id };
    } else {
      await openCardModal(card);
      state.hint = { cardId: card.id };
    }

    if (card.effect.type === 'jailCard') {
      player.jailCards.push(card.id);
      addLog('cardJailFree', { player: player.name }, 'good log-jail');
      state.hint = { key: 'getOutOfJail' };
      renderAll();
      return;
    }

    state.discards[deckName].push(card.id);
    await applyCardEffect(player, card, depth);
    renderAll();
  }

  async function applyCardEffect(player, card, depth) {
    const effect = card.effect;
    switch (effect.type) {
      case 'moveTo': {
        await moveTo(player, effect.index);
        addLog('cardMoved', { player: player.name, space: effect.index }, '');
        await landOn(player, depth + 1);
        break;
      }
      case 'moveBy': {
        await moveBy(player, effect.steps);
        addLog('cardMoved', { player: player.name, space: player.pos }, '');
        await landOn(player, depth + 1);
        break;
      }
      case 'nearestRailroad': {
        const target = nextSpaceOfType(player.pos, 'railroad');
        await moveTo(player, target);
        addLog('cardMoved', { player: player.name, space: target }, '');
        await landOn(player, depth + 1, { railroadDouble: true });
        break;
      }
      case 'nearestUtility': {
        const target = nextSpaceOfType(player.pos, 'utility');
        const own = state.ownership[target];
        let opts = {};
        if (own.owner !== null && own.owner !== player.id && !own.mortgaged) {
          const [u1, u2] = await animateDiceFlow();
          opts = { utilityTen: true, diceTotal: u1 + u2 };
          toast(t('rolled', { d1: u1, d2: u2, total: u1 + u2 }));
        }
        await moveTo(player, target);
        addLog('cardMoved', { player: player.name, space: target }, '');
        await landOn(player, depth + 1, opts);
        break;
      }
      case 'goToJail': {
        addLog('goToJailMsg', { player: player.name }, 'bad log-jail');
        sendToJail(player);
        break;
      }
      case 'collect': {
        player.cash += effect.amount;
        addLog('cardCollected', { player: player.name, amount: effect.amount }, 'good log-money');
        state.hint = { key: 'cardCollected', vars: { player: player.name, amount: effect.amount } };
        sfx('money');
        break;
      }
      case 'pay': {
        addLog('cardPaid', { player: player.name, amount: effect.amount }, 'bad log-money');
        await settleDebt(player, effect.amount, null, 'card');
        state.hint = { key: 'cardPaid', vars: { player: player.name, amount: effect.amount } };
        break;
      }
      case 'collectEach': {
        let total = 0;
        const others = activePlayers().filter(p => p.id !== player.id);
        for (const other of others) {
          if (player.bankrupt) break;
          const paid = await settleDebt(other, effect.amount, player, 'card');
          if (paid) total += effect.amount;
        }
        addLog('cardFromPlayers', { player: player.name, amount: total }, 'good log-money');
        state.hint = { key: 'cardFromPlayers', vars: { player: player.name, amount: total } };
        break;
      }
      case 'payEach': {
        let total = 0;
        const others = activePlayers().filter(p => p.id !== player.id);
        for (const other of others) {
          if (player.bankrupt) break;
          const paid = await settleDebt(player, effect.amount, other, 'card');
          if (paid) total += effect.amount;
        }
        addLog('cardToPlayers', { player: player.name, amount: total }, 'bad log-money');
        state.hint = { key: 'cardToPlayers', vars: { player: player.name, amount: total } };
        break;
      }
      case 'repairs': {
        let houses = 0;
        let hotels = 0;
        ownedIndices(player).forEach(index => {
          const s = SPACES[index];
          const own = state.ownership[index];
          if (s.type !== 'property') return;
          if (own.houses >= 5) hotels += 1;
          else houses += own.houses;
        });
        const total = houses * effect.house + hotels * effect.hotel;
        addLog('cardRepairs', { player: player.name, amount: total }, 'bad log-money');
        await settleDebt(player, total, null, 'card');
        state.hint = { key: 'cardRepairs', vars: { player: player.name, amount: total } };
        break;
      }
      case 'jailCard':
        break;
    }
  }

  function sendToJail(player) {
    player.pos = 10;
    player.inJail = true;
    player.jailTurns = 0;
    state.doubles = 0;
    refreshTokens();
    sfx('jail');
    announce(t('goToJailMsg', { player: player.name }));
    renderAll();
  }

  function openBuyModal(player, index) {
    const s = SPACES[index];
    const canBuy = player.cash >= s.price;
    const header = modalHeaderHTML({
      title: spaceName(s),
      kicker: groupName(s),
      closeable: false,
      tint: groupColor(s),
      className: 'property-header'
    });
    const facts = [
      { label: t('price'), value: fmt(s.price) },
      { label: t('cash'), value: fmt(player.cash) }
    ];
    if (s.type === 'property') facts.push({ label: t('houseCost'), value: fmt(s.house) });
    const preview = s.type === 'property'
      ? `<div class="rent-preview">
          <div><span>${t('baseRent')}</span><span>${fmt(s.rent[0])}</span></div>
          <div><span>${t('withHotel')}</span><span>${fmt(s.rent[5])}</span></div>
          <div><span>${t('withMonopoly')}</span><span>${fmt(s.rent[0] * 2)}</span></div>
          <div><span>${t('mortgageValue')}</span><span>${fmt(Math.round(s.price / 2))}</span></div>
        </div>`
      : `<div class="rent-preview">${s.type === 'railroad'
          ? [1, 2, 3, 4].map(n => `<div><span>${railroadRentLabel(n)}</span><span>${fmt(25 * Math.pow(2, n - 1))}</span></div>`).join('')
          : `<div><span>${t('utilityRent', { n: 4 })}</span><span>4 × ${t('diceTotal')}</span></div>
             <div><span>${t('utilityRent', { n: 10 })}</span><span>10 × ${t('diceTotal')}</span></div>`}</div>`;

    return openModal({
      header,
      closeable: false,
      body: `<p class="landing-copy">${t('auctionAsk')}</p>
        <div class="deed-facts">
          ${facts.map(f => `<div class="deed-fact"><span>${f.label}</span><strong>${f.value}</strong></div>`).join('')}
        </div>
        ${preview}
        ${!canBuy ? `<p class="modal-note">${t('notEnoughCash')}</p>` : ''}`,
      footer: `<button type="button" class="btn btn-primary" data-buy ${canBuy ? '' : 'disabled'}>${t('buyFor', { amount: s.price })}</button>
        <button type="button" class="btn btn-gold" data-auction>${t('auction')}</button>`,
      ariaLabel: spaceName(s),
      onMount(root, finish) {
        const buy = root.querySelector('[data-buy]');
        const auction = root.querySelector('[data-auction]');
        if (buy) buy.addEventListener('click', () => { sfx('click'); finish('buy'); });
        if (auction) auction.addEventListener('click', () => { sfx('click'); finish('auction'); });
      }
    });
  }

  /* ------------------------------------------------------------------------
     Auctions
     ------------------------------------------------------------------------ */

  async function runAuction(index) {
    const s = SPACES[index];
    const players = activePlayers();
    if (!players.length) return;

    const order = [];
    for (let step = 0; step < state.players.length; step++) {
      const p = state.players[(state.current + step) % state.players.length];
      if (!p.bankrupt) order.push(p.id);
    }

    let active = order.slice();
    let high = null;
    let bid = 0;
    let pointer = 0;
    let finished = false;
    let botTimer = 0;
    let bodyEl = null;
    let finishModal = null;
    let errorMessage = '';

    addLog('auctionStarted', { space: index }, 'important');
    state.hint = { key: 'auctionStarted', vars: { space: index } };

    function pickNext() {
      for (let step = 0; step < order.length; step++) {
        const id = order[(pointer + step) % order.length];
        if (active.includes(id) && id !== high) {
          pointer = (pointer + step) % order.length;
          return playerById(id);
        }
      }
      return null;
    }

    function minimumBid() {
      return bid === 0 ? 10 : bid + 10;
    }

    function botMaxBid(player) {
      let max = s.price * (0.58 + Math.random() * 0.32);
      if (s.type === 'property') {
        const others = groupIndices(s.group).filter(i => i !== index && state.ownership[i].owner === player.id).length;
        const groupSize = groupIndices(s.group).length;
        if (others >= groupSize - 1) max += s.price * 0.35;
      }
      if (s.type === 'railroad') {
        const owned = ownedIndices(player).filter(i => SPACES[i].type === 'railroad').length;
        max += owned * 28;
      }
      max = Math.min(max, player.cash - 20);
      return Math.max(0, Math.floor(max));
    }

    function renderAuction() {
      if (!bodyEl) return;
      clearTimeout(botTimer);
      const highPlayer = high !== null ? playerById(high) : null;

      if (finished) {
        const winner = highPlayer;
        bodyEl.innerHTML = `
          <div class="auction-summary">
            <div class="auction-property">${esc(spaceName(s))}</div>
            <div class="auction-bid">${winner ? fmt(bid) : '—'}</div>
            <div class="auction-bidder">${winner
              ? t('auctionWon', { player: winner.name, space: index, amount: bid })
              : t('auctionNone', { space: index })}</div>
          </div>
          <div class="auction-final-icon" aria-hidden="true">${winner ? '✓' : '×'}</div>
          <button type="button" class="btn btn-primary btn-block" data-auction-act="close">${t('cardDismiss')}</button>`;
        return;
      }

      const next = pickNext();
      if (!next) {
        completeAuction();
        return;
      }

      const min = minimumBid();
      const availableCash = next.cash;
      const canBid = availableCash >= min;
      const prompt = t('auctionTurn', { player: next.name });

      bodyEl.innerHTML = `
        <div class="auction-summary">
          <div class="auction-property">${esc(spaceName(s))}</div>
          <div class="auction-bid">${bid > 0 ? fmt(bid) : fmt(0)}</div>
          <div class="auction-bidder">${highPlayer ? t('highBidder') + ': ' + esc(highPlayer.name) : t('noBidYet')}</div>
        </div>
        <div class="auction-players">
          ${order.map(id => {
            const p = playerById(id);
            if (!p) return '';
            return `<span class="auction-player ${!active.includes(id) ? 'out' : ''} ${high === id ? 'lead' : ''}">
              <span class="mini-dot" style="--p-color:${p.colorHex}"></span>${esc(p.name)}
            </span>`;
          }).join('')}
        </div>
        <p class="auction-prompt">${esc(prompt)}</p>
        <div class="auction-meta">
          <span>${t('auctionMinBid', { amount: min })}</span>
          <span>${t('cash')}: ${fmt(availableCash)}</span>
        </div>
        ${errorMessage ? `<p class="auction-error">${esc(errorMessage)}</p>` : ''}
        ${next.bot
          ? `<div class="auction-thinking"><span class="thinking-dots" aria-hidden="true"></span>${t('botThinking')}</div>`
          : `<div class="auction-controls">
              <div class="bid-presets">
                ${[10, 50, 100].map(amount => `<button type="button" class="btn btn-sm btn-ghost" data-auction-preset="${amount}">${t('bidTen', { amount: amount })}</button>`).join('')}
              </div>
              <div class="bid-input-row">
                <input class="money-input" id="auction-bid-input" type="number" inputmode="numeric" min="${min}" step="10" value="${Math.min(Math.max(min, bid + 10), availableCash)}" aria-label="${esc(t('yourBid'))}">
                <button type="button" class="btn btn-primary" data-auction-act="bid" ${canBid ? '' : 'disabled'}>${t('placeBid')}</button>
              </div>
              <button type="button" class="btn btn-ghost btn-block" data-auction-act="pass">${t('withdraw')}</button>
            </div>`}`;

      if (next.bot) {
        const max = botMaxBid(next);
        botTimer = setTimeout(() => {
          if (finished || high === next.id) return;
          const nextMin = minimumBid();
          if (max >= nextMin && next.cash >= nextMin) {
            const raise = Math.max(10, Math.ceil(bid * 0.12));
            const amount = Math.min(max, next.cash, Math.max(nextMin, bid + raise));
            placeBid(next, amount);
          } else {
            passBid(next);
          }
        }, reduceMotion ? 80 : 650);
      }
    }

    function placeBid(player, amount) {
      if (finished) return;
      amount = Math.round(Number(amount));
      if (!player || !active.includes(player.id)) return;
      if (!Number.isFinite(amount) || amount < minimumBid()) {
        errorMessage = t('invalidAmount');
        renderAuction();
        return;
      }
      if (amount > player.cash) {
        errorMessage = t('auctionNoCash');
        renderAuction();
        return;
      }
      errorMessage = '';
      bid = amount;
      high = player.id;
      pointer = (pointer + 1) % order.length;
      sfx('click');
      renderAuction();
    }

    function passBid(player) {
      if (finished || !player) return;
      active = active.filter(id => id !== player.id);
      addLog('auctionOut', { player: player.name }, '');
      pointer = (pointer + 1) % order.length;
      if (!active.length || (high !== null && active.length === 1 && active[0] === high)) {
        completeAuction();
        return;
      }
      renderAuction();
    }

    function completeAuction() {
      if (finished) return;
      finished = true;
      clearTimeout(botTimer);
      const winner = high !== null ? playerById(high) : null;
      if (winner && bid > 0 && winner.cash >= bid) {
        purchaseProperty(winner, index, bid, true);
        toast(t('auctionWon', { player: winner.name, space: index, amount: bid }), 'money');
      } else {
        addLog('auctionNone', { space: index }, '');
        state.hint = { key: 'auctionNone', vars: { space: index } };
        renderAll();
      }
      renderAuction();
      const acting = currentPlayer();
      if (acting && acting.bot) {
        setTimeout(() => {
          if (finished && finishModal) finishModal(true);
        }, reduceMotion ? 200 : 1400);
      }
    }

    await openModal({
      header: modalHeaderHTML({
        title: t('auctionTitle'),
        kicker: `${spaceName(s)} · ${fmt(s.price)}`,
        closeable: false,
        tint: groupColor(s),
        className: 'property-header'
      }),
      body: '<div id="auction-body"></div>',
      footer: '',
      closeable: false,
      ariaLabel: t('auctionTitle'),
      onMount(root, finish) {
        finishModal = finish;
        bodyEl = root.querySelector('#auction-body');
        root.addEventListener('click', event => {
          const preset = event.target.closest('[data-auction-preset]');
          if (preset) {
            const input = root.querySelector('#auction-bid-input');
            const next = pickNext();
            if (input) {
              const min = minimumBid();
              input.value = String(Math.min(next ? next.cash : min, Math.max(min, bid + Number(preset.dataset.auctionPreset))));
            }
            return;
          }
          const action = event.target.closest('[data-auction-act]');
          if (!action) return;
          const next = pickNext();
          if (action.dataset.auctionAct === 'close') {
            finishModal(true);
          } else if (action.dataset.auctionAct === 'pass' && next) {
            passBid(next);
          } else if (action.dataset.auctionAct === 'bid' && next) {
            const input = root.querySelector('#auction-bid-input');
            placeBid(next, input ? input.value : minimumBid());
          }
        });
        renderAuction();
      }
    });

    clearTimeout(botTimer);
    if (finished && finishModal) finishModal(true);
  }

  /* ------------------------------------------------------------------------
     Property management
     ------------------------------------------------------------------------ */

  function canBuildEligible(player, index) {
    const s = SPACES[index];
    const own = state.ownership[index];
    if (!s || s.type !== 'property' || own.owner !== player.id || own.mortgaged) return false;
    if (own.houses >= 5 || !ownsGroup(player, s.group)) return false;
    const ids = groupIndices(s.group);
    if (ids.some(i => state.ownership[i].mortgaged)) return false;
    const minHouses = Math.min(...ids.map(i => state.ownership[i].houses));
    return own.houses <= minHouses;
  }

  function canSellEligible(player, index) {
    const s = SPACES[index];
    const own = state.ownership[index];
    if (!s || s.type !== 'property' || own.owner !== player.id || own.houses <= 0) return false;
    const ids = groupIndices(s.group);
    const maxHouses = Math.max(...ids.map(i => state.ownership[i].houses));
    return own.houses >= maxHouses;
  }

  function canMortgageEligible(player, index) {
    const s = SPACES[index];
    const own = state.ownership[index];
    if (!s || own.owner !== player.id || own.mortgaged) return false;
    if (s.type !== 'property' && s.type !== 'railroad' && s.type !== 'utility') return false;
    if (s.type === 'property' && groupHouses(s.group) > 0) return false;
    return true;
  }

  function manageBodyHTML(player) {
    const indices = ownedIndices(player).sort((a, b) => {
      const sa = SPACES[a], sb = SPACES[b];
      return GROUP_ORDER.indexOf(sa.group) - GROUP_ORDER.indexOf(sb.group) || a - b;
    });

    if (!indices.length) {
      return `<div class="manage-cash"><span>${t('cash')}</span><strong>${fmt(player.cash)}</strong></div>
        <div class="empty-state">${t('noProperties')}</div>`;
    }

    const grouped = new Map();
    indices.forEach(index => {
      const s = SPACES[index];
      const key = s.group || s.type;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(index);
    });

    let html = `<div class="manage-cash"><span>${t('cash')}</span><strong>${fmt(player.cash)}</strong></div>`;

    grouped.forEach((group, key) => {
      const sample = SPACES[group[0]];
      html += `<div class="manage-group">
        <div class="manage-group-head">
          <span class="group-swatch" style="--group-color:${groupColor(sample)}"></span>
          ${esc(groupName(sample))}
        </div>`;
      group.forEach(index => {
        const s = SPACES[index];
        const own = state.ownership[index];
        const canBuild = s.type === 'property' && canBuildEligible(player, index);
        const canSell = s.type === 'property' && canSellEligible(player, index);
        const canMortgage = canMortgageEligible(player, index);
        const redeemCost = Math.round(s.price * 0.55);
        const houseCost = s.house || 0;

        const status = [];
        if (own.mortgaged) status.push(`<span class="warn">${t('mortgaged')}</span>`);
        if (s.type === 'property' && own.houses > 0) {
          status.push(housesLabel(own.houses));
        }

        const actions = [];
        if (s.type === 'property' && !own.mortgaged && own.houses < 5) {
          const isHotel = own.houses === 4;
          actions.push(`<button type="button" class="btn btn-sm btn-gold" data-manage="build" data-index="${index}" ${canBuild && player.cash >= houseCost ? '' : 'disabled'}>${isHotel ? t('buildHotelFor', { amount: houseCost }) : t('buildHouseFor', { amount: houseCost })}</button>`);
        }
        if (s.type === 'property' && own.houses > 0) {
          const isHotel = own.houses >= 5;
          const value = Math.floor(houseCost / 2);
          actions.push(`<button type="button" class="btn btn-sm btn-ghost" data-manage="sell" data-index="${index}" ${canSell ? '' : 'disabled'}>${isHotel ? t('sellHotelFor', { amount: value }) : t('sellHouseFor', { amount: value })}</button>`);
        }
        if (own.mortgaged) {
          actions.push(`<button type="button" class="btn btn-sm btn-ghost" data-manage="redeem" data-index="${index}" ${player.cash >= redeemCost ? '' : 'disabled'}>${t('unmortgageFor', { amount: redeemCost })}</button>`);
        } else if (canMortgage) {
          actions.push(`<button type="button" class="btn btn-sm btn-ghost" data-manage="mortgage" data-index="${index}">${t('mortgageFor', { amount: Math.round(s.price / 2) })}</button>`);
        }

        html += `<div class="manage-row">
          <div class="manage-info">
            <div class="manage-name">${esc(spaceName(s))}</div>
            <div class="manage-sub">${status.length ? status.join(' · ') : t('noBuildings')}</div>
          </div>
          <div class="manage-actions">${actions.join('')}</div>
        </div>`;
      });
      html += '</div>';
    });

    html += `<p class="modal-note">${t('manageHint')}</p>`;
    return html;
  }

  function manageAction(player, action, index) {
    const s = SPACES[index];
    const own = state.ownership[index];
    if (!s || own.owner !== player.id) return;

    if (action === 'build') {
      if (!canBuildEligible(player, index)) {
        toast(t('cannotBuildEvenly'), 'bad');
        return;
      }
      if (player.cash < s.house) {
        toast(t('cannotAfford'), 'bad');
        return;
      }
      const hotel = own.houses === 4;
      player.cash -= s.house;
      own.houses += 1;
      addLog(hotel ? 'builtHotel' : 'builtHouse', { player: player.name, space: index }, 'good');
      state.hint = { key: hotel ? 'builtHotel' : 'builtHouse', vars: { player: player.name, space: index } };
      sfx('buy');
      toast(t(hotel ? 'builtHotel' : 'builtHouse', { player: player.name, space: index }));
      renderAll();
      return;
    }

    if (action === 'sell') {
      if (!canSellEligible(player, index)) {
        toast(t('cannotBuildEvenly'), 'bad');
        return;
      }
      const hotel = own.houses >= 5;
      const value = Math.floor(s.house / 2);
      own.houses -= 1;
      player.cash += value;
      addLog(hotel ? 'soldHotel' : 'soldHouse', { player: player.name, space: index }, 'money');
      state.hint = { key: hotel ? 'soldHotel' : 'soldHouse', vars: { player: player.name, space: index } };
      sfx('money');
      toast(t(hotel ? 'soldHotel' : 'soldHouse', { player: player.name, space: index }), 'money');
      renderAll();
      return;
    }

    if (action === 'mortgage') {
      if (!canMortgageEligible(player, index)) {
        toast(t('housesBlockMortgage'), 'bad');
        return;
      }
      const value = Math.round(s.price / 2);
      own.mortgaged = true;
      player.cash += value;
      addLog('mortgagedMsg', { player: player.name, space: index, amount: value }, 'money');
      state.hint = { key: 'mortgagedMsg', vars: { player: player.name, space: index, amount: value } };
      sfx('money');
      toast(t('mortgagedMsg', { player: player.name, space: index, amount: value }), 'money');
      renderAll();
      return;
    }

    if (action === 'redeem') {
      if (!own.mortgaged) return;
      const value = Math.round(s.price * 0.55);
      if (player.cash < value) {
        toast(t('cannotAfford'), 'bad');
        return;
      }
      player.cash -= value;
      own.mortgaged = false;
      addLog('unmortgagedMsg', { player: player.name, space: index, amount: value }, 'money');
      state.hint = { key: 'unmortgagedMsg', vars: { player: player.name, space: index, amount: value } };
      sfx('money');
      toast(t('unmortgagedMsg', { player: player.name, space: index, amount: value }), 'money');
      renderAll();
    }
  }

  async function openManage() {
    const p = currentPlayer();
    if (!p || p.bot || p.bankrupt || state.busy || state.phase === 'gameover' || state.modalOpen) return;
    await openModal({
      header: modalHeaderHTML({ title: t('manageTitle'), kicker: p.name, closeable: true }),
      body: '<div id="manage-body"></div>',
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${t('close')}</button>`,
      closeable: true,
      ariaLabel: t('manageTitle'),
      onMount(root) {
        const container = root.querySelector('#manage-body');
        const rerender = () => { container.innerHTML = manageBodyHTML(p); };
        rerender();
        root.addEventListener('click', event => {
          const button = event.target.closest('[data-manage]');
          if (!button || button.disabled) return;
          manageAction(p, button.dataset.manage, Number(button.dataset.index));
          rerender();
        });
      }
    });
  }

  async function botManage(player) {
    if (!player || !player.bot) return;
    for (let i = 0; i < 6; i++) {
      const candidates = ownedIndices(player).filter(index => {
        const s = SPACES[index];
        return canBuildEligible(player, index) && player.cash >= s.house + 220;
      });
      if (!candidates.length) break;
      candidates.sort((a, b) => {
        const sa = SPACES[a], sb = SPACES[b];
        return (state.ownership[a].houses - state.ownership[b].houses) ||
          (sb.price - sa.price) ||
          (a - b);
      });
      manageAction(player, 'build', candidates[0]);
      await wait(360);
    }
  }

  /* ------------------------------------------------------------------------
     Trading
     ------------------------------------------------------------------------ */

  function tradePropertyValue(index) {
    const s = SPACES[index];
    const own = state.ownership[index];
    if (!s || own.owner === null) return 0;
    return own.mortgaged ? s.price / 2 : s.price;
  }

  function tradePropertyRow(player, index, side, selected) {
    const s = SPACES[index];
    const own = state.ownership[index];
    const blocked = s.type === 'property' && groupHouses(s.group) > 0;
    const color = s.type === 'property' ? GROUPS[s.group].color : s.type === 'railroad' ? '#56625b' : '#7d8548';
    return `<label class="trade-item ${blocked ? 'disabled' : ''}">
      <input type="checkbox" data-trade-side="${side}" data-index="${index}" ${selected ? 'checked' : ''} ${blocked ? 'disabled' : ''}>
      <span class="mini-swatch" style="background:${color}"></span>
      <span>${esc(spaceName(s))}${own.mortgaged ? ' · ' + t('mortgaged') : ''}</span>
    </label>`;
  }

  function tradeBuilderHTML(player, partner, offer) {
    const others = activePlayers().filter(p => p.id !== player.id);
    return `<div class="trade-partners">
        <span class="trade-partner-label">${t('tradeWith')}:</span>
        ${others.map(p => `<button type="button" class="partner-btn ${p.id === partner.id ? 'active' : ''}" data-partner="${p.id}">
          <span class="mini-dot" style="--p-color:${p.colorHex}"></span>${esc(p.name)}
        </button>`).join('')}
      </div>
      <div class="trade-grid">
        <div class="trade-column">
          <h3>${t('give')} · ${esc(player.name)}</h3>
          <div class="trade-list">
            ${ownedIndices(player).length
              ? ownedIndices(player).map(index => tradePropertyRow(player, index, 'give', offer.give.has(index))).join('')
              : `<div class="empty-state">${t('noProperties')}</div>`}
          </div>
          <div class="trade-cash">
            <label>${t('cashOffer')} · ${fmt(player.cash)}</label>
            <input class="money-input" type="number" inputmode="numeric" min="0" step="10" data-trade-cash="give" value="${offer.cashGive || ''}" placeholder="0">
          </div>
        </div>
        <div class="trade-arrow" aria-hidden="true">⇄</div>
        <div class="trade-column">
          <h3>${t('receive')} · ${esc(partner.name)}</h3>
          <div class="trade-list">
            ${ownedIndices(partner).length
              ? ownedIndices(partner).map(index => tradePropertyRow(partner, index, 'receive', offer.receive.has(index))).join('')
              : `<div class="empty-state">${t('noProperties')}</div>`}
          </div>
          <div class="trade-cash">
            <label>${t('cashRequest')} · ${fmt(partner.cash)}</label>
            <input class="money-input" type="number" inputmode="numeric" min="0" step="10" data-trade-cash="receive" value="${offer.cashTake || ''}" placeholder="0">
          </div>
        </div>
      </div>
      <p class="modal-note">${t('tradeSelectHint')}</p>`;
  }

  async function openTradeBuilder(player) {
    const others = activePlayers().filter(p => p.id !== player.id);
    if (!others.length) return null;
    let partnerId = others[0].id;
    const offer = { give: new Set(), receive: new Set(), cashGive: 0, cashTake: 0 };

    return openModal({
      header: modalHeaderHTML({ title: t('tradeTitle'), kicker: player.name, closeable: true }),
      body: '<div id="trade-builder"></div>',
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${t('cancel')}</button>
        <button type="button" class="btn btn-primary" data-trade-propose>${t('propose')}</button>`,
      className: 'trade-modal',
      closeable: true,
      ariaLabel: t('tradeTitle'),
      onMount(root, finish) {
        const container = root.querySelector('#trade-builder');

        const render = () => {
          const partner = playerById(partnerId);
          if (!partner) return;
          container.innerHTML = tradeBuilderHTML(player, partner, offer);
        };
        render();

        root.addEventListener('click', event => {
          const partnerBtn = event.target.closest('[data-partner]');
          if (partnerBtn) {
            partnerId = Number(partnerBtn.dataset.partner);
            offer.receive.clear();
            offer.cashTake = 0;
            offer.give.clear();
            offer.cashGive = 0;
            render();
            sfx('click');
            return;
          }
          const propose = event.target.closest('[data-trade-propose]');
          if (propose) {
            const partner = playerById(partnerId);
            if (!partner) return;
            if (!offer.give.size && !offer.receive.size && !offer.cashGive && !offer.cashTake) {
              toast(t('tradeEmpty'), 'bad');
              return;
            }
            if (offer.cashGive > player.cash || offer.cashTake > partner.cash) {
              toast(t('notEnoughForTrade'), 'bad');
              return;
            }
            finish({
              partnerId,
              give: Array.from(offer.give),
              receive: Array.from(offer.receive),
              cashGive: Math.max(0, Math.round(offer.cashGive)),
              cashTake: Math.max(0, Math.round(offer.cashTake))
            });
          }
        });

        root.addEventListener('change', event => {
          const checkbox = event.target.closest('[data-trade-side]');
          if (!checkbox) return;
          const set = checkbox.dataset.tradeSide === 'give' ? offer.give : offer.receive;
          const index = Number(checkbox.dataset.index);
          if (checkbox.checked) set.add(index);
          else set.delete(index);
        });

        root.addEventListener('input', event => {
          const cash = event.target.closest('[data-trade-cash]');
          if (!cash) return;
          const value = Math.max(0, Math.round(Number(cash.value) || 0));
          if (cash.dataset.tradeCash === 'give') offer.cashGive = value;
          else offer.cashTake = value;
        });
      }
    });
  }

  function tradeDetailsHTML(giver, receiver, offer) {
    const giveLines = offer.give.map(index => `<li>${esc(spaceName(SPACES[index]))}</li>`).join('');
    const receiveLines = offer.receive.map(index => `<li>${esc(spaceName(SPACES[index]))}</li>`).join('');
    return `<div class="trade-offer-grid">
      <div class="trade-side">
        <h3>${esc(giver.name)} → ${esc(receiver.name)}</h3>
        <ul>${giveLines || '<li>—</li>'}</ul>
        ${offer.cashGive ? `<div class="trade-cash-line">${fmt(offer.cashGive)}</div>` : ''}
      </div>
      <div class="trade-arrow" aria-hidden="true">⇄</div>
      <div class="trade-side">
        <h3>${esc(receiver.name)} → ${esc(giver.name)}</h3>
        <ul>${receiveLines || '<li>—</li>'}</ul>
        ${offer.cashTake ? `<div class="trade-cash-line">${fmt(offer.cashTake)}</div>` : ''}
      </div>
    </div>`;
  }

  function botEvaluateTrade(bot, human, offer) {
    if (offer.cashTake > bot.cash || offer.cashGive > human.cash) return false;
    const incoming = offer.give.reduce((sum, i) => sum + tradePropertyValue(i), 0) + offer.cashGive;
    const outgoing = offer.receive.reduce((sum, i) => sum + tradePropertyValue(i), 0) + offer.cashTake;

    let groupBonus = 0;
    const groups = new Set(offer.give.map(i => SPACES[i].group).filter(Boolean));
    groups.forEach(group => {
      const ids = groupIndices(group);
      if (ids.every(i => offer.give.includes(i) || state.ownership[i].owner === bot.id)) groupBonus += 120;
    });

    return incoming + groupBonus >= outgoing + 15;
  }

  async function openTradeOffer(giver, receiver, offer) {
    return openModal({
      header: modalHeaderHTML({ title: t('tradeOffer', { player: giver.name }), kicker: t('tradeDetails'), closeable: false, tint: '#2e5c46' }),
      body: tradeDetailsHTML(giver, receiver, offer),
      footer: `<button type="button" class="btn btn-ghost" data-trade-reject>${t('reject')}</button>
        <button type="button" class="btn btn-primary" data-trade-accept>${t('accept')}</button>`,
      closeable: false,
      ariaLabel: t('tradeOffer', { player: giver.name }),
      onMount(root, finish) {
        const accept = root.querySelector('[data-trade-accept]');
        const reject = root.querySelector('[data-trade-reject]');
        if (accept) accept.addEventListener('click', () => finish(true));
        if (reject) reject.addEventListener('click', () => finish(false));
      }
    });
  }

  function applyTrade(giver, receiver, offer) {
    if (!giver || !receiver || giver.bankrupt || receiver.bankrupt) return false;
    if (giver.cash < offer.cashGive || receiver.cash < offer.cashTake) return false;
    const all = offer.give.concat(offer.receive);
    if (all.some(index => {
      const s = SPACES[index];
      return s.type === 'property' && groupHouses(s.group) > 0;
    })) {
      toast(t('cannotTradeBuildings'), 'bad');
      return false;
    }

    giver.cash -= offer.cashGive;
    receiver.cash += offer.cashGive;
    receiver.cash -= offer.cashTake;
    giver.cash += offer.cashTake;
    offer.give.forEach(index => { state.ownership[index].owner = receiver.id; });
    offer.receive.forEach(index => { state.ownership[index].owner = giver.id; });

    addLog('tradeReceived', { player: giver.name, other: receiver.name }, 'important');
    state.hint = { key: 'tradeReceived', vars: { player: giver.name, other: receiver.name } };
    sfx('buy');
    toast(t('tradeAccepted'), 'money');
    renderAll();
    return true;
  }

  async function openTrade() {
    const player = currentPlayer();
    if (!player || player.bot || player.bankrupt || state.busy || state.phase === 'gameover' || state.modalOpen) return;
    if (activePlayers().length < 2) return;

    const offer = await openTradeBuilder(player);
    if (!offer) return;
    const partner = playerById(offer.partnerId);
    if (!partner || partner.bankrupt) return;

    let accepted = false;
    if (partner.bot) {
      await wait(650);
      accepted = botEvaluateTrade(partner, player, offer);
      toast(t(accepted ? 'botAccepted' : 'botDeclined', { player: partner.name }), accepted ? 'money' : 'bad');
    } else {
      accepted = await openTradeOffer(player, partner, offer);
    }

    if (!accepted) {
      state.hint = { key: 'tradeRejected' };
      addLog('tradeRejected', {}, '');
      renderAll();
      return;
    }
    applyTrade(player, partner, offer);
  }

  /* ------------------------------------------------------------------------
     UI events
     ------------------------------------------------------------------------ */

  function handleCenterAction(action) {
    if (!state.started || state.modalOpen) return;
    const p = currentPlayer();
    if (!p) return;
    if (action === 'roll' || action === 'jail-roll') {
      if (!p.bot && !state.busy) {
        sfx('click');
        rollDiceFlow();
      }
      return;
    }
    if (action === 'end') {
      if (!p.bot && !state.busy) {
        sfx('click');
        endTurn();
      }
      return;
    }
    if (action === 'manage') {
      if (!p.bot) openManage();
      return;
    }
    if (action === 'trade') {
      if (!p.bot) openTrade();
      return;
    }
    if (action === 'bail') {
      if (!p.bot) payBail();
      return;
    }
    if (action === 'use-card') {
      if (!p.bot) useJailCard();
      return;
    }
    if (action === 'new-game') {
      if (state.phase === 'gameover') window.location.reload();
      else openNewGameConfirm();
    }
  }

  function bindEvents() {
    document.addEventListener('pointerdown', initAudio, { once: true });

    refs.langBtn.addEventListener('click', () => {
      if (state.started && state.busy) {
        toast(t('waiting'));
        return;
      }
      sfx('click');
      toggleLang();
    });
    refs.soundBtn.addEventListener('click', toggleSound);
    refs.rulesBtn.addEventListener('click', () => {
      if (state.started && state.busy) {
        toast(t('waiting'));
        return;
      }
      sfx('click');
      openRulesModal();
    });
    refs.setupRulesBtn.addEventListener('click', () => { sfx('click'); openRulesModal(); });
    refs.newGameBtn.addEventListener('click', () => {
      if (state.started) {
        if (state.busy) {
          toast(t('waiting'));
          return;
        }
        openNewGameConfirm();
      } else {
        refs.setupScreen.classList.remove('hidden');
        renderSetup();
      }
    });
    refs.clearLog.addEventListener('click', () => {
      state.log = [];
      renderLog();
    });

    refs.startBtn.addEventListener('click', () => { sfx('click'); startGame(); });
    refs.addPlayerBtn.addEventListener('click', addSetupPlayer);

    refs.setupPlayers.addEventListener('input', event => {
      const input = event.target.closest('[data-name-input]');
      if (!input) return;
      const rowEl = input.closest('[data-uid]');
      const row = setupState.players.find(r => r.uid === Number(rowEl.dataset.uid));
      if (!row) return;
      row.name = input.value;
      const color = rowEl.querySelector('.setup-color');
      if (color) color.textContent = String(setupState.players.indexOf(row) + 1);
    });

    refs.setupPlayers.addEventListener('click', event => {
      const rowEl = event.target.closest('[data-uid]');
      if (!rowEl) return;
      const row = setupState.players.find(r => r.uid === Number(rowEl.dataset.uid));
      if (!row) return;
      const type = event.target.closest('[data-type]');
      if (type) {
        row.bot = type.dataset.type === 'bot';
        sfx('click');
        renderSetup();
        return;
      }
      const remove = event.target.closest('[data-remove-player]');
      if (remove) removeSetupPlayer(row.uid);
    });

    document.querySelectorAll('.lang-choice').forEach(button => {
      button.addEventListener('click', () => { sfx('click'); setLang(button.dataset.lang); });
    });

    refs.board.addEventListener('click', event => {
      const space = event.target.closest('.space');
      if (!space) return;
      inspectSpace(Number(space.dataset.index));
    });

    refs.boardCenter.addEventListener('click', event => {
      const button = event.target.closest('[data-center]');
      if (!button || button.disabled) return;
      handleCenterAction(button.dataset.center);
    });
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */

  bindEvents();
  renderSetup();
  renderCenter();
  renderLog();
  renderChrome();

  // A small opt-in debugging hook, useful for automated UI checks and curious players.
  if (window.location.hash === '#debug') {
    window.__monopoly = {
      state,
      setupState,
      SPACES,
      startGame,
      rollDiceFlow,
      jailRollFlow,
      endTurn,
      beginTurn,
      openManage,
      openTrade,
      openRulesModal,
      inspectSpace,
      runAuction,
      purchaseProperty,
      drawCard,
      sendToJail,
      renderAll
    };
  }
})();
