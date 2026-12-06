/* =========================================================================
   Classic Monopoly — engine & UI (bilingual EN/RU, touch-first)
   No build step. Requires data.js + i18n.js loaded first.
   ========================================================================= */
'use strict';

/* ---------------- utilities ---------------- */
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function vib(ms = 15) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
function nextActive(state, idx) {
  for (let i = 1; i <= state.players.length; i++) {
    const j = (idx + i) % state.players.length;
    if (!state.players[j].done) return j;
  }
  return -1;
}
function propsOf(state, idx) {
  const out = [];
  for (const pos of Object.keys(state.props)) {
    const rec = state.props[pos];
    if (rec.owner === idx && ["prop", "rr", "util"].includes(BOARD[pos].t)) out.push(+pos);
  }
  return out;
}
function setOwned(state, idx, group) {
  const set = COLOR_GROUPS[group];
  if (!set) return false;
  return set.every((p) => state.props[p] && state.props[p].owner === idx);
}
function setMortgaged(state, idx, group) {
  return COLOR_GROUPS[group].some((p) => state.props[p] && state.props[p].mortgaged);
}
function setRentalTotal(state, idx, group) {
  let sum = 0;
  for (const p of COLOR_GROUPS[group]) {
    const rec = state.props[p];
    if (rec && rec.owner === idx && !rec.mortgaged) sum += rentFor(state, idx, p);
  }
  return sum;
}
function railroadRent(state, idx) {
  const n = RAILROADS.filter((p) => state.props[p] && state.props[p].owner === idx).length;
  return [0, 25, 50, 100, 200][n] || 0;
}
function utilityRent(state, idx, diceSum) {
  const n = UTILITIES.filter((p) => state.props[p] && state.props[p].owner === idx).length;
  if (n === 1) return diceSum * UTILITY_RENT_ONE;
  if (n === 2) return diceSum * UTILITY_RENT_BOTH;
  return 0;
}
function rentFor(state, ownerIdx, pos) {
  const tile = BOARD[pos];
  const rec = state.props[pos];
  if (!rec || rec.owner !== ownerIdx) return 0;
  if (rec.mortgaged) return 0;
  if (tile.t === "rr") return railroadRent(state, ownerIdx);
  if (tile.t === "util") {
    const sum = state.dice.d1 + state.dice.d2;
    return utilityRent(state, ownerIdx, sum);
  }
  if (tile.t === "prop") {
    const g = tile.g;
    const level = rec.hotel ? 4 : rec.houses;
    return RENTS[g][level] || 0;
  }
  return 0;
}
function houseCost(g) { return GROUPS[g].cost; }
function sellHousePrice(g) { return Math.floor(GROUPS[g].cost / 2); }
function hotelSellPrice(g) { return GROUPS[g].cost * 2; }
function mortgagePrice(price) { return Math.floor(price * 0.5); }
function unmortgagePrice(price) { return Math.ceil(price * 0.55); }

/* ---------------- save / load ---------------- */
const SAVE_KEY = "monopoly-classic-v1";
function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) {}
}
function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.players) || s.players.length < 2) return null;
    return s;
  } catch (e) { return null; }
}
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }

/* ---------------- state ---------------- */
let state = null;
function freshState() {
  return {
    version: 1,
    players: [],
    props: {},
    chanceDeck: shuffle(CHANCE_CARDS.map((c) => ({ ...c }))),
    chestDeck: shuffle(CHEST_CARDS.map((c) => ({ ...c }))),
    housesLeft: 32,
    hotelsLeft: 12,
    current: 0,
    log: [],
    dice: { d1: 1, d2: 1 },
    gameOver: false,
    winner: -1,
  };
}
function logEntry(k, vars) {
  state.log.push({ k, vars: vars || {}, at: Date.now() });
  if (state.log.length > 200) state.log.shift();
}
function addLog(k, vars) { logEntry(k, vars); renderLog(); save(); }
function pushLog(msg) {
  /* log a ready-made (already-translated) message */
  state.log.push({ text: msg, at: Date.now() });
  if (state.log.length > 200) state.log.shift();
}

/* ---------------- money helpers ---------------- */
function cashOf(p) { return p.cash; }
function isBank(creditor) { return creditor === "bank" || creditor === null || creditor === undefined; }
function addCash(p, amount) { p.cash += amount; }
function credit(playerIdx, amount) {
  if (isBank(playerIdx)) return;
  if (amount > 0) state.players[playerIdx].cash += amount;
}

/* ---------------- tile geometry ---------------- */
function cellOf(pos) {
  if (pos === 0) return { r: 10, c: 10 };
  if (pos === 10) return { r: 10, c: 0 };
  if (pos === 20) return { r: 0, c: 0 };
  if (pos === 30) return { r: 0, c: 10 };
  if (pos < 10) return { r: 10, c: 10 - pos };
  if (pos < 20) return { r: 10 - (pos - 10), c: 0 };
  if (pos < 30) return { r: 0, c: pos - 20 };
  return { r: pos - 30, c: 10 };
}
function cellPercent(pos) {
  const { r, c } = cellOf(pos);
  const cell = 100 / 11;
  return {
    left: `calc(${(c + 0.5) * cell}% )`,
    top: `calc(${(r + 0.5) * cell}% )`,
    cellW: cell,
    cellH: cell,
  };
}

/* ---------------- DOM refs ---------------- */
const $ = (s) => document.querySelector(s);
let boardEl, tokenLayer, centerPanel, chipsEl, logEl, dicePanel, actionBar, gameEl, setupEl, modalRoot;

function initRefs() {
  boardEl = $("#board"); tokenLayer = $("#token-layer"); centerPanel = $("#center-panel");
  chipsEl = $("#chips"); logEl = $("#log"); dicePanel = $("#dice-panel");
  actionBar = $("#action-bar"); gameEl = $("#game"); setupEl = $("#setup"); modalRoot = $("#modal-root");
}

