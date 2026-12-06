/* ================= Monopoly game logic ================= */
const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DICE_FACES = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
const TOKENS = ["🎩", "🚢", "🐕", "🚗"];
const PCOLORS = ["#d63031", "#0984e3", "#e17055", "#6c5ce7"];

let S = null;            // game state
let pendingDefs = null;  // current control buttons (for re-render on lang switch)

/* ---------- helpers ---------- */
function cur() { return S.players[S.turn]; }
function alivePlayers() { return S.players.filter(p => !p.bankrupt); }
function ownsGroup(pi, g) {
  return BOARD.some((t2, i) => t2.g === g && S.props[i].owner === pi);
}
function fullGroup(pi, g) {
  return BOARD.every((t2, i) => t2.g !== g || S.props[i].owner === pi);
}
function countType(pi, type) {
  return BOARD.reduce((n, t2, i) =>
    n + (t2.t === type && S.props[i].owner === pi && !S.props[i].mortgaged ? 1 : 0), 0);
}
function groupHouses(g) {
  return BOARD.map((t2, i) => t2.g === g ? S.props[i].houses : -1).filter(h => h >= 0);
}
function countBuildings(pi) {
  let h = 0, ho = 0;
  BOARD.forEach((t2, i) => {
    if (t2.g && S.props[i].owner === pi) {
      if (S.props[i].houses === 5) ho++; else h += S.props[i].houses;
    }
  });
  return { h, ho };
}

/* ---------- logging ---------- */
function log(k, params) { S.log.push({ k, params }); if (S.log.length > 250) S.log.shift(); renderLog(); }
function renderLog() {
  const box = $("#logBox");
  box.innerHTML = S.log.map(e => `<div class="log-line">${tlog(e.k, e.params)}</div>`).join("");
  box.scrollTop = box.scrollHeight;
}

/* ---------- controls (touch friendly buttons) ---------- */
function askButtons(defs) {
  return new Promise(res => {
    pendingDefs = { defs, res };
    renderControls();
  });
}
function renderControls() {
  const box = $("#controls");
  if (!pendingDefs) { box.innerHTML = ""; return; }
  box.innerHTML = "";
  pendingDefs.defs.forEach((d, i) => {
    const b = document.createElement("button");
    b.className = "btn " + (d.cls || "btn-ghost");
    b.textContent = d.label;
    b.addEventListener("click", () => {
      if (d.secondary) { d.fn(); return; }
      const { res, defs } = pendingDefs;
      pendingDefs = null;
      box.innerHTML = "";
      res(i);
    });
    box.appendChild(b);
  });
}
function setStatus(msg) { $("#centerMsg").textContent = msg; }

/* ---------- tile tooltip (full name on hover / long-press) ---------- */
let tipTimer = null;
function showTip(el, text) {
  clearTimeout(tipTimer);
  const tip = $("#tileTip");
  tip.textContent = text;
  tip.hidden = false;
  const r = el.getBoundingClientRect(), tr = tip.getBoundingClientRect();
  let left = r.left + r.width / 2 - tr.width / 2;
  left = Math.max(6, Math.min(left, innerWidth - tr.width - 6));
  let top = r.top - tr.height - 8;
  if (top < 6) top = r.bottom + 8;
  tip.style.left = left + "px";
  tip.style.top = top + "px";
}
function hideTip() {
  clearTimeout(tipTimer); tipTimer = null;
  $("#tileTip").hidden = true;
}
function attachTip(el, text) {
  el.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") showTip(el, text); });
  el.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") hideTip(); });
  el.addEventListener("touchstart", () => { tipTimer = setTimeout(() => showTip(el, text), 350); }, { passive: true });
  el.addEventListener("touchmove", () => clearTimeout(tipTimer));
  el.addEventListener("touchend", () => { clearTimeout(tipTimer); setTimeout(hideTip, 1500); });
}

