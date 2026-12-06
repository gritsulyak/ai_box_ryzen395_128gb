/* Mirrors ui.js botStep/driver logic to catch driver-level bugs without a browser. */
'use strict';
const Game = require('../js/game.js');

let botBuiltTurn = -1;

// exact mirror of ui.js botStep decision tree
function driverStep(g) {
  if (!g || g.phase === 'over') return 'stop';
  const p = g.cur();
  if (!p.isBot) return 'human';
  if (g.phase === 'roll') {
    if (g.pendingOffer) return 'offer';
    if (botBuiltTurn !== g.turnCount) {
      g.botTrade();
      if (g.pendingOffer) return 'offer';
      g.botBuild();
      botBuiltTurn = g.turnCount;
    }
    g.roll();
    return 'continue';
  }
  if (g.phase === 'jail') {
    const d = g.botDecide();
    if (d.action === 'gojf') g.jailUseCard();
    else if (d.action === 'pay') g.jailPay();
    else g.roll();
    return 'continue';
  }
  if (g.phase === 'buy') {
    const dec = g.botDecide();
    if (dec.action === 'buy') g.buy(); else g.passBuy();
    return 'continue';
  }
  return 'stop';
}

// simulate a human player's decisions
function humanStep(g) {
  const p = g.cur();
  if (g.pendingOffer) { g.resolveOffer(Math.random() < 0.5); return; }
  if (g.phase === 'roll') { g.roll(); return; }
  if (g.phase === 'jail') {
    const d = g.botDecide();
    if (d.action === 'gojf') g.jailUseCard();
    else if (d.action === 'pay') g.jailPay();
    else g.roll();
    return;
  }
  if (g.phase === 'buy') {
    const s = require('../js/data.js').SPACES[g.buyIdx];
    if (p.cash - s.price >= 80) g.buy(); else g.passBuy();
    return;
  }
}

function runGame(humanCount) {
  const configs = [];
  for (let i = 0; i < humanCount + (4 - humanCount); i++) {
    configs.push({ name: 'P' + i, isBot: i >= humanCount });
  }
  const g = new Game(configs);
  botBuiltTurn = -1;
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 100000) {
    const r = driverStep(g);
    if (r === 'stop') break;
    if (g.pendingOffer) { g.resolveOffer(Math.random() < 0.5); continue; }
    if (r === 'human') humanStep(g);
  }
  return g;
}

let finished = 0;
for (let humans = 1; humans <= 3; humans++) {
  for (let i = 0; i < 60; i++) {
    const g = runGame(humans);
    if (g.phase !== 'over') {
      console.error('FAIL: game with ' + humans + ' human(s) did not finish. phase=' + g.phase +
        ' turn=' + g.turnCount + ' current=' + g.current +
        ' jail=' + g.players.map(p => p.inJail).join(','));
      process.exit(1);
    }
    // invariants
    for (const pl of g.players) {
      if (pl.cash < 0) { console.error('FAIL: negative cash'); process.exit(1); }
    }
    finished++;
  }
  console.log(humans + ' human(s) + ' + (4 - humans) + ' bot(s) x 60: OK');
}
console.log('DRIVER TESTS PASSED (' + finished + ' games)');