/* ---------------- rendering ---------------- */
function tileInnerHTML(pos) {
  const tile = BOARD[pos];
  if (tile.t === "go" || tile.t === "jail" || tile.t === "free" || tile.t === "goto") {
    const title = tileName(pos);
    const sub = tileSub(pos);
    return `<div class="corner-inner">
      <div class="corner-title">${escapeHtml(title)}</div>
      <div class="corner-sub">${escapeHtml(sub)}</div>
      ${tile.t === "go" ? '<div class="corner-arrow">↻</div>' : ""}
    </div>`;
  }
  const band = tile.t === "prop" ? GROUPS[tile.g].tint : tile.t === "rr" ? "#2d2d2d" : tile.t === "util" ? "#b8742c" : tile.t === "tax" ? "#3b3b3b" : tile.t === "chance" ? "#2e8b57" : "#8b5aa5";
  const nameHtml = `<div class="tile-name">${escapeHtml(tileName(pos))}</div>`;
  const subHtml = `<div class="tile-sub">${escapeHtml(tileSub(pos))}</div>`;
  const bandStyle = `style="background:${band}"`;
  return `<div class="tile-body">
    <div class="tile-band" ${bandStyle}></div>
    ${nameHtml}${subHtml}
    <div class="tile-owner" data-owner-dot="${pos}"></div>
    <div class="tile-houses" data-houses="${pos}"></div>
  </div>`;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function buildBoard() {
  boardEl.innerHTML = "";
  for (const k of Object.keys(tokenEls)) delete tokenEls[k];
  for (let pos = 0; pos < 40; pos++) {
    const { r, c } = cellOf(pos);
    const tile = document.createElement("div");
    tile.className = "tile tile-" + BOARD[pos].t;
    tile.dataset.pos = pos;
    tile.style.gridArea = `${r + 1} / ${c + 1} / ${r + 2} / ${c + 2}`;
    tile.innerHTML = tileInnerHTML(pos);
    tile.addEventListener("click", () => onTileTap(pos));
    tile.addEventListener("touchend", (e) => { e.preventDefault(); onTileTap(pos); }, { passive: false });
    boardEl.appendChild(tile);
  }
  // center panel
  centerPanel = document.createElement("div");
  centerPanel.id = "center-panel";
  centerPanel.className = "center-panel";
  centerPanel.style.gridArea = "2 / 2 / 11 / 11";
  centerPanel.innerHTML = `
    <div class="cp-head">
      <div class="cp-title" id="cp-title">${escapeHtml(t("appTitle"))}</div>
      <div class="cp-sub" id="cp-sub">${escapeHtml(t("subtitle"))}</div>
    </div>
    <div class="cp-status" id="cp-status"></div>
    <div class="cp-dice">
      <div class="die" id="die1">⚀</div>
      <div class="die-plus">+</div>
      <div class="die" id="die2">⚀</div>
      <div class="die-sum" id="dice-sum">2</div>
    </div>
    <button class="btn btn-primary" id="btn-roll"></button>
    <div class="cp-log" id="cp-log"></div>
  `;
  boardEl.appendChild(centerPanel);
  tokenLayer = document.createElement("div");
  tokenLayer.id = "token-layer";
  tokenLayer.setAttribute("aria-hidden", "true");
  boardEl.appendChild(tokenLayer);

  $("#btn-roll").addEventListener("click", () => onRollTap());
}

function renderBoard() {
  for (let pos = 0; pos < 40; pos++) {
    const tile = boardEl.querySelector(`.tile[data-pos="${pos}"]`);
    if (!tile) continue;
    const rec = state.props[pos];
    const ownerDot = tile.querySelector(".tile-owner");
    if (ownerDot) {
      if (rec && rec.owner !== null && rec.owner !== undefined) {
        const p = state.players[rec.owner];
        ownerDot.style.background = p ? p.color : "transparent";
        ownerDot.title = p ? p.name : "";
      } else {
        ownerDot.style.background = "transparent";
        ownerDot.title = "";
      }
    }
    const houses = tile.querySelector(".tile-houses");
    if (houses) {
      if (rec && rec.hotel) houses.textContent = "🏨";
      else if (rec && rec.houses > 0) houses.textContent = "🏠".repeat(rec.houses);
      else if (rec && rec.mortgaged) houses.textContent = "🏚️";
      else houses.textContent = "";
    }
    tile.classList.toggle("tile-owner", !!(rec && rec.owner !== null && rec.owner !== undefined));
    tile.classList.toggle("tile-mortgaged", !!(rec && rec.mortgaged));
  }
}

const tokenEls = {};
function renderTokens() {
  const seen = new Set();
  const byCell = {};
  for (const p of state.players) {
    if (p.done) continue;
    (byCell[p.pos] = byCell[p.pos] || []).push(p);
  }
  for (const p of state.players) {
    if (p.done) {
      const old = tokenEls[state.players.indexOf(p)];
      if (old) old.remove();
      delete tokenEls[state.players.indexOf(p)];
      continue;
    }
    const list = byCell[p.pos];
    const idxInTile = list.indexOf(p);
    const total = list.length;
    const { r, c } = cellOf(p.pos);
    const cellPct = 100 / 11;
    const centerLeft = (c + 0.5) * cellPct;
    const centerTop = (r + 0.5) * cellPct;
    const offsets = [
      { dx: 0, dy: 0 },
      { dx: -1.2, dy: 0 }, { dx: 1.2, dy: 0 },
      { dx: -1.2, dy: -1.2 }, { dx: 1.2, dy: -1.2 },
    ];
    const off = offsets[Math.min(idxInTile, offsets.length - 1)] || { dx: 0, dy: 0 };
    const key = state.players.indexOf(p);
    let el = tokenEls[key];
    if (!el) {
      el = document.createElement("div");
      el.className = "token";
      tokenLayer.appendChild(el);
      tokenEls[key] = el;
    }
    el.textContent = p.token;
    el.title = p.name;
    el.style.left = `${centerLeft + off.dx}%`;
    el.style.top = `${centerTop + off.dy}%`;
    el.style.background = p.color;
    seen.add(key);
  }
  // remove stale
  for (const k of Object.keys(tokenEls)) {
    if (!seen.has(+k)) { tokenEls[k].remove(); delete tokenEls[k]; }
  }
}

function renderChips() {
  chipsEl.innerHTML = "";
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    const owned = propsOf(state, i);
    const net = p.cash + owned.reduce((s, pos) => s + (BOARD[pos].price || 0), 0);
    const chip = document.createElement("button");
    chip.className = "chip" + (i === state.current ? " chip-active" : "") + (p.done ? " chip-done" : "");
    chip.innerHTML = `
      <span class="chip-avatar" style="background:${p.color}">${p.token}</span>
      <span class="chip-body">
        <span class="chip-name">${escapeHtml(p.name)}${p.isBot ? ` <span class="chip-bot">🤖</span>` : ""}</span>
        <span class="chip-cash">${money(p.cash)}</span>
      </span>
      <span class="chip-meta">${owned.length}</span>`;
    chip.addEventListener("click", () => onChipTap(i));
    chipsEl.appendChild(chip);
  }
}

function renderLog() {
  const root = $("#cp-log");
  if (!root) return;
  const items = state.log.slice(-40).reverse();
  root.innerHTML = items.map((e) => `<div class="log-line">${e.text ? escapeHtml(e.text) : escapeHtml(t(e.k, e.vars))}</div>`).join("");
}

function renderDice() {
  const d1El = $("#die1"), d2El = $("#die2"), sumEl = $("#dice-sum");
  const faces = ["⚀","⚁","⚂","⚃","⚄","⚅"];
  if (d1El) d1El.textContent = faces[state.dice.d1 - 1];
  if (d2El) d2El.textContent = faces[state.dice.d2 - 1];
  if (sumEl) sumEl.textContent = state.dice.d1 + state.dice.d2;
}

function renderStatus() {
  const p = state.players[state.current];
  const statusEl = $("#cp-status");
  const rollBtn = $("#btn-roll");
  if (statusEl) {
    if (state.gameOver) statusEl.textContent = "🏆 " + t("winnerTitle") + ": " + (state.players[state.winner] ? state.players[state.winner].name : "");
    else {
      const jailNote = p && p.inJail ? " — " + t("youAreInJail") : "";
      statusEl.textContent = (p ? (p.isBot ? `🤖 ${p.name} ${t("thinking")}` : `▶ ${p.name} — ${t("takeTurn")}`) : "") + jailNote;
    }
  }
  if (rollBtn) {
    rollBtn.textContent = p && p.inJail ? t("rollDoubles") : t("roll");
    rollBtn.disabled = !p || p.done || state.gameOver || !!turnBusy || (p && p.isBot);
  }
}

function renderAll() {
  renderBoard();
  renderTokens();
  renderChips();
  renderLog();
  renderDice();
  renderStatus();
}

/* ---------------- token animation helper ---------------- */
function animatePlayerTo(p) {
  renderTokens();
}