/* ---------- modal ---------- */
function showModal({ title, body, buttons }) {
  hideTip();
  return new Promise(res => {
    $("#modalTitle").textContent = title || "";
    $("#modalBody").innerHTML = body || "";
    const bb = $("#modalButtons");
    bb.innerHTML = "";
    (buttons || [{ label: t("ok"), cls: "btn-primary" }]).forEach(b => {
      const el = document.createElement("button");
      el.className = "btn " + (b.cls || "btn-ghost");
      el.textContent = b.label;
      el.addEventListener("click", () => {
        $("#modalOverlay").hidden = true;
        res(b.val);
      });
      bb.appendChild(el);
    });
    $("#modalOverlay").hidden = false;
  });
}

/* ---------- property info (tap any tile) ---------- */
function propInfoHTML(i) {
  const tile = BOARD[i], rec = S.props[i];
  let h = "";
  if (tile.g || tile.t === "rr" || tile.t === "util") {
    const kind = tile.g ? t("groups." + tile.g) : (tile.t === "rr" ? t("railroad") : t("utility"));
    h += `<div class="pi-kind" ${tile.g ? `style="background:${GROUP_COLORS[tile.g]}"` : ""}>${kind}</div>`;
    h += `<p><b>${tileName(i)}</b></p>`;
    h += `<p>${t("price")}: <b>$${tile.price}</b></p>`;
    if (tile.g) {
      h += `<p>${t("rent")}: $${tile.re[0]} · ${t("with_set")}: $${tile.re[0] * 2}</p>`;
      h += `<p>🏠1:$${tile.re[1]} 2:$${tile.re[2]} 3:$${tile.re[3]} 4:$${tile.re[4]} 🏨:$${tile.re[5]}</p>`;
      h += `<p>${t("house_cost")}: $${GROUPS[tile.g].house} · ${t("mortgage_value")}: $${tile.price / 2}</p>`;
    } else if (tile.t === "rr") {
      h += `<p>${t("rent")}: $25 / $50 / $100 / $200</p>`;
    } else {
      h += `<p>${t("rent")}: ×4 ${t("dice")} · ×10 ${t("with_set").toLowerCase()}</p>`;
    }
    const owner = rec.owner != null ? S.players[rec.owner].name : t("unowned");
    h += `<p>${t("owner")}: <b>${owner}</b>${rec.mortgaged ? " · ⚠ " + t("mortgaged") : ""}`;
    if (rec.houses > 0) h += ` · ${t("houses")}: ${rec.houses === 5 ? t("hotel") : rec.houses}`;
    h += `</p>`;
  } else {
    h += `<p><b>${tileName(i)}</b></p>`;
    if (tile.t === "tax") h += `<p>$${tile.amount}</p>`;
  }
  return h;
}

/* ---------- payments & bankruptcy ---------- */
async function payTo(p, amount, creditorIdx) {
  if (p.cash < amount) liquidate(p);
  if (p.cash >= amount) {
    p.cash -= amount;
    if (creditorIdx != null) S.players[creditorIdx].cash += amount;
    renderPlayers();
    return "ok";
  }
  // bankrupt
  const creditor = creditorIdx != null ? S.players[creditorIdx] : null;
  BOARD.forEach((tile, i) => {
    if (S.props[i].owner === p.id) {
      if (creditor) { S.props[i].owner = creditor.id; }
      else { S.props[i].owner = null; S.props[i].mortgaged = false; S.props[i].houses = 0; }
    }
  });
  if (creditor) creditor.cash += p.cash;
  p.cash = 0;
  p.bankrupt = true;
  log("bankrupt", { name: p.name });
  checkWin();
  renderAll();
  return "bankrupt";
}

function liquidate(p) {
  BOARD.forEach((tile, i) => {
    const rec = S.props[i];
    if (rec.owner === p.id) {
      while (rec.houses > 0) {
        p.cash += GROUPS[tile.g].house / 2;
        rec.houses--;
      }
    }
  });
  BOARD.forEach((tile, i) => {
    const rec = S.props[i];
    if (rec.owner === p.id && !rec.mortgaged) {
      rec.mortgaged = true;
      p.cash += tile.price / 2;
    }
  });
}

function checkWin() {
  const alive = alivePlayers();
  if (alive.length <= 1 && !S.over) {
    S.over = true;
    pendingDefs = null;
    renderControls();
    const name = alive[0] ? alive[0].name : "—";
    setStatus(t("winner_msg", { name }));
    showModal({
      title: t("winner_msg", { name }),
      body: "",
      buttons: [{ label: t("new_game"), cls: "btn-primary", val: 1 }]
    }).then(() => location.reload());
    return true;
  }
  return false;
}

