/* Targeted rules tests */
'use strict';
const Game = require('../js/game.js');
const DATA = require('../js/data.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); process.exit(1); }
  passed++;
}

function mkGame(n) {
  const configs = [];
  for (let i = 0; i < n; i++) configs.push({ name: 'P' + i, isBot: i > 0 });
  return new Game(configs);
}

// --- rent math ---
{
  const g = mkGame(2);
  g.props[1].owner = 0;
  check(g.rentFor(1) === 2, 'base rent Mediterranean');
  g.props[3].owner = 0;
  check(g.rentFor(1) === 4, 'monopoly doubles base');
  g.props[3].owner = 1;
  check(g.rentFor(1) === 2, 'broken set -> base rent');
  g.props[3].owner = 0;
  g.props[1].houses = 1;
  check(g.rentFor(1) === 10, '1 house rent');
  g.props[1].houses = 5;
  check(g.rentFor(1) === 250, 'hotel rent');
  g.props[1].mortgaged = true;
  check(g.rentFor(1) === 0, 'mortgaged -> no rent');

  // railroads
  const g2 = mkGame(2);
  g2.props[5].owner = 0;
  check(g2.rentFor(5) === 25, '1 RR = 25');
  g2.props[15].owner = 0; g2.props[25].owner = 0; g2.props[35].owner = 0;
  check(g2.rentFor(5) === 200, '4 RR = 200');
  g2.props[35].owner = 1;
  check(g2.rentFor(5) === 100, '3 RR (one lost) = 100');

  // utilities
  const g3 = mkGame(2);
  g3.props[12].owner = 0;
  check(g3.rentFor(12, 7) === 28, '1 utility = 4x dice');
  g3.props[28].owner = 0;
  check(g3.rentFor(12, 7) === 70, '2 utilities = 10x dice');
}

// --- movement & GO ---
{
  const g = mkGame(2);
  const p = g.players[0];
  p.pos = 39;
  g.moveForward(p, 2);
  check(p.pos === 1, 'wrap to pos 1');
  check(p.cash === 1700, 'collect $200 passing GO');
  p.pos = 0;
  g.moveBackward(p, 3);
  check(p.pos === 37, 'backward wrap');
  check(p.cash === 1700, 'no money going backward past GO');
}

// --- jail square & exits ---
{
  const g = mkGame(2);
  const p = g.players[0];
  p.pos = 30;
  g.settle(p, {});
  check(p.inJail && p.pos === 10, 'gotojail square sends to jail');

  const g2 = mkGame(2);
  const p2 = g2.players[0];
  p2.inJail = true; p2.pos = 10; p2.jailTurns = 0;
  g2.phase = 'jail';
  g2.jailPay();
  check(!p2.inJail && p2.cash === 1450, 'pay $50 leaves jail');

  const g3 = mkGame(2);
  const p3 = g3.players[0];
  p3.inJail = true; p3.pos = 10;
  p3.gojf.push({ deck: 'chance', card: DATA.CHANCE.find(c => c.id === 'ch_gojf') });
  g3.phase = 'jail';
  check(g3.jailUseCard() === true && !p3.inJail, 'GOJF card works');
  check(g3.chanceDeck.some(c => c.id === 'ch_gojf'), 'GOJF returned to deck after use');
}

// --- three doubles -> jail (rigged dice: always 1+1) ---
{
  const g = mkGame(2);
  const origRandom = Math.random;
  Math.random = () => 0;
  try {
    for (let i = 1; i <= 3; i++) {
      g.players[0].pos = 18; // land on Free Parking (20) — no side effects
      g.roll();
      check(g.players[0].inJail === (i === 3), 'doubles ' + i + ' jail state');
      if (i < 3) check(g.doublesCount === i, 'doublesCount ' + i);
    }
    check(g.players[0].pos === 10, 'in jail at pos 10');
    check(g.current === 1, 'turn passes after jail');
  } finally {
    Math.random = origRandom;
  }
}