/* ---------------- modal system ---------------- */
function showModal({ title, bodyHTML, buttons, dismissable = true }) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal-backdrop";
    const dialog = document.createElement("div");
    dialog.className = "modal";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", title || "Dialog");
    dialog.innerHTML = `
      <div class="modal-head"><h2>${escapeHtml(title || "")}</h2></div>
      <div class="modal-body">${bodyHTML || ""}</div>
      <div class="modal-foot"></div>`;
    const foot = dialog.querySelector(".modal-foot");
    const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = (e) => { if (e.key === "Escape" && dismissable) { close(); resolve(null); } };
    document.addEventListener("keydown", onKey);
    for (const b of buttons) {
      const btn = document.createElement("button");
      btn.className = "btn " + (b.cls || "");
      btn.textContent = b.label;
      if (b.disabled) btn.disabled = true;
      btn.addEventListener("click", () => { close(); resolve(b.id); });
      foot.appendChild(btn);
    }
    wrap.appendChild(dialog);
    wrap.addEventListener("click", (e) => { if (e.target === wrap && dismissable) { close(); resolve(null); } });
    modalRoot.appendChild(wrap);
    const focusable = dialog.querySelector("button");
    if (focusable) focusable.focus();
  });
}

function moneyLine(label, amount, cls) {
  return `<div class="money-line ${cls || ""}"><span>${escapeHtml(label)}</span><span class="money-amt">${escapeHtml(money(amount))}</span></div>`;
}

/* ---------------- dice / movement ---------------- */
function throwDice() {
  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  state.dice = { d1, d2 };
  return { d1, d2, doubles: d1 === d2, sum: d1 + d2 };
}
function rollSound() { try { vib(20); } catch (e) {} }

async function rollDiceFor(p) {
  const res = throwDice();
  rollSound();
  renderDice();
  addLog("msgRolled", { name: p.name, d1: res.d1, d2: res.d2, sum: res.sum });
  await sleep(350);
  return res;
}

async function movePlayer(p, steps) {
  for (let i = 0; i < steps; i++) {
    p.pos = (p.pos + 1) % 40;
    renderTokens();
    await sleep(p.isBot ? 70 : 110);
    if (p.pos === 0) {
      addCash(p, GO_SALARY);
      addLog("msgPassedGo", { name: p.name });
      renderAll();
    }
  }
  renderTokens();
}

async function moveTo(p, targetPos, { backward = false } = {}) {
  if (backward) {
    let steps = (p.pos - targetPos + 40) % 40;
    for (let i = 0; i < steps; i++) {
      p.pos = (p.pos - 1 + 40) % 40;
      renderTokens();
      await sleep(p.isBot ? 60 : 100);
    }
  } else {
    const steps = (targetPos - p.pos + 40) % 40;
    for (let i = 0; i < steps; i++) {
      p.pos = (p.pos + 1) % 40;
      renderTokens();
      await sleep(p.isBot ? 60 : 100);
      if (p.pos === 0) {
        addCash(p, GO_SALARY);
        addLog("msgPassedGo", { name: p.name });
        renderAll();
      }
    }
  }
  renderTokens();
}

/* ---------------- game flow ---------------- */
async function handleTileLanding(p) {
  const tile = BOARD[p.pos];
  if (p.pos === 0) return; // GO — already collected
  if (tile.t === "jail") { addLog("msgJustVisiting", { name: p.name }); return; }
  if (tile.t === "free") { addLog("msgFreeParking", { name: p.name }); return; }
  if (tile.t === "goto") { await sendToJail(p, "tile"); return; }
  if (tile.t === "tax") { await payTax(p, tile.amount); return; }
  if (tile.t === "prop") { await handleProperty(p, p.pos); return; }
  if (tile.t === "rr") { await handleRailroad(p, p.pos); return; }
  if (tile.t === "util") { await handleUtility(p, p.pos); return; }
  if (tile.t === "chance") { await drawAndResolveCard(p, "chance"); return; }
  if (tile.t === "chest") { await drawAndResolveCard(p, "chest"); return; }
}

async function sendToJail(p, reason) {
  p.pos = JAIL_POS;
  p.inJail = true;
  p.jailMovedIn = true; // never revisit mid-move
  addLog(reason === "card" ? "msgJailCard" : "msgToJail", { name: p.name });
  renderTokens();
  save();
}

/* ---------- buy prompt ---------- */
async function askBuy(p, pos) {
  const tile = BOARD[pos];
  const price = tile.price;
  if (p.isBot) {
    const affordable = p.cash >= price;
    const goodEnough = affordable && (p.cash - price >= 150 || price <= 100);
    if (goodEnough) {
      p.cash -= price;
      state.props[pos] = { owner: state.players.indexOf(p), mortgaged: false, houses: 0, hotel: false };
      addLog("msgBotBuy", { name: p.name, prop: tileName(pos), price: price });
      return "buy";
    }
    addLog("msgBotDecline", { name: p.name, prop: tileName(pos) });
    return "pass";
  }
  const owner = state.props[pos] && state.props[pos].owner !== undefined ? null : null;
  const choice = await showModal({
    title: t("buyTitle"),
    bodyHTML: `
      <p>${escapeHtml(t("buySubtitle", {}))}</p>
      <div class="prop-card">
        <div class="prop-band" style="background:${tile.t === "rr" ? "#2d2d2d" : tile.t === "util" ? "#b8742c" : GROUPS[tile.g].tint}"></div>
        <div class="prop-info">
          <div class="prop-name">${escapeHtml(tileName(pos))}</div>
          <div class="prop-price">${money(price)}</div>
          ${p.cash < price ? `<div class="prop-warn">${escapeHtml(t("cannotAfford"))}</div>` : ""}
        </div>
      </div>`,
    buttons: [
      { id: "buy", label: p.cash >= price ? t("buy") : "✗ " + t("buy"), cls: "btn-primary" },
      { id: "pass", label: t("pass"), cls: "btn-ghost" },
    ],
  });
  if (choice === "buy" && p.cash >= price) {
    p.cash -= price;
    state.props[pos] = { owner: state.players.indexOf(p), mortgaged: false, houses: 0, hotel: false };
    addLog("msgBought", { name: p.name, prop: tileName(pos), price: price });
    renderAll();
    return "buy";
  }
  addLog("msgPassedBuy", { name: p.name, prop: tileName(pos) });
  return "pass";
}

async function handleProperty(p, pos) {
  const tile = BOARD[pos];
  const rec = state.props[pos];
  if (!rec || rec.owner === null || rec.owner === undefined) {
    await askBuy(p, pos);
    return;
  }
  if (rec.owner === state.players.indexOf(p)) return; // own property
  const rent = rentFor(state, rec.owner, pos);
  if (rec.mortgaged) {
    addLog("msgMortgagedRent", { prop: tileName(pos) });
    return;
  }
  if (rent <= 0) return;
  await payOrBankrupt(p, rent, rec.owner, `msgRentPaid`, { prop: tileName(pos), to: state.players[rec.owner].name, rent: rent });
}

async function handleRailroad(p, pos) {
  const tile = BOARD[pos];
  const rec = state.props[pos];
  if (!rec || rec.owner === null || rec.owner === undefined) {
    await askBuy(p, pos);
    return;
  }
  if (rec.owner === state.players.indexOf(p)) return;
  if (rec.mortgaged) { addLog("msgMortgagedRent", { prop: tileName(pos) }); return; }
  const rent = railroadRent(state, rec.owner);
  if (rent <= 0) return;
  await payOrBankrupt(p, rent, rec.owner, `msgRailroadPaid`, { to: state.players[rec.owner].name, rent: rent });
}