/* ---------- movement ---------- */
async function moveSteps(p, n, backward) {
  for (let s = 0; s < n; s++) {
    p.pos = (p.pos + (backward ? 39 : 1)) % 40;
    if (!backward && p.pos === 0) {
      p.cash += 200;
      log("passgo", { name: p.name });
    }
    renderBoard();
    await sleep(110);
  }
  renderPlayers();
}
async function moveForwardTo(p, target) {
  let steps = (target - p.pos + 40) % 40;
  if (steps === 0) steps = 40;
  await moveSteps(p, steps);
}
function sendToJail(p) {
  p.pos = 10;
  p.inJail = true;
  p.jailTurns = 0;
  log("to_jail", { name: p.name });
  renderAll();
}

/* ---------- dice ---------- */
async function animateDice(a, b) {
  const d1 = $("#die1"), d2 = $("#die2");
  for (let i = 0; i < 8; i++) {
    d1.textContent = DICE_FACES[Math.floor(Math.random() * 6)];
    d2.textContent = DICE_FACES[Math.floor(Math.random() * 6)];
    await sleep(60);
  }
  d1.textContent = DICE_FACES[a - 1];
  d2.textContent = DICE_FACES[b - 1];
}
async function rollDice(p) {
  const a = 1 + Math.floor(Math.random() * 6);
  const b = 1 + Math.floor(Math.random() * 6);
  await animateDice(a, b);
  log("rolls", { name: p.name, a, b, s: a + b });
  return { a, b, sum: a + b };
}

/* ---------- buy ---------- */
async function offerBuy(p, i, opts = {}) {
  const tile = BOARD[i];
  const price = tile.price;
  let buy;
  if (p.ai) {
    buy = p.cash >= price + 80;
    await sleep(700);
  } else {
    const r = await showModal({
      title: t("buy_question", { prop: tileName(i), price }),
      body: propInfoHTML(i),
      buttons: [
        { label: `${t("buy")} ($${price})`, cls: "btn-primary", val: true },
        { label: t("decline"), cls: "btn-ghost", val: false }
      ]
    });
    buy = !!r;
  }
  if (buy && p.cash >= price) {
    p.cash -= price;
    S.props[i].owner = p.id;
    log("buy", { name: p.name, prop: tileName(i), price });
  } else {
    log("decline", { name: p.name, prop: tileName(i) });
    buy = false;
  }
  renderAll();
  return buy;
}

/* ---------- rent ---------- */
function rentOf(i, diceSum, flags = {}) {
  const tile = BOARD[i], rec = S.props[i];
  if (rec.mortgaged) return 0;
  if (tile.t === "rr") return [25, 50, 100, 200][countType(rec.owner, "rr") - 1] * (flags.dbl ? 2 : 1);
  if (tile.t === "util") {
    const n = countType(rec.owner, "util");
    return diceSum * (flags.x10 ? 10 : (n >= 2 ? 10 : 4));
  }
  if (rec.houses > 0) return tile.re[rec.houses];
  return fullGroup(rec.owner, tile.g) ? tile.re[0] * 2 : tile.re[0];
}

/* ---------- cards ---------- */
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
async function drawCard(p, deckName) {
  const deck = deckName === "chance" ? S.chance : S.chest;
  if (!deck.length) {
    const src = deckName === "chance" ? CHANCE : CHEST;
    shuffle(src).forEach(c => deck.push(c));
  }
  const card = deck.shift();
  const title = deckName === "chance" ? t("chance") : t("chest");
  log("card", { name: p.name, card: card[LANG] || card.en });
  if (!p.ai) {
    await showModal({ title, body: `<p class="card-text">${card[LANG] || card.en}</p>` });
  } else {
    setStatus(`${title}: ${card[LANG] || card.en}`);
    await sleep(1200);
  }
  return applyCard(p, card);
}

