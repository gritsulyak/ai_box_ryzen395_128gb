(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const menuPanel = document.getElementById('menu-panel');
  const gamePanel = document.getElementById('game-panel');
  const overlay = document.getElementById('overlay');
  const overlayKicker = document.getElementById('overlay-kicker');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayText = document.getElementById('overlay-text');
  const overlayButton = document.getElementById('overlay-button');
  const levelLabel = document.getElementById('level-label');
  const levelName = document.getElementById('level-name');
  const objective = document.getElementById('objective');
  const muteButton = document.getElementById('mute-button');

  const WIDTH = 480;
  const HEIGHT = 720;
  const PLAYER_WIDTH = 24;
  const PLAYER_HEIGHT = 38;
  const MOVE_SPEED = 170;
  const JUMP_SPEED = 390;
  const GRAVITY = 1050;

  const platform = (x, y, w, h = 14) => ({ x, y, w, h, oneWay: y < 650 });
  const ground = (x, w) => platform(x, 650, w, 70);
  const mover = (id, minX, maxX, y = 590, w = 80, speed = 1.25) => ({
    id, minX, maxX, y, w, h: 14, speed, isMover: true, oneWay: true
  });
  const key = (id, x, y) => ({ id, x, y, w: 20, h: 20 });
  const switchItem = (id, x, y = 626) => ({ id, x, y, w: 24, h: 24 });
  const door = (x, requires) => ({ x, y: 550, w: 20, h: 100, requires });
  const exit = (x, y = 602) => ({ x, y, w: 34, h: 48 });

  // Each stage is a self-contained, single-screen puzzle. The safe adaptation
  // keeps the original series' compact platforming and escalating mechanics,
  // but the objective is to escape rather than to harm the character.
  const LEVELS = [
    {
      name: 'First Shift',
      objective: 'Jump, collect the key, reach EXIT',
      start: { x: 25, y: 612 },
      platforms: [
        ground(0, 480),
        platform(60, 590, 110),
        platform(190, 525, 130),
        platform(320, 460, 140)
      ],
      movers: [],
      keys: [key('k1', 250, 490)],
      switches: [],
      doors: [],
      exit: exit(405, 412)
    },
    {
      name: 'Overtime',
      objective: 'Use ACTION at the green switch',
      start: { x: 25, y: 612 },
      platforms: [ground(0, 480), platform(70, 590, 90)],
      movers: [],
      keys: [],
      switches: [switchItem('s1', 150)],
      doors: [door(290, ['switch:s1'])],
      exit: exit(410)
    },
    {
      name: 'Key Card',
      objective: 'Grab the key card to open the door',
      start: { x: 25, y: 612 },
      platforms: [ground(0, 480), platform(80, 590, 100), platform(190, 525, 130)],
      movers: [],
      keys: [key('k1', 240, 490)],
      switches: [],
      doors: [door(340, ['key:k1'])],
      exit: exit(420)
    },
    {
      name: 'Moving Floor',
      objective: 'Ride the yellow platform across the gap',
      start: { x: 25, y: 612 },
      platforms: [ground(0, 170), ground(350, 130)],
      movers: [mover('m1', 170, 270, 590, 90, 1.15)],
      keys: [],
      switches: [],
      doors: [],
      exit: exit(410)
    },
    {
      name: 'Double Booking',
      objective: 'Activate both switches in order',
      start: { x: 25, y: 612 },
      platforms: [ground(0, 480), platform(70, 590, 80)],
      movers: [],
      keys: [],
      switches: [switchItem('s1', 110), switchItem('s2', 290)],
      doors: [door(200, ['switch:s1']), door(370, ['switch:s2'])],
      exit: exit(430)
    },
    {
      name: 'Key to the Train',
      objective: 'Get the key, then ride across',
      start: { x: 25, y: 612 },
      platforms: [ground(0, 150), ground(330, 150), platform(60, 590, 110)],
      movers: [mover('m1', 150, 250, 590, 80, 1.45)],
      keys: [key('k1', 95, 560)],
      switches: [],
      doors: [door(390, ['key:k1'])],
      exit: exit(440)
    },
    {
      name: 'Cross Traffic',
      objective: 'Collect the key and use both switches',
      start: { x: 20, y: 612 },
      platforms: [ground(0, 140), ground(300, 180), platform(30, 590, 120)],
      movers: [mover('m1', 140, 220, 590, 80, 1.55)],
      keys: [key('k1', 50, 560)],
      switches: [switchItem('s1', 80, 566), switchItem('s2', 365)],
      doors: [door(325, ['switch:s1']), door(405, ['switch:s2'])],
      exit: exit(445)
    },
    {
      name: 'The Last Train',
      objective: 'Combine the key and both switches',
      start: { x: 20, y: 612 },
      platforms: [ground(0, 140), ground(300, 180), platform(30, 590, 120)],
      movers: [mover('m1', 140, 220, 590, 80, 1.45)],
      keys: [key('k1', 50, 560)],
      switches: [switchItem('s1', 80, 566), switchItem('s2', 360)],
      doors: [door(320, ['switch:s1']), door(400, ['key:k1', 'switch:s2'])],
      exit: exit(440)
    }
  ];

  const defaultSettings = {
    character: 'salaryman',
    outfit: '#4f8cff',
    tie: '#ff5d73',
    hair: 'short'
  };

  let settings = loadSettings();
  let mode = 'menu';
  let currentLevel = 0;
  let level = null;
  let player = null;
  let collectedKeys = new Set();
  let activeSwitches = new Set();
  let particles = [];
  let input = { left: false, right: false };
  let jumpRequested = false;
  let jumpBuffer = 0;
  let actionRequested = false;
  let lastTime = performance.now();
  let muted = false;
  let audioContext = null;
  let toast = { text: '', until: 0 };

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem('karoshi-2026-settings') || 'null');
      return saved ? { ...defaultSettings, ...saved } : { ...defaultSettings };
    } catch (_) {
      return { ...defaultSettings };
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem('karoshi-2026-settings', JSON.stringify(settings));
    } catch (_) {
      // The game still works when storage is unavailable (for example, file://).
    }
  }

  function makeLevel(index) {
    const source = LEVELS[index];
    return {
      ...source,
      start: { ...source.start },
      exit: { ...source.exit },
      platforms: source.platforms.map(item => ({ ...item })),
      movers: source.movers.map(item => ({
        ...item,
        x: item.minX,
        dx: 0,
        phase: -Math.PI / 2
      })),
      keys: source.keys.map(item => ({ ...item })),
      switches: source.switches.map(item => ({ ...item })),
      doors: source.doors.map(item => ({ ...item, requires: [...item.requires] }))
    };
  }

  function makePlayer(start) {
    return {
      x: start.x,
      y: start.y,
      w: PLAYER_WIDTH,
      h: PLAYER_HEIGHT,
      vx: 0,
      vy: 0,
      grounded: false,
      groundPlatform: null,
      face: 1
    };
  }

  function loadLevel(index) {
    currentLevel = index;
    level = makeLevel(index);
    player = makePlayer(level.start);
    collectedKeys = new Set();
    activeSwitches = new Set();
    particles = [];
    input = { left: false, right: false };
    jumpRequested = false;
    jumpBuffer = 0;
    actionRequested = false;
    toast = { text: '', until: 0 };
    mode = 'playing';
    overlay.classList.add('hidden');
    updateHud();
    draw();
  }

  function updateHud() {
    levelLabel.textContent = `LEVEL ${currentLevel + 1} / ${LEVELS.length}`;
    levelName.textContent = level.name;
    objective.textContent = level.objective;
  }

  function startGame() {
    settings = {
      character: document.querySelector('.character-card.selected')?.dataset.character || settings.character,
      outfit: document.getElementById('outfit-color').value,
      tie: document.getElementById('tie-color').value,
      hair: document.getElementById('hair-style').value
    };
    saveSettings();
    menuPanel.classList.add('hidden');
    gamePanel.classList.remove('hidden');
    loadLevel(0);
  }

  function returnToMenu() {
    mode = 'menu';
    input = { left: false, right: false };
    jumpRequested = false;
    jumpBuffer = 0;
    actionRequested = false;
    overlay.classList.add('hidden');
    gamePanel.classList.add('hidden');
    menuPanel.classList.remove('hidden');
  }

  function showOverlay(kicker, title, text, buttonLabel, callback) {
    overlayKicker.textContent = kicker;
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    overlayButton.textContent = buttonLabel;
    overlayButton.onclick = callback;
    overlay.classList.remove('hidden');
    overlayButton.focus();
  }

  function completeLevel() {
    if (mode !== 'playing') return;
    mode = 'levelComplete';
    tone(660, 0.09, 'sine');
    setTimeout(() => tone(880, 0.12, 'sine'), 90);
    if (currentLevel === LEVELS.length - 1) {
      showOverlay(
        'ALL SHIFTS COMPLETE',
        'You clocked out!',
        'Eight puzzles cleared. Try another employee or replay the final shift.',
        'PLAY AGAIN',
        () => loadLevel(0)
      );
    } else {
      const next = LEVELS[currentLevel + 1];
      showOverlay(
        'SHIFT COMPLETE',
        `${level.name} cleared`,
        `Next up: ${next.name}. ${next.objective}.`,
        'NEXT LEVEL',
        () => loadLevel(currentLevel + 1)
      );
    }
  }

  function showToast(text) {
    toast = { text, until: performance.now() + 1700 };
  }

  function tone(frequency, duration = 0.08, type = 'square') {
    if (muted) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      audioContext = audioContext || new AudioContextClass();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.035, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (_) {
      // Audio is optional; input and gameplay do not depend on it.
    }
  }

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function isDoorOpen(item) {
    return item.requires.every(requirement => {
      if (requirement.startsWith('key:')) return collectedKeys.has(requirement.slice(4));
      if (requirement.startsWith('switch:')) return activeSwitches.has(requirement.slice(7));
      return false;
    });
  }

  function getSolids() {
    const solids = [...level.platforms, ...level.movers];
    for (const item of level.doors) {
      if (!isDoorOpen(item)) solids.push(item);
    }
    return solids;
  }

  function updateMovers(dt) {
    for (const item of level.movers) {
      item.phase += dt * item.speed;
      const nextX = item.minX + ((Math.sin(item.phase) + 1) / 2) * (item.maxX - item.minX);
      item.dx = nextX - item.x;
      item.x = nextX;
    }
  }

  function update(dt) {
    if (mode !== 'playing') return;

    updateMovers(dt);
    if (player.grounded && player.groundPlatform?.isMover) {
      player.x += player.groundPlatform.dx;
    }

    const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    player.vx = direction * MOVE_SPEED;
    if (direction) player.face = direction;

    if (jumpRequested) {
      jumpBuffer = 0.14;
      jumpRequested = false;
    }
    jumpBuffer = Math.max(0, jumpBuffer - dt);
    if (jumpBuffer > 0 && player.grounded) {
      player.vy = -JUMP_SPEED;
      player.grounded = false;
      player.groundPlatform = null;
      jumpBuffer = 0;
      tone(330, 0.07, 'square');
    }

    player.vy = Math.min(player.vy + GRAVITY * dt, 720);

    // Horizontal collision.
    player.x += player.vx * dt;
    for (const solid of getSolids()) {
      if (solid.oneWay || !overlaps(player, solid)) continue;
      if (player.vx > 0) player.x = solid.x - player.w;
      else if (player.vx < 0) player.x = solid.x + solid.w;
      player.vx = 0;
    }
    player.x = Math.max(0, Math.min(WIDTH - player.w, player.x));

    // Vertical collision. One-way platforms can be jumped through from below,
    // but only land the player when they cross the top while falling.
    const previousBottom = player.y + player.h;
    player.y += player.vy * dt;
    player.grounded = false;
    player.groundPlatform = null;
    for (const solid of getSolids()) {
      if (solid.oneWay && (player.vy < 0 || previousBottom > solid.y + 2)) continue;
      if (!overlaps(player, solid)) continue;
      if (player.vy >= 0) {
        player.y = solid.y - player.h;
        player.vy = 0;
        player.grounded = true;
        player.groundPlatform = solid;
      } else {
        player.y = solid.y + solid.h;
        player.vy = 0;
      }
    }

    for (const item of level.keys) {
      if (collectedKeys.has(item.id) || !overlaps(player, item)) continue;
      collectedKeys.add(item.id);
      burst(item.x + 10, item.y + 10, '#ffcf5c');
      tone(740, 0.1, 'sine');
      showToast('Key card collected');
    }

    if (actionRequested) {
      actionRequested = false;
      const nearby = level.switches.find(item => {
        if (activeSwitches.has(item.id)) return false;
        const playerCenterX = player.x + player.w / 2;
        const playerCenterY = player.y + player.h / 2;
        const switchCenterX = item.x + item.w / 2;
        const switchCenterY = item.y + item.h / 2;
        return Math.abs(playerCenterX - switchCenterX) < 52 && Math.abs(playerCenterY - switchCenterY) < 62;
      });
      if (nearby) {
        activeSwitches.add(nearby.id);
        burst(nearby.x + 12, nearby.y + 12, '#6ee7f9');
        tone(520, 0.1, 'sine');
        showToast('Switch activated');
      } else {
        showToast('Move closer to a switch');
      }
    }

    if (overlaps(player, level.exit)) {
      const missingKeys = level.keys.filter(item => !collectedKeys.has(item.id)).length;
      const missingSwitches = level.switches.filter(item => !activeSwitches.has(item.id)).length;
      if (missingKeys) showToast('Find the key card first');
      else if (missingSwitches) showToast('Activate every switch first');
      else completeLevel();
    }

    if (mode !== 'playing') return;

    if (player.y > HEIGHT + 60) {
      showToast('Overtime reset — try again');
      loadLevel(currentLevel);
      return;
    }

    for (const particle of particles) {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 240 * dt;
      particle.life -= dt;
    }
    particles = particles.filter(particle => particle.life > 0);
  }

  function burst(x, y, color) {
    for (let i = 0; i < 10; i += 1) {
      particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 130,
        vy: -Math.random() * 120,
        life: 0.45 + Math.random() * 0.25,
        color
      });
    }
  }

  function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, '#111a30');
    gradient.addColorStop(1, '#0b1120');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Office windows and a clock give the stages a quiet late-shift feel.
    ctx.strokeStyle = '#263652';
    ctx.lineWidth = 3;
    for (let x = 24; x < WIDTH; x += 112) {
      ctx.strokeRect(x, 96, 78, 112);
      ctx.beginPath();
      ctx.moveTo(x + 39, 96);
      ctx.lineTo(x + 39, 208);
      ctx.moveTo(x, 152);
      ctx.lineTo(x + 78, 152);
      ctx.stroke();
    }
    ctx.fillStyle = '#1c2a43';
    ctx.beginPath();
    ctx.arc(405, 60, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6ee7f9';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(405, 60, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(405, 60);
    ctx.lineTo(405, 40);
    ctx.moveTo(405, 60);
    ctx.lineTo(420, 68);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(110, 231, 249, .055)';
    ctx.lineWidth = 1;
    for (let y = 240; y < 650; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }
  }

  function drawPlatforms() {
    for (const item of level.platforms) {
      ctx.fillStyle = '#26364f';
      ctx.fillRect(item.x, item.y, item.w, item.h);
      ctx.fillStyle = '#4b6687';
      ctx.fillRect(item.x, item.y, item.w, 4);
      ctx.fillStyle = 'rgba(110, 231, 249, .12)';
      ctx.fillRect(item.x + 5, item.y + 7, Math.max(0, item.w - 10), 2);
    }
    for (const item of level.movers) {
      ctx.fillStyle = '#8b6b2f';
      ctx.fillRect(item.x - 3, item.y - 3, item.w + 6, item.h + 6);
      ctx.fillStyle = '#ffcf5c';
      ctx.fillRect(item.x, item.y, item.w, item.h);
      ctx.fillStyle = '#fff0b0';
      ctx.fillRect(item.x + 5, item.y + 3, item.w - 10, 3);
    }
  }

  function drawDoors() {
    for (const item of level.doors) {
      const open = isDoorOpen(item);
      ctx.save();
      ctx.globalAlpha = open ? 0.35 : 1;
      ctx.fillStyle = open ? '#6ee7f9' : '#b84d68';
      ctx.fillRect(item.x, item.y, item.w, item.h);
      ctx.fillStyle = open ? '#b8f7ff' : '#ff9aab';
      for (let y = item.y + 8; y < item.y + item.h; y += 18) {
        ctx.fillRect(item.x + 4, y, item.w - 8, 5);
      }
      ctx.restore();
      if (!open) {
        ctx.fillStyle = '#ffd5dc';
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('LOCK', item.x + item.w / 2, item.y + 48);
      }
    }
  }

  function drawKeys() {
    for (const item of level.keys) {
      if (collectedKeys.has(item.id)) continue;
      const bob = Math.sin(performance.now() / 180 + item.x) * 3;
      ctx.save();
      ctx.translate(item.x + 10, item.y + 10 + bob);
      ctx.shadowColor = '#ffcf5c';
      ctx.shadowBlur = 14;
      ctx.strokeStyle = '#ffcf5c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(-4, -3, 6, 0, Math.PI * 2);
      ctx.moveTo(1, 1);
      ctx.lineTo(10, 10);
      ctx.moveTo(6, 6);
      ctx.lineTo(10, 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawSwitches() {
    for (const item of level.switches) {
      const active = activeSwitches.has(item.id);
      ctx.fillStyle = '#111a2a';
      ctx.fillRect(item.x - 3, item.y + 17, item.w + 6, 7);
      ctx.fillStyle = active ? '#6ee7f9' : '#ffcf5c';
      ctx.fillRect(item.x, item.y + (active ? 10 : 3), item.w, 14);
      ctx.fillStyle = active ? '#d4fbff' : '#fff0b0';
      ctx.fillRect(item.x + 5, item.y + (active ? 12 : 5), item.w - 10, 3);
      if (!active && mode === 'playing') {
        const distance = Math.abs((player.x + player.w / 2) - (item.x + item.w / 2));
        if (distance < 52) {
          ctx.fillStyle = '#f4f7ff';
          ctx.font = 'bold 11px system-ui';
          ctx.textAlign = 'center';
          ctx.fillText('ACTION', item.x + item.w / 2, item.y - 9);
        }
      }
    }
  }

  function drawExit() {
    const item = level.exit;
    ctx.save();
    ctx.shadowColor = '#6ee7f9';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#173f52';
    ctx.fillRect(item.x, item.y, item.w, item.h);
    ctx.strokeStyle = '#6ee7f9';
    ctx.lineWidth = 3;
    ctx.strokeRect(item.x + 2, item.y + 2, item.w - 4, item.h - 4);
    ctx.fillStyle = '#b8f7ff';
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', item.x + item.w / 2, item.y + 29);
    ctx.restore();
  }

  function drawPlayer() {
    if (!player) return;
    const x = Math.round(player.x);
    const y = Math.round(player.y);
    ctx.save();
    ctx.translate(x, y);
    if (player.face < 0) {
      ctx.translate(player.w, 0);
      ctx.scale(-1, 1);
    }

    // Shadow and legs.
    ctx.fillStyle = 'rgba(0, 0, 0, .25)';
    ctx.fillRect(1, player.h - 2, player.w - 2, 4);
    ctx.fillStyle = '#17223a';
    ctx.fillRect(5, 30, 6, 8);
    ctx.fillRect(14, 30, 6, 8);

    // Body and tie.
    ctx.fillStyle = settings.outfit;
    ctx.fillRect(3, 14, 18, 17);
    ctx.fillStyle = settings.tie;
    ctx.fillRect(11, 15, 3, 13);
    ctx.fillStyle = '#f2c39b';
    ctx.fillRect(4, 1, 16, 14);

    // Hair and character-specific accessories.
    ctx.fillStyle = settings.character === 'executive' ? '#d8dce8' : '#2b2330';
    if (settings.hair === 'bun') {
      ctx.fillRect(4, 0, 16, 5);
      ctx.beginPath();
      ctx.arc(21, 3, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (settings.hair === 'side') {
      ctx.fillRect(4, 0, 16, 4);
      ctx.fillRect(4, 3, 6, 4);
    } else {
      ctx.fillRect(4, 0, 16, 4);
    }
    if (settings.character === 'engineer') {
      ctx.fillStyle = '#ffcf5c';
      ctx.fillRect(2, 0, 20, 5);
      ctx.fillRect(0, 4, 24, 3);
      ctx.fillStyle = '#6ee7f9';
      ctx.fillRect(5, 6, 5, 3);
      ctx.fillRect(14, 6, 5, 3);
    }
    if (settings.character === 'executive') {
      ctx.fillStyle = '#f4f7ff';
      ctx.fillRect(9, 14, 6, 5);
    }
    if (settings.character === 'sailor') {
      // White sailor shirt, blue collar and a tiny cap.
      ctx.fillStyle = '#f4f7ff';
      ctx.fillRect(3, 14, 18, 17);
      ctx.fillStyle = '#2c6e9e';
      ctx.fillRect(3, 14, 18, 4);
      ctx.beginPath();
      ctx.moveTo(8, 18);
      ctx.lineTo(16, 18);
      ctx.lineTo(12, 25);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(2, 0, 20, 4);
      ctx.fillRect(0, 4, 24, 3);
      ctx.fillStyle = '#ffcf5c';
      ctx.fillRect(10, 0, 4, 4);
    }
    ctx.restore();
  }

  function drawParticles() {
    for (const particle of particles) {
      ctx.globalAlpha = Math.max(0, particle.life * 2);
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, 4, 4);
    }
    ctx.globalAlpha = 1;
  }

  function drawToast() {
    if (toast.until < performance.now()) return;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 14, 25, .88)';
    ctx.fillRect(55, 224, 370, 38);
    ctx.strokeStyle = '#46577a';
    ctx.strokeRect(55, 224, 370, 38);
    ctx.fillStyle = '#f4f7ff';
    ctx.font = 'bold 13px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(toast.text, WIDTH / 2, 248);
    ctx.restore();
  }

  function draw() {
    if (!level || !player) return;
    drawBackground();
    drawPlatforms();
    drawDoors();
    drawKeys();
    drawSwitches();
    drawExit();
    drawPlayer();
    drawParticles();
    drawToast();
  }

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.033);
    lastTime = now;
    if (mode === 'playing') update(dt);
    if (level && mode !== 'menu') draw();
    requestAnimationFrame(frame);
  }

  function bindHold(id, property) {
    const button = document.getElementById(id);
    const release = event => {
      event.preventDefault();
      input[property] = false;
      button.classList.remove('active');
    };
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      if (mode !== 'playing') return;
      input[property] = true;
      button.classList.add('active');
      button.setPointerCapture?.(event.pointerId);
    });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('pointerleave', release);
    button.addEventListener('contextmenu', event => event.preventDefault());
  }

  function bindTap(id, callback) {
    const button = document.getElementById(id);
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      if (mode !== 'playing') return;
      callback();
    });
    button.addEventListener('contextmenu', event => event.preventDefault());
  }

  bindHold('left-button', 'left');
  bindHold('right-button', 'right');
  bindTap('jump-button', () => { jumpRequested = true; });
  bindTap('action-button', () => { actionRequested = true; });

  document.getElementById('play-button').addEventListener('click', startGame);
  document.getElementById('menu-button').addEventListener('click', returnToMenu);
  document.getElementById('restart-button').addEventListener('click', () => {
    if (mode === 'playing' || mode === 'levelComplete') loadLevel(currentLevel);
  });
  muteButton.addEventListener('click', () => {
    muted = !muted;
    muteButton.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
  });

  document.querySelectorAll('.character-card').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.character-card').forEach(card => card.classList.remove('selected'));
      button.classList.add('selected');
      settings.character = button.dataset.character;
      saveSettings();
      tone(440, 0.06, 'sine');
    });
  });

  const outfitInput = document.getElementById('outfit-color');
  const tieInput = document.getElementById('tie-color');
  const hairInput = document.getElementById('hair-style');
  outfitInput.value = settings.outfit;
  tieInput.value = settings.tie;
  hairInput.value = settings.hair;
  outfitInput.addEventListener('input', () => { settings.outfit = outfitInput.value; saveSettings(); });
  tieInput.addEventListener('input', () => { settings.tie = tieInput.value; saveSettings(); });
  hairInput.addEventListener('change', () => { settings.hair = hairInput.value; saveSettings(); });

  document.querySelectorAll('.character-card').forEach(button => {
    button.classList.toggle('selected', button.dataset.character === settings.character);
  });

  window.addEventListener('keydown', event => {
    const code = event.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'].includes(code)) event.preventDefault();
    if (code === 'ArrowLeft' || code === 'KeyA') input.left = true;
    if (code === 'ArrowRight' || code === 'KeyD') input.right = true;
    if ((code === 'Space' || code === 'ArrowUp' || code === 'KeyW') && !event.repeat && mode === 'playing') {
      jumpRequested = true;
    }
    if ((code === 'KeyE' || code === 'Enter') && !event.repeat && mode === 'playing') {
      actionRequested = true;
    }
    if (code === 'KeyR' && !event.repeat && (mode === 'playing' || mode === 'levelComplete')) {
      loadLevel(currentLevel);
    }
    if (code === 'Escape' && mode !== 'menu') returnToMenu();
    if (code === 'Enter' && mode === 'menu' && event.target === document.body) startGame();
  });

  window.addEventListener('keyup', event => {
    const code = event.code;
    if (code === 'ArrowLeft' || code === 'KeyA') input.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') input.right = false;
  });

  window.addEventListener('blur', () => {
    input = { left: false, right: false };
    jumpRequested = false;
    jumpBuffer = 0;
    actionRequested = false;
  });

  requestAnimationFrame(frame);
})();