async function handleUtility(p, pos) {
  const tile = BOARD[pos];
  const rec = state.props[pos];
  if (!rec || rec.owner === null || rec.owner === undefined) {
    await askBuy(p, pos);
    return;
  }
  if (rec.owner === state.players.indexOf(p)) return;
  if (rec.mortgaged) { addLog("msgMortgagedRent", { prop: tileName(pos) }); return; }
  // utility rent uses current dice sum
  const rent = utilityRent(state, rec.owner, state.dice.d1 + state.dice.d2);
  if (rent <= 0) return;
  await payOrBankrupt(p, rent, rec.owner, `msgUtilityPaid`, { to: state.players[rec.owner].name, rent: rent });
}

async function payTax(p, amount) {
  await payOrBankrupt(p, amount, "bank", `msgTaxBank`, { amount: amount });
}

/* ---------------- bankruptcy ---------------- */
async function doBankruptcy(p, creditor) {
  const cred = creditor; // index or 'bank'
  addLog("msgBankrupt", { name: p.name });
  vib(50);
  // transfer everything to creditor
  const owned = propsOf(state, state.players.indexOf(p));
  for (const pos of owned) {
    const rec = state.props[pos];
    if (!rec) continue;
    // return houses to bank
    state.housesLeft += rec.houses;
    if (rec.hotel) state.hotelsLeft += 1;
    if (cred !== "bank" && cred !== null && cred !== undefined) {
      state.props[pos] = { owner: cred, mortgaged: false, houses: 0, hotel: false };
    } else {
      delete state.props[pos];
    }
  }
  if (cred !== "bank" && cred !== null && cred !== undefined) {
    state.players[cred].cash += p.cash;
  }
  p.cash = 0;
  p.done = true; // remove token
  p.pos = -1;
  addLog("msgBankruptTo", { name: p.name, to: cred === "bank" ? t("bank") : state.players[cred].name });
  renderAll();
  await showModal({
    title: t("msgBankrupt", { name: p.name }),
    bodyHTML: `<p>${escapeHtml(t("msgBankruptTo", { name: p.name, to: cred === "bank" ? t("bank") : state.players[cred].name }))}</p>`,
    buttons: [{ id: "ok", label: t("gotIt"), cls: "btn-primary" }],
  });
  save();
  checkWinner();
}

function checkWinner() {
  const alive = state.players.filter((p) => !p.done);
  if (alive.length === 1) {
    state.gameOver = true;
    state.winner = state.players.indexOf(alive[0]);
    addLog("msgWin", { name: alive[0].name });
    save();
    setTimeout(showWinnerModal, 400);
  }
}

async function payOrBankrupt(p, amount, creditor, msgKey, vars) {
  if (amount <= p.cash) {
    p.cash -= amount;
    if (creditor !== "bank" && creditor !== null && creditor !== undefined) state.players[creditor].cash += amount;
    if (msgKey === "msgRentPaid" || msgKey === "msgRailroadPaid" || msgKey === "msgUtilityPaid" || msgKey === "msgCardPay") {
      addLog(msgKey, { name: p.name, ...vars });
    } else {
      addLog(msgKey, { name: p.name, ...vars });
    }
    renderAll();
    return true;
  }
  // raise funds
  await autoRaiseFunds(p, amount);
  if (p.cash >= amount) {
    p.cash -= amount;
    if (creditor !== "bank" && creditor !== null && creditor !== undefined) state.players[creditor].cash += amount;
    addLog(msgKey, { name: p.name, ...vars });
    renderAll();
    return true;
  }
  await doBankruptcy(p, creditor);
  return false;
}

async function autoRaiseFunds(p, amount) {
  // try selling houses / hotels, then mortgages
  while (p.cash < amount) {
    const sell = findHouseToSell(p);
    if (sell) {
      const tile = BOARD[sell];
      const rec = state.props[sell];
      const price = rec.hotel ? hotelSellPrice(tile.g) : sellHousePrice(tile.g);
      applySellHouse(p, sell);
      addLog("msgAutoSell", { name: p.name, amount: price });
      continue;
    }
    const m = findMortgageable(p);
    if (m) {
      const price = BOARD[m].price;
      p.cash += mortgagePrice(price);
      const rec = state.props[m];
      rec.mortgaged = true;
      addLog("msgAutoMortgage", { name: p.name, prop: tileName(m), amount: mortgagePrice(price) });
      renderAll();
      continue;
    }
    return;
  }
}

function findHouseToSell(p) {
  const owned = propsOf(state, state.players.indexOf(p));
  // prefer cheapest house first (sell lowest-cost)
  let best = null;
  for (const pos of owned) {
    const tile = BOARD[pos];
    if (tile.t !== "prop") continue;
    const rec = state.props[pos];
    if (rec && rec.hotel) {
      const price = hotelSellPrice(tile.g);
      if (!best || price < best.money) best = { pos, money: price };
    } else if (rec && rec.houses > 0) {
      const price = sellHousePrice(tile.g);
      if (!best || price < best.money) best = { pos, money: price };
    }
  }
  return best ? best.pos : null;
}
function findMortgageable(p) {
  const owned = propsOf(state, state.players.indexOf(p));
  let best = null;
  for (const pos of owned) {
    const tile = BOARD[pos];
    if (tile.t !== "prop" && tile.t !== "rr" && tile.t !== "util") continue;
    const rec = state.props[pos];
    if (!rec || rec.mortgaged) continue;
    if (tile.t === "prop" && (rec.houses > 0 || rec.hotel)) continue;
    if (!best || tile.price < BOARD[best].price) best = pos;
  }
  return best;
}
function applySellHouse(p, pos) {
  const tile = BOARD[pos];
  const rec = state.props[pos];
  if (rec.hotel) {
    const price = hotelSellPrice(tile.g);
    p.cash += price;
    rec.hotel = false;
    rec.houses = 4;
    state.hotelsLeft += 1;
    renderAll();
    return price;
  } else if (rec.houses > 0) {
    const price = sellHousePrice(tile.g);
    p.cash += price;
    rec.houses -= 1;
    state.housesLeft += 1;
    renderAll();
    return price;
  }
  return 0;
}

/* ---------------- jail flow ---------------- */
async function jailPhase(p) {
  /* returns "end" (turn over, player stayed/bailed) or { sum } (left jail via doubles) */
  while (p.inJail) {
    const rc = enumerateJailChoices(p);
    let choice;
    if (p.isBot) choice = pickBotJailChoice(p, rc);
    else {
      choice = await showJailModal(p, rc);
      if (!choice) choice = "roll";
    }
    if (choice === "bail") {
      p.cash -= BAIL;
      p.inJail = false; p.jailStrikes = 0;
      addLog("msgJailBail", { name: p.name });
      renderAll(); save();
      return "end";
    }
    if (choice === "card") {
      p.gojfCards--;
      p.inJail = false; p.jailStrikes = 0;
      addLog("msgJailCardUse", { name: p.name });
      renderAll(); save();
      return "end";
    }
    if (choice === "stay") { return "end"; }
    // roll doubles
    const res = await rollDiceFor(p);
    if (res.doubles) {
      p.inJail = false; p.jailStrikes = 0;
      addLog("msgJailDoubles", { name: p.name });
      renderAll(); save();
      return { sum: res.sum };
    }
    p.jailStrikes++;
    addLog("msgJailFail", { name: p.name, d1: res.d1, d2: res.d2, n: p.jailStrikes });
    if (p.jailStrikes >= 3) {
      if (p.cash >= BAIL) {
        p.cash -= BAIL;
        p.inJail = false; p.jailStrikes = 0;
        addLog("msgJailNeedBail", { name: p.name });
        renderAll(); save();
        return "end";
      }
      // cannot pay — bankruptcy to the bank
      await doBankruptcy(p, "bank");
      return "end";
    }
    renderAll(); save();
    await sleep(p.isBot ? 200 : 350);
  }
  return "end";
}

