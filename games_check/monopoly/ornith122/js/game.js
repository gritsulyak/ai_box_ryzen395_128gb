/* ============================================================
   Monopoly Classic — game engine (touch-friendly, bilingual)
   ============================================================ */
(function(){
"use strict";

const N_MAX = 4;
const HOUSES_PER = 4;        // houses before a hotel (hotel = 5)
const START_PASSTHROUGH = 200;

/* ---------- Global state ---------- */
const G = {
  players: [],
  current: 0,
  dice: [1,1],
  doubles: 0,
  willExtra: false,
  toJailNow: false,
  phase: "setup",        // setup | play | gameover
  turnAction: "roll",    // roll | action | buy
  pendingBuy: null,      // position awaiting a buy decision
  owner: {},             // pos -> playerId
  houses: {},            // pos -> 0..5 (5 = hotel)
  logList: [],
  decks: { chance:[], comm:[] },
  buildMode: false,
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));

/* ---------- Helpers ---------- */
function cur(){ return G.players[G.current]; }
function activeCount(){ return G.players.filter(p=>!p.bankrupt).length; }
function rollDie(){ return 1 + Math.floor(Math.random()*6); }
function cellGrid(pos){
  if(pos<=10) return [11, 11-pos];            // bottom row, right->left
  if(pos<=20) return [21-pos, 1];             // left col, bottom->top
  if(pos<=30) return [1, pos-19];             // top row, left->right
  return [pos-29, 11];                        // right col, top->bottom
}
function isCorner(pos){ return pos===0||pos===10||pos===20||pos===30; }
function sideOf(pos){
  if(pos<=10) return "bottom";
  if(pos<=20) return "left";
  if(pos<=30) return "top";
  return "right";
}

function log(msg, cls){
  G.logList.push({msg, cls:cls||""});
  if(G.logList.length>120) G.logList.shift();
  renderLog();
}
function renderLog(){
  const el = $("#log"); if(!el) return;
  el.innerHTML = G.logList.slice().reverse().map(e=>`<div class="entry ${e.cls}">${e.msg}</div>`).join("");
}
let toastTimer=null;
function toast(msg){
  const el=$("#toast"); el.textContent=msg; el.classList.remove("hidden");
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.add("hidden"), 2200);
}

function fmt(n){ return "$"+Math.round(n); }

/* ---------- Monopoly rules ---------- */
function ownsMonopoly(ownerId, group){
  const pos = COLOR_GROUPS[group]; if(!pos) return false;
  return pos.every(p => G.owner[p]===ownerId);
}
function railroadCount(ownerId){
  let c=0; SPACES.forEach(s=>{ if(s.type==="railroad" && G.owner[s.pos]===ownerId) c++; }); return c;
}
function utilityCount(ownerId){
  let c=0; SPACES.forEach(s=>{ if(s.type==="utility" && G.owner[s.pos]===ownerId) c++; }); return c;
}
function propertyRent(sp, pos){
  const owner = G.owner[pos];
  const h = G.houses[pos]||0;
  if(ownsMonopoly(owner, sp.group)) return sp.rent[Math.min(h,5)];
  return sp.rent[0];
}
function owesRailroad(sp, pos){
  const owner = G.owner[pos];
  const k = railroadCount(owner);
  return 25 * Math.pow(2, k-1);
}
function owesUtility(sp, pos, diceSum){
  const owner = G.owner[pos];
  const k = utilityCount(owner);
  return (k>=2 ? 10 : 4) * diceSum;
}

function playerHasCard(p){ return p.jailCards>0; }

/* Move step-by-step, handling passing GO */
async function animateMove(p, steps){
  for(let i=0;i<steps;i++){
    p.pos = (p.pos+1)%40;
    if(p.pos===0){ p.cash += START_PASSTHROUGH; log(`${pname(p)} ${t("passGo")} (+${fmt(START_PASSTHROUGH)})`,"good"); }
    render();
    await sleep(p.isAI ? 35 : 85);
  }
}
function sendToJail(p){
  p.pos = 10; p.inJail = true; p.jailTurns = 0;
  G.willExtra = false;
}

/* Determine a creditor player for a space, or null (bank). */
function ownerPlayer(pos){ const id=G.owner[pos]; return G.players.find(pl=>pl.id===id) || null; }

/* Execute a payment; trigger bankruptcy if payer can't cover. */
function pay(payer, amount, creditorPlayer, label){
  if(amount<=0) return;
  payer.cash -= amount;
  if(creditorPlayer && !creditorPlayer.bankrupt) creditorPlayer.cash += amount;
  if(payer.cash < 0){
    log(`${pname(payer)} ${t("owesRent")} ${creditorPlayer?pname(creditorPlayer):t("the bank")} (${fmt(amount)})`, "bad");
    declareBankrupt(payer, creditorPlayer);
  } else if(label){
    log(`${pname(payer)} ${t("pay")} ${fmt(amount)} → ${creditorPlayer?pname(creditorPlayer):"bank"}`);
  }
}

function declareBankrupt(p, creditorPlayer){
  p.bankrupt = true;
  p.inJail = false;
  // transfer all owned properties
  SPACES.forEach(s=>{
    if(s.type!=="property" && s.type!=="railroad" && s.type!=="utility") return;
    if(G.owner[s.pos]===p.id){
      G.houses[s.pos] = 0;
      if(creditorPlayer && !creditorPlayer.bankrupt){ G.owner[s.pos] = creditorPlayer.id; }
      else { delete G.owner[s.pos]; }
    }
  });
  p.jailCards = 0;
  log(`💀 ${pname(p)} ${t("bankruptcy")}! Assets → ${creditorPlayer&&!creditorPlayer.bankrupt?pname(creditorPlayer):"bank"}.`,"bad");
  if(activeCount()<=1) endGame();
}

/* Resolve the space a player just landed on (automatic parts + buy decision). */
async function resolveLanding(p, diceSum){
  const sp = SP_BY_POS[p.pos];
  // clear pending
  G.pendingBuy = null;

  if(sp.type==="property" || sp.type==="railroad" || sp.type==="utility"){
    const owner = ownerPlayer(p.pos);
    if(owner === p) { /* owns */ }
    else if(!owner){
      // unowned -> up for purchase
      G.pendingBuy = p.pos;
    } else {
      let amt;
      if(sp.type==="railroad") amt = owesRailroad(sp, p.pos);
      else if(sp.type==="utility") amt = owesUtility(sp, p.pos, diceSum);
      else amt = propertyRent(sp, p.pos);
      if(amt>0) pay(p, amt, owner, sp.name);
      else log(`${pname(p)} ${t("noRent")} ${sp.name}`);
    }
  } else if(sp.type==="tax"){
    pay(p, sp.amount, null, sp.key);
  } else if(sp.type==="card"){
    drawCard(p, sp.key);
  } else if(sp.type==="corner" && sp.key==="gotojail"){
    log(`${pname(p)} → ${t("goJail")}`,"bad");
    sendToJail(p);
  }
}

