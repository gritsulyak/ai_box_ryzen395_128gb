
(function () {
  const ROWS = 10;
  const COLS = 10;
  const MINES = 10;

  const boardEl = document.getElementById('board');
  const mineCountEl = document.getElementById('mine-count');
  const timerEl = document.getElementById('timer');
  const statusEl = document.getElementById('status');
  const restartBtn = document.getElementById('restart');

  let grid = [];       // cell objects
  let cells = [];      // DOM elements
  let minesPlaced = false;
  let gameOver = false;
  let revealedCount = 0;
  let flagCount = 0;
  let timer = 0;
  let timerInterval = null;

  function pad(n) {
    return String(Math.min(n, 999)).padStart(3, '0');
  }

  function startTimer() {
    if (timerInterval) return;
    timerInterval = setInterval(function () {
      timer++;
      timerEl.textContent = pad(timer);
    }, 1000);
  }

  function stopTimer() {
    clearInterval(timerInterval);
    timerInterval = null;
  }

  function inBounds(r, c) {
    return r >= 0 && r < ROWS && c >= 0 && c < COLS;
  }

  function neighbours(r, c) {
    const result = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr, nc = c + dc;
        if (inBounds(nr, nc)) result.push(grid[nr][nc]);
      }
    }
    return result;
  }

  function placeMines(safeR, safeC) {
    // Build a list of positions excluding the first-click cell and its neighbours
    const forbidden = new Set();
    forbidden.add(safeR * COLS + safeC);
    neighbours(safeR, safeC).forEach(function (n) {
      forbidden.add(n.r * COLS + n.c);
    });

    const candidates = [];
    for (let i = 0; i < ROWS * COLS; i++) {
      if (!forbidden.has(i)) {
        candidates.push(grid[Math.floor(i / COLS)][i % COLS]);
      }
    }

    // Fisher-Yates partial shuffle
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }

    for (let i = 0; i < MINES; i++) {
      candidates[i].isMine = true;
    }

    // compute numbers
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        if (cell.isMine) continue;
        cell.count = neighbours(r, c).filter(function (n) { return n.isMine; }).length;
      }
    }

    minesPlaced = true;
  }

  function revealCell(cell) {
    if (cell.revealed || cell.flagged || gameOver) return;
    cell.revealed = true;
    revealedCount++;
    const el = cells[cell.r][cell.c];
    el.classList.add('revealed');

    if (cell.isMine) {
      el.classList.add('mine-click');
      el.textContent = '💣';
      endGame(false);
      return;
    }

    if (cell.count > 0) {
      const span = document.createElement('span');
      span.textContent = cell.count;
      span.className = 'num-' + cell.count;
      el.appendChild(span);
    } else {
      // flood fill
      neighbours(cell.r, cell.c).forEach(function (n) {
        if (!n.revealed && !n.isMine && !n.flagged) {
          revealCell(n);
        }
      });
    }

    checkWin();
  }

  function checkWin() {
    if (gameOver) return;
    if (revealedCount === ROWS * COLS - MINES) {
      endGame(true);
    }
  }

  function autoFlagWin() {
    // optional: reveal remaining mines on win
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = grid[r][c];
        if (cell.isMine && !cell.revealed) {
          const el = cells[r][c];
          if (!cell.flagged) {
            el.textContent = '💣';
            el.classList.add('revealed');
          }
        }
      }
    }
  }

  function endGame(won) {
    gameOver = true;
    stopTimer();
    if (won) {
      statusEl.textContent = '🎉 You win!';
      autoFlagWin();
    } else {
      statusEl.textContent = '💥 Game over!';
      // reveal all mines
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = grid[r][c];
          const el = cells[r][c];
          if (cell.isMine && !cell.revealed) {
            el.classList.add('mine');
            el.textContent = '💣';
          }
        }
      }
    }
  }

  function onLeftClick(cell) {
    if (gameOver || cell.revealed || cell.flagged) return;
    if (!minesPlaced) {
      placeMines(cell.r, cell.c);
      startTimer();
    }
    revealCell(cell);
  }

  function onRightClick(cell, el) {
    if (gameOver || cell.revealed) return;
    cell.flagged = !cell.flagged;
    if (cell.flagged) {
      el.textContent = '🚩';
      el.classList.add('flagged');
      flagCount++;
    } else {
      el.textContent = '';
      el.classList.remove('flagged');
      flagCount--;
    }
    mineCountEl.textContent = pad(MINES - flagCount);
  }

  function chord(cell) {
    // Double-click ("chord") a revealed number: if the flags around it
    // already match the number, reveal every remaining neighbour.
    if (gameOver || !cell.revealed || cell.count === 0) return;
    const n = neighbours(cell.r, cell.c);
    const flagged = n.filter(function (c) { return c.flagged; }).length;
    if (flagged !== cell.count) return;
    n.forEach(function (c) {
      if (!c.revealed && !c.flagged) {
        revealCell(c);
      }
    });
  }

  function onDblClick(cell) {
    chord(cell);
  }

  function buildBoard() {
    boardEl.innerHTML = '';
    grid = [];
    cells = [];
    minesPlaced = false;
    gameOver = false;
    revealedCount = 0;
    flagCount = 0;
    timer = 0;
    stopTimer();
    timerEl.textContent = '000';
    mineCountEl.textContent = pad(MINES);
    statusEl.textContent = '';

    for (let r = 0; r < ROWS; r++) {
      grid[r] = [];
      cells[r] = [];
      for (let c = 0; c < COLS; c++) {
        const cell = { r: r, c: c, isMine: false, count: 0, revealed: false, flagged: false };
        grid[r][c] = cell;

        const el = document.createElement('div');
        el.className = 'cell';
        el.addEventListener('click', function () { onLeftClick(cell); });
        el.addEventListener('contextmenu', function (e) {
          e.preventDefault();
          onRightClick(cell, el);
        });
        el.addEventListener('dblclick', function () { onDblClick(cell); });
        boardEl.appendChild(el);
        cells[r][c] = el;
      }
    }
  }

  restartBtn.addEventListener('click', buildBoard);

  buildBoard();
})();
