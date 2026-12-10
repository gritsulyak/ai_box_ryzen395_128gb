
(function () {
  "use strict";
  const SIZE = 10, MINES = 10;
  const gridEl = document.getElementById("grid");
  const mineEl = document.getElementById("mineCount");
  const timerEl = document.getElementById("timer");
  const statusEl = document.getElementById("status");
  const restartBtn = document.getElementById("restart");

  let cells, revealedCount, flags, minesPlaced, started, over, timerId, seconds;

  function idx(r, c) { return r * SIZE + c; }
  function neighbors(r, c) {
    const out = [];
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) out.push(idx(nr, nc));
      }
    return out;
  }

  function reset() {
    cells = Array.from({ length: SIZE * SIZE }, () => ({
      mine: false, revealed: false, flagged: false, adj: 0
    }));
    revealedCount = 0;
    flags = 0;
    minesPlaced = false;
    started = false;
    over = false;
    seconds = 0;
    clearInterval(timerId);
    timerId = null;
    mineEl.textContent = MINES;
    timerEl.textContent = "0";
    statusEl.textContent = "";
    statusEl.className = "status";
    render();
  }

  function placeMines(safe) {
    let placed = 0;
    while (placed < MINES) {
      const i = Math.floor(Math.random() * SIZE * SIZE);
      if (i === safe || cells[i].mine) continue;
      cells[i].mine = true;
      placed++;
    }
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++)
        cells[idx(r, c)].adj = neighbors(r, c).filter(n => cells[n].mine).length;
    minesPlaced = true;
  }

  function reveal(i) {
    const cell = cells[i];
    if (cell.revealed || cell.flagged) return;
    const stack = [i];
    while (stack.length) {
      const j = stack.pop();
      const cc = cells[j];
      if (cc.revealed || cc.flagged) continue;
      cc.revealed = true;
      revealedCount++;
      if (cc.adj === 0 && !cc.mine) {
        const r = Math.floor(j / SIZE), c = j % SIZE;
        for (const n of neighbors(r, c))
          if (!cells[n].revealed && !cells[n].flagged && !cells[n].mine) stack.push(n);
      }
    }
  }

  function startTimer() {
    started = true;
    timerId = setInterval(() => {
      seconds++;
      timerEl.textContent = seconds;
    }, 1000);
  }

  function lose(hitIndex) {
    over = true;
    clearInterval(timerId);
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (cell.mine && !cell.flagged) {
        cell.revealed = true;
        if (i === hitIndex) cell.boom = true;
      }
    }
    statusEl.textContent = "Boom! Game over.";
    statusEl.className = "status lose";
    render();
  }

  function checkWin() {
    if (revealedCount === SIZE * SIZE - MINES) {
      over = true;
      clearInterval(timerId);
      for (const cell of cells) if (cell.mine) cell.flagged = true;
      flags = MINES;
      mineEl.textContent = 0;
      statusEl.textContent = "You win! 🎉";
      statusEl.className = "status win";
      render();
      return true;
    }
    return false;
  }

  function onLeftClick(i) {
    if (over) return;
    if (!minesPlaced) { placeMines(i); startTimer(); }
    const cell = cells[i];
    if (cell.flagged) return;
    if (cell.revealed) { chord(i); return; }
    if (cell.mine) { lose(i); return; }
    reveal(i);
    if (!checkWin()) render();
  }

  function chord(i) {
    const r = Math.floor(i / SIZE), c = i % SIZE;
    const ns = neighbors(r, c);
    if (ns.filter(n => cells[n].flagged).length !== cells[i].adj) return;
    for (const n of ns) {
      const nc = cells[n];
      if (nc.flagged || nc.revealed) continue;
      if (nc.mine) { lose(n); return; }
      reveal(n);
    }
    if (!checkWin()) render();
  }

  function onRightClick(e, i) {
    e.preventDefault();
    if (over) return;
    const cell = cells[i];
    if (cell.revealed) return;
    cell.flagged = !cell.flagged;
    flags += cell.flagged ? 1 : -1;
    mineEl.textContent = MINES - flags;
    render();
  }

  function render() {
    gridEl.innerHTML = "";
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const div = document.createElement("div");
      div.className = "cell";
      if (cell.revealed || (cell.mine && over)) {
        div.classList.add("revealed");
        if (cell.mine) {
          div.classList.add("mine");
          div.textContent = "💣";
        } else if (cell.adj > 0) {
          div.classList.add("n" + cell.adj);
          div.textContent = cell.adj;
        }
      } else if (cell.flagged) {
        div.classList.add("flagged");
        div.textContent = "🚩";
      }
      if (cell.boom) div.classList.add("boom");
      div.addEventListener("click", () => onLeftClick(i));
      div.addEventListener("contextmenu", e => onRightClick(e, i));
      gridEl.appendChild(div);
    }
  }

  restartBtn.addEventListener("click", reset);
  reset();
})();
