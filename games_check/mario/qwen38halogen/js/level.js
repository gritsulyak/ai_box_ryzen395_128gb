/* =====================================================================
 * level.js - tile map, tile queries and swept AABB tile collision
 * ===================================================================== */
(function () {
  const T = SMR.T;

  function Level(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.theme = def.theme;
    this.w = def.w;
    this.h = def.h || 15;
    this.time = def.time || 400;
    this.grid = def.grid;                 /* grid[y][x] = char */
    this.spawns = (def.spawns || []).slice();
    this.decor = def.decor || [];
    this.warps = def.warps || [];
    this.goal = def.goal || null;         /* {x, y} flagpole base tile */
    this.castle = def.castle || null;     /* {x, y} tile origin */
    this.exit = def.exit || null;         /* pipe that ends the room */
    this.bossArena = def.bossArena || null;
    this.start = def.start;               /* feet land here */
    this.next = def.next || null;
    this.bonus = !!def.bonus;
    this.bumps = {};                      /* "tx,ty" -> {t, item} */
    this.coinCount = 0;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++)
      if (this.grid[y][x] === T.COIN) this.coinCount++;
  }

  Level.prototype.t = function (tx, ty) {
    if (ty < 0 || ty >= this.h) return T.EMPTY;
    if (tx < 0) return T.STONE;           /* left wall of the world */
    if (tx >= this.w) return T.STONE;     /* right wall */
    return this.grid[ty][tx];
  };
  Level.prototype.set = function (tx, ty, ch) {
    if (ty >= 0 && ty < this.h && tx >= 0 && tx < this.w) this.grid[ty][tx] = ch;
  };
  Level.prototype.tilePx = function (px, py) {
    return this.t(Math.floor(px / SMR.TS), Math.floor(py / SMR.TS));
  };
  Level.prototype.solidTile = function (ch) { return SMR.SOLID.has(ch); };
  Level.prototype.solidPx = function (px, py) { return this.solidTile(this.tilePx(px, py)); };

  /* a bump animation in progress? */
  Level.prototype.bump = function (tx, ty) { return this.bumps[tx + ',' + ty]; };
  Level.prototype.addBump = function (tx, ty) { this.bumps[tx + ',' + ty] = { t: 0 }; };

  /* ---------------------------------------------------------------
   * Collision. Entities are AABBs {x,y,w,h,vx,vy}.
   * Movement is resolved in 1px sub-steps: speeds are small so this
   * is cheap and can never tunnel through a 16px tile.
   * ------------------------------------------------------------- */
  function range(e) {
    return {
      x0: Math.floor(e.x / SMR.TS),
      x1: Math.floor((e.x + e.w - 1) / SMR.TS),
      y0: Math.floor(e.y / SMR.TS),
      y1: Math.floor((e.y + e.h - 1) / SMR.TS)
    };
  }

  /* returns collision flags: {left,right,ceil,floor, hits:[{tx,ty,ch}]} */
  function move(e, level, opt) {
    opt = opt || {};
    const res = { left: false, right: false, ceil: false, floor: false, hits: [] };
    const TS = SMR.TS;
    const solid = ch => SMR.SOLID.has(ch);

    /* --- X --- */
    let dx = e.vx;
    let guard = 0;
    while (Math.abs(dx) > 0.0001 && guard++ < 64) {
      const step = dx > 0 ? Math.min(1, dx) : Math.max(-1, dx);
      e.x += step; dx -= step;
      const r = range(e);
      if (e.x < 0) { e.x = 0; res.left = true; e.vx = 0; break; }
      let blocked = 0;
      for (let ty = r.y0; ty <= r.y1; ty++) {
        for (let tx = r.x0; tx <= r.x1; tx++) {
          if (!solid(level.t(tx, ty))) continue;
          blocked = 1;
          if (step > 0) { e.x = tx * TS - e.w; res.right = true; }
          else { e.x = (tx + 1) * TS; res.left = true; }
          e.vx = 0;
          break;
        }
        if (blocked) break;
      }
      if (blocked && Math.abs(dx) < 1) break;
    }

    /* --- Y --- */
    let dy = e.vy;
    guard = 0;
    /* invisible blocks are not solid: you pass through them and bonk
       them on the way up, exactly like the original */
    const seen = {};
    function noteHidden(tx, ty) {
      const k = tx + ',' + ty;
      if (seen[k]) return;
      seen[k] = 1;
      res.hits.push({ tx: tx, ty: ty, ch: level.t(tx, ty), passThrough: true });
    }
    while (Math.abs(dy) > 0.0001 && guard++ < 64) {
      const step = dy > 0 ? Math.min(1, dy) : Math.max(-1, dy);
      e.y += step; dy -= step;
      const r = range(e);
      let blocked = 0;
      for (let tx = r.x0; tx <= r.x1; tx++) {
        for (let ty = r.y0; ty <= r.y1; ty++) {
          const ch = level.t(tx, ty);
          if (!solid(ch)) {
            if (step < 0 && SMR.HIDDEN_T.has(ch)) noteHidden(tx, ty);
            continue;
          }
          blocked = 1;
          if (step > 0) { e.y = ty * TS - e.h; res.floor = true; }
          else {
            e.y = (ty + 1) * TS; res.ceil = true;
            res.hits.push({ tx: tx, ty: ty, ch: ch });
          }
          e.vy = 0;
          break;
        }
        if (blocked) break;
      }
      if (blocked && Math.abs(dy) < 1) break;
    }
    return res;
  }

  /* head bonk: find the tile the head hit, preferring the one nearest
     the player's centre (the original bonks one block, not two) */
  function bestHeadHit(res, e) {
    if (!res.hits.length) return null;
    const cx = e.x + e.w / 2;
    let best = res.hits[0], bd = 1e9;
    res.hits.forEach(h => {
      const d = Math.abs(h.tx * TS_MID() - cx);
      if (d < bd) { bd = d; best = h; }
    });
    return best;
  }
  function TS_MID() { return SMR.TS; }

  /* is any solid tile overlapping this box? */
  function overlapsSolid(e, level) {
    const r = range(e);
    for (let ty = r.y0; ty <= r.y1; ty++)
      for (let tx = r.x0; tx <= r.x1; tx++)
        if (SMR.SOLID.has(level.t(tx, ty))) return true;
    return false;
  }

  /* ground probe: is there floor directly under this box? */
  function onGround(e, level, pad) {
    const probe = { x: e.x + 1, y: e.y + e.h + (pad || 0), w: e.w - 2, h: 1, vx: 0, vy: 0 };
    const r = range(probe);
    for (let ty = r.y0; ty <= r.y1; ty++)
      for (let tx = r.x0; tx <= r.x1; tx++)
        if (SMR.SOLID.has(level.t(tx, ty))) return true;
    return false;
  }

  SMR.Level = Level;
  SMR.Phys = { move: move, range: range, overlapsSolid: overlapsSolid, onGround: onGround, bestHeadHit: bestHeadHit };
})();