function enumerateJailChoices(p) {
  return {
    bail: p.cash >= BAIL,
    card: p.gojfCards > 0,
    roll: true,
  };
}

function pickBotJailChoice(p, rc) {
  if (rc.bail && p.cash - BAIL >= 100) return "bail";
  if (rc.card) return "card";
  if (rc.bail) return "bail";
  return "roll";
}

async function showJailModal(p, rc) {
  const buttons = [];
  if (rc.bail) buttons.push({ id: "bail", label: t("bail"), cls: "btn-primary" });
  if (rc.card) buttons.push({ id: "card", label: `${t("gojf")} ×${p.gojfCards}`, cls: "btn-ghost" });
  buttons.push({ id: "roll", label: t("rollDoubles"), cls: "btn-ghost" });
  const choice = await showModal({
    title: t("jailTitle"),
    bodyHTML: `<p>${escapeHtml(t("jailSub"))}</p>`,
    buttons,
    dismissable: false,
  });
  return choice || "roll";
}

/* ---------------- tiles landing helpers helpers helpers -------------------- */
function nearestTileOfType(fromPos, types) {
  let best = null; let bestDist = Infinity;
  for (let i = 1; i <= 40; i++) {
    const pos = (fromPos + i) % 40;
    const tile = BOARD[pos];
    if (types.includes(tile.t)) {
      if (i < bestDist) { bestDist = i; best = pos; }
    }
  }
  return best;
}

async function moveAndLandOn(p, targetPos, { backward = false } = {}) {
  await moveTo(p, targetPos, { backward });
  if (p.done) return;
  await handleTileLanding(p);
}

/* ---------------- card resolution helpers -------------------- */
function refillDeck(deckName) {
  if (deckName === "chance") state.chanceDeck = shuffle(CHANCE_CARDS.map((c) => ({ ...c })));
  else state.chestDeck = shuffle(CHEST_CARDS.map((c) => ({ ...c })));
}

function cardText(card) {
  return LANG === "ru" ? card.ru : card.en;
}

async function drawAndResolveCard(p, deckName) {
  const deckProp = deckName === "chance" ? "chanceDeck" : "chestDeck";
  if (!state[deckProp] || state[deckProp].length === 0) refillDeck(deckName);
  const card = state[deckProp].shift();
  addLog("msgCardDrawn", { name: p.name });
  if (!p.isBot) {
    await showModal({
      title: t("cardTitle"),
      bodyHTML: `<div class="card-art">${deckName === "chance" ? "🍀" : "🎁"}</div><p class="card-text">${escapeHtml(cardText(card))}</p>`,
      buttons: [{ id: "ok", label: t("gotIt"), cls: "btn-primary" }],
      dismissable: false,
    });
  } else {
    pushLog(`${p.name}: ${cardText(card)}`);
  }
  await applyCardEffect(p, card);
}

async function applyCardEffect(p, card) {
  switch (card.t) {
    case "money": {
      const amount = card.amount;
      if (amount > 0) {
        addCash(p, amount);
        addLog("msgCardMoney", { name: p.name, amount: amount });
        renderAll();
      } else {
        const amt = Math.abs(amount);
        addLog("msgCardPay", { name: p.name, amount: amt });
        await payOrBankrupt(p, amt, "bank", "msgCardPay", { amount: amt });
      }
      return;
    }
    case "adv": case "advpass": {
      if (card.t === "adv" && card.pos === 0) {
        // chest card: Advance to GO (collect $200 by walking to 0)
        await moveTo(p, 0);
        return;
      }
      addLog("msgCardWait", { name: p.name, prop: tileName(card.pos) });
      await moveTo(p, card.pos);
      if (!p.done) await handleTileLanding(p);
      return;
    }
    case "back": {
      addLog("msgCardBack", { name: p.name, n: card.pos });
      await moveTo(p, (p.pos - card.pos + 40) % 40, { backward: true });
      return;
    }
    case "rr_ride": {
      const target = nearestTileOfType(p.pos, ["rr"]);
      if (target === null) return;
      addLog("msgCardWait", { name: p.name, prop: tileName(target) });
      await moveTo(p, target);
      if (p.done) return;
      const rec = state.props[target];
      const ownerIdx = rec && (rec.owner !== undefined && rec.owner !== null) ? rec.owner : null;
      if (ownerIdx === null) {
        await askBuy(p, target);
        return;
      }
      if (rec.mortgaged) { addLog("msgMortgagedRent", { prop: tileName(target) }); return; }
      const fare = railroadRent(state, ownerIdx) * 2;
      if (fare > 0) {
        await payOrBankrupt(p, fare, ownerIdx, "msgRailroadPaid", { to: state.players[ownerIdx].name, rent: fare });
      }
      return;
    }
    case "util_ride": {
      const target = nearestTileOfType(p.pos, ["util"]);
      if (target === null) return;
      addLog("msgCardWait", { name: p.name, prop: tileName(target) });
      await moveTo(p, target);
      if (p.done) return;
      const rec = state.props[target];
      const ownerIdx = rec && (rec.owner !== undefined && rec.owner !== null) ? rec.owner : null;
      if (ownerIdx === null) {
        await askBuy(p, target);
        return;
      }
      if (rec.mortgaged) { addLog("msgMortgagedRent", { prop: tileName(target) }); return; }
      const rent = (state.dice.d1 + state.dice.d2) * 10;
      if (rent > 0) {
        await payOrBankrupt(p, rent, ownerIdx, "msgUtilityPaid", { to: state.players[ownerIdx].name, rent: rent });
      }
      return;
    }
    case "spot": {
      const target = nearestTileOfType(p.pos, ["prop", "rr", "util"]);
      if (target === null) return;
      addLog("msgCardWait", { name: p.name, prop: tileName(target) });
      await moveTo(p, target);
      if (!p.done) await handleTileLanding(p);
      return;
    }
    case "repairs": {
      const owned = propsOf(state, state.players.indexOf(p));
      let cost = 0, houses = 0, hotels = 0;
      for (const pos of owned) {
        const rec = state.props[pos];
        if (!rec) continue;
        if (rec.hotel) { hotels++; cost += card.hotel; }
        else { houses += rec.houses; cost += rec.houses * card.house; }
      }
      if (cost === 0) return;
      addLog("msgCardRepairs", { name: p.name, amount: cost });
      await payOrBankrupt(p, cost, "bank", "msgCardPay", { amount: cost });
      return;
    }
    case "birthday": {
      const amts = 10;
      for (const q of state.players) {
        if (q === p || q.done) continue;
        await payOrBankrupt(q, amts, state.players.indexOf(p), "msgCardGive", { amount: amts, to: p.name });
        if (p.done) return;
      }
      addLog("msgCardMoney", { name: p.name, amount: amts * (state.players.filter((q) => !q.done && q !== p).length) });
      renderAll();
      return;
    }
    case "opera": {
      const amts = 50;
      for (const q of state.players) {
        if (q === p || q.done) continue;
        await payOrBankrupt(q, amts, state.players.indexOf(p), "msgCardGive", { amount: amts, to: p.name });
        if (p.done) return;
      }
      addLog("msgCardMoney", { name: p.name, amount: amts * (state.players.filter((q) => !q.done && q !== p).length) });
      renderAll();
      return;
    }
    case "getout": {
      p.gojfCards++;
      addLog("msgGetOutCard", { name: p.name });
      renderAll();
      return;
    }
    case "gotojail": {
      await sendToJail(p, "card");
      return;
    }
    default:
      return;
  }
}

