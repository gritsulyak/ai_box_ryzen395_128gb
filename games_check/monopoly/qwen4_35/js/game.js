/* Monopoly classic — game logic (no DOM). Works in browser (global DATA/I18N) and Node (require). */
(function (root) {
  'use strict';

  var DATA = (typeof require !== 'undefined' && typeof module !== 'undefined')
    ? require('./data.js')
    : root.MONOPOLY_DATA;

  function rand6() { return 1 + Math.floor(Math.random() * 6); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function Game(playerConfigs) {
    this.players = playerConfigs.map(function (c, i) {
      return {
        id: i,
        name: c.name || ('P' + (i + 1)),
        isBot: !!c.isBot,
        token: DATA.TOKENS[i % DATA.TOKENS.length],
        color: DATA.PLAYER_COLORS[i % DATA.PLAYER_COLORS.length],
        cash: 1500,
        pos: 0,
        inJail: false,
        jailTurns: 0,
        gojf: [],        // "Get Out of Jail Free" cards held
        bankrupt: false
      };
    });

    this.props = {};     // idx -> { owner, houses, mortgaged }
    DATA.SPACES.forEach(function (s) {
      if (s.price) this.props[s.i] = { owner: null, houses: 0, mortgaged: false };
    }, this);

    this.chanceDeck = shuffle(DATA.CHANCE.map(function (c) { return c; }));
    this.chestDeck = shuffle(DATA.CHEST.map(function (c) { return c; }));

    this.current = 0;
    this.dice = [null, null];
    this.doublesCount = 0;
    this.pendingReroll = false;
    this.phase = 'roll';        // 'roll' | 'jail' | 'buy' | 'over'
    this.buyIdx = null;
    this.winner = null;
    this.turnCount = 0;
    this.pendingOffer = null;   // bot → human trade offer awaiting decision
    this.declinedTrades = {};   // space idx → human declined this bot's offer before
    this.logEntries = [];       // { key, params } | { card: {deck, card} }

    this.log('msgTurnStart', { name: this.players[0].name });
  }

  // ---------- helpers ----------

  Game.prototype.cur = function () { return this.players[this.current]; };

  Game.prototype.alive = function () {
    return this.players.filter(function (p) { return !p.bankrupt; });
  };

  Game.prototype.log = function (key, params) {
    this.logEntries.push({ key: key, params: params || {} });
    if (this.logEntries.length > 200) this.logEntries.shift();
  };

  Game.prototype.logCard = function (deckName, card) {
    this.logEntries.push({ card: { deck: deckName, card: card } });
    if (this.logEntries.length > 200) this.logEntries.shift();
  };

  Game.prototype.nameOf = function (ownerId) {
    if (ownerId === null || ownerId === undefined) return null;
    return this.players[ownerId].name;
  };

  Game.prototype.ownsGroup = function (playerId, group) {
    var self = this;
    return DATA.spacesOfGroup(group).every(function (idx) {
      return self.props[idx].owner === playerId;
    });
  };

  Game.prototype.countType = function (playerId, type) {
    var self = this;
    return Object.keys(this.props).filter(function (k) {
      var idx = parseInt(k, 10);
      return DATA.SPACES[idx].type === type && self.props[idx].owner === playerId && !self.props[idx].mortgaged;
    }).length;
  };

  Game.prototype.diceSum = function () {
    return (this.dice[0] || 0) + (this.dice[1] || 0);
  };

  Game.prototype.rentFor = function (idx, diceSum) {
    var s = DATA.SPACES[idx], st = this.props[idx];
    if (!st || st.owner === null || st.mortgaged) return 0;
    var owner = st.owner;
    if (s.type === 'street') {
      if (st.houses > 0) return s.rent[st.houses];
      if (this.ownsGroup(owner, s.group)) return s.rent[0] * 2;
      return s.rent[0];
    }
    if (s.type === 'railroad') {
      var n = this.countType(owner, 'railroad');
      return n > 0 ? DATA.RAILROAD_RENT[n - 1] : 0;
    }
    if (s.type === 'utility') {
      var u = this.countType(owner, 'utility');
      var sum = diceSum || this.diceSum();
      return sum * (u === 2 ? 10 : 4);
    }
    return 0;
  };

  // ---------- money ----------

  Game.prototype.grant = function (p, amount) { p.cash += amount; };

  Game.prototype.liquidate = function (p, need) {
    // Raise cash automatically: sell houses (most-built first), then mortgage
    // unimproved properties (cheapest first).
    var self = this;
    var guard = 0;
    while (p.cash < need && guard++ < 200) {
      var owned = Object.keys(this.props).map(function (k) { return parseInt(k, 10); })
        .filter(function (idx) { return self.props[idx].owner === p.id; });

      // 1) sell a house from the most-built property
      var withHouses = owned.filter(function (idx) { return self.props[idx].houses > 0; })
        .sort(function (a, b) { return self.props[b].houses - self.props[a].houses; });
      if (withHouses.length) {
        var idx = withHouses[0];
        var s = DATA.SPACES[idx];
        var refund = Math.floor(s.houseCost / 2);
        this.props[idx].houses--;
        p.cash += refund;
        this.log('msgAutoSellHouse', { name: p.name, prop: this.spaceName(s), amount: refund });
        continue;
      }

      // 2) mortgage a property without buildings in its color set
      var mortgageable = owned.filter(function (idx) {
        var sp = DATA.SPACES[idx], st = self.props[idx];
        if (st.mortgaged) return false;
        if (st.houses > 0) return false;
        if (sp.type === 'street') {
          return DATA.spacesOfGroup(sp.group).every(function (g) { return self.props[g].houses === 0; });
        }
        return true;
      }).sort(function (a, b) { return DATA.SPACES[a].price - DATA.SPACES[b].price; });

      if (mortgageable.length) {
        var midx = mortgageable[0];
        var amount = Math.floor(DATA.SPACES[midx].price / 2);
        this.props[midx].mortgaged = true;
        p.cash += amount;
        this.log('msgAutoMortgage', { name: p.name, prop: this.spaceName(DATA.SPACES[midx]), amount: amount });
        continue;
      }
      break;
    }
  };

  // pay(from, to, amount). to === null → the Bank.
  Game.prototype.pay = function (p, to, amount, logKey, logParams) {
    if (this.phase === 'over') return;
    if (p.cash < amount) this.liquidate(p, amount);
    if (p.cash < amount) { this.bankrupt(p, to); return; }
    p.cash -= amount;
    if (to) to.cash += amount;
    var params = {};
    for (var k in (logParams || {})) params[k] = logParams[k];
    params.name = p.name;
    params.amount = amount;
    this.log(logKey, params);
  };

  Game.prototype.spaceName = function (s) {
    var I18N = (typeof require !== 'undefined' && typeof module !== 'undefined') ? require('./i18n.js') : root.I18N;
    var lang = I18N ? I18N.lang : 'en';
    if (s && s.name) return s.name[lang] || s.name.en;
    return '?';
  };

  Game.prototype.bankrupt = function (p, creditor) {
    p.bankrupt = true;
    var self = this;
    var props = Object.keys(this.props).map(function (k) { return parseInt(k, 10); })
      .filter(function (idx) { return self.props[idx].owner === p.id; });

    if (creditor && !creditor.bankrupt) {
      creditor.cash += p.cash;
      props.forEach(function (idx) {
        self.props[idx].owner = creditor.id;
        self.props[idx].houses = 0; // buildings return to the bank
      });
      this.log('msgBankruptToPlayer', { name: p.name, to: creditor.name });
    } else {
      props.forEach(function (idx) {
        self.props[idx].owner = null;
        self.props[idx].houses = 0;
        self.props[idx].mortgaged = false;
      });
      this.log('msgBankruptToBank', { name: p.name });
    }
    p.cash = 0;
    // jail-free cards go back to the bottom of their decks
    p.gojf.forEach(function (card) {
      if (card.deck === 'chance') self.chanceDeck.push(card.card);
      else self.chestDeck.push(card.card);
    });
    p.gojf = [];
    this.log('msgBankrupt', { name: p.name });
    this.checkWin();
  };

  Game.prototype.checkWin = function () {
    var alive = this.alive();
    if (alive.length === 1) {
      this.phase = 'over';
      this.winner = alive[0];
      this.log('msgWin', { name: alive[0].name });
      return true;
    }
    return false;
  };

  // ---------- movement ----------

  Game.prototype.moveForward = function (p, steps) {
    var oldPos = p.pos;
    var newPos = (oldPos + steps) % 40;
    p.pos = newPos;
    if (oldPos + steps >= 40) {
      p.cash += 200;
      this.log('msgPassedGo', { name: p.name });
    }
  };

  Game.prototype.moveBackward = function (p, steps) {
    p.pos = (p.pos - steps + 40) % 40; // passing GO backwards pays nothing
  };

  Game.prototype.sendToJail = function (p, byCard) {
    p.pos = 10;
    p.inJail = true;
    p.jailTurns = 0;
    this.doublesCount = 0;
    this.pendingReroll = false;
    this.log(byCard ? 'msgGoToJailCard' : 'msgGoToJailSquare', { name: p.name });
  };

  // ---------- turn flow ----------

  Game.prototype.beginTurn = function () {
    if (this.phase === 'over') return;
    if (this.turnCount >= 1000) { this.endByWealth(); return; }
    var p = this.cur();
    this.turnCount++;
    this.doublesCount = 0;
    this.pendingReroll = false;
    this.phase = p.inJail ? 'jail' : 'roll';
    if (this.phase === 'roll') this.log('msgTurnStart', { name: p.name });
  };

  Game.prototype.endTurn = function () {
    if (this.phase === 'over') return;
    this.pendingReroll = false;
    this.buyIdx = null;
    var next = this.current;
    do {
      next = (next + 1) % this.players.length;
      if (next === this.current) {
        // safety: everyone bankrupt except current (shouldn't happen; checkWin guards)
        if (this.alive().length <= 1) return;
      }
    } while (this.players[next].bankrupt);
    this.current = next;
    this.beginTurn();
  };

  Game.prototype.roll = function () {
    if (this.phase !== 'roll' && this.phase !== 'jail') return null;
    var p = this.cur();
    var d1 = rand6(), d2 = rand6();
    this.dice = [d1, d2];
    var doubles = (d1 === d2);
    var sum = d1 + d2;
    this.log('msgRolled', { name: p.name, d1: d1, d2: d2, sum: sum });

    if (this.phase === 'jail') return this.jailRollOutcome(doubles, sum);

    if (doubles) {
      this.doublesCount++;
      if (this.doublesCount >= 3) {
        this.log('msgThreeDoubles', { name: p.name });
        this.sendToJail(p, false);
        this.endTurn();
        return { d1: d1, d2: d2 };
      }
      this.log('msgDoubles', { name: p.name });
      this.pendingReroll = true;
    } else {
      this.doublesCount = 0;
      this.pendingReroll = false;
    }
    this.moveForward(p, sum);
    this.settle(p, {});
    return { d1: d1, d2: d2 };
  };

  Game.prototype.jailRollOutcome = function (doubles, sum) {
    var p = this.cur();
    if (doubles) {
      p.inJail = false;
      p.jailTurns = 0;
      this.log('msgJailDoubles', { name: p.name });
      this.pendingReroll = false; // no extra roll after leaving jail via doubles
      this.moveForward(p, sum);
      this.settle(p, {});
      return;
    }
    p.jailTurns++;
    if (p.jailTurns >= 3) {
      this.log('msgJailThirdFail', { name: p.name });
      this.pay(p, null, 50, 'msgJailPaid');
      if (this.phase === 'over' || p.bankrupt) return;
      p.inJail = false;
      p.jailTurns = 0;
      this.pendingReroll = false;
      this.moveForward(p, sum);
      this.settle(p, {});
      return;
    }
    this.log('msgJailFail', { name: p.name, n: p.jailTurns });
    this.endTurn();
  };

  Game.prototype.jailPay = function () {
    if (this.phase !== 'jail') return;
    var p = this.cur();
    this.pay(p, null, 50, 'msgJailPaid');
    if (this.phase === 'over' || p.bankrupt) return;
    p.inJail = false;
    p.jailTurns = 0;
    this.phase = 'roll';
  };

  Game.prototype.jailUseCard = function () {
    if (this.phase !== 'jail') return false;
    var p = this.cur();
    if (!p.gojf.length) return false;
    var card = p.gojf.shift();
    if (card.deck === 'chance') this.chanceDeck.push(card.card);
    else this.chestDeck.push(card.card);
    p.inJail = false;
    p.jailTurns = 0;
    this.log('msgJailCard', { name: p.name });
    this.phase = 'roll';
    return true;
  };

  // ---------- landing resolution ----------

  Game.prototype.settle = function (p, opts) {
    if (this.phase === 'over') return;
    var idx = p.pos;
    var s = DATA.SPACES[idx];
    var st = this.props[idx];
    var self = this;

    switch (s.type) {
      case 'go':
      case 'freeparking':
        if (s.type === 'freeparking') this.log('msgFreeParking', { name: p.name });
        this.finishAction();
        break;

      case 'jail':
        this.log('msgJailVisit', { name: p.name });
        this.finishAction();
        break;

      case 'gotojail':
        this.sendToJail(p, false);
        this.endTurn();
        break;

      case 'tax':
        this.pay(p, null, s.amount, s.kind === 'income' ? 'msgTaxIncome' : 'msgTaxLuxury');
        this.finishAction();
        break;

      case 'street':
      case 'railroad':
      case 'utility':
        if (st.owner === null) {
          if (p.cash >= s.price) {
            this.phase = 'buy';
            this.buyIdx = idx;
          } else {
            this.log('msgCantAfford', { name: p.name, prop: this.spaceName(s), price: s.price });
            this.finishAction();
          }
        } else if (st.owner === p.id) {
          this.log('msgOwnProperty', { name: p.name });
          this.finishAction();
        } else {
          if (st.mortgaged) {
            this.log('msgRentMortgaged', { prop: this.spaceName(s) });
            this.finishAction();
            break;
          }
          var rent;
          var owner = this.players[st.owner];
          if (opts.doubleRent) {
            rent = this.rentFor(idx) * 2;
          } else if (opts.utilityTenX) {
            var ud1 = rand6(), ud2 = rand6();
            this.dice = [ud1, ud2];
            rent = (ud1 + ud2) * 10;
          } else {
            rent = this.rentFor(idx);
          }
          this.pay(p, owner, rent, 'msgPaidRent', {
            name: p.name, to: owner.name, rent: rent, prop: this.spaceName(s)
          });
          this.finishAction();
        }
        break;

      case 'chance':
        this.drawCard('chance', p, opts);
        break;

      case 'chest':
        this.drawCard('chest', p, opts);
        break;

      default:
        this.finishAction();
    }
  };

  // Decide what happens after a landing/card effect that did not end the turn.
  Game.prototype.finishAction = function () {
    if (this.phase === 'over') return;
    var p = this.cur();
    if (p.bankrupt || p.inJail) { this.endTurn(); return; }
    if (this.pendingReroll) {
      this.pendingReroll = false;
      this.phase = 'roll';
      return;
    }
    this.endTurn();
  };

  Game.prototype.drawCard = function (deckName, p, opts) {
    var deck = deckName === 'chance' ? this.chanceDeck : this.chestDeck;
    var card = deck.shift();
    this.logCard(deckName, card);
    if (card.effect.type === 'gojf') {
      // card leaves the deck; it is held by the player until used
      p.gojf.push({ deck: deckName, card: card });
      this.applyEffect(card, p, opts || {});
      return;
    }
    deck.push(card);
    this.applyEffect(card, p, opts || {});
  };

  Game.prototype.applyEffect = function (card, p, opts) {
    var e = card.effect;
    var self = this;

    switch (e.type) {
      case 'moveTo': {
        var steps = (e.pos - p.pos + 40) % 40;
        if (steps === 0) steps = 40; // full loop if already there (never really happens)
        this.moveForward(p, steps);
        this.settle(p, opts || {});
        break;
      }
      case 'back3':
        this.moveBackward(p, 3);
        this.settle(p, {});
        break;
      case 'gotojail':
        this.sendToJail(p, true);
        this.endTurn();
        break;
      case 'money':
        if (e.amount >= 0) {
          this.grant(p, e.amount);
        } else {
          this.pay(p, null, -e.amount, 'msgCardPay', { name: p.name, amount: -e.amount });
        }
        this.finishAction();
        break;
      case 'nearestRR': {
        var rr = [5, 15, 25, 35];
        var target = rr.filter(function (x) { return x > p.pos; })[0];
        if (target === undefined) target = rr[0];
        var steps = (target - p.pos + 40) % 40;
        this.moveForward(p, steps);
        this.settle(p, { doubleRent: true });
        break;
      }
      case 'nearestUtility': {
        var ut = [12, 28];
        var t2 = ut.filter(function (x) { return x > p.pos; })[0];
        if (t2 === undefined) t2 = ut[0];
        var st2 = (t2 - p.pos + 40) % 40;
        this.moveForward(p, st2);
        this.settle(p, { utilityTenX: true });
        break;
      }
      case 'repairs': {
        var total = 0;
        Object.keys(this.props).forEach(function (k) {
          var idx = parseInt(k, 10);
          var st = self.props[idx];
          if (st.owner !== p.id) return;
          if (st.houses === 5) total += e.hotel;
          else total += st.houses * e.house;
        });
        if (total > 0) this.pay(p, null, total, 'msgCardPay', { name: p.name, amount: total });
        this.finishAction();
        break;
      }
      case 'payEach': {
        var others = this.alive().filter(function (x) { return x.id !== p.id; });
        others.forEach(function (o) {
          if (p.bankrupt || self.phase === 'over') return;
          self.pay(p, o, e.amount, 'msgCardPayTo', { name: p.name, to: o.name, amount: e.amount });
        });
        this.finishAction();
        break;
      }
      case 'collectFromEach': {
        var others2 = this.alive().filter(function (x) { return x.id !== p.id; });
        others2.forEach(function (o) {
          if (self.phase === 'over') return;
          self.pay(o, p, e.amount, 'msgCardPayTo', { name: o.name, to: p.name, amount: e.amount });
        });
        this.finishAction();
        break;
      }
      case 'gojf':
        // handled in drawCard
        this.finishAction();
        break;
      default:
        this.finishAction();
    }
  };

  // ---------- player decisions ----------

  Game.prototype.buy = function () {
    if (this.phase !== 'buy') return false;
    var p = this.cur();
    var idx = this.buyIdx;
    var s = DATA.SPACES[idx];
    if (!s || !s.price || p.cash < s.price) return false;
    p.cash -= s.price;
    this.props[idx].owner = p.id;
    this.log('msgBought', { name: p.name, prop: this.spaceName(s), price: s.price });
    this.phase = null;
    this.buyIdx = null;
    this.finishAction();
    return true;
  };

  Game.prototype.passBuy = function () {
    if (this.phase !== 'buy') return false;
    var s = DATA.SPACES[this.buyIdx];
    this.log('msgPassedBuy', { name: this.cur().name, prop: this.spaceName(s) });
    this.phase = null;
    this.buyIdx = null;
    this.finishAction();
    return true;
  };

  // ---------- property management ----------

  Game.prototype.build = function (idx) {
    var p = this.cur(), st = this.props[idx], s = DATA.SPACES[idx];
    var self = this;
    function fail(why) { return { ok: false, why: why }; }
    if (!s || s.type !== 'street') return fail('errNotOwner');
    if (st.owner !== p.id) return fail('errNotOwner');
    if (!this.ownsGroup(p.id, s.group)) return fail('errNeedSet');
    var groupIdx = DATA.spacesOfGroup(s.group);
    var anyMortgaged = groupIdx.some(function (g) { return self.props[g].mortgaged; });
    if (anyMortgaged) return fail('errMortgagedGroup');
    var anyHotel = groupIdx.some(function (g) { return self.props[g].houses === 5; });
    if (anyHotel) return fail('errMax');
    var counts = groupIdx.map(function (g) { return self.props[g].houses; });
    var min = Math.min.apply(null, counts);
    if (self.props[idx].houses !== min) return fail('errUneven');
    if (p.cash < s.houseCost) return fail('errNoMoney');
    p.cash -= s.houseCost;
    st.houses++;
    this.log(st.houses === 5 ? 'msgHotelBuilt' : 'msgBuilt', { name: p.name, prop: this.spaceName(s) });
    return { ok: true };
  };

  Game.prototype.sellHouse = function (idx) {
    var p = this.cur(), st = this.props[idx], s = DATA.SPACES[idx];
    var self = this;
    function fail(why) { return { ok: false, why: why }; }
    if (!s || s.type !== 'street') return fail('errNotOwner');
    if (st.owner !== p.id) return fail('errNotOwner');
    if (st.houses <= 0) return fail('errNothingToSell');
    var groupIdx = DATA.spacesOfGroup(s.group);
    var counts = groupIdx.map(function (g) { return self.props[g].houses; });
    var max = Math.max.apply(null, counts);
    if (st.houses !== max) return fail('errSellUneven');
    var refund = Math.floor(s.houseCost / 2);
    st.houses--;
    p.cash += refund;
    this.log('msgHouseSold', { name: p.name, prop: this.spaceName(s), amount: refund });
    return { ok: true };
  };

  Game.prototype.mortgage = function (idx) {
    var p = this.cur(), st = this.props[idx], s = DATA.SPACES[idx];
    var self = this;
    function fail(why) { return { ok: false, why: why }; }
    if (!st || st.owner !== p.id) return fail('errNotOwner');
    if (st.mortgaged) return fail('errAlreadyMortgaged');
    if (st.houses > 0) return fail('errMortgaged');
    if (s.type === 'street') {
      var hasBuildings = DATA.spacesOfGroup(s.group).some(function (g) { return self.props[g].houses > 0; });
      if (hasBuildings) return fail('errMortgaged');
    }
    var amount = Math.floor(s.price / 2);
    st.mortgaged = true;
    p.cash += amount;
    this.log('msgMortgaged', { name: p.name, prop: this.spaceName(s), amount: amount });
    return { ok: true };
  };

  Game.prototype.unmortgage = function (idx) {
    var p = this.cur(), st = this.props[idx], s = DATA.SPACES[idx];
    function fail(why) { return { ok: false, why: why }; }
    if (!st || st.owner !== p.id) return fail('errNotOwner');
    if (!st.mortgaged) return fail('errNotMortgaged');
    var cost = Math.ceil((s.price / 2) * 1.1);
    if (p.cash < cost) return fail('errUnmortgageMoney');
    p.cash -= cost;
    st.mortgaged = false;
    this.log('msgUnmortgaged', { name: p.name, prop: this.spaceName(s), amount: cost });
    return { ok: true };
  };

  // ---------- trading (anti-stalemate) ----------

  Game.prototype.botTrade = function () {
    var p = this.cur();
    if (!p.isBot || p.bankrupt || this.phase === 'over') return 'done';
    var self = this;
    var groupNames = ['brown', 'lightblue', 'pink', 'orange', 'red', 'yellow', 'green', 'darkblue'];
    for (var gi = 0; gi < groupNames.length; gi++) {
      var gIdx = DATA.spacesOfGroup(groupNames[gi]);
      var mine = gIdx.filter(function (i) { return self.props[i].owner === p.id && !self.props[i].mortgaged; });
      if (mine.length === 0 || mine.length === gIdx.length) continue; // no interest / already complete
      for (var mi = 0; mi < gIdx.length; mi++) {
        var idx = gIdx[mi];
        var st = self.props[idx];
        // Never trade a property that still has buildings or is mortgaged:
        // buildings would otherwise be left behind with no compensation.
        if (st.owner === null || st.owner === p.id || st.mortgaged || st.houses > 0) continue;
        var seller = this.players[st.owner];
        var price = DATA.SPACES[idx].price * 2;
        if (seller.isBot) {
          if (p.cash - price < 300) continue;
          p.cash -= price;
          seller.cash += price;
          st.owner = p.id;
          this.log('msgTrade', { name: p.name, to: seller.name, prop: this.spaceName(DATA.SPACES[idx]), price: price });
          return 'done'; // at most one trade per turn
        } else {
          if (this.declinedTrades[idx]) continue;
          if (p.cash - price < 100) continue;
          this.pendingOffer = { from: p.id, idx: idx, price: price };
          this.log('msgTradeOffer', { name: p.name, prop: this.spaceName(DATA.SPACES[idx]), price: price });
          return 'offer';
        }
      }
    }
    return 'done';
  };

  Game.prototype.resolveOffer = function (accept) {
    if (!this.pendingOffer) return;
    var o = this.pendingOffer;
    this.pendingOffer = null;
    var buyer = this.players[o.from];
    var st = this.props[o.idx];
    var seller = st.owner !== null ? this.players[st.owner] : null;
    if (accept && seller && !seller.isBot && !seller.bankrupt && buyer.cash >= o.price) {
      // Safety net: a traded property must never keep buildings it is not
      // compensated for. (Trades normally exclude built properties already.)
      this.clearBuildingsForTrade(o.idx, seller);
      buyer.cash -= o.price;
      seller.cash += o.price;
      st.owner = buyer.id;
      this.log('msgTradeAccepted', {
        name: buyer.name, to: seller.name, prop: this.spaceName(DATA.SPACES[o.idx]), price: o.price
      });
    } else if (!accept) {
      this.declinedTrades[o.idx] = true;
      this.log('msgTradeDeclined', { name: seller ? seller.name : '?', prop: this.spaceName(DATA.SPACES[o.idx]) });
    }
  };

  // Sell any buildings on a property back to the bank and credit the seller,
  // so a property that changes hands never keeps uncompensated houses.
  Game.prototype.clearBuildingsForTrade = function (idx, seller) {
    var st = this.props[idx];
    if (!st || st.houses <= 0 || !seller) return 0;
    var s = DATA.SPACES[idx];
    var refund = Math.floor(s.houseCost / 2) * st.houses;
    seller.cash += refund;
    st.houses = 0;
    return refund;
  };

  // A human proposes to buy a property owned by another player, at the trade
  // premium (2x the printed price — the same rate computer players use).
  // Bot sellers answer immediately; human sellers get a pending offer.
  // Returns { ok:false, why } on refusal, or { ok:true, pending|accepted }.
  Game.prototype.proposeBuy = function (idx) {
    var st = this.props[idx];
    var s = DATA.SPACES[idx];
    if (!st || !s || !s.price) return { ok: false, why: 'errNotProperty' };
    if (this.phase === 'over') return { ok: false, why: 'errGameOver' };
    var buyer = this.cur();
    if (!buyer || buyer.isBot || buyer.bankrupt) return { ok: false, why: 'errNotYourTurn' };
    if (st.owner === null) return { ok: false, why: 'errUnowned' };
    if (st.owner === buyer.id) return { ok: false, why: 'errOwnProperty' };
    var seller = this.players[st.owner];
    if (!seller || seller.bankrupt) return { ok: false, why: 'errUnowned' };
    if (st.houses > 0) return { ok: false, why: 'errTradeHasHouses' };
    if (st.mortgaged) return { ok: false, why: 'errTradeMortgaged' };
    var price = s.price * 2;
    if (buyer.cash < price) return { ok: false, why: 'errNoMoney' };

    if (!seller.isBot) {
      // Human seller: wait for their accept/decline through the offer dialog.
      this.pendingOffer = { from: buyer.id, idx: idx, price: price };
      this.log('msgTradeOffer', { name: buyer.name, prop: this.spaceName(s), price: price });
      return { ok: true, pending: true };
    }

    // Bot seller accepts a full-premium offer on the spot.
    buyer.cash -= price;
    seller.cash += price;
    st.owner = buyer.id;
    this.log('msgTradeAccepted', { name: buyer.name, to: seller.name, prop: this.spaceName(s), price: price });
    return { ok: true, accepted: true };
  };

  // ---------- endgame safety net ----------

  Game.prototype.netWorth = function (p) {
    var self = this;
    var worth = p.cash;
    Object.keys(this.props).forEach(function (k) {
      var idx = parseInt(k, 10);
      var st = self.props[idx];
      if (st.owner !== p.id) return;
      var s = DATA.SPACES[idx];
      worth += st.mortgaged ? Math.floor(s.price / 2) : s.price;
      worth += st.houses * s.houseCost;
    });
    return worth;
  };

  Game.prototype.endByWealth = function () {
    var best = null;
    this.alive().forEach(function (p) {
      var w = this.netWorth(p);
      if (!best || w > best.w) best = { p: p, w: w };
    }, this);
    if (!best) return;
    this.phase = 'over';
    this.winner = best.p;
    this.log('msgTimeUp', {});
    this.log('msgWin', { name: best.p.name });
  };

  // ---------- bot AI ----------

  Game.prototype.botDecide = function () {
    var p = this.cur();
    if (this.phase === 'jail') {
      if (p.gojf.length) return { action: 'gojf' };
      if (p.cash >= 200) return { action: 'pay' };
      return { action: 'roll' };
    }
    if (this.phase === 'roll') return { action: 'roll' };
    if (this.phase === 'buy') {
      var s = DATA.SPACES[this.buyIdx];
      var reserve = 60;
      // buy if comfortable, or if it completes a set they already own parts of
      var wants = p.cash - s.price >= reserve;
      if (!wants && s.type === 'street') {
        var self = this;
        var ownedInGroup = DATA.spacesOfGroup(s.group).filter(function (g) {
          return self.props[g].owner === p.id;
        }).length;
        var total = DATA.spacesOfGroup(s.group).length;
        if (ownedInGroup === total - 1 && p.cash >= s.price) wants = true;
      }
      return { action: wants ? 'buy' : 'pass' };
    }
    return { action: 'wait' };
  };

  // Bot builds houses before rolling (called by UI at turn start).
  Game.prototype.botBuild = function () {
    var p = this.cur();
    var self = this;
    var built = 0;
    var guard = 0;
    while (guard++ < 40) {
      var options = Object.keys(this.props).map(function (k) { return parseInt(k, 10); })
        .filter(function (idx) {
          var s = DATA.SPACES[idx];
          return s.type === 'street' && self.props[idx].owner === p.id;
        });
      var best = null;
      options.forEach(function (idx) {
        var res = self.build(idx);
        if (res.ok) {
          if (!best) best = idx; // build() already applied; keep first success
        }
      });
      if (!best) break;
      built++;
      if (p.cash < 300) break; // keep a reserve
    }
    return built;
  };

  root.MonopolyGame = Game;
  if (typeof module !== 'undefined' && module.exports) module.exports = Game;
})(typeof window !== 'undefined' ? window : globalThis);