async function applyCard(p, card) {
  const a = card.act;
  if (a.goto != null) {
    await moveForwardTo(p, a.goto);
    return resolveTile(p, 0);
  }
  if (a.rel) {
    await moveSteps(p, a.rel, true);
    return resolveTile(p, 0);
  }
  if (a.money != null) {
    if (a.money > 0) {
      p.cash += a.money;
      log("receive", { name: p.name, amt: a.money });
    } else {
      log("pay", { name: p.name, amt: -a.money });
      const r = await payTo(p, -a.money, null);
      renderPlayers();
      return r === "bankrupt";
    }
    renderPlayers();
    return false;
  }
  if (a.jail) { sendToJail(p); return false; }
  if (a.goout) { p.getout++; renderPlayers(); return false; }
  if (a.repairs) {
    const { h, ho } = countBuildings(p);
    const amt = h * a.repairs.house + ho * a.repairs.hotel;
    if (amt > 0) {
      log("repairs", { name: p.name, amt });
      const r = await payTo(p, amt, null);
      renderPlayers();
      return r === "bankrupt";
    }
    return false;
  }
  if (a.collect) {
    const others = alivePlayers().filter(x => x.id !== p.id);
    for (const o of others) {
      const r = await payTo(o, a.collect, p.id);
      if (r === "bankrupt" && S.over) return true;
    }
    log("collect_each", { name: p.name, amt: a.collect });
    renderPlayers();
    return false;
  }
  if (a.nearest || a.spot) {
    let target = p.pos;
    for (let s = 1; s <= 40; s++) {
      const i = (p.pos + s) % 40;
      const tt = BOARD[i].t;
      const ok = a.spot ? (tt === "prop" || tt === "rr" || tt === "util")
                        : (a.nearest === "rr" ? tt === "rr" : tt === "util");
      if (ok) { target = i; break; }
    }
    await moveForwardTo(p, target);
    return resolveTile(p, S.lastDice || 7, { dbl: a.dbl, x10: a.x10 });
  }
  return false;
}

/* ---------- landing ---------- */
async function resolveTile(p, diceSum, flags = {}) {
  const i = p.pos, tile = BOARD[i];
  log("moves", { name: p.name, tile: tileName(i) });
  if (tile.t === "prop" || tile.t === "rr" || tile.t === "util") {
    const rec = S.props[i];
    if (rec.owner == null) {
      await offerBuy(p, i);
    } else if (rec.owner !== p.id && !rec.mortgaged) {
      const rent = rentOf(i, diceSum, flags);
      const owner = S.players[rec.owner];
      log("rent", { name: p.name, amt: rent, owner: owner.name });
      const r = await payTo(p, rent, rec.owner);
      renderPlayers();
      return r === "bankrupt";
    }
  } else if (tile.t === "tax") {
    log("tax", { name: p.name, amt: tile.amount });
    const r = await payTo(p, tile.amount, null);
    renderPlayers();
    return r === "bankrupt";
  } else if (tile.t === "chance") {
    return drawCard(p, "chance");
  } else if (tile.t === "chest") {
    return drawCard(p, "chest");
  } else if (tile.t === "goto") {
    sendToJail(p);
  }
  renderAll();
  return false;
}

/* ---------- jail ---------- */
async function jailPhase(p) {
  p.jailTurns++;
  let choice;
  if (p.ai) {
    if (p.getout > 0 && p.cash < 150) choice = "card";
    else if (p.cash >= 150 || p.jailTurns >= 3) choice = "pay";
    else choice = "roll";
    await sleep(600);
  } else {
    const defs = [];
    if (p.cash >= 50) defs.push({ label: t("pay_bail"), cls: "btn-primary" });
    if (p.getout > 0) defs.push({ label: t("use_card"), cls: "btn-primary" });
    defs.push({ label: t("roll_doubles"), cls: "btn-ghost" });
    setStatus(t("in_jail_msg", { name: p.name, n: p.jailTurns }));
    const idx = await askButtons(defs);
    const lbl = defs[idx].label;
    choice = lbl === t("pay_bail") ? "pay" : lbl === t("use_card") ? "card" : "roll";
  }
  if (choice === "card") {
    p.getout--; p.inJail = false; p.jailTurns = 0;
    log("use_card", { name: p.name });
    renderPlayers();
    return "out";
  }
  if (choice === "pay") {
    p.cash -= 50; p.inJail = false; p.jailTurns = 0;
    log("bail", { name: p.name });
    renderPlayers();
    return "out";
  }
  // roll for doubles
  const roll = await rollDice(p);
  if (roll.a === roll.b) {
    p.inJail = false; p.jailTurns = 0;
    log("jail_doubles", { name: p.name });
    await moveSteps(p, roll.sum);
    const gone = await resolveTile(p, roll.sum);
    return gone ? "gone" : "moved";
  }
  log("jail_fail", { name: p.name });
  if (p.jailTurns >= 3) {
    log("jail_three", { name: p.name });
    p.inJail = false; p.jailTurns = 0;
    const r = await payTo(p, 50, null);
    if (r === "bankrupt") return "gone";
    await moveSteps(p, roll.sum);
    const gone = await resolveTile(p, roll.sum);
    return gone ? "gone" : "moved";
  }
  renderAll();
  return "stayed";
}