/* Buy decision right after landing */
function humanDecideBuy(buy){
  const p = cur(); const sp = SP_BY_POS[buy];
  if(p.cash >= sp.buy){
    G.owner[buy] = p.id; p.cash -= sp.buy;
    log(`${pname(p)} ${t("buy")} ${sp.name} (${fmt(sp.buy)})`,"good");
  } else {
    toast(t("noCash"));
    log(`${pname(p)} ${t("noCash")} — ${sp.name} ${t("forSale")}`,"bad");
  }
  G.pendingBuy = null;
  G.turnAction = "action";
  render();
}
function declineBuy(buy){
  G.pendingBuy = null;
  startAuction(buy);
}

/* ---------- Dice & turn flow ---------- */
function rollOnce(p, opts){
  opts = opts||{};
  const d1=rollDie(), d2=rollDie();
  G.dice=[d1,d2]; renderDice();
  const sum=d1+d2, doubles=(d1===d2);
  if(doubles && !opts.jailEscape){
    G.doubles++;
    if(G.doubles>=3){
      log(`${pname(p)} · ${t("threeDoubles")}`,"bad");
      G.toJailNow = true; G.willExtra=false; return sum;
    }
  }
  if(doubles && !opts.jailEscape) log(`${pname(p)} · ${t("double")}`,"good");
  p._lastDoubles = doubles; p._lastSum = sum;
  G.willExtra = doubles && G.doubles<3 && !opts.jailEscape;
  return sum;
}

async function humanRoll(){
  const p=cur(); if(p.isAI || G.phase!=="play" || p.inJail) return;
  const sum = rollOnce(p, {jailEscape:false});
  await animateMove(p, sum);
  await resolveLanding(p, sum);
  while(G.willExtra){ G.willExtra=false; await sleep(450);
    const s2=rollOnce(p,{jailEscape:false}); await animateMove(p,s2); await resolveLanding(p,s2); }
  G.toJailNow=false;
  G.turnAction = (G.pendingBuy!==null) ? "buy" : "action";
  render();
}

async function aiTurn(){
  const p=cur();
  if(p.inJail){ await aiJail(p); if(G.phase!=="play"||activeCount()<=1) return; }
  const sum = rollOnce(p, {jailEscape:false});
  await animateMove(p, sum);
  await resolveLanding(p, sum);
  while(G.willExtra){ G.willExtra=false; await sleep(350);
    const s2=rollOnce(p,{jailEscape:false}); await animateMove(p,s2); await resolveLanding(p,s2); }
  G.toJailNow=false;
  // buy decision
  if(G.pendingBuy!==null){ await aiDecideBuy(p, G.pendingBuy); G.pendingBuy=null; }
  // build houses on owned monopolies
  await aiMaybeBuild(p);
  await sleep(300);
  advanceToNext();
}

/* AI develops its monopolies evenly, subject to a cash reserve. */
async function aiMaybeBuild(p){
  if(p.isAI===false) return;
  const RESERVE = 250;
  let guard=0;
  while(guard++ < 80){
    let built=false;
    for(const g of GROUP_ORDER){
      const posns=COLOR_GROUPS[g];
      if(!posns || !posns.every(pos=>G.owner[pos]===p.id)) continue;
      const mn=Math.min.apply(null, posns.map(function(pos){return G.houses[pos]||0;}));
      if(mn>=5) continue;
      for(const pos of posns){
        if(((G.houses[pos]||0)===mn) && canBuildOn(p,pos) && (p.cash - RESERVE) >= buildCost(pos)){
          buildOne(pos); built=true; break;
        }
      }
      if(built) break;
    }
    if(!built) break;
  }
}

/* ---------- Jail ---------- */
async function humanJailChoice(kind){
  const p=cur(); if(!p.inJail) return;
  if(kind==="roll"){
    const d1=rollDie(),d2=rollDie(); G.dice=[d1,d2]; renderDice();
    if(d1===d2){
      p.inJail=false; p.jailTurns=0;
      log(`${pname(p)} · ${t("double")} ${t("outOfJail")}`,"good");
      const sum=d1+d2;
      await animateMove(p, sum);
      await resolveLanding(p, sum);
      while(G.willExtra){ G.willExtra=false; await sleep(450);
        const s2=rollOnce(p,{jailEscape:false}); await animateMove(p,s2); await resolveLanding(p,s2); }
    } else {
      p.jailTurns++;
      if(p.jailTurns>=3){ p.cash-=50; if(p.cash<0)p.cash=0; log(`${pname(p)}: ${t("jailMissed")}`,"bad"); }
    }
  } else if(kind==="pay"){
    p.cash-=50; p.inJail=false; p.jailTurns=0; log(`${pname(p)} paid $50 fine.`);
    await doNormalRoll(p);
    return;
  } else if(kind==="card"){
    p.jailCards--; p.inJail=false; p.jailTurns=0; log(`${pname(p)} used a Get-Out-of-Jail card.`,"good");
    await doNormalRoll(p);
    return;
  }
  G.turnAction="action"; render();
}
async function humanJailPay(){ await humanJailChoice("pay"); }
async function humanJailCard(){ await humanJailChoice("card"); }
async function humanJailRoll(){ await humanJailChoice("roll"); }

async function doNormalRoll(p){
  const sum = rollOnce(p,{jailEscape:false});
  await animateMove(p, sum);
  await resolveLanding(p, sum);
  while(G.willExtra){ G.willExtra=false; await sleep(450);
    const s2=rollOnce(p,{jailEscape:false}); await animateMove(p,s2); await resolveLanding(p,s2); }
  if(G.pendingBuy!==null && p.isAI){ await aiDecideBuy(p, G.pendingBuy); G.pendingBuy=null; }
}

async function aiJail(p){
  // AI pays to get out if it has cash, else rolls.
  if(p.cash > 400 && p.cash - 50 >= 0){
    p.cash-=50; p.inJail=false; p.jailTurns=0; log(`${pname(p)} paid $50 to leave jail.`);
  } else if(playerHasCard(p) && Math.random()<0.5){
    p.jailCards--; p.inJail=false; p.jailTurns=0; log(`${pname(p)} used a card to leave jail.`,"good");
  } else {
    const d1=rollDie(),d2=rollDie(); G.dice=[d1,d2]; renderDice();
    if(d1===d2){ p.inJail=false; p.jailTurns=0; log(`${pname(p)} rolled doubles — out of jail!`,"good"); }
    else { p.jailTurns++; if(p.jailTurns>=3){ p.cash-=50; if(p.cash<0)p.cash=0; } log(`${pname(p)}: ${t("jailMissed")}`,"bad"); }
  }
  if(!p.inJail){ await doNormalRoll(p); }
}

