
(function () {
  "use strict";
  const ROWS = 10, COLS = 10, MINES = 10;
  const boardEl = document.getElementById("board");
  const mineCounterEl = document.getElementById("mine-counter");
  const timerEl = document.getElementById("timer");
  const statusEl = document.getElementById("status");
  const restartBtn = document.getElementById("restart");
  const chordOptEl = document.getElementById("chord-opt");

  let grid, firstClick, gameOver, flags, revealedCount, timerId, seconds;

  function pad(n) {
    const v = Math.max(-99, Math.min(999, n));
    return v < 0 ? "-" + String(-v).padStart(2, "0") : String(v).padStart(3, "0");
  }

  function neighbors(r, c) {
    const out = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) out.push(grid[nr][nc]);
      }
    }
    return out;
  }

  function placeMines(safeR, safeC) {
    const safeZone = new Set([safeR + "," + safeC]);
    neighbors(safeR, safeC).forEach(n => safeZone.add(n.r + "," + n.c));
    const candidates = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        if (!safeZone.has(r + "," + c)) candidates.push([r, c]);
    // shuffle and take MINES positions
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    candidates.slice(0, MINES).forEach(([r, c]) => { grid[r][c].mine = true; });
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        grid[r][c].count = neighbors(r, c).filter(n => n.mine).length;
  }

  function newGame() {
    grid = [];
    firstClick = true;
    gameOver = false;
    flags = 0;
    revealedCount = 0;
    seconds = 0;
    clearInterval(timerId);
    timerId = null;
    boardEl.innerHTML = "";
    statusEl.textContent = "";
    statusEl.className = "";
    mineCounterEl.textContent = pad(MINES);
    timerEl.textContent = pad(0);

    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        const el = document.createElement("div");
        el.className = "cell";
        el.dataset.r = r;
        el.dataset.c = c;
        const cell = { r, c, mine: false, count: 0, revealed: false, flagged: false, el };
        row.push(cell);
        boardEl.appendChild(el);
      }
      grid.push(row);
    }
  }

  function startTimer() {
    timerId = setInterval(() => {
      seconds = Math.min(seconds + 1, 999);
      timerEl.textContent = pad(seconds);
    }, 1000);
  }

  function revealCell(cell) {
    const stack = [cell];
    while (stack.length) {
      const cur = stack.pop();
      if (cur.revealed || cur.flagged) continue;
      cur.revealed = true;
      cur.el.classList.add("revealed");
      revealedCount++;
      if (cur.count > 0) {
        cur.el.textContent = cur.count;
        cur.el.classList.add("n" + cur.count);
      } else {
        neighbors(cur.r, cur.c).forEach(n => {
          if (!n.revealed && !n.mine && !n.flagged) stack.push(n);
        });
      }
    }
  }

  function endGame(won, clickedCell) {
    gameOver = true;
    clearInterval(timerId);
    timerId = null;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        if (cell.mine && !cell.flagged) {
          cell.el.classList.add("revealed", "mine");
          if (cell === clickedCell) {
            cell.el.classList.add("mine-exploded");
          } else if (won) {
            cell.el.classList.add("mine-shown");
          }
        }
        if (!cell.mine && cell.flagged) {
          cell.el.classList.add("wrong-flag");
          cell.el.classList.remove("flagged");
          cell.el.textContent = "\u2716";
        }
      }
    }
    statusEl.textContent = won ? "You win! \u{1F389}" : "Boom! You hit a mine.";
    statusEl.className = won ? "win" : "lose";
  }

  function checkWin() {
    if (revealedCount === ROWS * COLS - MINES) endGame(true);
  }

  function handleClick(cell) {
    if (gameOver || cell.revealed || cell.flagged) return;
    if (firstClick) {
      firstClick = false;
      placeMines(cell.r, cell.c);
      startTimer();
    }
    if (cell.mine) {
      endGame(false, cell);
      return;
    }
    revealCell(cell);
    checkWin();
  }

  function handleRightClick(cell) {
    if (gameOver || cell.revealed) return;
    cell.flagged = !cell.flagged;
    cell.el.classList.toggle("flagged", cell.flagged);
    flags += cell.flagged ? 1 : -1;
    mineCounterEl.textContent = pad(MINES - flags);
  }

  // Chording: double-click a revealed number whose adjacent flag count
  // matches it to reveal all remaining covered neighbors.
  function handleChord(cell) {
    if (chordOptEl && !chordOptEl.checked) return;
    if (gameOver || !cell.revealed || cell.count === 0) return;
    const ns = neighbors(cell.r, cell.c);
    if (ns.filter(n => n.flagged).length !== cell.count) return;
    const toReveal = ns.filter(n => !n.revealed && !n.flagged);
    if (!toReveal.length) return;
    const boom = toReveal.find(n => n.mine);
    if (boom) {
      endGame(false, boom);
      return;
    }
    toReveal.forEach(n => revealCell(n));
    checkWin();
  }

  boardEl.addEventListener("click", e => {
    const el = e.target.closest(".cell");
    if (el) handleClick(grid[el.dataset.r][el.dataset.c]);
  });

  boardEl.addEventListener("contextmenu", e => {
    e.preventDefault();
    const el = e.target.closest(".cell");
    if (el) handleRightClick(grid[el.dataset.r][el.dataset.c]);
  });

  boardEl.addEventListener("dblclick", e => {
    const el = e.target.closest(".cell");
    if (el) handleChord(grid[el.dataset.r][el.dataset.c]);
  });

  restartBtn.addEventListener("click", newGame);

  newGame();
})();