/* ---------- turn loop ---------- */
async function rollPhase(p) {
  if (p.ai) {
    setStatus(t("bot_thinking", { name: p.name }));
    await sleep(800);
  } else {
    setStatus(t("your_turn", { name: p.name }));
    await askButtons([{ label: "🎲 " + t("roll_dice"), cls: "btn-primary big" }]);
  }
  return rollDice(p);
}

async function takeTurn() {
  if (S.over) return;
  const p = cur();
  renderAll();
  if (p.inJail) {
    const r = await jailPhase(p);
    if (r !== "out") { await finishTurn(); return; }
  }
  let dbl = 0;
  while (true) {
    const roll = await rollPhase(p);
    S.lastDice = roll.sum;
    if (roll.a === roll.b) {
      dbl++;
      if (dbl === 3) { sendToJail(p); break; }
    }
    await moveSteps(p, roll.sum);
    const gone = await resolveTile(p, roll.sum);
    if (gone || S.over) break;
    if (roll.a !== roll.b) break;
    setStatus("🎲 " + t("your_turn", { name: p.name }));
  }
  if (S.over) return;
  if (!p.bankrupt && !p.ai) {
    // human: offer manage before ending
    setStatus(t("your_turn", { name: p.name }));
    await askButtons([
      { label: "🏠 " + t("manage"), cls: "btn-ghost", secondary: true, fn: () => manageModal(p) },
      { label: t("end_turn") + " ▸", cls: "btn-primary" }
    ]);
  }
  await finishTurn();
}

async function finishTurn() {
  if (S.over) return;
  const p = cur();
  if (!p.bankrupt && p.ai) { botTrade(p); botUnmortgage(p); botBuild(p); }
  do { S.turn = (S.turn + 1) % S.players.length; } while (S.players[S.turn].bankrupt);
  renderAll();
  await sleep(350);
  takeTurn();
}

/* ---------- building & mortgage ---------- */
function canBuildOn(i) {
  const tile = BOARD[i], rec = S.props[i];
  if (tile.t !== "prop" || rec.owner == null || rec.mortgaged || rec.houses >= 5) return false;
  if (!fullGroup(rec.owner, tile.g)) return false;
  if (BOARD.some((t2, j) => t2.g === tile.g && S.props[j].mortgaged)) return false;
  const hs = groupHouses(tile.g);
  return rec.houses === Math.min(...hs);
}
function canSellOn(i) {
  const tile = BOARD[i], rec = S.props[i];
  if (tile.t !== "prop" || rec.owner == null || rec.houses === 0) return false;
  return rec.houses === Math.max(...groupHouses(tile.g));
}
function canMortgageOn(i) {
  const tile = BOARD[i], rec = S.props[i];
  if (rec.owner == null || rec.mortgaged) return false;
  if (!tile.g) return true;
  return groupHouses(tile.g).every(h => h === 0);
}
function unmortCost(i) { return Math.round(BOARD[i].price * 0.55); }