/* ---------- Buy / Auction ---------- */
async function aiDecideBuy(p, pos){
  const sp = SP_BY_POS[pos];
  const group = sp.group;
  let max = sp.buy;
  // value boost if it completes a monopoly
  if(group && ownsMonopolyFor(p.id, group, true)){
    max += sp.buy * 2 + 150; // aggressive when completing
  } else if(group && groupOwnedCount(p.id, group)>0){
    max += sp.buy * 0.4;
  } else {
    max += sp.buy * 0.25;
  }
  // keep a cash reserve
  const reserve = 250;
  if(p.cash - reserve >= sp.buy && p.cash - reserve >= Math.min(max, p.cash)){
    G.owner[pos]=p.id; p.cash-=sp.buy;
    log(`${pname(p)} ${t("buy")} ${sp.name} (${fmt(sp.buy)})`,"good");
  } else {
    log(`${pname(p)} ${t("pass")} ${sp.name} → ${t("auctionTitle")}`);
    startAuction(pos);
  }
}
function ownsMonopolyFor(pid, group, dummy){ const pos=COLOR_GROUPS[group]; return pos && pos.every(p=>G.owner[p]===pid); }
function groupOwnedCount(pid, group){ const pos=COLOR_GROUPS[group]; return pos?pos.filter(p=>G.owner[p]===pid).length:0; }

/* Ascending auction among all non-bankrupt players (round-robin until one bidder remains). */
let AU = null;
function startAuction(pos){
  AU = { pos, price:1, bidPrice:0, inc:25, lastBidder:null, active:new Set(), out:new Set(), idx:0, passes:0 };
  const order=[];
  for(let k=0;k<G.players.length;k++){ const idx=(G.current+1+k)%G.players.length; const pl=G.players[idx]; if(!pl.bankrupt) order.push(pl); }
  AU.order = order;
  render();
  if(order.length===0){ AU=null; return; }
  askBid();
}
function aiWilling(pl){
  const sp=SP_BY_POS[AU.pos]; let max=sp.buy;
  if(sp.group && ownsMonopolyFor(pl.id, sp.group)){ max += sp.buy*2 + 120; }
  else if(sp.group && groupOwnedCount(pl.id, sp.group)>0){ max += sp.buy*0.35; }
  else max += sp.buy*0.2;
  max = Math.min(max, pl.cash - 50);
  return AU.price <= max;
}
function askBid(){
  if(!AU) return;
  const remaining = AU.order.filter(o=>!AU.out.has(o.id));
  if(remaining.length<=1){ finalizeAuction(); return; }
  let guard=0, pl=null;
  while(guard++ < AU.order.length){ const cand=AU.order[AU.idx]; AU.idx=(AU.idx+1)%AU.order.length; if(!AU.out.has(cand.id)){ pl=cand; break; } }
  if(!pl){ finalizeAuction(); return; }
  AU.current = pl.id;
  render();
  if(pl.isAI){
    setTimeout(()=>{ if(AU){ (aiWilling(pl)?doBid:doPass)(pl.id); } }, 400);
  } else {
    renderAuctionModal();
  }
}
function doBid(pid){
  const pl=G.players.find(p=>p.id===pid);
  AU.bidPrice = AU.price; AU.lastBidder=pid; AU.active.add(pid); AU.out.delete(pid);
  AU.price += AU.inc; AU.passes=0;
  log(`${pname(pl)} ${t("bidding")} ${fmt(AU.price)}`);
  askBid();
}
function doPass(pid){
  AU.out.add(pid); AU.passes=(AU.passes||0)+1;
  const remaining = AU.order.filter(o=>!AU.out.has(o.id));
  if(remaining.length<=1){ finalizeAuction(); return; }
  askBid();
}
function renderAuctionModal(){
  if(!AU) return;
  const p=cur();
  const isHumanTurn = !p.isAI;
  const list = AU.order.map((o)=>{
    const cur2 = (AU.current===o.id);
    const state = AU.out.has(o.id) ? " <span style='color:#a33'>passed</span>" : (AU.lastBidder===o.id ? " <span style='color:#2f7d4f'>bid "+fmt(AU.bidPrice)+"</span>" : "");
    return `${o.name}${cur2?" ◀":""}${state} <span style="color:#7a857d">($${o.cash})</span>`;
  }).join(" · ");
  showModal(t("auctionTitle"), `<div>
    <p>${t("auctionDesc")}</p>
    <p style="font-weight:800;font-size:20px;color:var(--accent)">${fmt(AU.price)}</p>
    <p style="font-size:12px">${list}</p>
    ${isHumanTurn ? `<div style="display:flex;gap:10px;margin-top:12px">
       <button class="btn btn-primary" onclick="humanBid()">${t("bidding")} ${fmt(AU.price)}</button>
       <button class="btn btn-ghost" onclick="humanPassAuction()">${t("pass")}</button>
     </div>`:"<p style='color:#7a857d;font-size:13px'>⏳ …</p>"}
  </div>`);
}
function humanBid(){ doBid(cur().id); }
function humanPassAuction(){ doPass(cur().id); }
function finalizeAuction(){
  if(AU===null) return;
  const sp=SP_BY_POS[AU.pos];
  const winnerId = AU.lastBidder;
  const pricePaid = winnerId ? AU.bidPrice : 0;
  const winner = winnerId ? G.players.find(p=>p.id===winnerId) : null;
  if(winner && winner.cash >= pricePaid){
    winner.cash -= pricePaid; G.owner[AU.pos]=winnerId;
    log(`🔨 ${winner.name} ${t("wonAuction")} ${sp.name} ${t("soldAtAuction")} ${fmt(pricePaid)}`,"good");
  } else if(winner){
    log(`${sp.name} returned to bank (winner insolvent).`);
  } else {
    log(`${sp.name} returned to bank (no bids).`);
  }
  AU=null;
  G.turnAction="action";
  closeModal();
  render();
}

