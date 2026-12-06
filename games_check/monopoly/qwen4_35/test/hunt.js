'use strict';
const Game = require('../js/game.js');

function run(n, maxSteps) {
  const configs = [];
  for (let i = 0; i < n; i++) configs.push({ name: 'B' + i, isBot: true });
  const g = new Game(configs);
  let steps = 0;
  while (g.phase !== 'over' && steps < maxSteps) {
    const p = g.cur();
    if (p.bankrupt) { g.endTurn(); continue; }
    if (g.phase === 'roll') { g.botBuild(); g.roll(); }
    else if (g.phase === 'jail') {
      const d = g.botDecide();
      if (d.action === 'gojf') g.jailUseCard();
      else if (d.action === 'pay') g.jailPay();
      else g.roll();
    } else if (g.phase === 'buy') {
      const d = g.botDecide();
      if (d.action === 'buy') { if (!g.buy()) g.passBuy(); }
      else g.passBuy();
    } else break;
    steps++;
  }
  return { g, steps };
}

let stalls = 0;
for (let n = 2; n <= 4; n++) {
  for (let i = 0; i < 150; i++) {
    const { g, steps } = run(n, 30000);
    if (g.phase !== 'over') {
      stalls++;
      console.log('=== STALL:', n, 'players, game', i, 'steps', steps, 'turn', g.turnCount);
      g.players.forEach(p => console.log('  ', p.name, 'cash', p.cash, 'pos', p.pos, 'jail', p.inJail, 'jt', p.jailTurns, 'gojf', p.gojf.length, 'bankrupt', p.bankrupt));
      const owned = Object.values(g.props).filter(x => x.owner !== null);
      const mortgaged = owned.filter(x => x.mortgaged).length;
      const houses = owned.reduce((s, x) => s + x.houses, 0);
      console.log('   owned', owned.length, 'mortgaged', mortgaged, 'houses', houses, 'phase', g.phase, 'cur', g.current);
      // last 12 log entries
      g.logEntries.slice(-12).forEach(e => {
        if (e.card) console.log('   CARD', e.card.card.id);
        else console.log('   LOG', e.key, JSON.stringify(e.params));
      });
      if (stalls >= 3) process.exit(1);
    }
  }
  console.log(n, 'players: 150 games done, stalls so far:', stalls);
}
console.log('done, stalls =', stalls);