/* ---------------- property build / sell / mortgage -------------------- */
function buildEligible(p, pos) {
  const tile = BOARD[pos];
  const rec = state.props[pos];
  if (!rec || rec.owner !== state.players.indexOf(p)) return { ok: false, reason: "own" };
  if (rec.hotel) return { ok: false, reason: "max" };
  if (!setOwned(state, state.players.indexOf(p), tile.g)) return { ok: false, reason: "set" };
  if (setMortgaged(state, state.players.indexOf(p), tile.g)) return { ok: false, reason: "mortgaged" };
  const set = COLOR_GROUPS[tile.g];
  const minH = Math.min(...set.map((q) => { const r = state.props[q]; return r ? (r.hotel ? 4 : r.houses) : 0; }));
  if (rec.houses > minH) return { ok: false, reason: "uneven" };
  if (state.housesLeft <= 0) return { ok: false, reason: "bank" };
  const cost = houseCost(tile.g);
  if (p.cash < cost) return { ok: false, reason: "money" };
  return { ok: true, reason: null };
}

function hotelEligible(p, pos) {
  const tile = BOARD[pos];
  const rec = state.props[pos];
  if (!rec || rec.owner !== state.players.indexOf(p)) return { ok: false, reason: "own" };
  if (rec.hotel) return { ok: false, reason: "max" };
  if (rec.houses !== 4) return { ok: false, reason: "uneven" };
  if (!setOwned(state, state.players.indexOf(p), tile.g)) return { ok: false, reason: "set" };
  if (setMortgaged(state, state.players.indexOf(p), tile.g)) return { ok: false, reason: "mortgaged" };
  if (state.hotelsLeft <= 0) return { ok: false, reason: "bank" };
  const cost = houseCost(tile.g);
  if (p.cash < cost) return { ok: false, reason: "money" };
  return { ok: true, reason: null };
}

function sellableHouse(p, pos) {
  const rec = state.props[pos];
  if (!rec || rec.owner !== state.players.indexOf(p)) return false;
  return rec.hotel || rec.houses > 0;
}

async function doBuildHouse(p, pos) {
  const tile = BOARD[pos];
  p.cash -= houseCost(tile.g);
  state.housesLeft -= 1;
  state.props[pos].houses += 1;
  addLog("msgBuiltHouse", { name: p.name, prop: tileName(pos) });
  renderAll(); save(); vib(10);
}

async function doBuildHotel(p, pos) {
  const tile = BOARD[pos];
  p.cash -= houseCost(tile.g);
  state.hotelsLeft -= 1;
  state.housesLeft += 4;
  state.props[pos].hotel = true;
  state.props[pos].houses = 0;
  addLog("msgBuiltHotel", { name: p.name, prop: tileName(pos) });
  renderAll(); save(); vib(20);
}

async function doSellHouse(p, pos) {
  const tile = BOARD[pos];
  const rec = state.props[pos];
  const price = sellHousePrice(tile.g);
  p.cash += price;
  rec.houses -= 1;
  state.housesLeft += 1;
  addLog("msgSoldHouse", { name: p.name, prop: tileName(pos), amount: price });
  renderAll(); save(); vib(15);
}

async function doSellHotel(p, pos) {
  const tile = BOARD[pos];
  const rec = state.props[pos];
  const price = hotelSellPrice(tile.g);
  p.cash += price;
  rec.hotel = false;
  rec.houses = 4;
  state.hotelsLeft += 1;
  state.housesLeft -= 4;
  addLog("msgSoldHotel", { name: p.name, prop: tileName(pos), amount: price });
  renderAll(); save(); vib(15);
}

async function doMortgage(p, pos) {
  const tile = BOARD[pos];
  p.cash += mortgagePrice(tile.price);
  state.props[pos].mortgaged = true;
  addLog("msgMortgaged", { name: p.name, prop: tileName(pos), amount: mortgagePrice(tile.price) });
  renderAll(); save(); vib(15);
}

async function doUnmortgage(p, pos) {
  const tile = BOARD[pos];
  p.cash -= unmortgagePrice(tile.price);
  state.props[pos].mortgaged = false;
  addLog("msgUnmortgaged", { name: p.name, prop: tileName(pos), amount: unmortgagePrice(tile.price) });
  renderAll(); save(); vib(15);
}

function tileInfoHTML(pos, p) {
  const tile = BOARD[pos];
  const rec = state.props[pos];
  const ownerIdx = rec ? rec.owner : null;
  const ownerName = ownerIdx !== null && ownerIdx !== undefined ? state.players[ownerIdx].name : t("unowned");
  const ownerColor = ownerIdx !== null && ownerIdx !== undefined ? state.players[ownerIdx].color : "transparent";
  const mort = rec && rec.mortgaged;
  let extra = "";
  if (tile.t === "prop") {
    const rents = RENTS[tile.g];
    const level = rec && rec.hotel ? 4 : (rec ? rec.houses : 0);
    extra = `<div class="kv"><span>${escapeHtml(t("rentTable"))}</span><span>${rents.map((r) => "$" + r).join(" / ")}</span></div>` +
            `<div class="kv"><span>${escapeHtml(t("houses"))}</span><span>${rec && rec.hotel ? "🏨" : "🏠".repeat(rec ? rec.houses : 0) || "—"}</span></div>` +
            `<div class="kv"><span>${money(houseCost(tile.g))}</span><span>${escapeHtml(t("price"))}</span></div>`;
  } else if (tile.t === "rr") {
    extra = `<div class="kv"><span>${escapeHtml(t("railroadRent"))}</span><span>25 / 50 / 100 / 200</span></div>`;
  } else if (tile.t === "util") {
    extra = `<div class="kv"><span>${escapeHtml(t("utilityRent"))}</span><span>4× / 10× ${escapeHtml(t("sum"))}</span></div>`;
  } else if (tile.t === "tax") {
    extra = `<div class="kv"><span>${escapeHtml(t("price"))}</span><span>${money(tile.amount)}</span></div>`;
  }
  const ownerLine = `<div class="prop-card">
    <div class="prop-band" style="background:${tile.t === "rr" ? "#2d2d2d" : tile.t === "util" ? "#b8742c" : tile.t === "prop" ? GROUPS[tile.g].tint : "#3b3b3b"}"></div>
    <div class="prop-info">
      <div class="prop-name">${escapeHtml(tileName(pos))}</div>
      ${tile.t === "tax" ? `<div class="prop-warn">${escapeHtml(tileSub(pos))}</div>` : `<div class="prop-price">${money(tile.price || tile.amount || 0)}</div>`}
      <div class="kv"><span>${escapeHtml(t("owner"))}</span><span style="color:${ownerColor}">${escapeHtml(ownerName)}</span></div>
      ${mort ? `<div class="prop-warn">${escapeHtml(t("mortgaged"))}</div>` : ""}
      ${extra}
    </div>
  </div>`;
  return ownerLine;
}