/* ---------- Cards ---------- */
function drawCard(p, key){
  const deck = G.decks[key];
  const card = deck[Math.floor(Math.random()*deck.length)];
  log(`🎴 ${pname(p)}: ${card.txt}`);
  applyCard(p, card, key);
}
function applyCard(p, card, deckKey){
  switch(card.t){
    case "advance_go": moveCard(p, 0, true); break;
    case "advance_boardwalk": moveCard(p, 39, true); break;
    case "to_jail": log(`  → ${t("toJail")}`,"bad"); sendToJail(p); break;
    case "get_out": p.jailCards++; log(`  +1 ${t("ruleGetOut")}`,"good"); break;
    case "dividend": p.cash += (deckKey==="comm"?100:50); log(`  +${fmt(deckKey==="comm"?100:50)}`,"good"); break;
    case "doctor": pay(p,50,null); break;
    case "school": pay(p,15,null); break;
    case "fine": pay(p,15,null); break;
    case "holiday": p.cash+=25; log(`  +$25`,"good"); break;
    case "insurance": p.cash+=100; log(`  +$100`,"good"); break;
    case "contest": p.cash+=100; log(`  +$100`,"good"); break;
    case "opera": collectFromAll(p, 50); break;
    case "collect_all": collectFromAll(p, 50); break;
    case "repairs": {
      let cost=0;
      SPACES.forEach(s=>{ if(G.owner[s.pos]===p.id){ cost += (G.houses[s.pos]||0)>=5?100:25*((G.houses[s.pos]||0)); }});
      if(cost>0) pay(p, cost, null); else log("  (no buildings)");
      break;
    }
    case "advance_rr": { const np=nearestForward(p.pos, s=>s.type==="railroad"); moveCard(p, np, true); break; }
    case "advance_util": { const np=nearestForward(p.pos, s=>s.type==="utility"); moveCard(p, np, true); break; }
    case "back_3": {
      let np=(p.pos-3+40)%40; p.pos=np; render(); log(`  → back 3`);
      // resolve the landed space (rent only, no buy) 
      const sp=SP_BY_POS[np];
      if((sp.type==="property"||sp.type==="railroad"||sp.type==="utility") && G.owner[np] && G.owner[np]!==p.id){
        let amt = sp.type==="railroad"?owesRailroad(sp,np):sp.type==="utility"?owesUtility(sp,np,G.dice[0]+G.dice[1]):propertyRent(sp,np);
        pay(p, amt, ownerPlayer(np));
      }
      break;
    }
  }
}
function moveCard(p, target, collectGo){
  const start=p.pos;
  let steps = (target - start + 40)%40;
  if(steps===0 && target!==start) steps=0;
  p.pos = target;
  if(collectGo && ((start > target) || (target===0 && start!==0))) p.cash += START_PASSTHROUGH;
  log(`  → ${SP_BY_POS[target].name||""}`);
  // landing effects (rent) without buy
  const sp=SP_BY_POS[target];
  if((sp.type==="property"||sp.type==="railroad"||sp.type==="utility") && G.owner[target] && G.owner[target]!==p.id){
    let amt = sp.type==="railroad"?owesRailroad(sp,target):sp.type==="utility"?owesUtility(sp,target,G.dice[0]+G.dice[1]):propertyRent(sp,target);
    if(amt>0) pay(p, amt, ownerPlayer(target));
  }
  if(target===30){ sendToJail(p); }
}
function nearestForward(from, pred){
  for(let i=1;i<=40;i++){ const pos=(from+i)%40; if(pred(SP_BY_POS[pos])) return pos; }
  return (from)%40;
}
function collectFromAll(p, amount){
  G.players.forEach(o=>{ if(o.id!==p.id && !o.bankrupt){
    o.cash -= amount; p.cash += amount;
    if(o.cash<0){ declareBankrupt(o, p); }
  }});
  log(`  +${fmt(amount)} × ${G.players.length-1}`,"good");
}

/* ---------- Building ---------- */
function canBuild(pos){
  const sp=SP_BY_POS[pos]; const group=sp.group;
  if(!ownsMonopolyFor(cur().id, group)) return false;
  const posns=COLOR_GROUPS[group];
  const h = G.houses[pos]||0; if(h>=5) return false;
  const target=h+1;
  const counts=posns.map(pp=> pp===pos?target:(G.houses[pp]||0));
  return Math.max(...counts)-Math.min(...counts)<=1;
}
function buildCost(pos){ return Math.round(SP_BY_POS[pos].buy/2); }
function buildOne(pos){
  const p=cur();
  if(!canBuild(pos)) return;
  const cost=buildCost(pos);
  if(p.cash < cost){ toast(t("noCash")); return; }
  p.cash -= cost;
  G.houses[pos] = (G.houses[pos]||0)+1;
  const sp=SP_BY_POS[pos];
  log(`${pname(p)} ${t("building")} ${G.houses[pos]===5?t("hotel"):(t("house")+" "+G.houses[pos])} on ${sp.name} (${fmt(cost)})`,"good");
  render();
  // if fully developed, allow modal to refresh; building stays in build mode
}