function manageModal(p) {
  const owned = BOARD.map((t2, i) => ({ t2, i }))
    .filter(x => S.props[x.i].owner === p.id);
  let body = "";
  if (!owned.length) body = `<p class="hint">${t("no_props")}</p>`;
  owned.forEach(({ t2, i }) => {
    const rec = S.props[i];
    const hc = t2.g ? GROUPS[t2.g].house : 0;
    const hIcon = rec.houses === 5 ? "🏨" : "🏠".repeat(rec.houses);
    body += `<div class="mg-row" data-i="${i}">
      <div class="mg-name" title="${tileName(i)}">${t2.g ? `<span class="mg-dot" style="background:${GROUP_COLORS[t2.g]}"></span>` : ""}
        ${tileName(i)} ${hIcon} ${rec.mortgaged ? "⚠" + t("mortgaged") : ""}</div>
      <div class="mg-btns">
        ${t2.g ? `<button class="btn small ${canBuildOn(i) && p.cash >= hc ? "btn-primary" : "btn-dis"}" data-act="build">${t("build")} $${hc}</button>
        <button class="btn small ${canSellOn(i) ? "" : "btn-dis"}" data-act="sell">${t("sell")} $${hc / 2}</button>` : ""}
        ${rec.mortgaged
          ? `<button class="btn small ${p.cash >= unmortCost(i) ? "btn-primary" : "btn-dis"}" data-act="unmort">${t("unmortgage")} $${unmortCost(i)}</button>`
          : `<button class="btn small ${canMortgageOn(i) ? "" : "btn-dis"}" data-act="mort">${t("mortgage")} $${t2.price / 2}</button>`}
      </div></div>`;
  });
  showModal({ title: `${p.name} · ${t("manage")}`, body, buttons: [{ label: t("close"), cls: "btn-primary" }] });
  $("#modalBody").querySelectorAll(".mg-row").forEach(row => {
    const i = +row.dataset.i;
    row.querySelectorAll("button").forEach(b => {
      b.addEventListener("click", () => {
        const rec = S.props[i], t2 = BOARD[i], hc = t2.g ? GROUPS[t2.g].house : 0;
        const act = b.dataset.act;
        if (act === "build" && canBuildOn(i) && p.cash >= hc) {
          p.cash -= hc; rec.houses++;
          log("build", { name: p.name, prop: tileName(i), c: hc });
        } else if (act === "sell" && canSellOn(i)) {
          rec.houses--; p.cash += hc / 2;
          log("sell_b", { name: p.name, prop: tileName(i), c: hc / 2 });
        } else if (act === "mort" && canMortgageOn(i)) {
          rec.mortgaged = true; p.cash += t2.price / 2;
          log("mort", { name: p.name, prop: tileName(i), c: t2.price / 2 });
        } else if (act === "unmort" && rec.mortgaged && p.cash >= unmortCost(i)) {
          rec.mortgaged = false; p.cash -= unmortCost(i);
          log("unmort", { name: p.name, prop: tileName(i), c: unmortCost(i) });
        }
        renderAll();
        manageModal(p);
      });
    });
  });
}

/* ---------- bot trading & building ---------- */
function botTrade(p) {
  for (const g of Object.keys(GROUPS)) {
    if (fullGroup(p.id, g)) continue;
    const idxs = BOARD.map((t2, i) => t2.g === g ? i : -1).filter(i => i >= 0);
    if (idxs.some(i => S.props[i].houses > 0)) continue;
    const sellers = {};
    let any = false;
    idxs.forEach(i => {
      const o = S.props[i].owner;
      if (o != null && o !== p.id) { any = true; (sellers[o] = sellers[o] || []).push(i); }
      if (o == null) any = false;
    });
    if (!any) continue;
    const totalPrice = Math.ceil(idxs
      .filter(i => S.props[i].owner != null && S.props[i].owner !== p.id)
      .reduce((s, i) => s + BOARD[i].price, 0) * 1.2);
    if (p.cash < totalPrice + 400) continue;
    for (const oid in sellers) {
      const price = Math.ceil(sellers[oid].reduce((s, i) => s + BOARD[i].price, 0) * 1.2);
      p.cash -= price;
      sellers[oid].forEach(i => { S.props[i].owner = p.id; });
      S.players[oid].cash += price;
      log("trade", { name: p.name, prop: t("groups." + g), from: S.players[oid].name, price });
    }
  }
}