async function openPropertyModal(p, pos) {
  const tile = BOARD[pos];
  if (!tile) return;
  const rec = state.props[pos];
  const mine = rec && rec.owner === state.players.indexOf(p) && !p.done;
  const isTurn = state.players.indexOf(p) === state.current && !state.gameOver;
  const buildR = mine ? buildEligible(p, pos) : { ok: false, reason: "own" };
  const hotelR = mine ? hotelEligible(p, pos) : { ok: false, reason: "own" };
  const canMortgage = mine && !rec.mortgaged && !rec.hotel && rec.houses === 0;
  const canUnmortgage = mine && rec.mortgaged && p.cash >= unmortgagePrice(tile.price);
  const canSellHouse = mine && rec.houses > 0 && !rec.hotel;
  const canSellHotel = mine && rec.hotel;
  const isAffordBuy = !rec && (p.cash >= (tile.price || 0));
  const buttons = [];
  if (mine && buildR.ok) buttons.push({ id: "build", label: t("buildHouse").replace("%", houseCost(tile.g)), cls: "btn-primary" });
  if (mine && hotelR.ok) buttons.push({ id: "hotel", label: t("buildHotel").replace("%", houseCost(tile.g)), cls: "btn-primary" });
  if (mine && canSellHouse) buttons.push({ id: "sellH", label: t("sellHouse").replace("%", sellHousePrice(tile.g)), cls: "btn-ghost" });
  if (mine && canSellHotel) buttons.push({ id: "sellHt", label: t("sellHotel").replace("%", hotelSellPrice(tile.g)), cls: "btn-ghost" });
  if (mine && canMortgage && tile.t !== "go" && tile.t !== "jail" && tile.t !== "free" && tile.t !== "goto") buttons.push({ id: "mort", label: t("mortgage").replace("%", mortgagePrice(tile.price)), cls: "btn-ghost" });
  if (mine && canUnmortgage) buttons.push({ id: "unmort", label: t("unmortgage").replace("%", unmortgagePrice(tile.price)), cls: "btn-ghost" });
  if (buttons.length === 0 && mine && buildR.reason) {
    const reasonMap = { set: t("errBuildNeedSet"), mortgaged: t("errMortgaged"), uneven: t("errUneven"), max: t("errMax"), bank: t("errNotEnoughBuildings"), money: t("errNoMoney"), own: t("notYourTurn") };
    if (reasonMap[buildR.reason]) buttons.push({ id: "noop", label: reasonMap[buildR.reason], cls: "btn-ghost", disabled: true });
  }
  if (!rec && isAffordBuy && isTurn) buttons.push({ id: "buy", label: t("buy"), cls: "btn-primary" });
  buttons.push({ id: "close", label: t("close"), cls: "btn-ghost" });
  const choice = await showModal({
    title: escapeHtml(tileName(pos)),
    bodyHTML: tileInfoHTML(pos, p) + (isTurn && !rec ? `<p class="muted">${escapeHtml(t("youOwn"))}</p>` : ""),
    buttons,
    dismissable: true,
  });
  if (!choice || choice === "close" || choice === "noop" || choice === "null") return;
  if (choice === "build") { await doBuildHouse(p, pos); await openPropertyModal(p, pos); return; }
  if (choice === "hotel") { await doBuildHotel(p, pos); await openPropertyModal(p, pos); return; }
  if (choice === "sellH") { await doSellHouse(p, pos); return; }
  if (choice === "sellHt") { await doSellHotel(p, pos); return; }
  if (choice === "mort") { await doMortgage(p, pos); return; }
  if (choice === "unmort") { await doUnmortgage(p, pos); return; }
  if (choice === "buy") { await askBuy(p, pos); return; }
}

async function onTileTap(pos) {
  if (!state || state.gameOver) return;
  const humanIdx = state.players.findIndex((q) => !q.isBot && !q.done);
  const idx = humanIdx !== -1 ? humanIdx : (state.current !== -1 ? state.current : 0);
  const p = state.players[idx];
  if (!p) return;
  await openPropertyModal(p, pos);
}

/* ---------------- player chips -------------------- */
async function onChipTap(i) {
  if (!state) return;
  const p = state.players[i];
  if (!p) return;
  const owned = propsOf(state, i);
  const b = owned.map((q) => `<li>${escapeHtml(tileName(q))}${state.props[q].mortgaged ? " 🏚️" : ""}${state.props[q].hotel ? " 🏨" : ""}</li>`).join("");
  const net = p.cash + owned.reduce((s, q) => s + (BOARD[q].price || 0), 0);
  await showModal({
    title: `${p.token} ${escapeHtml(p.name)}`,
    bodyHTML: `
      <p>${money(p.cash)} · ${t("netWorth")}: ${money(net)}</p>
      <p class="muted">${owned.length} — ${t("owned")}</p>
      ${b ? `<ul class="chip-list">${b}</ul>` : ""}
      ${p.gojfCards ? `<p class="muted">🎟 ${p.gojfCards}</p>` : ""}
    `,
    buttons: [{ id: "close", label: t("close"), cls: "btn-ghost" }],
    dismissable: true,
  });
}

/* ---------------- winner modal / game-over -------------------- */
async function showWinnerModal() {
  if (!state || !state.gameOver) return;
  const w = state.players[state.winner];
  if (!w) return;
  const rows = state.players.map((p, i) => {
    const net = p.done ? 0 : p.cash + propsOf(state, i).reduce((s, q) => s + (BOARD[q].price || 0), 0);
    return `<tr><td>${p.token} ${escapeHtml(p.name)}</td><td>${money(net)}</td></tr>`;
  }).join("");
  const choice = await showModal({
    title: `${t("winnerTitle")}: ${w.name}`,
    bodyHTML: `
      <div class="winner-art">🏆</div>
      <p>${escapeHtml(t("msgWin", { name: w.name }))}</p>
      <table class="final-table"><thead><tr><th>${escapeHtml(t("finalScore"))}</th><th>${escapeHtml(t("netWorth"))}</th></tr></thead><tbody>${rows}</tbody></table>
    `,
    buttons: [{ id: "new", label: t("playAgain"), cls: "btn-primary" }],
    dismissable: true,
  });
  if (choice === "new") resetToSetup();
}

/* ---------------- main turn driver -------------------- */
let turnBusy = false;

async function takeTurn(idx) {
  if (turnBusy) return;
  if (!state || state.gameOver) return;
  const p = state.players[idx];
  if (!p || p.done) return;
  turnBusy = true;
  try {
    addLog("msgTurnStart", { name: p.name });
    renderAll();

    // 1) jail phase — leave with doubles / bail / card / forced bail (or bankruptcy)
    if (p.inJail) {
      const outcome = await jailPhase(p);
      if (outcome === "end") return endTurn(idx);
      // outcome === { sum } — we left jail via doubles; continue with that roll
      p.doublesInRow = 1;
      await movePlayer(p, outcome.sum);
      if (!p.done && !state.gameOver && !p.inJail) await handleTileLanding(p);
      if (p.inJail || p.done || state.gameOver) return endTurn(idx);
    }

    // 2) doubles loop
    while (true) {
      const res = await rollDiceFor(p);
      p.doublesInRow = res.doubles ? p.doublesInRow + 1 : 0;
      if (p.doublesInRow >= 3) {
        addLog("msgThreeDoubles", { name: p.name });
        await sendToJail(p, "tile");
        p.doublesInRow = 0;
        return endTurn(idx);
      }
      await movePlayer(p, res.sum);
      if (!p.done && !state.gameOver && !p.inJail) await handleTileLanding(p);
      if (res.doubles && !p.done && !state.gameOver && !p.inJail) {
        addLog("msgDoubles", { name: p.name });
        continue; // roll again
      }
      return endTurn(idx);
    }
  } catch (e) {
    console.error(e);
  } finally {
    turnBusy = false;
  }
}