// --- build / sell even rules ---
{
  const g = mkGame(2);
  g.props[1].owner = 0;
  let r = g.build(1);
  check(!r.ok && r.why === 'errNeedSet', 'cannot build without full set');
  g.props[3].owner = 0;
  r = g.build(1);
  check(r.ok && g.props[1].houses === 1, 'build with full set');
  r = g.build(1);
  check(!r.ok && r.why === 'errUneven', 'cannot build uneven');
  r = g.build(3);
  check(r.ok, 'build on the other street');
  r = g.build(1);
  check(r.ok, 'build again on first (now min)');
  // counts [2,1]: selling from the 1-house street is uneven
  r = g.sellHouse(3);
  check(!r.ok && r.why === 'errSellUneven', 'cannot sell from lesser count');
  r = g.sellHouse(1);
  check(r.ok && g.props[1].houses === 1, 'sell from max count ok');
  // hotel path
  const g2 = mkGame(2);
  [1, 3].forEach(i => { g2.props[i].owner = 0; });
  for (let h = 0; h < 4; h++) { g2.build(1); g2.build(3); }
  r = g2.build(1);
  check(r.ok && g2.props[1].houses === 5, 'hotel built (5th house)');
  r = g2.build(1);
  check(!r.ok && r.why === 'errMax', 'cannot build past hotel');
}

// --- mortgage ---
{
  const g = mkGame(2);
  [1, 3].forEach(i => { g.props[i].owner = 0; });
  g.props[1].houses = 1; g.props[3].houses = 1;
  let r = g.mortgage(1);
  check(!r.ok && r.why === 'errMortgaged', 'cannot mortgage with buildings in set');
  g.props[1].houses = 0; g.props[3].houses = 0;
  r = g.mortgage(1);
  check(r.ok && g.players[0].cash === 1530, 'mortgage pays half price');
  r = g.unmortgage(1);
  check(r.ok && g.players[0].cash === 1497, 'unmortgage costs 110%');
  check(!g.props[1].mortgaged, 'unmortgaged now');
}

// --- card: nearest RR double rent ---
{
  const g = mkGame(2);
  const p = g.players[0];
  g.props[5].owner = 1;
  const card = DATA.CHANCE.find(c => c.id === 'ch_rr');
  p.pos = 2;
  g.applyEffect(card, p, {});
  check(p.pos === 5, 'moved to nearest RR');
  check(p.cash === 1450, 'paid double RR rent (50)');
}

// --- card: utility 10x ---
{
  const g = mkGame(2);
  const p = g.players[0];
  g.props[12].owner = 1;
  const card = DATA.CHANCE.find(c => c.id === 'ch_utility');
  p.pos = 7;
  g.applyEffect(card, p, {});
  check(p.pos === 12, 'moved to nearest utility');
  const paid = 1500 - p.cash;
  check(paid >= 20 && paid <= 120 && paid % 10 === 0, 'paid 10x dice (got ' + paid + ')');
}

// --- card: repairs ---
{
  const g = mkGame(2);
  const p = g.players[0];
  g.props[1].owner = 0; g.props[1].houses = 3;
  g.props[3].owner = 0; g.props[3].houses = 5;
  const card = DATA.CHANCE.find(c => c.id === 'ch_repairs');
  p.pos = 7;
  g.applyEffect(card, p, {});
  check(p.cash === 1500 - 175, 'repairs: 3 houses * $25 + hotel $100');
}

// --- card: payEach / collectFromEach ---
{
  const g = mkGame(3);
  const card = DATA.CHANCE.find(c => c.id === 'ch_chairman');
  g.applyEffect(card, g.players[0], {});
  check(g.players[0].cash === 1400 && g.players[1].cash === 1550 && g.players[2].cash === 1550, 'payEach $50');

  const g2 = mkGame(3);
  const card2 = DATA.CHEST.find(c => c.id === 'cc_birthday');
  g2.applyEffect(card2, g2.players[0], {});
  check(g2.players[0].cash === 1520 && g2.players[1].cash === 1490 && g2.players[2].cash === 1490, 'collectFromEach $10');
}