function botUnmortgage(p) {
  BOARD.forEach((tile, i) => {
    const rec = S.props[i];
    if (rec.owner === p.id && rec.mortgaged && p.cash > 1200) {
      const cost = unmortCost(i);
      rec.mortgaged = false;
      p.cash -= cost;
      log("unmort", { name: p.name, prop: tileName(i), c: cost });
    }
  });
}

function botBuild(p) {
  const groups = Object.keys(GROUPS);
  for (const g of groups) {
    if (!fullGroup(p.id, g)) continue;
    let guard = 0;
    while (guard++ < 30) {
      const idx = BOARD.findIndex((t2, i) => t2.g === g && canBuildOn(i));
      if (idx < 0) break;
      const hc = GROUPS[g].house;
      const maxH = p.cash > 600 ? 5 : 3;
      if (S.props[idx].houses >= maxH) break;
      if (p.cash < hc * 2 + 150) break;
      p.cash -= hc;
      S.props[idx].houses++;
      log("build", { name: p.name, prop: tileName(idx), c: hc });
    }
  }
  renderAll();
}

/* ---------- rendering ---------- */
const GROUP_COLORS = {
  brown: "#8d5524", lightblue: "#7ec8e3", pink: "#d6257e", orange: "#eb8205",
  red: "#c42323", yellow: "#e8d204", green: "#1f9e57", darkblue: "#0051a5"
};

function gridPos(i) {
  if (i === 0) return [11, 11];
  if (i < 10) return [11 - i, 11];
  if (i === 10) return [1, 11];
  if (i < 20) return [1, 11 - (i - 10)];
  if (i === 20) return [1, 1];
  if (i < 30) return [i - 19, 1];
  if (i === 30) return [11, 1];
  return [11, i - 29];
}
function edgeOf(i) {
  if (i <= 10) return "e-bottom";
  if (i <= 20) return "e-left";
  if (i <= 30) return "e-top";
  return "e-right";
}

function renderBoard() {
  hideTip();
  const board = $("#board");
  board.innerHTML = "";
  BOARD.forEach((tile, i) => {
    const [col, row] = gridPos(i);
    const el = document.createElement("div");
    el.className = `tile ${edgeOf(i)}` + (i === 10 ? " jail-tile" : "");
    el.style.gridColumn = col;
    el.style.gridRow = row;
    const rec = S ? S.props[i] : null;
    let inner = "";
    if (tile.g) {
      inner += `<div class="colorbar" style="background:${GROUP_COLORS[tile.g]}"></div>`;
    }
    if (tile.t === "go") inner += `<div class="corner-icon">→</div>`;
    if (tile.t === "goto") inner += `<div class="corner-icon">👮</div>`;
    if (tile.t === "free") inner += `<div class="corner-icon">🅿️</div>`;
    if (tile.t === "visit") inner += `<div class="corner-icon">🎲</div>`;
    if (tile.t === "chance") inner += `<div class="type-icon">❓</div>`;
    if (tile.t === "chest") inner += `<div class="type-icon">💰</div>`;
    if (tile.t === "rr") inner += `<div class="type-icon">🚂</div>`;
    if (tile.t === "util") inner += `<div class="type-icon">${i === 12 ? "💡" : "🚰"}</div>`;
    if (tile.t === "tax") inner += `<div class="type-icon">💸</div>`;
    const nm = tile.g || tile.t === "rr" || tile.t === "util" || tile.t === "tax"
      ? tileName(i) : (CORNER_NAMES[tile.t] ? (LANG === "ru" ? CORNER_NAMES[tile.t].ru : CORNER_NAMES[tile.t].en) : tileName(i));
    inner += `<div class="tname">${nm}</div>`;
    if (tile.price) inner += `<div class="tprice">$${tile.price}</div>`;
    if (rec) {
      if (rec.houses > 0) inner += `<div class="thouses">${rec.houses === 5 ? "🏨" : "🏠" + rec.houses}</div>`;
      if (rec.mortgaged) inner += `<div class="tmort">⚠</div>`;
      if (rec.owner != null) inner += `<div class="towner" style="background:${PCOLORS[rec.owner]}"></div>`;
      const toks = S.players.filter(pl => pl.pos === i && !pl.bankrupt);
      if (toks.length) inner += `<div class="ttokens">${toks.map(pl =>
        `<span class="token" style="background:${PCOLORS[pl.id]}">${pl.token}</span>`).join("")}</div>`;
    }
    el.innerHTML = inner;
    attachTip(el, nm);
    el.addEventListener("click", () => {
      if (!S) return;
      hideTip();
      showModal({ title: nm, body: propInfoHTML(i) });
    });
    board.appendChild(el);
  });
}

