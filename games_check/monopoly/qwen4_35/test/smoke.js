/* Smoke test: run many full bot-vs-bot Monopoly games and check invariants. */
'use strict';
const Game = require('../js/game.js');
const DATA = require('../js/data.js');

function runGame(nPlayers) {
  const configs = [];
  for (let i = 0; i < nPlayers; i++) configs.push({ name: 'Bot' + i, isBot: true });
  const g = new Game(configs);

  let steps = 0;
  const MAX_STEPS = 200000;

  while (g.phase !== 'over' && steps++ < MAX_STEPS) {
    const p = g.cur();
    if (p.bankrupt) { g.endTurn(); continue; }

    if (g.phase === 'roll') {
      while (g.pendingOffer) g.resolveOffer(false);
      g.botTrade();
      while (g.pendingOffer) g.resolveOffer(false);
      g.botBuild();
      g.roll();
    } else if (g.phase === 'jail') {
      const d = g.botDecide();
      if (d.action === 'gojf') g.jailUseCard();
      else if (d.action === 'pay') g.jailPay();
      else g.roll(); // roll for doubles
      if (g.phase === 'jail' && !p.inJail) { /* paid/card used → now roll */ g.roll(); }
    } else if (g.phase === 'buy') {
      const d = g.botDecide();
      if (d.action === 'buy') {
        if (!g.buy()) g.passBuy();
      } else {
        if (!g.passBuy()) throw new Error('passBuy failed in phase buy');
      }
    } else if (g.phase === null) {
      // transient state after buy/pass before finishAction resolved — force progress
      throw new Error('stuck in phase null, steps=' + steps);
    } else {
      throw new Error('unknown phase: ' + g.phase);
    }

    // invariants
    for (const pl of g.players) {
      if (pl.cash < 0) throw new Error('negative cash for ' + pl.name + ': ' + pl.cash);
      if (pl.pos < 0 || pl.pos > 39) throw new Error('bad pos ' + pl.pos);
    }
    // house counts within limits
    for (const k of Object.keys(g.props)) {
      const st = g.props[k];
      if (st.houses < 0 || st.houses > 5) throw new Error('bad houses ' + st.houses);
      if (st.houses > 0 && st.mortgaged) throw new Error('mortgaged with houses');
    }
  }

  if (g.phase !== 'over') throw new Error('game did not finish in ' + MAX_STEPS + ' steps (turn ' + g.turnCount + ')');
  // A game can end by bankruptcy (exactly one survivor) or by the 1000-turn
  // net-worth tiebreak (several players may still be solvent). Only the former
  // must leave a single alive player.
  var endedByWealth = g.logEntries.some(function (e) { return e.key === 'msgTimeUp'; });
  if (!endedByWealth && g.alive().length !== 1) throw new Error('more than one alive at end');
  if (!g.winner) throw new Error('game over with no winner');
  return { turns: g.turnCount, winner: g.winner.name, cash: g.winner.cash, logLen: g.logEntries.length, byWealth: endedByWealth };
}

let t0 = Date.now();
let totalTurns = 0;
const N = parseInt(process.argv[2] || '30', 10);
for (let n = 2; n <= 4; n++) {
  for (let i = 0; i < N; i++) {
    const r = runGame(n);
    totalTurns += r.turns;
  }
  console.log(n + ' players x ' + N + ' games: OK');
}
console.log('total turns:', totalTurns, '| time:', ((Date.now() - t0) / 1000).toFixed(1) + 's');

// sanity: data integrity
if (DATA.SPACES.length !== 40) throw new Error('board size != 40');
if (DATA.CHANCE.length !== 16) throw new Error('chance != 16');
if (DATA.CHEST.length !== 16) throw new Error('chest != 16');
const buyable = DATA.SPACES.filter(s => s.price);
if (buyable.length !== 28) throw new Error('buyable != 28, got ' + buyable.length);
console.log('data integrity: OK');
console.log('ALL SMOKE TESTS PASSED');