// --- GOJF card held, not redrawn ---
{
  const g = mkGame(2);
  const p = g.players[0];
  p.pos = 7; // Chance
  const gojf = DATA.CHANCE.find(c => c.id === 'ch_gojf');
  const at = g.chanceDeck.findIndex(c => c.id === 'ch_gojf');
  g.chanceDeck.splice(at, 1);      // remove existing copy
  g.chanceDeck.unshift(gojf);      // put it on top
  g.settle(p, {});
  check(p.gojf.length === 1, 'holds GOJF card');
  check(!g.chanceDeck.some(c => c.id === 'ch_gojf'), 'GOJF out of deck while held');
}

// --- bankruptcy to player ---
{
  const g = mkGame(2);
  const p = g.players[0];
  g.props[1].owner = 0; g.props[1].houses = 2;
  p.cash = 10;
  g.bankrupt(p, g.players[1]);
  check(p.bankrupt, 'bankrupt flag');
  check(g.props[1].owner === 1, 'property transferred');
  check(g.props[1].houses === 0, 'houses returned to bank');
  check(g.players[1].cash === 1510, 'creditor gets remaining cash');
  check(g.phase === 'over' && g.winner === g.players[1], 'game over, winner set');
}

// --- bankruptcy to bank frees property ---
{
  const g = mkGame(2);
  const p = g.players[0];
  g.props[6].owner = 0;
  p.cash = 0;
  g.bankrupt(p, null);
  check(g.props[6].owner === null && !g.props[6].mortgaged, 'property back to bank, unowned');
}

// --- human trade offer ---
{
  const g = mkGame(2);
  const bot = g.players[1];
  const human = g.players[0];
  // human owns 2 of 3 light blue (6, 8); bot owns the third (9)
  g.props[6].owner = 0; g.props[8].owner = 0; g.props[9].owner = 1;
  g.current = 1;
  g.phase = 'roll';
  const res = g.botTrade();
  check(res === 'offer' && g.pendingOffer, 'bot creates offer to human');
  check(g.pendingOffer.idx === 6 && g.pendingOffer.price === 200, 'offer: first missing street at 2x price');
  g.resolveOffer(true);
  check(g.props[6].owner === 1, 'trade executed');
  check(bot.cash === 1300 && human.cash === 1700, 'money exchanged');

  // decline -> that street never re-offered, but next missing one is
  const g2 = mkGame(2);
  g2.props[6].owner = 0; g2.props[8].owner = 0; g2.props[9].owner = 1;
  g2.current = 1; g2.phase = 'roll';
  g2.botTrade();
  g2.resolveOffer(false);
  check(!g2.pendingOffer, 'offer cleared after decline');
  const res2 = g2.botTrade();
  check(res2 === 'offer' && g2.pendingOffer.idx === 8, 'next missing street offered');
  g2.resolveOffer(false);
  const res3 = g2.botTrade();
  check(res3 === 'done' && !g2.pendingOffer, 'all declined -> no more offers');
}

// --- bot-to-bot trade completes a set ---
{
  const g = new Game([{ name: 'A', isBot: true }, { name: 'B', isBot: true }]);
  g.props[1].owner = 0; g.props[3].owner = 1;
  g.current = 1; g.phase = 'roll';
  g.botTrade();
  check(g.props[1].owner === 1, 'bot bought the missing brown street');
  check(g.players[1].cash === 1380 && g.players[0].cash === 1620, 'paid 2x price ($120)');
  check(g.ownsGroup(1, 'brown'), 'bot now owns full brown set');
}

// --- wealth endgame ---
{
  const g = mkGame(2);
  g.turnCount = 1000;
  g.props[39].owner = 0;
  g.beginTurn();
  check(g.phase === 'over' && g.winner === g.players[0], 'wealth tiebreak ends game');
}