/* ---------- Trading ---------- */
let TR = null;
function openTrade(initiatorId){
  const init = G.players[initiatorId];
  TR = { init: init.id, opp: null, initProps: {}, oppProps: {}, initCash:0, oppCash:0, phase:"choose" };
  renderTradeModal();
}
function selectTradeOpp(id){ TR.opp = id; TR.phase="edit"; renderTradeModal(); }
function renderTradeModal(){
  if(!TR) return;
  const init=G.players[TR.init], opp=TR.opp?G.players[TR.opp]:null;
  if(TR.phase==="choose"){
    const opponents=G.players.filter(p=>!p.bankrupt && p.id!==TR.init);
    const list=opponents.map(o=>`<button class="btn btn-ghost" data-opp="${o.id}">${o.name}</button>`).join("");
    showModal(t("trade"), `<p>${t("choosePlayer")}</p><div style="display:flex;flex-direction:column;gap:8px">${list}</div>`);
    $$("#modalBody [data-opp]").forEach(b=>b.addEventListener("click",()=>selectTradeOpp(+b.dataset.opp)));
    return;
  }
  const initCan = (pos)=> G.owner[pos]===TR.init;
  const oppCan  = (pos)=> opp && G.owner[pos]===TR.opp;
  const propRow=(which, pid, canFn)=>{
    const pl=G.players[pid];
    const owned=SPACES.filter(s=>(s.type==="property"||s.type==="railroad"||s.type==="utility") && canFn(s.pos));
    if(owned.length===0) return `<div style="color:#7a857d;font-size:12px">${pl.name}: —</div>`;
    return owned.map(s=>{
      const set=which==="init"?TR.initProps:TR.oppProps;
      const on=set[s.pos]?1:0;
      return `<div class="trade-item"><span class="ti-swatch ${s.type!=='property'?'utl':''}" style="background:${s.color||'#999'}"></span>
        <label><input type="checkbox" ${on?'checked':''} data-w="${which}" data-p="${s.pos}"> ${s.name}</label></div>`;
    }).join("");
  };
  const body=`<p style="font-size:12px;color:#5c675f">${t("tradeDesc")}</p>
    <div class="trade-grid">
      <div class="trade-col"><h3>${init.name}</h3>
        <div class="trade-list">${propRow("init",TR.init,initCan)}</div>
        <div class="trade-cash">${t("cash")}: <input id="initCash" type="number" value="${TR.initCash}" min="0"></div>
      </div>
      <div class="trade-col"><h3>${opp.name}</h3>
        <div class="trade-list">${propRow("opp",TR.opp,oppCan)}</div>
        <div class="trade-cash">${t("cash")}: <input id="oppCash" type="number" value="${TR.oppCash}" min="0"></div>
      </div>
    </div>
    <div class="trade-actions">
      <button class="btn btn-ghost" onclick="TR=null;closeModal()">${t("cancel")}</button>
      <button class="btn btn-primary" onclick="confirmTrade()">${t("confirm")}</button>
    </div>`;
  showModal(t("trade"), body);
  $$("#modalBody input[type=checkbox]").forEach(cb=>cb.addEventListener("change",()=>{
    const set=cb.dataset.w==="init"?TR.initProps:TR.oppProps;
    if(cb.checked) set[+cb.dataset.p]=true; else delete set[+cb.dataset.p];
  }));
  const ic=$("#initCash"), oc=$("#oppCash");
  if(ic) ic.addEventListener("input",()=>{ TR.initCash=Math.max(0,parseInt(ic.value)||0); });
  if(oc) oc.addEventListener("input",()=>{ TR.oppCash=Math.max(0,parseInt(oc.value)||0); });
}
function confirmTrade(){
  const init=G.players[TR.init], opp=G.players[TR.opp];
  // validate properties belong to givers
  for(const pos in TR.initProps){ if(G.owner[+pos]!==init.id){ toast(t("notOwned")); return; } }
  for(const pos in TR.oppProps){ if(G.owner[+pos]!==opp.id){ toast(t("notOwned")); return; } }
  // net cash: initiator pays initCash, receives oppCash
  const initNet = TR.oppCash - TR.initCash;   // + means initiator gains
  const oppNet  = TR.initCash - TR.oppCash;
  if(initNet < 0 && (-initNet) > init.cash){ toast(t("noCash")); return; }
  if(oppNet  < 0 && (-oppNet)  > opp.cash){ toast(t("noCash")); return; }
  const applyProps=(set,from,to)=>{ for(const pos in set){ G.owner[+pos]=to; G.houses[+pos]=0; } };
  // opponent decision
  if(!opp.isAI){
    showModal(t("trade"), `<div style="text-align:center;padding:16px">
      <p><b>${init.name}</b> ${t("offer")}:</p>
      <p>${propSummary(TR.initProps,TR.initCash)} → <b>${opp.name}</b></p>
      <p>${propSummary(TR.oppProps,TR.oppCash)} → <b>${init.name}</b></p>
      <div class="trade-actions">
        <button class="btn btn-ghost" onclick="oppDecideTrade(false)">${t("pass")}</button>
        <button class="btn btn-primary" onclick="oppDecideTrade(true)">${t("accept")}</button>
      </div></div>`);
    return;
  }
  // AI opponent: accept if roughly fair
  if(!aiAcceptsTrade()){
    log(`${pname(opp)} rejected the trade.`); TR=null; closeModal(); return;
  }
  applyTrade(applyProps);
  log(`🤝 ${pname(init)} ↔ ${pname(opp)} ${t("confirm")}.`,"good");
  TR=null; closeModal(); render();
}
function applyTrade(applyProps){
  const init=G.players[TR.init], opp=G.players[TR.opp];
  applyProps(TR.initProps, init.id, opp.id);
  applyProps(TR.oppProps, opp.id, init.id);
  init.cash += (TR.oppCash - TR.initCash);
  opp.cash  += (TR.initCash - TR.oppCash);
  if(init.cash<0 || opp.cash<0){
    if(init.cash<0) declareBankrupt(init, opp);
    if(opp.cash<0) declareBankrupt(opp, init);
  }
}
function propSummary(set, cash){
  const names=Object.keys(set).map(p=>SP_BY_POS[+p].name);
  return `${names.join(", ")||"—"}${cash>0?` + ${fmt(cash)}`:""}`;
}
function oppDecideTrade(accept){
  if(!accept){ log(`${pname(G.players[TR.opp])} rejected the trade.`); TR=null; closeModal(); return; }
  const applyProps=(set,from,to)=>{ for(const pos in set){ G.owner[+pos]=to; G.houses[+pos]=0; } };
  applyProps(TR.initProps, TR.init, G.players[TR.opp].id);
  applyProps(TR.oppProps, G.players[TR.opp].id, TR.init);
  const init=G.players[TR.init], opp=G.players[TR.opp];
  init.cash += (TR.oppCash - TR.initCash);
  opp.cash  += (TR.initCash - TR.oppCash);
  log(`🤝 ${pname(init)} ↔ ${pname(opp)} ${t("confirm")}.`,"good");
  TR=null; closeModal(); render();
}
function valueOf(pid){
  let v=0;
  SPACES.forEach(s=>{ if((s.type==="property"||s.type==="railroad"||s.type==="utility") && G.owner[s.pos]===pid){
    v += s.buy + ((G.houses[s.pos]||0)*Math.round(s.buy/2));
  }});
  return v;
}
function aiAcceptsTrade(){
  const init=G.players[TR.init], opp=G.players[TR.opp];
  const initGives = valueOf(init.id) + TR.initCash;
  const oppGives  = valueOf(opp.id) + TR.oppCash;
  return (oppGives - initGives) >= -150;
}

/* ---------- Turn management ---------- */
function beginTurn(){
  if(G.phase!=="play") return;
  G.pendingBuy=null; G.willExtra=false; G.toJailNow=false; G.doubles=0; G.buildMode=false;
  render();
  const p=cur();
  if(p.isAI){ aiTurn().catch(function(){}); }
  else { G.turnAction = p.inJail ? "jail" : "roll"; render(); }
}
function advanceToNext(){
  if(G.phase!=="play") return;
  G.turns=(G.turns||0)+1;
  const start=G.current;
  let guard=0;
  do { G.current=(G.current+1)%G.players.length; guard++; } while(G.players[G.current].bankrupt && guard<100);
  if(activeCount()<=1){ endGame(); return; }
  beginTurn();
}
function endTurnHuman(){
  const p=cur();
  G.pendingBuy=null;
  advanceToNext();
}

