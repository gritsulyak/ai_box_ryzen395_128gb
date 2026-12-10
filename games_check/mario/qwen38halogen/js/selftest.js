/* =====================================================================
 * selftest.js - headless smoke + rules tests (open index.html?selftest)
 * Because this game has no assets and no server, the whole ruleset can
 * be exercised in a few hundred milliseconds inside the browser.
 * ===================================================================== */
(function () {
  const TS = SMR.TS, T = SMR.T;

  function assert(c, m) { if (!c) throw new Error(m || 'assert'); }

  function Fake() { this.d = {}; this.p = {}; }
  Fake.prototype.down = function (n) { return !!this.d[n]; };
  Fake.prototype.pressed = function (n) { return !!this.p[n]; };
  Fake.prototype.set = function (n, v) {
    if (v && !this.d[n]) this.p[n] = true; else if (v) this.p[n] = false;
    if (!v) this.p[n] = false;
    this.d[n] = !!v;
    return this;
  };
  Fake.prototype.tick = function () { this.p = {}; return this; };

  function mkGame(id, spawn) {
    const cv = document.createElement('canvas');
    cv.width = SMR.VIEW_W; cv.height = SMR.VIEW_H;
    const g = new SMR.Game(cv, {});
    g.loadLevel(id, spawn);
    g.state = 'play';
    return g;
  }
  function frame(g, fi) {
    g.player.update(fi);
    if (!g.player.dead) {
      g.updateEntities();
      g.updateCamera();
      g.collectTiles();
      g.updateTime();
    }
    fi.tick();
  }
  function findTile(lv, chars) {
    for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++)
      if (chars.indexOf(lv.grid[y][x]) >= 0) return { tx: x, ty: y, ch: lv.grid[y][x] };
    return null;
  }
  /* a tile with a three-tile shaft under it and a floor at the bottom,
     so the player can stand beneath it and jump into it */
  function shaftFloor(lv, tx, ty) {
    let fy = ty + 1;
    while (fy < lv.h && !SMR.SOLID.has(lv.t(tx, fy))) fy++;
    const gap = fy - ty - 1;
    /* 3 rows: big Mario fits under. 4 rows: a standing jump still
       reaches it. Anything else is not a usable test block. */
    return (gap >= 3 && gap <= 4) ? fy : -1;
  }
  function findFreeTile(lv, chars) {
    for (let y = 2; y < lv.h - 1; y++) for (let x = 1; x < lv.w - 1; x++)
      if (chars.indexOf(lv.grid[y][x]) >= 0 && shaftFloor(lv, x, y) > 0)
        return { tx: x, ty: y, ch: lv.grid[y][x] };
    return null;
  }
  /* stand the player on that floor, ready to bonk the block above */
  function standUnder(g, tile, jumpVy) {
    const lv = g.level, p = g.player;
    const fy = shaftFloor(lv, tile.tx, tile.ty);
    assert(fy > 0, 'no shaft under block ' + tile.tx + ',' + tile.ty);
    p.x = tile.tx * TS + 2;
    p.y = fy * TS - p.h;
    p.vx = 0;
    p.vy = jumpVy === undefined ? -6 : jumpVy;
    p.onGround = false;
    return p;
  }
  /* an enemy standing on the floor right where the player is */
  function atFeet(g, kind) {
    const p = g.player;
    g.pendingSpawns = [];
    const e = g.spawnKind(kind, p.x, p.y + p.h - 16);
    if (e) e.vx = 0;
    return e;
  }
  /* hover just above that cap, then fall onto it */
  function dropOn(g, e) {
    g.player.x = e.x;
    g.player.y = e.y - g.player.h - 4;
    g.player.vy = 2;
    g.player.onGround = false;
    return e;
  }

  SMR.runSelftest = function () {
    const out = [];
    let pass = 0, fail = 0;
    const t0 = performance.now();
    function test(name, fn) {
      try {
        const r = fn();
        if (r === false) throw new Error('assertion failed');
        out.push('PASS  ' + name); pass++;
      } catch (e) {
        out.push('FAIL  ' + name + '  ::  ' + (e && e.message ? e.message : e) +
          (e && e.stack ? '\n      ' + e.stack.split('\n')[1].trim() : ''));
        fail++;
      }
    }

    /* ---------------- 1. level data ------------------------------- */
    test('every module loaded', () => {
      ['PAL', 'T', 'PHYS', 'THEMES', 'SCORE', 'Sprites', 'Audio', 'Input',
        'Level', 'Levels', 'Entities', 'Player', 'Game'].forEach(k =>
        assert(SMR[k], 'SMR.' + k + ' is missing - a script failed to load'));
      return true;
    });

    test('all levels build with a rectangular grid', () => {
      ['1-1', '1-2', '1-3', 'bonus1'].forEach(id => {
        const lv = SMR.Levels.build(id);
        assert(lv.w >= 24, id + ' too narrow');
        assert(lv.grid.length === lv.h, id + ' row count');
        for (const row of lv.grid) assert(row.length === lv.w, id + ' ragged row');
        if (!lv.bonus) assert(lv.spawns.length > 0, id + ' has no enemies');
      });
      return true;
    });

    test('overworld has a flagpole and a castle', () => {
      const lv = SMR.Levels.build('1-1');
      assert(lv.goal && lv.castle, 'missing goal');
      assert(lv.t(lv.goal.tx, lv.goal.ty - 1) === T.POLE, 'no pole');
      return true;
    });

    test('every level is walkable from spawn (no wall at start)', () => {
      ['1-1', '1-2', '1-3'].forEach(id => {
        const g = mkGame(id);
        assert(!SMR.Phys.overlapsSolid(g.player, g.level), id + ' spawn is inside a wall');
      });
      return true;
    });

    /* ---------------- 2. movement --------------------------------- */
    test('walking right moves the player and camera', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const fi = new Fake();
      const x0 = g.player.x;
      for (let i = 0; i < 150; i++) { fi.set('right', true); frame(g, fi); }
      assert(g.player.x - x0 > 60, 'only moved ' + (g.player.x - x0).toFixed(1));
      assert(g.camX > 0, 'camera never scrolled');
      return true;
    });

    test('running is faster than walking', () => {
      const run = (() => {
        const g = mkGame('1-1'); g.pendingSpawns = [];
        const fi = new Fake(); const x0 = g.player.x;
        for (let i = 0; i < 90; i++) { fi.set('right', true); fi.set('run', true); frame(g, fi); }
        return g.player.x - x0;
      })();
      const walk = (() => {
        const g = mkGame('1-1'); g.pendingSpawns = [];
        const fi = new Fake(); const x0 = g.player.x;
        for (let i = 0; i < 90; i++) { fi.set('right', true); frame(g, fi); }
        return g.player.x - x0;
      })();
      assert(run > walk * 1.25, 'run ' + run.toFixed(0) + ' vs walk ' + walk.toFixed(0));
      return true;
    });

    test('jump goes up, gravity brings you back, holding jumps higher', () => {
      function hop(hold) {
        const g = mkGame('1-1');
        g.pendingSpawns = [];
        const fi = new Fake();
        const y0 = g.player.y;
        let minY = y0;
        for (let i = 0; i < 140; i++) {
          fi.set('jump', i < (hold ? 45 : 3));
          frame(g, fi);
          if (g.player.y < minY) minY = g.player.y;
        }
        return { rise: y0 - minY, landed: g.player.onGround };
      }
      const short = hop(false), tall = hop(true);
      assert(short.rise > 20, 'short hop too small: ' + short.rise);
      assert(tall.rise > short.rise + 8, 'held jump not higher (' + tall.rise + ' vs ' + short.rise + ')');
      assert(tall.landed, 'never landed');
      return true;
    });

    test('player cannot fall through the ground', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const fi = new Fake();
      for (let i = 0; i < 200; i++) { fi.set('right', true); frame(g, fi); }
      assert(!g.player.dead, 'died on flat ground');
      assert(g.player.y < SMR.VIEW_H, 'fell out of the world');
      return true;
    });

    test('walking off a ledge drops you into the pit and kills', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const p = g.player;
      p.x = 66 * TS; p.y = 12 * TS; p.vx = 0;
      const fi = new Fake();
      for (let i = 0; i < 200 && !p.dead; i++) { fi.set('right', true); frame(g, fi); }
      assert(p.dead, 'the pit was harmless');
      return true;
    });

    /* ---------------- 3. blocks ----------------------------------- */
    test('bumping a ? block gives a coin and spends the block', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const q = findFreeTile(g.level, [T.QUEST]);
      assert(q, 'no ? block found');
      const p = g.player;
      standUnder(g, q);
      const c0 = g.coins;
      for (let i = 0; i < 40 && g.level.t(q.tx, q.ty) === T.QUEST; i++) frame(g, new Fake());
      assert(g.level.t(q.tx, q.ty) === T.USED, 'block not spent: ' + g.level.t(q.tx, q.ty));
      assert(g.coins === c0 + 1, 'coin not collected');
      return true;
    });

    test('super Mario smashes a brick into shards', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const b = findFreeTile(g.level, [T.BRICK]);
      assert(b, 'no brick found');
      const p = g.player;
      p.setSize('big');
      standUnder(g, b);
      const before = g.ents.length;
      for (let i = 0; i < 40 && g.level.t(b.tx, b.ty) === T.BRICK; i++) frame(g, new Fake());
      assert(g.level.t(b.tx, b.ty) === T.EMPTY, 'brick survived');
      assert(g.ents.filter(e => e instanceof SMR.Entities.Shard).length === 4, 'not four shards');
      return true;
    });

    test('small Mario only bumps a brick', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const b = findFreeTile(g.level, [T.BRICK]);
      const p = g.player;
      standUnder(g, b);
      for (let i = 0; i < 30; i++) frame(g, new Fake());
      assert(g.level.t(b.tx, b.ty) === T.BRICK, 'brick broke while small');
      return true;
    });

    test('a hidden block reveals itself from below', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const h = findFreeTile(g.level, [T.HONE, T.HIDDEN]);
      assert(h, 'no hidden block');
      const p = g.player;
      standUnder(g, h);
      for (let i = 0; i < 40; i++) frame(g, new Fake());
      assert(g.level.t(h.tx, h.ty) === T.USED, 'hidden block stayed invisible');
      return true;
    });

    test('a 10-coin block keeps paying until it is empty', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const q = findFreeTile(g.level, [T.QTEN]);
      assert(q, 'no 10-coin block');
      const p = g.player;
      const c0 = g.coins;
      for (let n = 0; n < 12; n++) {
        standUnder(g, q);
        for (let i = 0; i < 30 && p.vy !== 0; i++) frame(g, new Fake());
        for (let i = 0; i < 20; i++) frame(g, new Fake());
      }
      assert(g.coins - c0 === 10, 'paid out ' + (g.coins - c0));
      assert(g.level.t(q.tx, q.ty) === T.USED, 'block never ran dry');
      return true;
    });

    /* ---------------- 4. enemies ---------------------------------- */
    test('stomping a shroom kills it and scores', () => {
      const g = mkGame('1-1');
      const e = dropOn(g, atFeet(g, 'goomba'));
      assert(e, 'spawn failed');
      const s0 = g.score;
      for (let i = 0; i < 30 && !e.remove && !e.squashed; i++) frame(g, new Fake());
      assert(e.squashed || e.remove, 'shroom survived the stomp');
      assert(g.score > s0, 'no score for the stomp');
      assert(g.player.vy < 0, 'player did not bounce');
      assert(!g.player.dead, 'the stomp hurt');
      return true;
    });

    test('touching a shroom side ways hurts small Mario', () => {
      const g = mkGame('1-1');
      const e = atFeet(g, 'goomba');
      g.player.x = e.x - 4;
      for (let i = 0; i < 10; i++) frame(g, new Fake());
      assert(g.player.dead, 'no damage taken');
      return true;
    });

    test('a big Mario survives a side hit by shrinking', () => {
      const g = mkGame('1-1');
      g.player.setSize('big');
      const e = atFeet(g, 'goomba');
      g.player.x = e.x - 4;
      for (let i = 0; i < 10; i++) frame(g, new Fake());
      assert(!g.player.dead, 'big Mario died');
      assert(g.player.size === 'small', 'did not shrink: ' + g.player.size);
      return true;
    });

    test('spiky caps hurt when stomped', () => {
      const g = mkGame('1-1');
      g.player.setSize('big');
      const e = dropOn(g, atFeet(g, 'spkey'));
      for (let i = 0; i < 20; i++) frame(g, new Fake());
      assert(g.player.size === 'small', 'stomping spikes was free');
      assert(!e.remove, 'the spiky cap died');
      return true;
    });

    test('a para-shroom loses its wings before it dies', () => {
      const g = mkGame('1-1');
      const e = dropOn(g, atFeet(g, 'para'));
      for (let i = 0; i < 20 && e.wings; i++) frame(g, new Fake());
      assert(!e.wings, 'wings survived');
      assert(!e.remove, 'died in one stomp');
      for (let i = 0; i < 60 && !e.remove && !e.squashed; i++) frame(g, new Fake());
      assert(e.remove || e.squashed, 'a second stomp did not finish it');
      return true;
    });

    test('a charger speeds up when you get close', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const p = g.player;
      const e = g.spawnKind('charger', p.x + 40, p.y);
      const slow = Math.abs(e.vx);
      for (let i = 0; i < 6; i++) frame(g, new Fake());
      assert(Math.abs(e.vx) > slow, 'never charged (vx ' + e.vx.toFixed(2) + ')');
      return true;
    });

    test('fireballs kill enemies', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const p = g.player;
      p.size = 'fire';
      const e = g.spawnKind('goomba', p.x + 40, p.y);
      const fi = new Fake();
      fi.p.run = true; fi.d.run = true;
      p.update(fi);
      g.updateEntities();
      assert(g.ents.some(x => x.isFire), 'no fireball created');
      for (let i = 0; i < 60 && !e.remove; i++) { g.updateEntities(); fi.tick(); }
      assert(e.remove, 'fireball missed');
      return true;
    });

    test('star power clears a path without hurting Mario', () => {
      const g = mkGame('1-1');
      const p = g.player;
      p.star = 300;
      const e = atFeet(g, 'goomba');
      p.x = e.x - 4;
      for (let i = 0; i < 12 && !e.remove; i++) frame(g, new Fake());
      assert(e.remove, 'star did not kill');
      assert(!p.dead, 'star Mario got hurt');
      return true;
    });

    test('enemies standing on a block die when you bonk it', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const q = findFreeTile(g.level, [T.QUEST]);
      const p = g.player;
      const e = g.spawnKind('goomba', q.tx * TS + 1, q.ty * TS - 14);
      e.vx = 0;
      standUnder(g, q);
      for (let i = 0; i < 40 && !e.remove; i++) frame(g, new Fake());
      assert(e.remove, 'the rider survived the bonk');
      return true;
    });

    /* ---------------- 5. items ------------------------------------ */
    test('a mushroom grows Mario, a bloom makes him fire Mario', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const p = g.player;
      const En = SMR.Entities;
      g.ents.push(new En.PowerUp(g, p.x, p.y, 'shroom', false));
      frame(g, new Fake());
      assert(p.size === 'big', 'no grow, size=' + p.size);
      g.ents.push(new En.PowerUp(g, p.x, p.y, 'bloom', false));
      frame(g, new Fake());
      assert(p.size === 'fire', 'no fire, size=' + p.size);
      return true;
    });

    test('a star block gives invincibility that wears off', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const p = g.player;
      const En = SMR.Entities;
      g.ents.push(new En.PowerUp(g, p.x, p.y, 'star', false));
      frame(g, new Fake());
      assert(p.star > 0, 'no star power');
      p.star = 2;
      frame(g, new Fake());
      frame(g, new Fake());
      assert(p.star === 0, 'star never ran out');
      return true;
    });

    test('100 coins award an extra life', () => {
      const g = mkGame('1-1');
      const l0 = g.lives;
      g.coins = 99;
      g.addCoin();
      assert(g.lives === l0 + 1, 'no 1-up at 100 coins');
      assert(g.coins === 0, 'coins did not roll over');
      return true;
    });

    /* ---------------- 6. flow ------------------------------------- */
    test('down + warp pipe changes level', () => {
      const g = mkGame('1-1');
      const w = g.level.warps[0];
      const p = g.player;
      p.x = w.tx * TS + 2; p.y = w.ty * TS - p.h; p.vy = 0;
      const fi = new Fake();
      for (let i = 0; i < 60 && g.level.id === '1-1'; i++) { fi.set('down', true); frame(g, fi); }
      assert(g.level.id === w.to, 'warp did not fire, still ' + g.level.id);
      return true;
    });

    test('flagpole finishes the level', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const p = g.player, goal = g.level.goal;
      p.x = goal.tx * TS - 5; p.y = (goal.ty - 3) * TS; p.vy = 0;
      for (let i = 0; i < 400 && g.state === 'play'; i++) frame(g, new Fake());
      assert(g.state === 'complete', 'state is ' + g.state);
      assert(g.score > 0, 'no flag bonus');
      return true;
    });

    test('boss dies in five hits and the game reaches the ending', () => {
      const g = mkGame('1-3');
      g.pendingSpawns = [];
      g.bossStarted = true;
      const b = g.spawnKind('boss', 1500, 60);
      assert(b, 'boss spawn failed');
      for (let i = 0; i < 5; i++) { b.inv = 0; assert(b.hurt(true), 'hit ' + i + ' ignored'); }
      assert(g.bossDown, 'boss did not go down');
      for (let i = 0; i < 420 && g.state !== 'ending'; i++) g.step();
      assert(g.state === 'ending', 'state is ' + g.state);
      return true;
    });

    test('the boss arena is enterable, then seals its door', () => {
      const g = mkGame('1-3');
      const a = g.level.bossArena;
      assert(!SMR.SOLID.has(g.level.t(a.door, 6)), 'the door was already shut');
      assert(!SMR.SOLID.has(g.level.t(a.x0 + 6, 12)), 'the throne room is solid');
      g.player.x = (a.door + 1) * TS;
      g.checkArena();
      assert(g.bossStarted, 'arena never triggered');
      assert(g.level.t(a.door, 6) === T.CASTLE, 'door stayed open');
      return true;
    });

    test('no column in any level is sealed shut', () => {
      ['1-1', '1-2', '1-3', 'bonus1'].forEach(id => {
        const lv = SMR.Levels.build(id);
        /* the outermost columns are allowed to be boundary walls */
        for (let x = 2; x < lv.w - 2; x++) {
          let room = false;
          for (let y = 0; y + 2 < lv.h; y++) {
            const a = lv.t(x, y), c = lv.t(x, y + 1);
            if (!SMR.SOLID.has(a) && !SMR.SOLID.has(c) &&
                !SMR.DEADLY.has(a) && !SMR.DEADLY.has(c)) { room = true; break; }
          }
          assert(room, id + ': column ' + x + ' has nowhere to stand');
        }
      });
      return true;
    });

    test('every power-up in the levels can actually be reached', () => {
      /* an item block needs a floor beneath it: 2 clear tiles so big
         Mario fits, and no more than 3 or the jump cannot reach it */
      ['1-1', '1-2', '1-3', 'bonus1'].forEach(id => {
        const lv = SMR.Levels.build(id);
        const items = [T.QMUSH, T.QSTAR, T.BRICKM, T.HONE];
        for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) {
          if (items.indexOf(lv.grid[y][x]) < 0) continue;
          let fy = y + 1;
          while (fy < lv.h && !SMR.SOLID.has(lv.t(x, fy))) fy++;
          const gap = fy - y - 1;
          assert(gap >= 2 && gap <= 3,
            id + ': item block ' + x + ',' + y + ' has a ' + gap + ' tile gap');
        }
      });
      return true;
    });

    test('death costs a life and respawns the level', () => {
      const g = mkGame('1-1');
      g.pendingSpawns = [];
      const l0 = g.lives;
      g.player.y = SMR.VIEW_H + 40;
      for (let i = 0; i < 220 && g.lives === l0; i++) { g.player.update(new Fake()); g.player.updateDead(); }
      assert(g.lives === l0 - 1, 'lives ' + g.lives + ' vs ' + l0);
      assert(g.state === 'intro', 'state is ' + g.state);
      return true;
    });

    test('running out of time kills you', () => {
      const g = mkGame('1-1');
      g.time = 1;
      for (let i = 0; i < 40 && !g.player.dead; i++) frame(g, new Fake());
      assert(g.player.dead, 'no time-out death');
      return true;
    });

    test('game over after the last life', () => {
      const g = mkGame('1-1');
      g.lives = 0;
      g.lifeLost();
      assert(g.state === 'gameover', 'state is ' + g.state);
      return true;
    });

    /* ---------------- 7. render + fuzz ---------------------------- */
    test('every screen renders without throwing', () => {
      const g = mkGame('1-1');
      ['title', 'howto', 'intro', 'play', 'pause', 'complete', 'gameover', 'ending', 'bossdown']
        .forEach(st => { g.state = st; g.stateT = 10; g.render(); });
      return true;
    });

    test('no text line runs off the 256px screen', () => {
      const hits = [];
      const origT = SMR.text, origC = SMR.textC;
      SMR.text = function (ctx, str, x, y, color, scale) {
        const w = SMR.textW(str, scale);
        if (x < -3 || x + w > SMR.VIEW_W + 3) {
          hits.push('"' + str + '" x=' + x + ' w=' + w);
        }
        return origT.apply(SMR, arguments);
      };
      SMR.textC = function (ctx, str, cx, y, color, scale) {
        const w = SMR.textW(str, scale);
        if (cx - w / 2 < -3 || cx + w / 2 > SMR.VIEW_W + 3) {
          hits.push('centred "' + str + '" w=' + w);
        }
        return origC.apply(SMR, arguments);
      };
      try {
        const g = mkGame('1-1');
        g.high = 999999; g.timeBonus = 4000; g.stats.stomped = 12;
        ['title', 'howto', 'intro', 'play', 'pause', 'complete', 'gameover',
          'ending', 'bossdown'].forEach(st => {
          g.state = st; g.stateT = 60; g.timer = 12; g.render();
        });
        g.level.bonus = true; g.state = 'play'; g.render();
      } finally {
        SMR.text = origT; SMR.textC = origC;
      }
      assert(!hits.length, hits.join('  |  '));
      return true;
    });

    test('every level renders in its own theme', () => {
      ['1-1', '1-2', '1-3', 'bonus1'].forEach(id => {
        const g = mkGame(id);
        g.state = 'play';
        g.player.x = (g.level.w >> 1) * TS;      /* walk the camera inland */
        g.camX = g.player.x - 96;
        ['goomba', 'para', 'spkey', 'charger', 'boss'].forEach(k => g.spawnKind(k, g.camX + 100, 100));
        for (let i = 0; i < 30; i++) g.updateEntities();
        g.render();
      });
      return true;
    });

    test('every sprite the game can ask for exists and draws', () => {
      const g = mkGame('1-1');
      const En = SMR.Entities;
      ['goomba', 'para', 'spkey', 'charger', 'boss'].forEach(k => {
        const e = g.spawnKind(k, 200, 100);
        assert(e, k + ' did not spawn');
        for (let i = 0; i < 24; i++) e.update();
        e.draw(g.ctx, 0);
      });
      ['shroom', 'bloom', 'star', 'oneup'].forEach(k =>
        new En.PowerUp(g, 100, 100, k, false).draw(g.ctx, 0));
      new En.CoinPop(g, 100, 100).draw(g.ctx, 0);
      new En.Fireball(g, 100, 100, 1).draw(g.ctx, 0);
      new En.Shard(g, 100, 100, 1, -1).draw(g.ctx, 0);
      new En.Popup(g, 100, 100, '100').draw(g.ctx, 0);
      new En.GoalFlag(g, 100, 100).draw(g.ctx, 0);

      const p = g.player;
      ['small', 'big', 'fire'].forEach(sz => {
        p.size = sz;
        p.h = sz === 'small' ? 16 : 30;
        [-1, 1].forEach(face => {
          p.facing = face;
          p.vx = 0.5; p.onGround = false; p.skid = false; p.draw(g.ctx, 0);   /* jump */
          p.onGround = true; p.skid = true; p.draw(g.ctx, 0);                 /* skid */
          p.skid = false; p.vx = 0; p.draw(g.ctx, 0);                         /* stand */
          p.dist = 30; p.vx = 1.2; p.draw(g.ctx, 0);                          /* run */
        });
      });
      p.star = 100; p.draw(g.ctx, 0);
      p.state = 'pipe'; p.draw(g.ctx, 0);
      p.state = 'normal'; p.dead = true; p.draw(g.ctx, 0);
      return true;
    });

    test('fuzz: 4000 frames of random input, rendering as it goes', () => {
      ['1-1', '1-2', '1-3', 'bonus1'].forEach(id => {
        const g = mkGame(id);
        const fi = new Fake();
        let seed = 7;
        const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
        for (let i = 0; i < 4000; i++) {
          fi.set('left', rnd() < 0.2);
          fi.set('right', rnd() < 0.75);
          fi.set('run', rnd() < 0.5);
          fi.set('jump', rnd() < 0.35);
          fi.set('down', rnd() < 0.05);
          frame(g, fi);
          if (g.player.dead) { g.player.dead = false; g.player.state = 'normal'; g.player.y = 100; g.player.vy = 0; }
          if (!isFinite(g.player.x) || !isFinite(g.player.y)) throw new Error(id + ': NaN position');
          if (g.player.x < -TS * 2 || g.player.x > g.level.w * TS + TS)
            throw new Error(id + ': player escaped the level at ' + g.player.x);
          for (const e of g.ents)
            if (!isFinite(e.x) || !isFinite(e.y)) throw new Error(id + ': NaN ' + e.kind);
          if (i % 6 === 0) g.render();
          if (g.state !== 'play') { g.state = 'play'; }
        }
      });
      return true;
    });

    test('sprites all bake for every theme in use', () => {
      const S = SMR.Sprites;
      ['field', 'cave', 'castle', 'spkey', 'wing', 'item', 'gold', 'ball', 'brick']
        .forEach(p => ['goomba0', 'goomba1', 'spkey0', 'charger0', 'boss0'].forEach(n => S.get(n, p === 'item' ? 'item' : p)));
      ['mario', 'fire', 'luigi'].concat(SMR.STAR_PALS)
        .forEach(p => ['m_small_run0', 'm_big_jump'].forEach(n => S.get(n, p)));
      return true;
    });

    /* ---------------- report -------------------------------------- */
    const ms = Math.round(performance.now() - t0);
    const txt = out.join('\n') + '\n\n' + pass + ' passed, ' + fail + ' failed  (' + ms + ' ms)';
    const el = document.getElementById('loading');
    if (el) { el.classList.remove('gone'); el.textContent = ''; el.style.textAlign = 'left'; el.style.whiteSpace = 'pre'; }
    const pre = document.createElement('pre');
    pre.textContent = txt;
    pre.style.cssText = 'font:11px/1.5 monospace;color:#fff;margin:0;padding:8px;overflow:auto;max-height:100%';
    (el || document.body).appendChild(pre);
    document.title = (fail ? 'SELFTEST FAIL ' + fail : 'SELFTEST PASS ' + pass);
    console.log(txt);
    window.__SELFTEST = { pass, fail, ms, out };
  };
})();