async function endTurn(idx) {
  if (!state) return;
  if (state.gameOver) return;
  state.players.forEach((q) => { q.doublesInRow = 0; });
  const next = nextActive(state, state.current);
  if (next === -1) { state.gameOver = true; return; }
  state.current = next;
  renderAll(); save();
  maybeRunBot();
}

async function onRollTap() {
  if (turnBusy) return;
  if (!state || state.gameOver) return;
  const p = state.players[state.current];
  if (!p || p.done || p.isBot) return;
  await takeTurn(state.current);
}

function maybeRunBot() {
  if (!state || state.gameOver) return;
  const p = state.players[state.current];
  if (!p || p.done || !p.isBot) return;
  setTimeout(() => { takeTurn(state.current); }, 700);
}

/* ---------------- setup screen wiring helpers -------------------- */
function playerCountFromInput() {
  const c = $("#player-count");
  return c ? parseInt(c.value, 10) || 2 : 2;
}

function buildSetupRows(n) {
  const wrap = $("#setup-rows");
  if (!wrap) return;
  wrap.innerHTML = "";
  for (let i = 0; i < n; i++) {
    const row = document.createElement("div");
    row.className = "setup-row";
    row.innerHTML = `
      <span class="setup-token" style="background:${PLAYER_COLORS[i]}">${TOKENS[i]}</span>
      <input type="text" class="setup-name" maxlength="18" placeholder="${escapeHtml(t("namePlaceholder"))} ${i + 1}" value="${i === 0 ? (LANG === "ru" ? "Вы" : "You") : ""}" />
      <button type="button" class="btn btn-ghost setup-type" data-i="${i}" aria-pressed="${i === 0 ? "true" : "false"}">${i === 0 ? escapeHtml(t("human")) : escapeHtml(t("bot"))}</button>
    `;
    row.querySelector(".setup-type").addEventListener("click", (e) => {
      const btn = e.currentTarget;
      const isHuman = btn.getAttribute("aria-pressed") === "true";
      btn.setAttribute("aria-pressed", String(!isHuman));
      btn.textContent = !isHuman ? t("human") : t("bot");
    });
    wrap.appendChild(row);
  }
}

function startFromSetup() {
  const n = playerCountFromInput();
  const rows = Array.from(document.querySelectorAll("#setup-rows .setup-row"));
  if (rows.length < n) buildSetupRows(n);
  const names = [];
  const types = [];
  for (let i = 0; i < n; i++) {
    const row = rows[i];
    const name = row ? row.querySelector(".setup-name").value.trim() : "";
    names.push(name || (LANG === "ru" ? `Игрок ${i + 1}` : `Player ${i + 1}`));
    types.push(row && row.querySelector(".setup-type").getAttribute("aria-pressed") === "true" ? false : true);
  }
  const players = names.map((name, i) => ({
    name,
    color: PLAYER_COLORS[i],
    token: TOKENS[i],
    isBot: types[i],
    cash: START_CASH,
    pos: 0,
    inJail: false,
    jailStrikes: 0,
    gojfCards: 0,
    done: false,
    doublesInRow: 0,
  }));
  state = freshState();
  state.players = players;
  state.current = 0;
  clearSave();
  save();
  setupEl.classList.add("hidden");
  gameEl.classList.remove("hidden");
  renderAll();
  if (state.players[0].isBot) maybeRunBot();
}

/* ---------------- language / header / boot -------------------- */
function storeLang(l) { try { localStorage.setItem("monopoly-classic-lang", l); } catch (e) {} }
function loadLang() { try { return localStorage.getItem("monopoly-classic-lang") || "en"; } catch (e) { return "en"; } }

function applyLangToUI() {
  const l = LANG;
  document.documentElement.setAttribute("lang", l);
  const titleEl = $("#hdr-title"); if (titleEl) titleEl.textContent = t("appTitle");
  const subEl = $("#hdr-sub"); if (subEl) subEl.textContent = t("subtitle");
  const langBtn = $("#lang-btn"); if (langBtn) langBtn.textContent = l === "ru" ? "EN" : "RU";
  const newBtn = $("#new-game-btn"); if (newBtn) newBtn.textContent = t("newGame");
  const helpBtn = $("#help-btn"); if (helpBtn) helpBtn.setAttribute("aria-label", t("rules"));
  buildBoard();
  renderAll();
  if (setupEl && !setupEl.classList.contains("hidden")) {
    $("#setup-title") && ($("#setup-title").textContent = t("setupTitle"));
    $("#setup-subtitle") && ($("#setup-subtitle").textContent = t("setupSubtitle"));
    $("#setup-goal") && ($("#setup-goal").textContent = t("goalText"));
    const pc = $("#player-count-label"); if (pc) pc.textContent = t("playerCount");
    const start = $("#start-btn"); if (start) start.textContent = t("start");
    buildSetupRows(playerCountFromInput());
  }
}

async function confirmNewGame() {
  const choice = await showModal({
    title: t("newGame"),
    bodyHTML: `<p>${escapeHtml(t("confirmNew"))}</p>`,
    buttons: [
      { id: "yes", label: t("newGame"), cls: "btn-primary" },
      { id: "no", label: t("close"), cls: "btn-ghost" },
    ],
    dismissable: true,
  });
  if (choice === "yes") resetToSetup();
}

function resetToSetup() {
  clearSave();
  state = freshState();
  state.players = [];
  setupEl.classList.remove("hidden");
  gameEl.classList.add("hidden");
  buildSetupRows(playerCountFromInput());
  applyLangToUI();
}

async function showRulesModal() {
  await showModal({
    title: t("helpTitle"),
    bodyHTML: `<p class="rules-text">${escapeHtml(t("rulesText"))}</p>`,
    buttons: [{ id: "ok", label: t("gotIt"), cls: "btn-primary" }],
    dismissable: true,
  });
}

function init() {
  const savedLang = loadLang();
  setLang(savedLang);
  initRefs();
  buildBoard();
  // wire header buttons
  $("#lang-btn") && $("#lang-btn").addEventListener("click", () => {
    const next = LANG === "en" ? "ru" : "en";
    setLang(next); storeLang(next); applyLangToUI(); vib(10);
  });
  $("#new-game-btn") && $("#new-game-btn").addEventListener("click", () => confirmNewGame());
  $("#help-btn") && $("#help-btn").addEventListener("click", () => showRulesModal());
  // setup screen
  const pc = $("#player-count");
  if (pc) {
    pc.addEventListener("change", () => buildSetupRows(playerCountFromInput()));
  }
  const startBtn = $("#start-btn");
  if (startBtn) startBtn.addEventListener("click", () => startFromSetup());
  const coverBtn = $("#cover-start");
  if (coverBtn) coverBtn.addEventListener("click", () => {
    // scroll to player rows
    const rows = $("#setup-rows"); if (rows) rows.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  // onscreen roll button (in center panel)
  // note: buildBoard already wired cbtn; also re-wire here
  // load saved game
  const saved = load();
  if (saved && saved.players && saved.players.length >= 2) {
    state = saved;
    setupEl.classList.add("hidden");
    gameEl.classList.remove("hidden");
    renderAll();
    applyLangToUI();
    if (state.gameOver && state.winner >= 0) {
      setTimeout(showWinnerModal, 400);
    } else {
      maybeRunBot();
    }
  } else {
    state = freshState();
    state.players = [];
    setupEl.classList.remove("hidden");
    gameEl.classList.add("hidden");
    buildSetupRows(playerCountFromInput());
    applyLangToUI();
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