function renderPlayers() {
  const box = $("#playersBox");
  box.innerHTML = S.players.map(p => {
    const props = BOARD.reduce((n, t2, i) => n + (S.props[i].owner === p.id ? 1 : 0), 0);
    return `<div class="pcard ${p.id === S.turn ? "active" : ""} ${p.bankrupt ? "dead" : ""}"
      style="border-color:${p.id === S.turn ? PCOLORS[p.id] : "transparent"}">
      <span class="ptoken" style="background:${PCOLORS[p.id]}">${p.token}</span>
      <span class="pname">${p.name}${p.ai ? " 🤖" : ""}</span>
      <span class="pcash">$${p.cash}</span>
      <span class="pmeta">${props}🏘 ${p.inJail ? "🔒" + p.jailTurns : ""}${p.getout ? " 🎟" + p.getout : ""}</span>
    </div>`;
  }).join("");
}

function renderAll() {
  if (!S) { renderBoard(); return; }
  renderBoard();
  renderPlayers();
  renderLog();
  if (pendingDefs) renderControls();
}

/* ---------- setup ---------- */
let setupDefs = [{ ai: false }, { ai: false }, { ai: true }];

function renderSetup() {
  const box = $("#setupPlayers");
  box.innerHTML = "";
  setupDefs.forEach((d, i) => {
    const row = document.createElement("div");
    row.className = "setup-row";
    row.innerHTML = `<span class="ptoken" style="background:${PCOLORS[i]}">${TOKENS[i]}</span>
      <span class="pname">${t("player")} ${i + 1}</span>`;
    const toggle = document.createElement("button");
    toggle.className = "btn small " + (d.ai ? "btn-primary" : "btn-ghost");
    toggle.textContent = d.ai ? "🤖 " + t("bot") : "🙂 " + t("human");
    toggle.addEventListener("click", () => { d.ai = !d.ai; renderSetup(); });
    row.appendChild(toggle);
    if (setupDefs.length > 2) {
      const rm = document.createElement("button");
      rm.className = "btn small btn-ghost";
      rm.textContent = "✕";
      rm.addEventListener("click", () => { setupDefs.splice(i, 1); renderSetup(); });
      row.appendChild(rm);
    }
    box.appendChild(row);
  });
  $("#btnAddPlayer").style.display = setupDefs.length >= 4 ? "none" : "";
}

function initGame() {
  S = {
    players: setupDefs.map((d, i) => ({
      id: i, name: `${t("player")} ${i + 1}`, ai: d.ai,
      token: TOKENS[i], cash: 1500, pos: 0,
      inJail: false, jailTurns: 0, getout: 0, bankrupt: false
    })),
    props: BOARD.map(() => ({ owner: null, houses: 0, mortgaged: false })),
    chance: shuffle(CHANCE), chest: shuffle(CHEST),
    turn: 0, log: [], over: false, lastDice: 7
  };
  $("#setup").hidden = true;
  $("#game").hidden = false;
  log("started", {});
  renderAll();
  takeTurn();
}

/* ---------- init ---------- */
addEventListener("scroll", hideTip, true);
document.querySelectorAll(".lang-btn").forEach(b =>
  b.addEventListener("click", () => setLang(b.dataset.lang)));
$("#btnAddPlayer").addEventListener("click", () => {
  if (setupDefs.length < 4) { setupDefs.push({ ai: true }); renderSetup(); }
});
$("#btnStart").addEventListener("click", initGame);
$("#btnNewGame").addEventListener("click", () => location.reload());

setLang(LANG);
renderSetup();