function endGame(){
  G.phase="gameover";
  const alive=G.players.filter(p=>!p.bankrupt);
  const winner=alive[0]||G.players[G.current];
  log(`🏆 ${pname(winner)} ${t("winner")}`,"good");
  render();
  showModal(t("winner"), `<div style="text-align:center;padding:20px 0">
    <div style="font-size:48px">🏆</div>
    <h3 style="margin:10px 0">${winner.name} ${t("winner")}</h3>
    <div style="color:#5c675f">${winner.name} · ${fmt(winner.cash)} ${t("cash")}</div>
    <button class="btn btn-primary" style="margin-top:16px" onclick="backToSetup()">${t("newGame")}</button>
  </div>`);
}

/* ---------- Rendering ---------- */
function pname(p){ return `${p.name}`; }

function renderDice(){
  $("#die1").textContent = ["⠁","⠁","⠁","⠁","⠁","⠁"][0] ? G.dice[0] : G.dice[0];
  $("#die1").textContent = G.dice[0];
  $("#die2").textContent = G.dice[1];
}

function renderBoard(){
  const board=$("#board");
  board.querySelectorAll(".cell").forEach(c=>c.remove());
  for(let pos=0;pos<40;pos++){
    const sp=SP_BY_POS[pos];
    const [r,c]=cellGrid(pos);
    const cell=document.createElement("div");
    cell.className="cell"+(isCorner(pos)?" corner":"")+" "+sideOf(pos);
    cell.dataset.pos=pos;
    cell.style.gridRow=r; cell.style.gridColumn=c;
    cell.classList.add("immovable");

    // colour bar
    if(sp.type==="property"){
      const bar=document.createElement("div"); bar.className="color-bar"; bar.style.background=sp.color;
      cell.appendChild(bar);
    }

    // label content
    const label=document.createElement("div"); label.className="cell-label";
    let html="";
    if(sp.type==="property"){
      html+=`<div class="cell-sub">${sp.name}</div><div style="font-size:9px">${fmt(sp.buy)}</div>`;
    } else if(sp.type==="railroad"){
      html+=`<div class="cell-icon">🚆</div><div class="cell-sub">${sp.name}</div>`;
    } else if(sp.type==="utility"){
      html+=`<div class="cell-icon">${sp.name.indexOf("Electric")>=0?"⚡":"💧"}</div><div class="cell-sub">${sp.name}</div>`;
    } else if(sp.type==="tax"){
      html+=`<div class="cell-icon">💰</div><div class="cell-sub">${t(sp.key==="incomeTax"?"incomeTaxL":"luxuryTaxL")||""} ${fmt(sp.amount)}</div>`;
    } else if(sp.type==="card"){
      html+=`<div class="cell-icon">${sp.key==="chance"?"❓":"🎟️"}</div><div class="cell-sub">${sp.key==="chance"?"Chance":"Chest"}</div>`;
    } else if(sp.type==="corner"){
      const L=CORNER_LABELS[sp.key]; html+=`<div>${L.en}</div><div style="font-size:8px">${L.ru}</div>`;
    }
    label.innerHTML=html; cell.appendChild(label);

    // houses/hotels
    const h=(G.houses[pos]||0);
    if(h>0){
      const box=document.createElement("div"); box.className="houses";
      if(h>=5){ const x=document.createElement("div"); x.className="hotel"; box.appendChild(x); }
      else { for(let i=0;i<h;i++){ const q=document.createElement("div"); q.className="house"; box.appendChild(q); } }
      cell.appendChild(box);
    }

    // owner marker
    const owner=G.owner[pos];
    if(owner!=null){
      const pl=G.players.find(x=>x.id===owner);
      if(pl){
        const dot=document.createElement("div"); dot.className="owner-dot"; dot.style.background=pl.color;
        cell.appendChild(dot);
        const bar=document.createElement("div"); bar.className="owner-bar"; bar.style.background=pl.color;
        cell.appendChild(bar);
      }
    }

    // tokens
    const onCell=G.players.filter(p=>p.pos===pos && !p.bankrupt);
    if(onCell.length){
      const tk=document.createElement("div"); tk.className="tokens";
      onCell.forEach(p=>{
        const m=document.createElement("div");
        m.className="token"+(p.inJail?" jail":"");
        m.style.background=p.color; m.textContent=p.name.charAt(0).toUpperCase();
        m.title=p.name;
        tk.appendChild(m);
      });
      cell.appendChild(tk);
    }

    // highlight states
    if(G.pendingBuy===pos) cell.classList.add("for-sale");
    if(cur() && cur().pos===pos) cell.classList.add("active-tile");

    // build-mode selectability
    if(G.buildMode && (sp.type==="property") && ownsMonopolyFor(cur().id, sp.group) && canBuild(pos)){
      cell.classList.remove("immovable"); cell.classList.add("selectable");
    }
    cell.addEventListener("click", ()=>onCellClick(pos));
    board.appendChild(cell);
  }
  renderTurnTokens();
}
function onCellClick(pos){
  if(G.buildMode){
    const sp=SP_BY_POS[pos];
    if(sp.type==="property" && cur() && canBuild(pos)){ buildOne(pos); return; }
  }
  showSpaceInfo(pos);
}
function showSpaceInfo(pos){
  const sp=SP_BY_POS[pos];
  let body="";
  if(sp.type==="property"){
    const owner=G.owner[pos]; const mon=owner!=null&&ownsMonopolyFor(owner, sp.group);
    body+=`<p><b>${sp.name}</b> — ${t("of")} ${fmt(sp.buy)}</p>`;
    body+=`<p>${owner?("Owner: "+pname(G.players.find(x=>x.id===owner))+(mon?" ("+t("props")+" "+t("of")+")":"")):"Owner: "+t("nobody")}</p>`;
    body+=`<table style="width:100%;border-collapse:collapse;font-size:13px"><tr><td>${t("rent")}</td><td>${sp.rent[0]}</td></tr>`;
    ["1","2","3","4","5"].forEach((x,i)=>{ body+=`<tr><td>${x} 🏠</td><td>${sp.rent[i+1]}</td></tr>`; });
    body+=`</table>`;
    if(sp.group){ body+=`<p style="font-size:12px;color:#5c675f">${t("building")}: ${fmt(buildCost(pos))}/🏠</p>`; }
  } else if(sp.type==="railroad"){
    body=`<p><b>${sp.name}</b></p><p>Owner: ${G.owner[pos]?pname(G.players.find(x=>x.id===G.owner[pos])):t("nobody")}</p><p>Rent ×2 per railroad owned.</p>`;
  } else if(sp.type==="utility"){
    body=`<p><b>${sp.name}</b></p><p>Owner: ${G.owner[pos]?pname(G.players.find(x=>x.id===G.owner[pos])):t("nobody")}</p><p>Rent ×4 (or ×10 with both).</p>`;
  } else if(sp.type==="tax"){
    body=`<p><b>${sp.name}</b></p><p>${t("pay")} ${fmt(sp.amount)}</p>`;
  } else if(sp.type==="card"){
    body=`<p>${sp.key==="chance"?"Chance":"Community Chest"}</p>`;
  } else if(sp.type==="corner"){
    const L=CORNER_LABELS[sp.key]; body=`<p>${L.en}</p>`;
  }
  let extra="";
  if(sp.type==="property" && G.owner[pos]===cur()?.id && cur() && ownsMonopolyFor(cur().id, sp.group) && !cur().isAI){
    extra=`<button class="btn btn-primary btn-block" style="margin-top:10px" onclick="G.buildMode=true;closeModal();render()">${t("build")}</button>`;
  }
  showModal(sp.name, body+extra);
}
function renderTurnTokens(){ /* tokens rendered inline */ }

