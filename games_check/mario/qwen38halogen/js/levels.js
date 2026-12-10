/* =====================================================================
 * levels.js - tile-map builder + level definitions
 * ---------------------------------------------------------------------
 * Levels are authored with a small builder instead of giant ASCII maps:
 * harder to get wrong, and the intent reads clearly. Order matters:
 * ground first, then pipes/blocks, then spawns, then scenery.
 * Grid is 16px; the screen is 15 tiles tall (240px).
 * ===================================================================== */
(function () {
  const T = SMR.T, TS = SMR.TS;
  const GY = 13;                                   /* ground top row */

  /* ---------------- builder --------------------------------------- */
  function Builder(w, h) {
    this.w = w; this.h = h || 15;
    this.g = [];
    for (let y = 0; y < this.h; y++) this.g.push(new Array(w).fill(T.EMPTY));
    this.spawns = [];
    this.decor = [];
    this.warps = [];
  }
  const B = Builder.prototype;

  B.fill = function (x0, x1, y0, y1, ch) {
    for (let y = Math.max(0, y0); y <= Math.min(this.h - 1, y1); y++)
      for (let x = Math.max(0, x0); x <= Math.min(this.w - 1, x1); x++)
        this.g[y][x] = ch;
    return this;
  };
  B.row = function (x0, x1, y, ch) { return this.fill(x0, x1, y, y, ch); };
  B.col = function (x, y0, y1, ch) { return this.fill(x, x, y0, y1, ch); };
  B.at = function (x, y, ch) { return this.fill(x, x, y, y, ch); };
  B.ground = function (x0, x1, ch) { return this.fill(x0, x1, GY, this.h - 1, ch || T.GROUND); };
  B.lava = function (x0, x1, y) { return this.row(x0, x1, y === undefined ? 14 : y, T.LAVA); };

  B.pipe = function (x, topY, warp) {
    const tl = warp ? T.WARP_L : T.PIPE_L, tr = warp ? T.WARP_R : T.PIPE_R;
    this.at(x, topY, tl); this.at(x + 1, topY, tr);
    for (let y = topY + 1; y <= this.h - 1; y++) {
      this.at(x, y, T.PIPE_BL); this.at(x + 1, y, T.PIPE_BR);
    }
    return this;
  };

  B.stairs = function (x, n, dir, ch, baseY) {
    baseY = baseY === undefined ? GY - 1 : baseY;
    for (let i = 0; i < n; i++) {
      const col = dir > 0 ? x + i : x - i;
      this.col(col, baseY - i, baseY, ch || T.STONE);
    }
    return this;
  };

  B.coins = function (x0, x1, y) { return this.row(x0, x1, y, T.COIN); };
  B.spawn = function (x, y, kind) { this.spawns.push({ x: x * TS, y: y * TS, kind: kind }); return this; };
  B.spawnPx = function (x, y, kind) { this.spawns.push({ x: x, y: y, kind: kind }); return this; };

  /* deterministic pseudo-random scenery, like the original's auto-fill */
  B.scenery = function (seed) {
    let s = seed || 12345;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const gy = (GY + 1) * TS;
    let x = 3;
    while (x < this.w - 22) {
      const r = rnd();
      if (r < 0.36) {
        const big = rnd() < 0.45;
        this.decor.push({ kind: 'hill', x: x * TS, y: gy - (big ? 40 : 24), w: big ? 80 : 48, h: big ? 40 : 24 });
      } else if (r < 0.66) {
        const big = rnd() < 0.5;
        this.decor.push({ kind: 'bush', x: x * TS, y: gy - (big ? 17 : 12), w: big ? 48 : 32, h: big ? 17 : 12 });
      }
      x += 13 + Math.floor(rnd() * 11);
    }
    x = 6;
    while (x < this.w - 8) {
      const big = rnd() < 0.5;
      this.decor.push({ kind: 'cloud', x: x * TS, y: 20 + Math.floor(rnd() * 44), w: big ? 48 : 32, h: big ? 28 : 20 });
      x += 15 + Math.floor(rnd() * 17);
    }
    return this;
  };

  B.caveScenery = function (seed) {
    let s = seed || 999;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    let x = 5;
    while (x < this.w - 6) {
      const big = rnd() < 0.4;
      this.decor.push({ kind: 'rock', x: x * TS, y: 32, w: big ? 48 : 32, h: big ? 32 : 20 });
      x += 12 + Math.floor(rnd() * 16);
    }
    return this;
  };

  B.build = function (def) {
    return new SMR.Level(Object.assign({
      w: this.w, h: this.h, grid: this.g,
      spawns: this.spawns, decor: this.decor, warps: this.warps
    }, def));
  };

  /* ==================================================================
   * WORLD 1-1 - MUSHROOM PLAINS
   * Tutorial-shaped overworld: open ground, one enemy at a time,
   * blocks that teach bumping, pipes, pits, then the flagpole.
   * ================================================================= */
  function level11() {
    const b = new Builder(212, 15);
    /* 1. ground, with two pits left as gaps */
    b.ground(0, 68);
    b.ground(73, 105);
    b.ground(110, 160);
    b.ground(165, 211);

    /* 2. features */
    b.at(21, 9, T.QUEST);                                  /* first coin block */
    b.at(25, 9, T.BRICKM); b.at(26, 9, T.QUEST); b.at(27, 9, T.BRICK);
    b.at(25, 5, T.BRICK); b.at(26, 5, T.QTEN); b.at(27, 5, T.BRICK);

    b.pipe(34, 11);
    b.pipe(43, 10);
    b.pipe(50, 9, true);                                   /* warp: coin vault */
    b.warps.push({ tx: 50, ty: 9, to: 'bonus1', spawnX: 3, spawnY: 4 });
    b.pipe(59, 10);

    b.at(64, 9, T.HONE);                                   /* hidden 1-up */
    b.at(77, 9, T.QMUSH);
    b.row(81, 90, 5, T.BRICK);
    b.at(85, 5, T.QUEST);
    b.coins(82, 84, 4);

    b.at(94, 9, T.QTEN);
    b.at(98, 9, T.BRICK); b.at(99, 9, T.QSTAR);            /* star block */
    b.at(104, 9, T.BRICK); b.at(105, 9, T.QUEST); b.at(106, 9, T.BRICK);
    b.at(105, 5, T.QMUSH);                                 /* fire bloom */
    b.coins(70, 72, 9);                                    /* over pit 1 */

    b.stairs(116, 4, 1);
    b.stairs(124, 4, -1);
    b.coins(121, 123, 8);                                  /* over pit 2 */
    b.pipe(130, 10);
    b.at(146, 9, T.BRICK); b.at(147, 9, T.BRICK); b.at(148, 9, T.QUEST);
    b.pipe(156, 11);

    b.stairs(168, 5, 1);
    b.stairs(178, 4, -1);
    for (let y = 3; y <= 12; y++) b.at(188, y, y === 3 ? T.POLETOP : T.POLE);
    b.at(187, 12, T.GROUND);
    b.coins(196, 200, 9);

    /* 3. enemies */
    b.spawn(16, GY - 1, 'goomba');
    b.spawn(31, GY - 1, 'goomba');
    b.spawn(40, GY - 1, 'goomba');
    b.spawn(56, GY - 1, 'goomba');
    b.spawn(83, 4, 'goomba');
    b.spawn(88, 4, 'goomba');
    b.spawn(96, GY - 1, 'charger');
    b.spawn(108, GY - 1, 'goomba');
    b.spawn(113, GY - 1, 'para');
    b.spawn(120, 7, 'goomba');
    b.spawn(135, GY - 1, 'goomba');
    b.spawn(139, GY - 1, 'goomba');
    b.spawn(142, GY - 1, 'charger');
    b.spawn(151, GY - 1, 'para');
    b.spawn(182, GY - 1, 'goomba');
    b.spawn(198, GY - 1, 'goomba');

    b.scenery(7717);

    return b.build({
      id: '1-1', name: 'WORLD 1-1  MUSHROOM PLAINS', theme: 'overworld', time: 400,
      start: { x: 3 * TS, y: GY * TS },
      goal: { tx: 188, ty: 12 }, castle: { x: 194, y: GY - 5 }, next: '1-2'
    });
  }

  /* ==================================================================
   * WORLD 1-2 - SHROOM CAVERN
   * ================================================================= */
  function level12() {
    const b = new Builder(196, 15);
    b.ground(0, 40);
    b.ground(45, 78);
    b.ground(84, 120);
    b.ground(126, 195);
    b.fill(0, 195, 0, 1, T.DIRT);
    b.fill(194, 195, 2, 12, T.DIRT);

    b.coins(6, 10, 10);
    b.at(18, 9, T.QUEST);
    b.row(20, 24, 9, T.BRICK);
    b.at(22, 9, T.QMUSH);
    b.row(36, 44, 8, T.BRICK);
    b.coins(36, 44, 7);
    /* a brick chandelier with the Lucky Star in the middle: low enough
       that a hop from the floor bonks it, high enough to walk under */
    b.at(50, 9, T.BRICK); b.at(51, 9, T.QSTAR); b.at(52, 9, T.BRICK);
    b.coins(58, 62, 11);
    b.at(64, 9, T.QUEST);
    b.col(70, 10, 12, T.STONE);
    b.col(74, 8, 12, T.STONE);
    b.col(78, 6, 12, T.STONE);
    b.coins(71, 73, 9);
    b.coins(75, 77, 7);
    b.coins(90, 92, 10);
    b.col(96, 10, 12, T.STONE);
    b.coins(99, 101, 10);
    b.col(105, 9, 12, T.STONE);
    b.at(116, 9, T.QTEN);
    b.row(128, 140, 11, T.BRICK);
    b.coins(128, 140, 10);
    b.row(146, 152, 9, T.BRICK);
    b.at(149, 9, T.QUEST);
    b.row(146, 152, 6, T.BRICK);
    b.coins(147, 151, 7);
    b.at(160, 9, T.QMUSH);
    b.pipe(172, 10, true);                                 /* secret warp */
    b.warps.push({ tx: 172, ty: 10, to: '1-3', spawnX: 3, spawnY: GY });
    b.coins(178, 186, 10);
    b.pipe(190, 10, true);                                 /* level exit */
    b.warps.push({ tx: 190, ty: 10, to: '1-3', spawnX: 3, spawnY: GY });

    b.spawn(3, 4, 'goomba');
    b.spawn(12, GY - 1, 'goomba');
    b.spawn(15, GY - 1, 'goomba');
    b.spawn(26, GY - 1, 'charger');
    b.spawn(41, 7, 'goomba');
    b.spawn(54, GY - 1, 'goomba');
    b.spawn(57, GY - 1, 'para');
    b.spawn(66, GY - 1, 'spkey');
    b.spawn(76, 5, 'goomba');
    b.spawn(88, GY - 1, 'charger');
    b.spawn(96, 9, 'goomba');
    b.spawn(110, GY - 1, 'goomba');
    b.spawn(113, GY - 1, 'goomba');
    b.spawn(132, GY - 1, 'spkey');
    b.spawn(138, GY - 1, 'para');
    b.spawn(150, GY - 1, 'goomba');
    b.spawn(155, GY - 1, 'charger');
    b.spawn(164, GY - 1, 'goomba');
    b.spawn(167, GY - 1, 'goomba');
    b.caveScenery(4242);

    return b.build({
      id: '1-2', name: 'WORLD 1-2  SHROOM CAVERN', theme: 'underground', time: 400,
      start: { x: 3 * TS, y: GY * TS }, next: '1-3'
    });
  }

  /* ==================================================================
   * WORLD 1-3 - SPORE FORTRESS (castle + MEGA SHROOM)
   * Lava pools are cut INTO the floor (row 13 cleared, row 14 lava) so
   * you can see and fall into them. Stepping stones are one tile high:
   * a held jump only rises about 44px, so nothing asks for more.
   * ================================================================= */
  function level13() {
    const b = new Builder(168, 15);
    const AX = 132;                                        /* arena left edge */

    b.ground(0, 30);
    b.ground(34, 38);
    b.ground(43, 52);
    b.ground(76, 92);
    b.ground(97, 110);
    b.ground(114, 167);
    b.fill(0, 167, 0, 0, T.CASTLE);                        /* low ceiling */
    b.fill(167, 167, 1, 14, T.CASTLE);                     /* back wall */

    /* a lava pool: clear the floor, then line the pit with lava */
    function pool(x0, x1) {
      b.fill(x0, x1, GY, 14, T.EMPTY);
      b.fill(x0, x1, 14, 14, T.LAVA);
    }

    /* --- approach: spikes, then the first pools --- */
    b.at(8, 12, T.SPIKE); b.at(9, 12, T.SPIKE);
    pool(16, 19);
    b.row(24, 28, 9, T.CASTLE);
    b.coins(24, 28, 8);
    pool(31, 33);
    pool(39, 42);
    pool(47, 49);
    b.at(45, 10, T.QUEST);

    /* --- the lava lake, hopped stone to stone --- */
    pool(53, 75);
    [56, 60, 64, 68, 72].forEach(x => b.at(x, 12, T.CASTLE));
    b.row(62, 66, 10, T.CASTLE);
    b.coins(62, 66, 9);
    b.coins(56, 58, 11);
    b.coins(68, 70, 11);
    pool(78, 80);
    b.at(81, 10, T.QMUSH);

    /* --- spike gallery: duck under the masonry, hop the caps --- */
    b.at(84, 12, T.SPIKE); b.at(85, 12, T.SPIKE); b.at(86, 12, T.SPIKE);
    b.row(83, 88, 9, T.CASTLE);
    b.coins(84, 88, 8);
    pool(93, 96);
    b.row(104, 108, 9, T.CASTLE);
    b.coins(104, 108, 8);
    pool(111, 113);
    b.at(120, 9, T.QUEST);
    pool(125, 127);

    /* --- throne room: open until you walk in, then the door drops --- */
    b.fill(AX, 166, 1, 2, T.CASTLE);                       /* vaulted roof */
    b.row(AX + 4, AX + 8, 8, T.CASTLE);
    b.coins(AX + 4, AX + 8, 7);
    b.row(AX + 20, AX + 24, 9, T.CASTLE);
    b.coins(AX + 20, AX + 24, 8);

    b.spawn(12, GY - 1, 'spkey');
    b.spawn(22, GY - 1, 'goomba');
    b.spawn(26, 8, 'para');
    b.spawn(46, GY - 1, 'charger');
    b.spawn(64, 6, 'para');
    b.spawn(81, GY - 1, 'spkey');
    b.spawn(88, GY - 1, 'charger');
    b.spawn(100, GY - 1, 'goomba');
    b.spawn(103, GY - 1, 'spkey');
    b.spawn(118, GY - 1, 'para');
    b.spawnPx((AX + 16) * TS, 5 * TS, 'boss');

    return b.build({
      id: '1-3', name: 'WORLD 1-3  SPORE FORTRESS', theme: 'castle', time: 300,
      start: { x: 3 * TS, y: GY * TS },
      bossArena: { x0: AX, door: AX - 1 }, next: null
    });
  }

  /* ==================================================================
   * COIN VAULT - the bonus room under the plains
   * ================================================================= */
  function bonus1() {
    const b = new Builder(30, 15);
    b.ground(0, 29);
    b.fill(0, 29, 0, 1, T.DIRT);
    b.fill(29, 29, 2, 12, T.DIRT);
    b.fill(0, 0, 2, 12, T.DIRT);
    b.coins(4, 10, 10);
    b.coins(12, 18, 8);
    b.coins(12, 18, 10);
    b.coins(20, 26, 10);
    b.at(2, 4, T.QUEST);
    b.pipe(26, 11, true);
    b.warps.push({ tx: 26, ty: 11, to: '1-1', spawnX: 132, spawnY: GY });
    b.caveScenery(31);

    return b.build({
      id: 'bonus1', name: 'COIN VAULT', theme: 'underground', time: 200,
      start: { x: 3 * TS, y: 4 * TS }, bonus: true
    });
  }

  SMR.Levels = {
    build(id) {
      switch (id) {
        case '1-1': return level11();
        case '1-2': return level12();
        case '1-3': return level13();
        case 'bonus1': return bonus1();
      }
      throw new Error('unknown level ' + id);
    },
    ORDER: ['1-1', '1-2', '1-3']
  };
})();
