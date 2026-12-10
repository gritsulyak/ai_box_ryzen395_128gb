/* =====================================================================
 * SUPER MUSHROOM RUMBLE - sprite engine
 * ---------------------------------------------------------------------
 * All art is authored as pixel maps / procedural tiles and baked to
 * offscreen canvases at 1x. Nothing is loaded from disk, so the whole
 * game is a folder you can double-click.
 *
 * Design notes (from the 1985 original's conventions):
 *  - 16x16 tiles, 16x16 small sprites, 16x32 big Mario.
 *  - The Goomba is a shiitake mushroom: dome cap, angry brows, tan stem
 *    and two feet. It is recoloured per theme (brown field / blue cave /
 *    gray castle) exactly like the original did with its 3 palettes.
 *  - Mario: red cap + shirt, brown overalls, sideburns and moustache.
 *    Fire Mario swaps red -> white; 2P green; star cycles 6 palettes.
 * ===================================================================== */
SMR.Sprites = (function () {
  const P = SMR.PAL;
  const cache = {};      // 'name@pal' -> canvas
  const ART = {};        // name -> rows[]
  const PALS = {};       // palette set name -> { char: color }
  const TILEFN = {};     // tile char -> function(ctx, theme)
  const DECOR = {};      // decor name -> function(ctx, theme)

  /* ---------- authoring helpers ----------------------------------- */
  function art(name, rows) {
    const w = rows[0].length;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].length !== w) {
        throw new Error('sprite "' + name + '" row ' + i + ' is ' +
          rows[i].length + 'px wide, expected ' + w + ': |' + rows[i] + '|');
      }
    }
    ART[name] = rows;
  }

  function cv(w, h, fn) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    fn(x, w, h);
    return c;
  }

  /* palette sets: chars used across all character art
     R primary(cap/shirt)  S skin  H hair/moustache  O overalls
     K black  W white  D dark outline  M mid tone  L light tone
     E eye white  N pupil  G green  F accent                              */
  PALS.mario = { R: P.red,   S: P.skin, H: P.brownDk, O: P.brown, K: P.black, W: P.white };
  PALS.fire  = { R: P.white, S: P.skin, H: P.brownDk, O: P.red,   K: P.black, W: P.white };
  PALS.luigi = { R: P.green, S: P.skin, H: P.brownDk, O: P.brown, K: P.black, W: P.white };
  PALS.star0 = { R: P.white, S: P.goldLt, H: P.redDk, O: P.gold, K: P.black, W: P.white };
  PALS.star1 = { R: P.gold,  S: P.white,  H: P.redDk, O: P.red,  K: P.black, W: P.white };
  PALS.star2 = { R: P.greenLt, S: P.goldLt, H: P.greenDk, O: P.green, K: P.black, W: P.white };
  PALS.star3 = { R: P.cyan, S: P.white, H: P.blue, O: P.water, K: P.black, W: P.white };
  PALS.star4 = { R: P.pink, S: P.goldLt, H: P.magenta, O: P.magenta, K: P.black, W: P.white };
  PALS.star5 = { R: P.gold, S: P.goldLt, H: P.orange, O: P.tan, K: P.black, W: P.white };
  SMR.STAR_PALS = ['star0', 'star1', 'star2', 'star3', 'star4', 'star5'];

  /* mushroom enemy palettes (field / cave / castle, like the original) */
  const COMMON = { K: P.black, W: P.white, F: P.white, V: P.green, C: P.red };
  PALS.field   = Object.assign({ D: P.brownDk, M: P.brown,  L: P.tan,  E: P.white, N: P.black, R: P.red,   G: P.green   }, COMMON);
  PALS.cave    = Object.assign({ D: '#0000a8', M: P.blue,   L: P.cyan, E: P.white, N: P.black, R: P.red,   G: P.green   }, COMMON);
  PALS.castle  = Object.assign({ D: '#202020', M: P.gray,   L: P.lgray,E: P.white, N: P.black, R: P.red,   G: P.green   }, COMMON);
  /* spiky "spore-shroom": red barbed cap, white spikes, tan stem */
  PALS.spkey   = Object.assign({ D: P.redDk,   M: P.red,    L: P.tan,  E: P.white, N: P.black, R: P.white, G: P.greenLt }, COMMON);
  /* winged shroom: white wings */
  PALS.wing    = Object.assign({ D: P.brownDk, M: P.brown,  L: P.tan,  E: P.white, N: P.black, R: P.red,   G: P.white   },
                               { K: P.black, W: P.white, F: P.lgray, V: P.green, C: P.red });
  /* power-ups: C = cap colour, M = gold, V = leaf green */
  PALS.item    = Object.assign({ D: P.brownDk, M: P.gold,   L: P.tan,  E: P.white, N: P.black, R: P.red,   G: P.greenLt }, COMMON);
  /* coins + lucky star */
  PALS.gold    = Object.assign({ D: P.goldDk,  M: P.gold,   L: P.goldLt, E: P.white, N: P.black, R: P.orange, G: P.green }, COMMON);
  /* fireball */
  PALS.ball    = Object.assign({ D: P.redDk,   M: P.gold,   L: P.white, E: P.white, N: P.black, R: P.orange, G: P.green }, COMMON);
  /* broken brick shard */
  PALS.brick   = Object.assign({ D: P.brownDk, M: P.orange, L: P.tan,  E: P.white, N: P.black, R: P.red,   G: P.green }, COMMON);

  /* ---------- public: get a baked sprite --------------------------- */
  function get(name, pal) {
    pal = pal || 'mario';
    const key = name + '@' + pal;
    if (cache[key]) return cache[key];
    const rows = ART[name];
    if (!rows) throw new Error('no such sprite: ' + name);
    const colors = PALS[pal];
    if (!colors) throw new Error('no such palette: ' + pal);
    const w = rows[0].length, h = rows.length;
    cache[key] = cv(w, h, function (x) {
      for (let r = 0; r < h; r++) {
        const row = rows[r];
        for (let c = 0; c < w; c++) {
          const ch = row[c];
          if (ch === '.' || ch === ' ') continue;
          const col = colors[ch];
          if (!col) throw new Error('sprite ' + name + ' char "' + ch + '" not in palette ' + pal);
          x.fillStyle = col;
          x.fillRect(c, r, 1, 1);
        }
      }
    });
    return cache[key];
  }

  function size(name) {
    const rows = ART[name];
    return rows ? { w: rows[0].length, h: rows.length } : null;
  }

  /* ---------- tiles ------------------------------------------------ */
  /* Themes recolour the same tile shapes, NES-style: the same brick
     shape is orange above ground, teal underground, gray in a castle. */
  function tilePal(theme) {
    if (theme === 'underground') {
      return { base: '#008080', dark: '#004040', lite: '#40d0d0', edge: P.black,
        brick: '#008080', brickLite: '#40d0d0', brickDark: '#004040',
        stone: P.blue, stoneLite: P.cyan, stoneDark: '#0000a8',
        pipe: P.green, pipeLite: P.greenLt, pipeDark: P.greenDk,
        castle: P.gray, castleLite: P.lgray, castleDark: P.dgray,
        quest: P.gold, questDark: P.goldDk, used: P.gray, usedDark: P.dgray };
    }
    if (theme === 'castle' || theme === 'boss') {
      return { base: P.gray, dark: P.dgray, lite: P.lgray, edge: P.black,
        brick: '#787878', brickLite: '#bcbcbc', brickDark: '#303030',
        stone: P.lgray, stoneLite: P.white, stoneDark: P.gray,
        pipe: P.green, pipeLite: P.greenLt, pipeDark: P.greenDk,
        castle: P.gray, castleLite: P.lgray, castleDark: P.dgray,
        quest: P.gold, questDark: P.goldDk, used: P.gray, usedDark: P.dgray };
    }
    return { base: P.orange, dark: P.brownDk, lite: P.tan, edge: P.black,
      brick: P.orange, brickLite: P.tan, brickDark: '#a10000',
      stone: P.brown, stoneLite: P.tan, stoneDark: P.brownDk,
      pipe: P.green, pipeLite: P.greenLt, pipeDark: P.greenDk,
      castle: '#b53120', castleLite: P.tan, castleDark: P.brownDk,
      quest: P.gold, questDark: P.goldDk, used: P.brown, usedDark: P.brownDk };
  }

  function tile(ch, fn) { TILEFN[ch] = fn; }

  function getTile(ch, theme, frame) {
    const key = 'tile:' + ch + ':' + theme + ':' + (frame || 0);
    if (cache[key]) return cache[key];
    const fn = TILEFN[ch];
    if (!fn) throw new Error('no tile art for "' + ch + '"');
    const tp = tilePal(theme);
    cache[key] = cv(16, 16, function (x) { fn(x, tp, frame || 0); });
    return cache[key];
  }

  function getDecor(name, theme, w, h) {
    const key = 'decor:' + name + ':' + theme + ':' + w + 'x' + h;
    if (cache[key]) return cache[key];
    const fn = DECOR[name];
    if (!fn) throw new Error('no decor art: ' + name);
    const tp = tilePal(theme);
    tp.__theme = theme;
    cache[key] = cv(w, h, function (x) { fn(x, tp, w, h); });
    return cache[key];
  }

  /* ---------- registration API used by art_*.js -------------------- */
  const api = {
    art: art, get: get, size: size, rows: function (n) { return ART[n]; },
    tile: tile, getTile: getTile,
    decor: function (n, f) { DECOR[n] = f; }, getDecor: getDecor,
    tilePal: tilePal, cv: cv, PALS: PALS, P: P,
    /* convenience for tile art: fill one pixel-coloured rect */
    px: function (x, c, X, Y, W, H) {
      x.fillStyle = c;
      x.fillRect(X, Y, W || 1, H || W || 1);
    }
  };
  return api;
})();
