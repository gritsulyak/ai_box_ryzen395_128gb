/* Monopoly classic — UI layer: rendering, touch input, modals, bot driver */
(function () {
  'use strict';

  var DATA = window.MONOPOLY_DATA;
  var I18N = window.I18N;
  var Game = window.MonopolyGame;

  var game = null;
  var botTimer = null;
  var botBuiltTurn = -1;
  var lastBannerCardId = null;
  var openModalIdx = null;

  var $ = function (id) { return document.getElementById(id); };

  var DICE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

  // ---------- language ----------

  function detectLang() {
    var saved = null;
    try { saved = localStorage.getItem('monopoly_lang'); } catch (e) { /* ignore */ }
    if (saved === 'ru' || saved === 'en') return saved;
    var nav = (navigator.language || 'en').toLowerCase();
    return nav.indexOf('ru') === 0 ? 'ru' : 'en';
  }

  function applyLang(lang) {
    I18N.set(lang);
    try { localStorage.setItem('monopoly_lang', lang); } catch (e) { /* ignore */ }
    document.documentElement.lang = lang;
    $('btnRu').classList.toggle('active', lang === 'ru');
    $('btnEn').classList.toggle('active', lang === 'en');
    renderStaticTexts();
    renderAll();
    if (game && game.pendingOffer) showOffer();
    if (openModalIdx !== null) openSpaceModal(openModalIdx, true);
    if (!$('help').hidden) showHelp();
  }

  function renderStaticTexts() {
    $('appTitle').textContent = I18N.t('appTitle');
    $('appSubtitle').textContent = I18N.t('subtitle');
    $('btnNewGame').textContent = I18N.t('newGame');
    $('btnRules').textContent = I18N.t('rules');
    $('btnHelp').textContent = I18N.t('help');
    $('helpTitle').textContent = I18N.t('helpTitle');
    $('btnHelpOk').textContent = I18N.t('gotIt');
    $('setupTitle').textContent = I18N.t('setupTitle');
    $('playerCountLabel').textContent = I18N.t('playerCount');
    $('btnStart').textContent = I18N.t('start');
    $('tapHint').textContent = I18N.t('tapHint');
    document.title = I18N.t('appTitle') + ' — ' + I18N.t('subtitle');
    renderSetupRows();
  }

  // ---------- board geometry ----------

  function gridPos(i) {
    if (i === 0) return { r: 11, c: 11 };
    if (i < 10) return { r: 11, c: 11 - i };
    if (i === 10) return { r: 11, c: 1 };
    if (i < 20) return { r: 11 - (i - 10), c: 1 };
    if (i === 20) return { r: 1, c: 1 };
    if (i < 30) return { r: 1, c: i - 20 + 1 };
    if (i === 30) return { r: 1, c: 11 };
    return { r: 1 + (i - 30), c: 11 };
  }

  function bandSide(i) {
    if (i >= 1 && i <= 9) return 'top';
    if (i >= 11 && i <= 19) return 'right';
    if (i >= 21 && i <= 29) return 'bottom';
    if (i >= 31 && i <= 39) return 'left';
    return null;
  }

  var spaceEls = {};

  function buildBoard() {
    var board = $('board');
    board.innerHTML = '';
    spaceEls = {};

    for (var i = 0; i < 40; i++) {
      var pos = gridPos(i);
      var el = document.createElement('div');
      var s = DATA.SPACES[i];
      el.className = 'space';
      el.style.gridRow = pos.r;
      el.style.gridColumn = pos.c;
      el.dataset.i = i;

      var side = bandSide(i);
      if (side) el.classList.add('side-' + side);
      if (i === 0 || i === 10 || i === 20 || i === 30) el.classList.add('corner');

      var html = '';
      if (s.type === 'street') {
        html += '<div class="band" style="background:' + DATA.GROUPS[s.group].color + '"></div>';
      }
      html += '<div class="s-body"></div>';
      html += '<div class="s-tokens"></div>';
      el.innerHTML = html;

      el.addEventListener('click', (function (idx) {
        return function () { openSpaceModal(idx); };
      })(i));

      board.appendChild(el);
      spaceEls[i] = el;
    }

    // center
    var center = document.createElement('div');
    center.className = 'center';
    center.style.gridRow = '2 / 11';
    center.style.gridColumn = '2 / 11';
    center.innerHTML =
      '<div class="c-logo">' + I18N.t('appTitle').toUpperCase() + '</div>' +
      '<div class="c-sub">' + I18N.t('subtitle') + '</div>' +
      '<div class="c-dice"><span id="dice1" class="die">⚀</span><span id="dice2" class="die">⚀</span></div>' +
      '<div class="c-sum" id="diceSum"></div>' +
      '<div class="c-turn" id="turnBanner"></div>' +
      '<div class="c-card" id="cardBanner" hidden></div>';
    board.appendChild(center);
  }

  function spaceIcon(s) {
    switch (s.type) {
      case 'go': return '💰';
      case 'jail': return '🚔';
      case 'freeparking': return '🅿️';
      case 'gotojail': return '👮';
      case 'chance': return '❓';
      case 'chest': return '🧰';
      case 'tax': return s.kind === 'income' ? '🧾' : '💎';
      case 'railroad': return '🚂';
      case 'utility': return s.i === 12 ? '💡' : '🚰';
      default: return '';
    }
  }

  function cornerCaption(s) {
    switch (s.type) {
      case 'go': return I18N.t('goText');
      case 'jail': return I18N.t('jailVisiting');
      case 'freeparking': return I18N.t('freeparkingText');
      case 'gotojail': return I18N.t('goToJailText');
      case 'tax': return s.kind === 'income' ? I18N.t('taxIncomeText') : I18N.t('taxLuxuryText');
      default: return '';
    }
  }

  function shortName(s) {
    var n = s.name ? (s.name[I18N.lang] || s.name.en) : '';
    if (s.type === 'chance') return I18N.t('chanceShort');
    if (s.type === 'chest') return I18N.t('chestShort');
    return n;
  }

  function renderSquare(i) {
    var el = spaceEls[i];
    if (!el) return;
    var s = DATA.SPACES[i];
    var st = game ? game.props[i] : null;
    var body = el.querySelector('.s-body');
    var tokensEl = el.querySelector('.s-tokens');

    var html = '';
    if (s.type === 'street' || s.type === 'railroad' || s.type === 'utility') {
      html += '<div class="s-name">' + shortName(s) + '</div>';
      html += '<div class="s-price">$' + s.price + '</div>';
      if (st && st.houses > 0) {
        html += '<div class="s-build">' +
          (st.houses === 5 ? '<span class="hotel"></span>'
            : new Array(st.houses + 1).join('<span class="house"></span>')) +
          '</div>';
      }
    } else if (s.type === 'chance' || s.type === 'chest') {
      html += '<div class="s-icon">' + spaceIcon(s) + '</div>';
      html += '<div class="s-label">' + (s.type === 'chance' ? I18N.t('chanceShort') : I18N.t('chestShort')) + '</div>';
    } else if (s.type === 'go') {
      html += '<div class="s-icon big">💰</div>';
      html += '<div class="s-corner-name">' + shortName(s) + '</div>';
      html += '<div class="s-corner-sub">' + I18N.t('goText') + '</div>';
    } else if (s.type === 'tax' || s.type === 'gotojail' || s.type === 'freeparking' || s.type === 'jail') {
      html += '<div class="s-icon">' + spaceIcon(s) + '</div>';
      html += '<div class="s-corner-name">' + shortName(s) + '</div>';
      var cap = cornerCaption(s);
      if (cap) html += '<div class="s-corner-sub">' + cap + '</div>';
    } else {
      html += '<div class="s-name">' + shortName(s) + '</div>';
    }
    body.innerHTML = html;

    // owner ring
    el.classList.remove('owned');
    el.style.removeProperty('--oc');
    if (st && st.owner !== null && st.owner !== undefined) {
      el.classList.add('owned');
      el.style.setProperty('--oc', game.players[st.owner].color);
    }
    el.classList.toggle('mortgaged', !!(st && st.mortgaged));
    el.classList.toggle('buy-target', !!(game && game.phase === 'buy' && game.buyIdx === i));

    // tokens
    tokensEl.innerHTML = '';
    if (game) {
      game.players.forEach(function (p) {
        if (p.bankrupt || p.pos !== i) return;
        var t = document.createElement('span');
        t.className = 'token';
        t.textContent = p.token;
        if (game.cur() === p && game.phase !== 'over') t.classList.add('active-token');
        tokensEl.appendChild(t);
      });
    }
  }

  function renderBoard() {
    for (var i = 0; i < 40; i++) renderSquare(i);
    var c = document.querySelector('.c-logo');
    if (c) {
      c.textContent = I18N.t('appTitle').toUpperCase();
      document.querySelector('.c-sub').textContent = I18N.t('subtitle');
    }
    renderCenter();
  }

  function renderCenter() {
    if (!game) return;
    var d1 = $('dice1'), d2 = $('dice2'), sum = $('diceSum');
    if (game.dice[0]) {
      d1.textContent = DICE_FACES[game.dice[0] - 1];
      d2.textContent = DICE_FACES[game.dice[1] - 1];
      sum.textContent = I18N.t('sum') + ': ' + (game.dice[0] + game.dice[1]);
    } else {
      d1.textContent = '⚀';
      d2.textContent = '⚀';
      sum.textContent = '';
    }
    var banner = $('turnBanner');
    if (game.phase === 'over') {
      banner.textContent = I18N.t('msgWin', { name: game.winner.name });
      banner.classList.add('win');
    } else {
      var p = game.cur();
      banner.textContent = I18N.t('turnOf', { name: p.name }) + (p.isBot ? ' 🤖' : '');
      banner.classList.remove('win');
    }
  }

  // ---------- players panel ----------

  function renderPlayers() {
    var wrap = $('players');
    wrap.innerHTML = '';
    if (!game) return;
    game.players.forEach(function (p) {
      var card = document.createElement('div');
      card.className = 'player-card';
      if (game.cur() === p && game.phase !== 'over') card.classList.add('active');
      if (p.bankrupt) card.classList.add('bankrupt');
      card.style.setProperty('--pc', p.color);

      var head = document.createElement('div');
      head.className = 'p-head';
      head.innerHTML =
        '<span class="p-token">' + p.token + '</span>' +
        '<span class="p-name"></span>' +
        (p.isBot ? '<span class="p-bot">🤖</span>' : '') +
        '<span class="p-cash">$' + p.cash.toLocaleString(I18N.lang === 'ru' ? 'ru-RU' : 'en-US') + '</span>';
      head.querySelector('.p-name').textContent = p.name;
      card.appendChild(head);

      var badges = document.createElement('div');
      badges.className = 'p-badges';
      if (p.inJail && !p.bankrupt) badges.innerHTML += '<span class="badge jail">⛓ ' + I18N.t('inJailBadge') + '</span>';
      if (p.gojf.length) badges.innerHTML += '<span class="badge gojf">' + I18N.t('gojfBadge', { n: p.gojf.length }) + '</span>';
      if (p.bankrupt) badges.innerHTML += '<span class="badge out">' + I18N.t('bankruptBadge') + '</span>';
      if (badges.innerHTML) card.appendChild(badges);

      // property chips
      var chips = document.createElement('div');
      chips.className = 'p-chips';
      var owned = Object.keys(game.props).map(function (k) { return parseInt(k, 10); })
        .filter(function (idx) { return game.props[idx].owner === p.id; })
        .sort(function (a, b) { return a - b; });
      owned.forEach(function (idx) {
        var s = DATA.SPACES[idx];
        var st = game.props[idx];
        var chip = document.createElement('button');
        chip.className = 'chip';
        chip.type = 'button';
        var color = s.type === 'street' ? DATA.GROUPS[s.group].color
          : s.type === 'railroad' ? '#555' : '#888';
        chip.style.background = color;
        chip.title = shortName(s);
        var label = s.type === 'street' ? '' : (s.type === 'railroad' ? '🚂' : (s.i === 12 ? '💡' : '🚰'));
        var houses = st.houses === 5 ? 'H' : (st.houses > 0 ? String(st.houses) : '');
        chip.innerHTML = '<span class="chip-label">' + label + '</span>' +
          (houses ? '<span class="chip-houses">' + houses + '</span>' : '') +
          (st.mortgaged ? '<span class="chip-z">z</span>' : '');
        chip.addEventListener('click', function () { openSpaceModal(idx); });
        chips.appendChild(chip);
      });
      if (owned.length) card.appendChild(chips);

      wrap.appendChild(card);
    });
  }

  // ---------- controls ----------

  function btn(text, cls, onClick, disabled) {
    var b = document.createElement('button');
    b.className = 'btn ' + (cls || '');
    b.type = 'button';
    b.textContent = text;
    b.disabled = !!disabled;
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }

  function renderControls() {
    var wrap = $('controls');
    wrap.innerHTML = '';
    if (!game) return;

    if (game.phase === 'over') {
      var win = document.createElement('div');
      win.className = 'win-banner';
      win.textContent = I18N.t('msgWin', { name: game.winner.name });
      wrap.appendChild(win);
      wrap.appendChild(btn(I18N.t('playAgain'), 'primary', showSetup));
      return;
    }

    var p = game.cur();
    if (p.isBot) {
      var t = document.createElement('div');
      t.className = 'bot-thinking';
      t.textContent = I18N.t('botThinking');
      wrap.appendChild(t);
      return;
    }

    if (game.phase === 'roll') {
      var label = game.doublesCount > 0 ? I18N.t('rollAgain') : I18N.t('roll');
      wrap.appendChild(btn(label, 'primary big-btn', function () {
        game.roll();
        sync();
      }));
    } else if (game.phase === 'jail') {
      wrap.appendChild(btn(I18N.t('payJail'), '', function () {
        game.jailPay();
        sync();
      }, p.cash < 50 && !canLiquidateTo(p, 50)));
      wrap.appendChild(btn(I18N.t('rollDoubles'), 'primary', function () {
        game.roll();
        sync();
      }));
      if (p.gojf.length) {
        wrap.appendChild(btn(I18N.t('useGojf'), '', function () {
          game.jailUseCard();
          sync();
        }));
      }
    } else if (game.phase === 'buy') {
      var s = DATA.SPACES[game.buyIdx];
      wrap.appendChild(btn(I18N.t('buy') + ' — $' + s.price + ' · ' + shortName(s), 'primary big-btn', function () {
        game.buy();
        sync();
      }));
      wrap.appendChild(btn(I18N.t('pass'), '', function () {
        game.passBuy();
        sync();
      }));
    }
  }

  function canLiquidateTo(p, need) {
    // rough check: any unmortgaged property or house owned?
    return Object.keys(game.props).some(function (k) {
      var idx = parseInt(k, 10);
      var st = game.props[idx];
      if (st.owner !== p.id) return false;
      if (st.houses > 0) return true;
      return !st.mortgaged;
    });
  }

  // ---------- log ----------

  function renderLog() {
    var wrap = $('log');
    wrap.innerHTML = '';
    if (!game) return;
    game.logEntries.forEach(function (entry, n) {
      var div = document.createElement('div');
      div.className = 'log-entry';
      if (entry.card) {
        var deckName = entry.card.deck;
        var text = entry.card.card.text[I18N.lang] || entry.card.card.text.en;
        div.classList.add(deckName === 'chance' ? 'log-chance' : 'log-chest');
        div.innerHTML = '<span class="log-card-tag">' +
          (deckName === 'chance' ? I18N.t('chance') : I18N.t('chest')) + '</span> ' + escapeHtml(text);
        if (n === game.logEntries.length - 1 && entry.card.card.id !== lastBannerCardId) {
          showCardBanner(deckName, text);
          lastBannerCardId = entry.card.card.id;
        }
      } else {
        div.textContent = I18N.t(entry.key, entry.params);
      }
      wrap.appendChild(div);
    });
    wrap.scrollTop = wrap.scrollHeight;
  }

  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function showCardBanner(deckName, text) {
    var b = $('cardBanner');
    if (!b) return;
    b.hidden = false;
    b.className = 'c-card ' + (deckName === 'chance' ? 'card-chance' : 'card-chest');
    b.innerHTML = '<div class="cb-tag">' +
      (deckName === 'chance' ? I18N.t('chanceShort') : I18N.t('chestShort')) + '</div>' +
      '<div class="cb-text">' + escapeHtml(text) + '</div>';
    clearTimeout(showCardBanner._t);
    showCardBanner._t = setTimeout(function () { b.hidden = true; }, 4000);
  }

  // ---------- property modal ----------

  function rentRowsHtml(s) {
    var rows = '';
    function row(label, value) {
      return '<tr><td>' + label + '</td><td class="num">$' + value.toLocaleString('en-US') + '</td></tr>';
    }
    if (s.type === 'street') {
      rows += row(I18N.t('rent'), s.rent[0]);
      rows += row(I18N.t('rentFullSet'), s.rent[0] * 2);
      for (var h = 1; h <= 4; h++) rows += row(I18N.t('rent' + h), s.rent[h]);
      rows += row(I18N.t('rentHotel'), s.rent[5]);
    } else if (s.type === 'railroad') {
      for (var r = 1; r <= 4; r++) rows += row(I18N.t('rentRR' + r), DATA.RAILROAD_RENT[r - 1]);
    } else if (s.type === 'utility') {
      rows += row('', I18N.t('rentUtil1'));
      rows += row('', I18N.t('rentUtil2'));
    }
    return rows;
  }

  function openSpaceModal(idx, keepOpen) {
    openModalIdx = idx;
    var s = DATA.SPACES[idx];
    var st = game ? game.props[idx] : null;
    var modal = $('modal');
    var content = $('modalContent');

    var html = '<div class="m-head">';
    if (s.type === 'street') {
      html += '<div class="m-band" style="background:' + DATA.GROUPS[s.group].color + '"></div>';
    }
    html += '<div class="m-title">' + escapeHtml(shortName(s) || s.name.en) + '</div>';
    html += '<button class="m-close" type="button">✕</button></div>';

    if (s.type === 'street' || s.type === 'railroad' || s.type === 'utility') {
      html += '<table class="m-table"><tbody>';
      html += '<tr><td>' + I18N.t('price') + '</td><td class="num">$' + s.price + '</td></tr>';
      html += rentRowsHtml(s);
      if (s.type === 'street') {
        html += '<tr><td>' + I18N.t('houseCost') + '</td><td class="num">$' + s.houseCost + '</td></tr>';
      }
      html += '<tr><td>' + I18N.t('mortgageValue') + '</td><td class="num">$' + Math.floor(s.price / 2) + '</td></tr>';
      html += '</tbody></table>';

      html += '<div class="m-status">';
      var ownerName = st && st.owner !== null ? game.players[st.owner].name : I18N.t('unowned');
      if (st && st.owner !== null) ownerName = game.players[st.owner].token + ' ' + ownerName;
      html += '<div><b>' + I18N.t('owner') + ':</b> ' + escapeHtml(ownerName) + '</div>';
      if (s.type === 'street') {
        var hw = st.houses === 5 ? I18N.t('hotelWord') : (st.houses > 0 ? I18N.t('houses') + ': ' + st.houses : '—');
        html += '<div><b>' + I18N.t('property') + ':</b> ' + hw + '</div>';
      }
      if (st && st.mortgaged) html += '<div class="m-mortgaged">' + I18N.t('mortgaged') + '</div>';
      html += '</div>';

      // Buy a property owned by another player (only on the human's turn).
      var buyerP = game ? game.cur() : null;
      if (game && buyerP && !buyerP.isBot && !buyerP.bankrupt && game.phase !== 'over' &&
          st && st.owner !== null && st.owner !== buyerP.id) {
        var sellerP = game.players[st.owner];
        var buyPrice = s.price * 2;
        html += '<div class="m-actions">';
        html += '<button class="btn primary" type="button" data-act="buyfrom">' +
          escapeHtml(I18N.t('buyFromOwner', { name: sellerP.name, price: buyPrice })) + '</button>';
        html += '</div>';
      }

      // action buttons — only for the human whose turn it is
      var p = game ? game.cur() : null;
      if (game && p && !p.isBot && st && st.owner === p.id && game.phase !== 'over') {
        html += '<div class="m-actions">';
        if (s.type === 'street') {
          if (st.houses < 5) {
            html += '<button class="btn primary" type="button" data-act="build">' +
              (st.houses === 4 ? I18N.t('buildHotel') : I18N.t('build')) + ' · $' + s.houseCost + '</button>';
          }
          if (st.houses > 0) {
            html += '<button class="btn" type="button" data-act="sell">' + I18N.t('sellHouse') + ' +$' + Math.floor(s.houseCost / 2) + '</button>';
          }
        }
        if (!st.mortgaged) {
          html += '<button class="btn" type="button" data-act="mortgage">' + I18N.t('mortgage') + ' +$' + Math.floor(s.price / 2) + '</button>';
        } else {
          html += '<button class="btn" type="button" data-act="unmortgage">' + I18N.t('unmortgage') + ' −$' + Math.ceil(s.price / 2 * 1.1) + '</button>';
        }
        html += '</div>';
        html += '<div class="m-hint">' + I18N.t('yourPropertyHint') + '</div>';
      }
    } else {
      // non-property space description
      html += '<div class="m-desc">';
      if (s.type === 'go') html += I18N.t('goText') + '. $200.';
      else if (s.type === 'tax') html += I18N.t(s.kind === 'income' ? 'taxIncomeText' : 'taxLuxuryText') + '.';
      else if (s.type === 'gotojail') html += I18N.t('goToJailText') + '.';
      else if (s.type === 'jail') html += I18N.t('jailVisiting') + '.';
      else if (s.type === 'freeparking') html += I18N.t('freeparkingText') + '.';
      else if (s.type === 'chance') html += I18N.t('chance') + ' — ❓';
      else if (s.type === 'chest') html += I18N.t('chest') + ' — 🧰';
      html += '</div>';
    }

    content.innerHTML = html;
    modal.hidden = false;

    content.querySelector('.m-close').addEventListener('click', closeModal);
    content.querySelectorAll('[data-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.dataset.act;
        var res;
        if (act === 'buyfrom') {
          var r = game.proposeBuy(idx);
          if (!r.ok) {
            toast(I18N.t(r.why));
          } else if (r.pending) {
            closeModal();
            showOffer();
          } else if (r.accepted) {
            toast(I18N.t('tradeDone', { prop: shortName(DATA.SPACES[idx]), price: DATA.SPACES[idx].price * 2 }));
          }
          sync();
          if (game.phase !== 'over' && !game.pendingOffer) openSpaceModal(idx, true);
          return;
        }
        if (act === 'build') res = game.build(idx);
        else if (act === 'sell') res = game.sellHouse(idx);
        else if (act === 'mortgage') res = game.mortgage(idx);
        else if (act === 'unmortgage') res = game.unmortgage(idx);
        if (res && !res.ok && res.why) toast(I18N.t(res.why));
        sync();
        if (game.phase !== 'over') openSpaceModal(idx, true);
      });
    });
  }

  function closeModal() {
    $('modal').hidden = true;
    openModalIdx = null;
  }

  // ---------- how-to-play help ----------

  function showHelp() {
    $('helpTitle').textContent = I18N.t('helpTitle');
    $('helpContent').innerHTML = I18N.t('helpText');
    $('btnHelpOk').textContent = I18N.t('gotIt');
    $('help').hidden = false;
  }

  function closeHelp() {
    $('help').hidden = true;
    try { localStorage.setItem('monopoly_seen_help', '1'); } catch (e) { /* ignore */ }
  }

  // ---------- toast ----------

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  // ---------- setup ----------

  var setupPlayers = [
    { name: '', isBot: false },
    { name: '', isBot: true }
  ];

  function renderSetupRows() {
    var wrap = $('setupRows');
    if (!wrap) return;
    wrap.innerHTML = '';
    setupPlayers.forEach(function (cfg, i) {
      var row = document.createElement('div');
      row.className = 'setup-row';
      row.style.setProperty('--pc', DATA.PLAYER_COLORS[i]);

      var token = document.createElement('span');
      token.className = 'setup-token';
      token.textContent = DATA.TOKENS[i];
      row.appendChild(token);

      var input = document.createElement('input');
      input.className = 'setup-name';
      input.type = 'text';
      input.maxLength = 14;
      input.placeholder = I18N.t('namePlaceholder') + ' ' + (i + 1);
      input.value = cfg.name;
      input.addEventListener('input', function () { cfg.name = input.value; });
      row.appendChild(input);

      var sel = document.createElement('select');
      sel.className = 'setup-type';
      sel.innerHTML = '<option value="human">' + I18N.t('typeHuman') + '</option>' +
        '<option value="bot">' + I18N.t('typeBot') + '</option>';
      sel.value = cfg.isBot ? 'bot' : 'human';
      sel.addEventListener('change', function () { cfg.isBot = sel.value === 'bot'; });
      row.appendChild(sel);

      if (i >= 2) {
        var del = document.createElement('button');
        del.className = 'btn small-btn del-btn';
        del.type = 'button';
        del.textContent = '✕';
        del.addEventListener('click', function () {
          setupPlayers.splice(i, 1);
          renderSetupRows();
        });
        row.appendChild(del);
      }
      wrap.appendChild(row);
    });

    var addWrap = $('setupAdd');
    addWrap.innerHTML = '';
    if (setupPlayers.length < 4) {
      addWrap.appendChild(btn('+ ' + I18N.t('playerCount'), 'small-btn', function () {
        setupPlayers.push({ name: '', isBot: true });
        renderSetupRows();
      }));
    }
  }

  function showSetup() {
    $('setup').hidden = false;
    var cancel = $('btnSetupCancel');
    cancel.hidden = !game;
    cancel.textContent = I18N.t('close');
    renderSetupRows();
  }

  function startGame() {
    var configs = setupPlayers.map(function (cfg, i) {
      var defName = (cfg.isBot ? I18N.t('typeBot') : I18N.t('typeHuman')) + ' ' + (i + 1);
      return { name: (cfg.name || '').trim() || defName, isBot: cfg.isBot };
    });
    if (configs.length < 2) { toast(I18N.t('playersNeeded')); return; }
    game = new Game(configs);
    botBuiltTurn = -1;
    lastBannerCardId = null;
    $('setup').hidden = true;
    closeModal();
    sync();
  }

  // ---------- bot driver ----------

  function maybeBotStep() {
    clearTimeout(botTimer);
    if (!game || game.phase === 'over') return;
    var p = game.cur();
    if (!p.isBot) return;
    if (game.phase !== 'roll' && game.phase !== 'jail' && game.phase !== 'buy') return;
    botTimer = setTimeout(botStep, 700);
  }

  function botStep() {
    if (!game || game.phase === 'over') return;
    var p = game.cur();
    if (!p.isBot) return;

    if (game.phase === 'roll') {
      if (game.pendingOffer) { showOffer(); return; }
      if (botBuiltTurn !== game.turnCount) {
        game.botTrade();
        if (game.pendingOffer) { showOffer(); return; }
        game.botBuild();
        botBuiltTurn = game.turnCount;
      }
      game.roll();
      sync();
      return;
    }
    if (game.phase === 'jail') {
      var d = game.botDecide();
      if (d.action === 'gojf') game.jailUseCard();
      else if (d.action === 'pay') game.jailPay();
      else game.roll();
      sync();
      // after paying/using card the phase becomes 'roll' → botStep again via maybeBotStep in sync()
      return;
    }
    if (game.phase === 'buy') {
      var dec = game.botDecide();
      if (dec.action === 'buy') game.buy();
      else game.passBuy();
      sync();
    }
  }

  // ---------- trade offer ----------

  function showOffer() {
    var box = $('offer');
    if (!game || !game.pendingOffer) { box.hidden = true; return; }
    var o = game.pendingOffer;
    var buyer = game.players[o.from];
    var s = DATA.SPACES[o.idx];
    $('offerTitle').textContent = I18N.t('offerTitle');
    $('offerText').textContent = I18N.t('offerText', {
      name: buyer.name,
      prop: s.name ? (s.name[I18N.lang] || s.name.en) : '',
      price: o.price
    });
    $('btnOfferAccept').textContent = I18N.t('accept');
    $('btnOfferDecline').textContent = I18N.t('decline');
    box.hidden = false;
  }

  // ---------- sync ----------

  function renderAll() {
    renderBoard();
    renderPlayers();
    renderControls();
    renderLog();
  }

  function sync() {
    renderAll();
    maybeBotStep();
  }

  // ---------- init ----------

  function init() {
    buildBoard();

    $('btnRu').addEventListener('click', function () { applyLang('ru'); });
    $('btnEn').addEventListener('click', function () { applyLang('en'); });
    $('btnNewGame').addEventListener('click', function () {
      if (!game || game.phase === 'over' || window.confirm(I18N.t('confirmNewGame'))) showSetup();
    });
    $('btnRules').addEventListener('click', function () {
      $('rulesTitle').textContent = I18N.t('rules');
      $('rulesContent').innerHTML = I18N.t('rulesText');
      $('rules').hidden = false;
    });
    $('rulesClose').addEventListener('click', function () { $('rules').hidden = true; });
    $('btnHelp').addEventListener('click', showHelp);
    $('helpClose').addEventListener('click', closeHelp);
    $('btnHelpOk').addEventListener('click', closeHelp);
    $('help').addEventListener('click', function (e) {
      if (e.target === $('help')) closeHelp();
    });
    $('btnSetupCancel').addEventListener('click', function () {
      if (game) $('setup').hidden = true;
    });
    $('btnStart').addEventListener('click', startGame);
    $('btnOfferAccept').addEventListener('click', function () {
      game.resolveOffer(true);
      $('offer').hidden = true;
      sync();
    });
    $('btnOfferDecline').addEventListener('click', function () {
      game.resolveOffer(false);
      $('offer').hidden = true;
      sync();
    });
    $('modal').addEventListener('click', function (e) {
      if (e.target === $('modal')) closeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeModal(); $('rules').hidden = true; closeHelp(); }
    });

    applyLang(detectLang());
    showSetup();

    // First run: show the how-to-play guide once.
    var seenHelp = null;
    try { seenHelp = localStorage.getItem('monopoly_seen_help'); } catch (e) { /* ignore */ }
    if (!seenHelp) showHelp();
  }

  document.addEventListener('DOMContentLoaded', init);
})();