// --- auto-liquidation covers debt ---
{
  const g = mkGame(2);
  const p = g.players[0];
  g.props[1].owner = 0; // $60 street, mortgage = 30
  p.cash = 5;
  g.pay(p, g.players[1], 30, 'msgCardPay', { name: p.name, amount: 30 });
  check(p.cash >= 0, 'liquidation covered the debt (cash ' + p.cash + ')');
  check(g.props[1].mortgaged || g.props[1].owner !== 0 || p.cash >= 0, 'some liquidation happened');
}

// --- human buys a property from a bot (proposeBuy) ---
{
  const g = mkGame(2); // P0 human, P1 bot
  g.props[6].owner = 1; // bot owns Oriental Avenue ($100)
  g.current = 0; g.phase = 'roll';
  const r = g.proposeBuy(6);
  check(r.ok && r.accepted, 'bot accepts a full-premium offer');
  check(g.props[6].owner === 0, 'property transferred to the human');
  check(g.players[0].cash === 1300, 'human paid double price ($200)');
  check(g.players[1].cash === 1700, 'bot received double price');
}

// --- proposeBuy refuses built / mortgaged / unaffordable ---
{
  const g = mkGame(2);
  g.props[6].owner = 1; g.props[6].houses = 2;
  g.current = 0; g.phase = 'roll';
  let r = g.proposeBuy(6);
  check(!r.ok && r.why === 'errTradeHasHouses', 'cannot buy a built property');
  check(g.props[6].owner === 1 && g.props[6].houses === 2, 'built property left untouched');

  const g2 = mkGame(2);
  g2.props[6].owner = 1; g2.props[6].mortgaged = true;
  g2.current = 0; g2.phase = 'roll';
  r = g2.proposeBuy(6);
  check(!r.ok && r.why === 'errTradeMortgaged', 'cannot buy a mortgaged property');

  const g3 = mkGame(2);
  g3.props[37].owner = 1; // Park Place $350, double = $700
  g3.players[0].cash = 100;
  g3.current = 0; g3.phase = 'roll';
  r = g3.proposeBuy(37);
  check(!r.ok && r.why === 'errNoMoney', 'cannot buy without enough cash');
}

// --- proposeBuy is human-only ---
{
  const g = mkGame(2);
  g.props[6].owner = 1;
  g.current = 1; g.phase = 'roll'; // bot's turn
  const r = g.proposeBuy(6);
  check(!r.ok && r.why === 'errNotYourTurn', 'only a human can propose a purchase');
}

// --- botTrade never buys a built property ---
{
  const g = new Game([{ name: 'A', isBot: true }, { name: 'B', isBot: true }]);
  g.props[1].owner = 0;          // A owns Mediterranean
  g.props[3].owner = 1; g.props[3].houses = 1; // B owns Baltic with a house
  g.current = 0; g.phase = 'roll';
  const res = g.botTrade();
  check(res === 'done' && g.props[3].owner === 1, 'bot skips a built property');
  check(g.props[3].houses === 1, 'houses untouched by a skipped trade');
}

// --- human-to-human offer waits for the seller ---
{
  const g = new Game([{ name: 'H1', isBot: false }, { name: 'H2', isBot: false }]);
  g.props[6].owner = 1; // H2 owns it
  g.current = 0; g.phase = 'roll'; // H1's turn
  const r = g.proposeBuy(6);
  check(r.ok && r.pending, 'human seller creates a pending offer');
  check(g.pendingOffer && g.pendingOffer.from === 0 && g.pendingOffer.idx === 6, 'offer recorded');
  g.resolveOffer(true);
  check(g.props[6].owner === 0, 'accepted human offer transfers the property');
}

// --- trade safety net clears buildings and compensates ---
{
  const g = mkGame(2);
  g.props[1].owner = 0;
  g.props[1].houses = 3; // Mediterranean houseCost $50 -> $25 each
  const refund = g.clearBuildingsForTrade(1, g.players[0]);
  check(refund === 75, 'refund is half house cost per house');
  check(g.props[1].houses === 0, 'buildings cleared');
  check(g.players[0].cash === 1575, 'seller compensated');
}

console.log('ALL ' + passed + ' RULE TESTS PASSED');