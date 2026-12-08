#!/usr/bin/env python3
"""Generate index.html (the playable Sokoban game) from levels.json.

Keeping level data in levels.json and generating the HTML guarantees the
game always ships the exact, verified level set.
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    with open(os.path.join(HERE, "levels.json")) as f:
        data = json.load(f)

    levels_json = json.dumps(data["levels"])

    tpl = TEMPLATE.replace("/*__LEVELS__*/", levels_json)
    out = os.path.join(HERE, "index.html")
    with open(out, "w") as f:
        f.write(tpl)
    print(f"wrote {out} ({len(tpl)} bytes, {data['name']}, {len(data['levels'])} levels)")


TEMPLATE = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>Sokoban</title>
<style>
  :root {
    --bg: #1e1e2e;
    --panel: #2a2a3c;
    --wall: #4a4a66;
    --wall-top: #5a5a7a;
    --floor: #dfe3ee;
    --floor-edge: #c0c4d4;
    --player: #7c7cf0;
    --box: #b08968;
    --box-goal: #7db47d;
    --goal: #8a8fb0;
    --accent: #7c7cf0;
    --cell: 40px;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { overscroll-behavior: none; }
  body {
    font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    background: radial-gradient(circle at top, #2c2c44, #14141f);
    color: #e8e8f0;
    min-height: 100vh;
    display: flex; align-items: center; justify-content: center;
    padding: 20px;
  }
  .game {
    background: var(--panel);
    border-radius: 16px; padding: 24px;
    box-shadow: 0 20px 60px rgba(0,0,0,0.5);
    min-width: 260px;
  }
  h1 { text-align: center; font-size: 24px; font-weight: 600; margin-bottom: 6px; letter-spacing: 1px; color:#fff; }
  .level-name { text-align: center; font-size: 15px; color: #ffd76b; margin-bottom: 14px; min-height: 18px; font-weight: 600; }
  .par { text-align: center; font-size: 12px; color: #9a9ab4; margin: -10px 0 12px; min-height: 16px; }
  .hud {
    display: flex; justify-content: space-between; align-items: center;
    background: #181826; border-radius: 10px; padding: 10px 16px; margin-bottom: 14px; gap: 12px; flex-wrap: wrap;
  }
  .stat { display: flex; align-items: center; gap: 6px; font-variant-numeric: tabular-nums; font-size: 16px; font-weight: 600; color: #4ecdc4; }
  .stat .icon { font-size: 16px; }
  .level-nav { display: flex; align-items: center; gap: 8px; }
  .level-nav .num { font-size: 15px; color: #c8c8e0; min-width: 62px; text-align: center; }
  button {
    background: var(--accent); color: #fff; border: none;
    padding: 9px 16px; border-radius: 8px; font-size: 14px; font-weight: 600;
    cursor: pointer; transition: background 0.15s, transform 0.05s;
    touch-action: manipulation;
  }
  button:hover { background: #6a6ae0; }
  button:active { transform: scale(0.96); }
  button.ghost { background: #33334d; }
  button.ghost:hover { background: #3d3d5c; }
  .board-wrap { position: relative; }
  .board {
    display: grid; gap: 0;
    background: #14141f; padding: 8px; border-radius: 10px;
    justify-content: center; margin: 0 auto;
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .cell {
    width: var(--cell); height: var(--cell); position: relative;
    display: flex; align-items: center; justify-content: center;
    font-size: 20px; font-weight: 700;
  }
  .wall {
    background: var(--wall);
    border-top: 3px solid var(--wall-top);
    border-left: 3px solid var(--wall-top);
    border-right: 3px solid #33334a;
    border-bottom: 3px solid #33334a;
    border-radius: 4px;
  }
  .floor {
    background: var(--floor);
    border: 1px solid var(--floor-edge);
  }
  .goal-mark {
    position: absolute; width: 46%; height: 46%; border-radius: 50%;
    background: var(--goal); opacity: 0.7;
  }
  .box {
    position: absolute; width: 66%; height: 66%; border-radius: 8px;
    background: var(--box);
    border: 2px solid #8a6a4f;
    box-shadow: inset 0 0 0 3px rgba(255,255,255,0.12);
    transition: left 0.06s, top 0.06s;
  }
  .box.on-goal { background: var(--box-goal); border-color: #5c9a5c; }
  .player {
    position: absolute; width: 60%; height: 60%; border-radius: 50%;
    background: var(--player);
    box-shadow: 0 2px 6px rgba(0,0,0,0.35);
    transition: left 0.06s, top 0.06s;
  }
  .deadlock-msg {
    text-align: center; margin-top: 14px; font-size: 15px; font-weight: 600; min-height: 20px; color: #ff6b6b;
  }
  .status-msg {
    text-align: center; margin-top: 10px; font-size: 18px; font-weight: 700; min-height: 22px; color: #7db47d;
  }
  .help { text-align: center; margin-top: 12px; font-size: 12px; color: #9a9ab4; line-height: 1.6; }
  .credits { text-align: center; margin-top: 8px; font-size: 10px; color: #6c6c88; line-height: 1.5; }
  .overlay {
    position: absolute; inset: 8px; background: rgba(20,20,31,0.92);
    display: none; flex-direction: column; align-items: center; justify-content: center; gap: 16px;
    border-radius: 10px; z-index: 5; padding: 16px; text-align: center;
  }
  .overlay.show { display: flex; }
  .overlay h2 { font-size: 30px; color: #ffd76b; }
  .overlay .big-stats { font-size: 16px; color: #c8c8e0; }
  .pad { display: none; }

  /* ---------------------------------------------------------------------
     Mobile: give the board as much room as possible and show a touch pad.
     --------------------------------------------------------------------- */
  @media (max-width: 760px) {
    body { padding: 0; display: block; }
    .game {
      width: 100%; min-height: 100vh; min-height: 100dvh;
      border-radius: 0; padding: 4px 6px 8px; box-shadow: none;
      display: flex; flex-direction: column;
    }
    h1 { font-size: 14px; margin-bottom: 2px; letter-spacing: 0.5px; }
    .level-name { font-size: 13px; margin-bottom: 2px; min-height: 15px; }
    .par { font-size: 10px; margin: 0 0 4px; min-height: 12px; }
    .help { display: none; }
    .credits { font-size: 8px; margin-top: 3px; line-height: 1.3; }
    .hud { padding: 4px 6px; margin-bottom: 5px; gap: 4px 8px; border-radius: 8px; }
    .stat { font-size: 13px; gap: 3px; }
    .stat .icon { font-size: 12px; }
    .level-nav { gap: 5px; }
    .level-nav .num { font-size: 12px; min-width: 46px; }
    .hud button { padding: 6px 9px; font-size: 12px; border-radius: 7px; }
    .board { padding: 3px; border-radius: 6px; }
    .deadlock-msg { font-size: 12px; margin-top: 5px; min-height: 16px; }
    .status-msg { font-size: 14px; margin-top: 3px; min-height: 18px; }
    .overlay h2 { font-size: 24px; }
    .overlay .big-stats { font-size: 14px; }
  }
  @media (max-width: 760px), (pointer: coarse) {
    .pad {
      display: grid;
      grid-template-columns: repeat(3, 62px);
      grid-template-rows: repeat(3, 50px);
      gap: 6px; justify-content: center;
      margin: 8px auto 0;
      user-select: none; -webkit-user-select: none;
    }
    .pad-btn {
      background: #33334d; color: #e8e8f0; font-size: 20px;
      border-radius: 12px; height: 100%; padding: 0;
      touch-action: none; -webkit-tap-highlight-color: transparent;
    }
    .pad-btn:hover { background: #3d3d5c; }
    .pad-btn:active { background: var(--accent); transform: scale(0.97); }
    .pad-btn[data-dir="up"]    { grid-area: 1 / 2; }
    .pad-btn[data-dir="left"]  { grid-area: 2 / 1; }
    .pad-undo                  { grid-area: 2 / 2; font-size: 18px; }
    .pad-btn[data-dir="right"] { grid-area: 2 / 3; }
    .pad-btn[data-dir="down"]  { grid-area: 3 / 2; }
  }
</style>
</head>
<body>
  <div class="game">
    <h1>📦 Sokoban</h1>
    <div class="level-name" id="level-name"></div>
    <div class="par" id="par"></div>
    <div class="hud">
      <div class="level-nav">
        <button class="ghost" id="prev">◀</button>
        <span class="num" id="level-num"></span>
        <button class="ghost" id="next">▶</button>
      </div>
      <div class="stat"><span class="icon">👣</span><span id="moves">0</span></div>
      <div class="stat"><span class="icon">🔼</span><span id="pushes">0</span></div>
      <div class="stat"><span class="icon">🚩</span><span id="goals-done">0</span>/<span id="goals-total">0</span></div>
      <button id="restart">Restart (R)</button>
      <button class="ghost" id="undo">Undo (U)</button>
    </div>
    <div class="board-wrap">
      <div class="board" id="board"></div>
      <div class="deadlock-msg" id="deadlock"></div>
      <div class="status-msg" id="status"></div>
      <div class="overlay" id="overlay">
        <h2>🎉 Solved!</h2>
        <div class="big-stats" id="overlay-stats"></div>
        <button id="next-level">Next Level ▶</button>
      </div>
    </div>
    <div class="pad" id="pad">
      <button class="pad-btn" data-dir="up" aria-label="Move up">▲</button>
      <button class="pad-btn" data-dir="left" aria-label="Move left">◀</button>
      <button class="pad-btn pad-undo" id="pad-undo" aria-label="Undo">↶</button>
      <button class="pad-btn" data-dir="right" aria-label="Move right">▶</button>
      <button class="pad-btn" data-dir="down" aria-label="Move down">▼</button>
    </div>
    <div class="help">
      Move: <b>Arrows</b> / <b>WASD</b> / <b>HJKL</b> &nbsp;•&nbsp; Undo: <b>U</b> or <b>Ctrl+Z</b> &nbsp;•&nbsp; Restart: <b>R</b>
    </div>
    <div class="credits" id="credits"></div>
  </div>

<script>
(function () {
  var LEVELS = /*__LEVELS__*/;
  var DIRS = { up:[-1,0], down:[1,0], left:[0,-1], right:[0,1] };
  var KEYMAP = {
    ArrowUp:'up', KeyW:'up', k:'up',
    ArrowDown:'down', KeyS:'down', j:'down',
    ArrowLeft:'left', KeyA:'left', h:'left',
    ArrowRight:'right', KeyD:'right', l:'right'
  };

  var boardEl = document.getElementById('board');
  var nameEl = document.getElementById('level-name');
  var parEl = document.getElementById('par');
  var numEl = document.getElementById('level-num');
  var movesEl = document.getElementById('moves');
  var pushesEl = document.getElementById('pushes');
  var goalsDoneEl = document.getElementById('goals-done');
  var goalsTotalEl = document.getElementById('goals-total');
  var deadlockEl = document.getElementById('deadlock');
  var statusEl = document.getElementById('status');
  var overlay = document.getElementById('overlay');
  var overlayStats = document.getElementById('overlay-stats');
  var padEl = document.getElementById('pad');

  var state = null;
  var cells = [];      // 2D DOM cells
  var cellSize = 40;

  function key(r, c, cols) { return r * cols + c; }

  // --- dead-square precompute (box can reach at least one goal) ---
  function computeDead(rows, cols, walls, goals) {
    function inb(r, c) { return r >= 0 && r < rows && c >= 0 && c < cols; }
    var live = new Set();
    var q = [];
    goals.forEach(function (gk) {
      live.add(gk);
      q.push([Math.floor(gk / cols), gk % cols]);
    });
    var D = [[-1,0],[1,0],[0,-1],[0,1]];
    while (q.length) {
      var t = q.pop();
      for (var i = 0; i < 4; i++) {
        var dr = D[i][0], dc = D[i][1];
        var s = [t[0]-dr, t[1]-dc];        // box pushed s -> t
        var p = [t[0]-2*dr, t[1]-2*dc];    // player stands here
        if (inb(s[0], s[1]) && inb(p[0], p[1]) &&
            !walls.has(key(s[0], s[1], cols)) && !walls.has(key(p[0], p[1], cols)) &&
            !live.has(key(s[0], s[1], cols))) {
          live.add(key(s[0], s[1], cols));
          q.push(s);
        }
      }
    }
    var dead = new Set();
    for (var r = 0; r < rows; r++)
      for (var c = 0; c < cols; c++) {
        var k = key(r, c, cols);
        if (!walls.has(k) && !live.has(k)) dead.add(k);
      }
    return dead;
  }

  function isCornerDead(r, c, cols, walls, goals) {
    // box in a non-goal corner (two perpendicular walls) -> simple deadlock
    if (goals.has(key(r, c, cols))) return false;
    var up = walls.has(key(r-1, c, cols));
    var down = walls.has(key(r+1, c, cols));
    var left = walls.has(key(r, c-1, cols));
    var right = walls.has(key(r, c+1, cols));
    return ((up || down) && (left || right));
  }

  function parse(map) {
    var rows = map.length, cols = 0;
    for (var i = 0; i < rows; i++) cols = Math.max(cols, map[i].length);
    var walls = new Set(), goals = new Set(), boxes = new Set();
    var player = null;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var ch = map[r].charAt(c);
        var k = key(r, c, cols);
        if (ch === '#') walls.add(k);
        else if (ch === '.') goals.add(k);
        else if (ch === '$') boxes.add(k);
        else if (ch === '*') { boxes.add(k); goals.add(k); }
        else if (ch === '@') player = [r, c];
        else if (ch === '+') { player = [r, c]; goals.add(k); }
      }
    }
    return { rows: rows, cols: cols, walls: walls, goals: goals, boxes: boxes, player: player };
  }

  function makeState(level) {
    var p = parse(level.map);
    var dead = computeDead(p.rows, p.cols, p.walls, p.goals);
    return {
      rows: p.rows, cols: p.cols, walls: p.walls, goals: p.goals,
      boxes: p.boxes, player: p.player, dead: dead,
      moves: 0, pushes: 0, won: false, deadlock: false,
      history: []
    };
  }

  function buildCells(s) {
    boardEl.innerHTML = '';
    boardEl.style.gridTemplateColumns = 'repeat(' + s.cols + ', var(--cell))';
    cells = [];
    for (var r = 0; r < s.rows; r++) {
      var row = [];
      for (var c = 0; c < s.cols; c++) {
        var el = document.createElement('div');
        el.className = 'cell';
        boardEl.appendChild(el);
        row.push(el);
      }
      cells.push(row);
    }
  }

  // Pick the largest cell size that fits the current viewport.  On phones
  // this is what keeps the whole board on screen above the touch pad.
  function layout() {
    if (!state) return;
    var mobile = window.innerWidth <= 760;
    var padVisible = getComputedStyle(padEl).display !== 'none';
    var hud = document.querySelector('.hud');
    var title = document.querySelector('h1');
    var credits = document.getElementById('credits');
    var chrome = (title ? title.offsetHeight : 30) + (nameEl.offsetHeight || 18) +
                 (hud ? hud.offsetHeight : 50) + (parEl.offsetHeight || 0) +
                 (deadlockEl.offsetHeight || 0) + (statusEl.offsetHeight || 0) +
                 (credits ? credits.offsetHeight : 0) +
                 (padVisible ? padEl.offsetHeight + 10 : 0) +
                 (mobile ? 18 : 100);
    var availW = window.innerWidth - (mobile ? 16 : 80);
    var availH = window.innerHeight - chrome;
    var fitH = Math.max(availH, state.rows * (mobile ? 12 : 18));
    var cell = Math.floor(Math.min(availW / state.cols, fitH / state.rows));
    cell = Math.max(mobile ? 12 : 18, Math.min(40, cell));
    cellSize = cell;
    boardEl.style.setProperty('--cell', cell + 'px');
  }

  function render(s) {
    for (var r = 0; r < s.rows; r++) {
      for (var c = 0; c < s.cols; c++) {
        var el = cells[r][c];
        var k = key(r, c, s.cols);
        el.innerHTML = '';
        el.className = 'cell';
        if (s.walls.has(k)) { el.classList.add('wall'); continue; }
        el.classList.add('floor');
        if (s.goals.has(k)) {
          var g = document.createElement('div');
          g.className = 'goal-mark';
          el.appendChild(g);
        }
        if (s.boxes.has(k)) {
          var b = document.createElement('div');
          b.className = 'box' + (s.goals.has(k) ? ' on-goal' : '');
          el.appendChild(b);
        }
        if (s.player[0] === r && s.player[1] === c) {
          var p = document.createElement('div');
          p.className = 'player';
          el.appendChild(p);
        }
      }
    }
    movesEl.textContent = s.moves;
    pushesEl.textContent = s.pushes;
    var done = 0;
    s.goals.forEach(function (gk) { if (s.boxes.has(gk)) done++; });
    goalsDoneEl.textContent = done;
    goalsTotalEl.textContent = s.goals.size;
  }

  function parText(lvl) {
    if (!lvl) return '';
    if (lvl.moves) return 'Par: ' + lvl.moves + ' moves · ' + lvl.pushes + ' pushes';
    if (lvl.pushes) return 'Par: ' + lvl.pushes + ' pushes';
    return '';
  }

  function loadLevel(i) {
    idx = ((i % LEVELS.length) + LEVELS.length) % LEVELS.length;
    state = makeState(LEVELS[idx]);
    buildCells(state);
    render(state);
    nameEl.textContent = LEVELS[idx].name;
    parEl.textContent = parText(LEVELS[idx]);
    numEl.textContent = (idx + 1) + ' / ' + LEVELS.length;
    deadlockEl.textContent = '';
    statusEl.textContent = '';
    overlay.classList.remove('show');
    layout();
  }

  function snapshot(s) {
    return {
      player: [s.player[0], s.player[1]],
      boxes: new Set(s.boxes),
      moves: s.moves, pushes: s.pushes
    };
  }

  function tryMove(dir) {
    var s = state;
    if (!s || s.won || s.deadlock) return;
    var d = DIRS[dir];
    if (!d) return;
    var dr = d[0], dc = d[1];
    var pr = s.player[0], pc = s.player[1];
    var tr = pr + dr, tc = pc + dc;
    var tk = key(tr, tc, s.cols);
    if (s.walls.has(tk)) return;
    s.history.push(snapshot(s));

    if (s.boxes.has(tk)) {
      var nr = tr + dr, nc = tc + dc;
      var nk = key(nr, nc, s.cols);
      if (s.walls.has(nk) || s.boxes.has(nk)) { s.history.pop(); return; }
      // push
      s.boxes.delete(tk);
      s.boxes.add(nk);
      s.player = [tr, tc];
      s.moves++; s.pushes++;
      if (!s.goals.has(nk) && (s.dead.has(nk) || isCornerDead(nr, nc, s.cols, s.walls, s.goals))) {
        s.deadlock = true;
        deadlockEl.textContent = '🔒 Box stuck in a dead corner — press U to undo or R to restart.';
      } else {
        deadlockEl.textContent = '';
      }
    } else {
      s.player = [tr, tc];
      s.moves++;
    }
    render(s);
    checkWin(s);
  }

  function checkWin(s) {
    var ok = true;
    s.goals.forEach(function (gk) { if (!s.boxes.has(gk)) ok = false; });
    if (ok && !s.won) {
      s.won = true;
      statusEl.textContent = 'Solved!';
      var lvl = LEVELS[idx];
      var txt = lvl.name + ' — ' + s.moves + ' moves, ' + s.pushes + ' pushes';
      if (lvl.moves) txt += ' (par ' + lvl.moves + ' / ' + lvl.pushes + ')';
      overlayStats.textContent = txt;
      overlay.classList.add('show');
    }
  }

  function undo() {
    var s = state;
    if (!s || s.history.length === 0) return;
    var prev = s.history.pop();
    s.player = prev.player;
    s.boxes = new Set(prev.boxes);
    s.moves = prev.moves;
    s.pushes = prev.pushes;
    s.won = false;
    s.deadlock = false;
    deadlockEl.textContent = '';
    statusEl.textContent = '';
    overlay.classList.remove('show');
    render(s);
  }

  function restart() { loadLevel(idx); }

  // --- keyboard ---
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); return; }
    var k = e.key;
    if (k === 'r' || k === 'R') { restart(); return; }
    if (k === 'u' || k === 'U') { undo(); return; }
    var dir = KEYMAP[e.code] || KEYMAP[k];
    if (dir) { e.preventDefault(); tryMove(dir); }
  });

  // --- touch pad ---
  Array.prototype.forEach.call(document.querySelectorAll('.pad-btn[data-dir]'), function (btn) {
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      tryMove(btn.getAttribute('data-dir'));
    });
  });
  document.getElementById('pad-undo').addEventListener('pointerdown', function (e) {
    e.preventDefault();
    undo();
  });

  // --- swipe on the board ---
  var swipe = null;
  boardEl.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    swipe = { x: e.clientX, y: e.clientY };
  });
  boardEl.addEventListener('pointerup', function (e) {
    if (!swipe) return;
    var dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) return;
    tryMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  });
  boardEl.addEventListener('pointercancel', function () { swipe = null; });

  document.getElementById('restart').addEventListener('click', restart);
  document.getElementById('undo').addEventListener('click', undo);
  document.getElementById('prev').addEventListener('click', function () { loadLevel(idx - 1); });
  document.getElementById('next').addEventListener('click', function () { loadLevel(idx + 1); });
  document.getElementById('next-level').addEventListener('click', function () { loadLevel(idx + 1); });
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', function () { setTimeout(layout, 120); });

  // --- credits for the sourced levels ---
  (function () {
    var counts = {};
    LEVELS.forEach(function (l) { if (l.author) counts[l.author] = (counts[l.author] || 0) + 1; });
    var names = Object.keys(counts);
    if (!names.length) return;
    document.getElementById('credits').textContent =
      'Sourced levels: ' + names.map(function (a) { return a + ' (' + counts[a] + ')'; }).join(' · ') +
      ' — freely distributed with credit.';
  })();

  var idx = 0;
  loadLevel(0);
})();
</script>
</body>
</html>
"""

if __name__ == '__main__':
    main()