function renderSidebar(){
  const sb=$("#scoreboard");
  sb.innerHTML = G.players.map(p=>{
    const isCur = p.id===cur()?.id && G.phase==="play";
    const props = p.properties ? "" : "";
    const owned = SPACES.filter(s=>G.owner[s.pos]===p.id);
    const propText = owned.map(s=>s.name).join(", ");
    return `<div class="sb-player ${isCur?"current":""} ${p.bankrupt?"bankrupt":""}" style="border-left-color:${p.color}">
      <div class="sb-swatch" style="background:${p.color}"></div>
      <div class="sb-info">
        <div class="sb-name">${p.name}
          ${p.isAI?'<span class="badge ai">AI</span>':""}
          ${p.inJail?'<span class="badge jail">🔒</span>':""}
          ${p.bankrupt?'<span class="badge">✗</span>':""}
        </div>
        <div class="sb-cash">${fmt(p.cash)}</div>
        <div class="sb-props">${propText||"—"}</div>
      </div>
      <button class="sb-toggle" data-ai="${p.id}">${p.isAI?t("human"):t("ai")}</button>
    </div>`;
  }).join("");
  sb.querySelectorAll("[data-ai]").forEach(b=>{
    b.addEventListener("click", ()=>{
      const p=G.players.find(x=>x.id===+b.dataset.ai);
      p.isAI=!p.isAI; renderSidebar();
    });
  });
}

function renderActions(){
  const panel=$("#actionButtons"); const prompt=$("#turnPrompt");
  const p=cur();
  let html="";
  if(G.phase==="gameover"){ panel.innerHTML=""; prompt.textContent=""; return; }
  if(!p){ panel.innerHTML=""; return; }

  if(p.isAI){
    prompt.textContent = `${p.name} · ${t("aisTurn")}`;
    panel.innerHTML = `<div style="color:#7a857d;font-size:13px;padding:6px 0">⏳ …</div>`;
    return;
  }

  prompt.textContent = `${p.name} · ${G.turnAction==="jail"?t("jailTitle"):(G.turnAction==="buy"?t("buy"):(p.inJail?t("jailTitle"):t("yourTurn")))}`;

  if(G.turnAction==="jail" && p.inJail){
    html += `<button class="btn" onclick="humanJailPay()">${t("payFine")} (50)</button>`;
    html += `<button class="btn" onclick="humanJailCard()" ${p.jailCards>0?"":"disabled"}>${t("useCard")}${p.jailCards>0?" ("+p.jailCards+")":""}</button>`;
    html += `<button class="btn btn-primary" onclick="humanJailRoll()">${t("tryRoll")}</button>`;
  } else {
    // roll / action phase
    if(G.turnAction==="roll"){
      html += `<button class="btn btn-primary btn-lg" onclick="humanRoll()">${t("roll")} ${G.dice[0]?`(${G.dice[0]}+${G.dice[1]})`:''}</button>`;
    }
    // buy decision
    if(G.pendingBuy!==null){
      const sp=SP_BY_POS[G.pendingBuy];
      html += `<button class="btn btn-primary" onclick="humanDecideBuy(${G.pendingBuy})">${t("buy")} ${fmt(sp.buy)}</button>`;
      html += `<button class="btn btn-ghost" onclick="declineBuy(${G.pendingBuy})">${t("auction")} ${t("pass")}</button>`;
    }
    // build
    if(humanCanBuildAny()){
      html += `<button class="btn" onclick="openBuildModal()">${t("build")}</button>`;
    }
    // trade
    if(G.players.filter(x=>!x.bankrupt).length>=2){
      html += `<button class="btn btn-ghost" onclick="openTrade(${p.id})">${t("trade")}</button>`;
    }
    // end turn
    html += `<button class="btn btn-ghost" onclick="endTurnHuman()">${t("endTurn")}</button>`;
  }
  panel.innerHTML=html;
}
function humanCanBuildAny(){
  const p=cur(); if(!p||p.isAI) return false;
  return Object.keys(COLOR_GROUPS).some(g=>{
    if(!ownsMonopolyFor(p.id,g)) return false;
    return COLOR_GROUPS[g].some(pos=>(G.houses[pos]||0)<5 && canBuildOn(p,pos));
  });
}
function canBuildOn(p,pos){
  const sp=SP_BY_POS[pos]; const posns=COLOR_GROUPS[sp.group];
  const h=(G.houses[pos]||0); if(h>=5) return false;
  const counts=posns.map(pp=> pp===pos?(h+1):(G.houses[pp]||0));
  return Math.max(...counts)-Math.min(...counts)<=1;
}
function openBuildModal(){
  const p=cur();
  G.buildMode=true; render();
  // build modal listing
  const rows=[];
  Object.keys(COLOR_GROUPS).forEach(g=>{
    const posns=COLOR_GROUPS[g];
    if(posns.every(pos=>G.owner[pos]===p.id)){
      posns.forEach(pos=>{
        const sp=SP_BY_POS[pos]; const h=(G.houses[pos]||0); const cost=buildCost(pos);
        const allowed=canBuildOn(p,pos) && p.cash>=cost;
        rows.push(`<div class="build-row">
          <div class="br-info">
            <div class="br-bar" style="background:${sp.color}"></div>
            <div><div class="br-name">${sp.name}</div><div class="br-cost">${fmt(cost)}/🏠 · ${t("of")} ${fmt(sp.buy)}</div></div>
          </div>
          <div class="br-houses">${h>=5?'<span class="hh"></span>':Array(h).fill('<span class="h"></span>').join('')}</div>
          <button class="btn btn-sm" ${allowed?`onclick="buildOne(${pos});openBuildModal()"`:'disabled'}>${h>=5?t("fullDev"):(h>=4?`${t("build")} ${t("hotel")}`:t("build"))}</button>
        </div>`);
      });
    }
  });
  if(rows.length===0){ $("#modalBody").innerHTML=`<p>${t("noCash")||""} ${t("evenBuild")}</p>`; showModal(t("buildTitle"), $("#modalBody").innerHTML); return; }
  showModal(t("buildTitle"), rows.join("")+`<button class="btn btn-ghost btn-block" style="margin-top:8px" onclick="G.buildMode=false;closeModal();render()">${t("endTurn")||t("close")}</button>`);
}
function openTradePanel(){
  const me=cur();
  const opponents=G.players.filter(p=>!p.bankrupt && p.id!==me.id);
  let list=opponents.map(o=>`<button class="btn btn-ghost" onclick="openTrade(${me.id})" data-opp="${o.id}">${o.name}</button>`).join("");
  $("#modalBody").innerHTML=`<p>${t("choosePlayer")}</p><div style="display:flex;flex-direction:column;gap:8px">${list}</div>`;
  showModal(t("trade"), $("#modalBody").innerHTML);
  $$("#modalBody [data-opp]").forEach(b=>b.addEventListener("click",()=>selectTradeOpp(+b.dataset.opp)));
}

/* ---------- Modal ---------- */
function showModal(title, bodyHtml){
  $("#modalTitle").textContent=title;
  $("#modalBody").innerHTML=bodyHtml;
  $("#modal").classList.remove("hidden");
}
function closeModal(){ $("#modal").classList.add("hidden"); TR=null; }

/* ---------- Setup screen ---------- */
let SETUP = { count:3, cash:1500 };
function buildSetupConfig(){
  const wrap=$("#playerConfig");
  wrap.innerHTML="";
  for(let i=0;i<SETUP.count;i++){
    const row=document.createElement("div"); row.className="pc-row";
    row.innerHTML=`
      <div class="pc-swatch" style="background:${PLAYER_COLORS[i]}"></div>
      <input type="text" class="pc-name" data-i="${i}" value="Player ${i+1}" maxlength="14" />
      <label class="ai-toggle"><input type="checkbox" data-ai="${i}"> ${t("ai")}</label>`;
    wrap.appendChild(row);
  }
}
function readSetupPlayers(){
  const players=[];
  $$(".pc-name").forEach((inp,i)=>{
    players.push({ id:i, name:inp.value.trim()||("P"+(i+1)), color:PLAYER_COLORS[i], cash:SETUP.cash });
  });
  $$(".pc-row input[data-ai]").forEach(cb=>{ const i=+cb.dataset.ai; if(players[i]) players[i].isAI=cb.checked; });
  return players;
}

/* ---------- Game bootstrap ---------- */
function startGame(){
  const players=readSetupPlayers();
  if(players.length<2){ toast(t("players")); return; }
  players.forEach(p=>{
    p.pos = 0; p.cash = SETUP.cash;
    p.jailCards = 0; p.inJail = false; p.jailTurns = 0;
    p.bankrupt = false; p.isAI = !!p.isAI;
  });
  G.players=players;
  G.current=0; G.phase="play"; G.owner={}; G.houses={}; G.logList=[];
  G.decks.chance=shuffle(makeChanceDeck());
  G.decks.comm=shuffle(makeCommDeck());
  $("#setupScreen").classList.remove("active");
  $("#gameScreen").classList.add("active");
  // show/hide menu btn
  log(`🎲 ${t("startGame")} — ${players.map(p=>p.name+(p.isAI?" (AI)":"")).join(", ")}`);
  renderDice();
  beginTurn();
}
function shuffle(a){ a=a.slice(); for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function backToSetup(){
  G.phase="setup";
  $("#gameScreen").classList.remove("active");
  $("#setupScreen").classList.add("active");
  closeModal();
  applyI18n();
}

/* ---------- Master render ---------- */
function render(){
  if(G.phase==="setup") return;
  renderBoard();
  renderSidebar();
  renderActions();
  const p=cur();
  $("#turnBanner").textContent = p ? `${p.name} · ${t(p.isAI?"aisTurn":"yourTurn")}` : "";
}

/* ---------- init ---------- */
window.humanRoll=humanRoll;
window.humanJailPay=humanJailPay;
window.humanJailCard=humanJailCard;
window.humanJailRoll=humanJailRoll;
window.humanDecideBuy=humanDecideBuy;
window.declineBuy=declineBuy;
window.endTurnHuman=endTurnHuman;
window.openBuildModal=openBuildModal;
window.buildOne=buildOne;
window.openTrade=openTrade;
window.selectTradeOpp=selectTradeOpp;
window.confirmTrade=confirmTrade;
window.oppDecideTrade=oppDecideTrade;
window.backToSetup=backToSetup;
window.humanBid=humanBid;
window.humanPassAuction=humanPassAuction;
window.closeModal=()=>{ closeModal(); if(G.buildMode) render(); };

document.addEventListener("DOMContentLoaded", ()=>{
  // language
  $$(".lang-btn").forEach(b=>b.addEventListener("click",()=>{
    CURRENT_LANG=b.dataset.lang;
    $$(".lang-btn").forEach(x=>{ x.classList.toggle("active", x===b); x.setAttribute("aria-pressed", x===b); });
    applyI18n(); buildSetupConfig(); renderSidebar(); renderActions();
  }));
  // player count seg
  $$("#playerCountSeg button").forEach(b=>b.addEventListener("click",()=>{
    SETUP.count=+b.dataset.count;
    $$("#playerCountSeg button").forEach(x=>x.classList.toggle("active", x===b));
    buildSetupConfig();
  }));
  // cash seg
  $$("#cashSeg button").forEach(b=>b.addEventListener("click",()=>{
    SETUP.cash=+b.dataset.cash;
    $$("#cashSeg button").forEach(x=>x.classList.toggle("active", x===b));
  }));
  $("#startBtn").addEventListener("click", startGame);
  $("#menuBtn").addEventListener("click", backToSetup);
  $("#modalClose").addEventListener("click", ()=>closeModal());
  $("#modal").addEventListener("click", e=>{ if(e.target.id==="modal") closeModal(); });

  buildSetupConfig();
  applyI18n();
});

/* Debug hook — enabled only when globalThis.__MONO_DEBUG is set. */
if (typeof globalThis !== "undefined" && globalThis.__MONO_DEBUG) {
  globalThis.__monoGame = {
    G, startGame, humanRoll, aiTurn, beginTurn, advanceToNext, endGame,
    ownsMonopoly, ownsMonopolyFor, propertyRent, owesRailroad, owesUtility,
    canBuild, canBuildOn, buildCost, applyCard, moveCard, declareBankrupt,
    resolveLanding, animateMove, sendToJail, render, startAuction, humanDecideBuy, declineBuy,
    shuffle, makeChanceDeck, makeCommDeck, SPACES, COLOR_GROUPS, buildSetupConfig, readSetupPlayers,
    getAU: function(){ return AU; }
  };
}

})();
