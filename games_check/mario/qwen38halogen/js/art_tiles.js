/* =====================================================================
 * art_tiles.js - 16x16 tiles + background scenery
 * ---------------------------------------------------------------------
 * Background design follows the 1985 rules:
 *   - one flat backdrop colour (sky blue above ground, black below)
 *   - scenery sprites sit ON the ground line and scroll 1:1 with the
 *     level (the original had no parallax); hills, bushes and clouds
 *     are the same shape recoloured / re-sized to save ROM
 *   - underground + castle levels drop the scenery and use a black
 *     backdrop with recoloured masonry
 * ===================================================================== */
(function () {
  const S = SMR.Sprites, P = SMR.PAL;

  /* ---------- little drawing helpers ------------------------------ */
  function fill(x, c, X, Y, W, H) { x.fillStyle = c; x.fillRect(X, Y, W, H); }
  function frame(x, c, w, h, t) {
    t = t || 1;
    fill(x, c, 0, 0, w, t); fill(x, c, 0, h - t, w, t);
    fill(x, c, 0, 0, t, h); fill(x, c, w - t, 0, t, h);
  }
  /* half-ellipse dome anchored to the bottom edge, with 1px outline */
  function dome(x, w, h, body, edge, shade) {
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const u = (px - (w - 1) / 2) / (w / 2);
        const v = (py - (h - 1)) / h;
        const d = u * u + v * v;
        if (d <= 1) {
          /* bottom shading band + top-left highlight, NES style */
          const lit = u < -0.15 && v > -0.95 && d > 0.35;
          fill(x, lit ? (shade || body) : body, px, py, 1, 1);
        } else if (d <= 1.35) {
          fill(x, edge, px, py, 1, 1);
        }
      }
    }
  }
  function dots(x, list, c) {
    for (const d of list) fill(x, c, d[0], d[1], d[2] || 2, d[3] || 2);
  }

  /* ==================================================================
   * TILES
   * ================================================================ */

  /* ground block: orange dirt, dark mortar, tan top highlight */
  function groundTile(x, tp, grass) {
    fill(x, tp.base, 0, 0, 16, 16);
    fill(x, tp.lite, 0, 0, 16, grass ? 3 : 1);
    fill(x, tp.dark, 0, grass ? 3 : 1, 16, 1);
    /* speckle pattern */
    fill(x, tp.dark, 2, 6, 2, 2); fill(x, tp.dark, 9, 9, 2, 2);
    fill(x, tp.dark, 13, 5, 2, 2); fill(x, tp.dark, 5, 12, 2, 2);
    fill(x, tp.lite, 6, 7, 2, 1); fill(x, tp.lite, 12, 12, 2, 1);
    frame(x, tp.edge, 16, 16, 1);
    fill(x, tp.edge, 0, 15, 16, 1); fill(x, tp.edge, 15, 0, 1, 16);
  }
  S.tile(SMR.T.GROUND, (x, tp) => groundTile(x, tp, true));
  S.tile(SMR.T.DIRT, (x, tp) => groundTile(x, tp, false));

  /* brick */
  S.tile(SMR.T.BRICK, function (x, tp) {
    fill(x, tp.brick, 0, 0, 16, 16);
    fill(x, tp.brickLite, 0, 0, 16, 1);
    const mortar = tp.brickDark;
    for (let r = 0; r < 4; r++) {
      const y = 3 + r * 4;
      fill(x, mortar, 0, y, 16, 1);
      const off = (r % 2) ? 4 : 12;
      fill(x, mortar, off, y - 3, 1, 3);
      fill(x, mortar, (off + 8) % 16, y - 3, 1, 3);
    }
    frame(x, tp.edge, 16, 16, 1);
  });
  S.tile(SMR.T.BRICKM, function (x, tp) {
    fill(x, tp.brick, 0, 0, 16, 16);
    fill(x, tp.brickLite, 0, 0, 16, 1);
    for (let r = 0; r < 4; r++) {
      const y = 3 + r * 4;
      fill(x, tp.brickDark, 0, y, 16, 1);
      const off = (r % 2) ? 4 : 12;
      fill(x, tp.brickDark, off, y - 3, 1, 3);
      fill(x, tp.brickDark, (off + 8) % 16, y - 3, 1, 3);
    }
    frame(x, tp.edge, 16, 16, 1);
  });

  /* ? block - 4 brightness frames, then the spent version */
  function questFace(x, tp, f0) {
    const f = ((f0 % 4) + 4) % 4;
    const glow = [tp.quest, tp.quest, P.goldLt, P.goldLt][f];
    fill(x, glow, 0, 0, 16, 16);
    fill(x, tp.questDark, 0, 0, 16, 1);
    fill(x, tp.questDark, 0, 15, 16, 1);
    fill(x, tp.questDark, 15, 0, 1, 16);
    frame(x, tp.edge, 16, 16, 1);
    /* corner rivets */
    fill(x, tp.questDark, 2, 2, 2, 2); fill(x, tp.questDark, 12, 2, 2, 2);
    fill(x, tp.questDark, 2, 12, 2, 2); fill(x, tp.questDark, 12, 12, 2, 2);
    /* the "?" drawn from blocks so it is crisp at 1x */
    const q = P.black;
    fill(x, q, 5, 3, 6, 2);
    fill(x, q, 11, 4, 2, 3);
    fill(x, q, 8, 6, 3, 2);
    fill(x, q, 7, 7, 2, 2);
    fill(x, q, 7, 11, 2, 2);
    const ql = [P.white, P.white, tp.questDark, tp.questDark][f];
    fill(x, ql, 6, 4, 4, 1);
  }
  S.tile(SMR.T.QUEST, questFace);
  S.tile(SMR.T.QMUSH, questFace);
  S.tile(SMR.T.QSTAR, questFace);
  S.tile(SMR.T.QTEN, questFace);

  S.tile(SMR.T.USED, function (x, tp) {
    fill(x, tp.used, 0, 0, 16, 16);
    fill(x, tp.usedDark, 1, 1, 14, 1);
    fill(x, tp.usedDark, 1, 14, 14, 1);
    fill(x, tp.usedDark, 1, 1, 1, 14);
    frame(x, tp.edge, 16, 16, 1);
  });

  /* hard / stone block */
  S.tile(SMR.T.STONE, function (x, tp) {
    fill(x, tp.stone, 0, 0, 16, 16);
    fill(x, tp.stoneLite, 1, 1, 14, 2);
    fill(x, tp.stoneLite, 1, 1, 2, 14);
    fill(x, tp.stoneDark, 2, 13, 13, 2);
    fill(x, tp.stoneDark, 13, 2, 2, 12);
    frame(x, tp.edge, 16, 16, 1);
  });

  /* castle masonry */
  S.tile(SMR.T.CASTLE, function (x, tp) {
    fill(x, tp.castle, 0, 0, 16, 16);
    fill(x, tp.castleLite, 0, 0, 16, 1);
    fill(x, tp.castleDark, 0, 7, 16, 1);
    fill(x, tp.castleDark, 7, 0, 1, 8);
    fill(x, tp.castleDark, 0, 15, 16, 1);
    fill(x, tp.castleDark, 3, 8, 1, 7);
    fill(x, tp.castleDark, 11, 8, 1, 7);
    frame(x, tp.edge, 16, 16, 1);
  });

  /* pipes: lip + body, with a light left face and dark right face */
  function pipeTop(x, tp, left) {
    fill(x, tp.pipe, 0, 0, 16, 16);
    fill(x, tp.pipeLite, left ? 2 : 0, 0, left ? 4 : 12, 16);
    fill(x, tp.pipeDark, left ? 0 : 12, 0, 4, 16);
    fill(x, tp.pipeLite, 0, 0, 16, 2);
    frame(x, tp.edge, 16, 16, 1);
    if (left) { fill(x, tp.edge, 15, 0, 1, 16); fill(x, tp.pipeDark, 12, 3, 3, 13); }
    else { fill(x, tp.edge, 0, 0, 1, 16); fill(x, tp.pipeDark, 0, 3, 3, 13); }
  }
  function pipeBody(x, tp, left) {
    fill(x, tp.pipe, 0, 0, 16, 16);
    fill(x, tp.pipeLite, left ? 3 : 0, 0, left ? 3 : 13, 16);
    fill(x, tp.pipeDark, left ? 0 : 13, 0, 3, 16);
    frame(x, tp.edge, 16, 16, 1);
    if (left) fill(x, tp.edge, 15, 0, 1, 16); else fill(x, tp.edge, 0, 0, 1, 16);
  }
  S.tile(SMR.T.PIPE_L, (x, tp) => pipeTop(x, tp, true));
  S.tile(SMR.T.PIPE_R, (x, tp) => pipeTop(x, tp, false));
  S.tile(SMR.T.WARP_L, (x, tp) => pipeTop(x, tp, true));
  S.tile(SMR.T.WARP_R, (x, tp) => pipeTop(x, tp, false));
  S.tile(SMR.T.PIPE_BL, (x, tp) => pipeBody(x, tp, true));
  S.tile(SMR.T.PIPE_BR, (x, tp) => pipeBody(x, tp, false));

  /* lava - 2 animated frames of a wavy surface */
  function lava(x, tp, f) {
    fill(x, P.lava, 0, 0, 16, 16);
    const off = f ? 8 : 0;
    for (let i = 0; i < 16; i++) {
      const y = 2 + ((i + off) % 4 < 2 ? 0 : 1);
      fill(x, P.lavaLt, i, y, 1, 1);
      fill(x, P.gold, i, y + 1, 1, 1);
    }
    fill(x, P.redDk, 0, 12, 16, 4);
    for (let i = 0; i < 16; i += 4) fill(x, P.lava, i + (f ? 2 : 0), 13, 2, 2);
  }
  S.tile(SMR.T.LAVA, lava);

  /* spikes */
  S.tile(SMR.T.SPIKE, function (x, tp) {
    fill(x, P.black, 0, 0, 16, 16);
    for (let s = 0; s < 2; s++) {
      const bx = s * 8;
      for (let i = 0; i < 8; i++) {
        const w = i + 1;
        fill(x, P.lgray, bx + 4 - ((w + 1) >> 1), 15 - i, w + 1, 1);
      }
      fill(x, P.white, bx + 3, 8, 2, 2);
      fill(x, P.gray, bx + 1, 14, 6, 2);
    }
  });

  /* flagpole */
  S.tile(SMR.T.POLE, function (x) {
    fill(x, P.greenLt, 6, 0, 3, 16);
    fill(x, P.greenDk, 9, 0, 1, 16);
    fill(x, P.white, 6, 0, 1, 16);
  });
  S.tile(SMR.T.POLETOP, function (x) {
    fill(x, P.greenLt, 6, 4, 3, 12);
    fill(x, P.greenDk, 9, 4, 1, 12);
    fill(x, P.gold, 4, 0, 7, 5);
    fill(x, P.goldDk, 4, 4, 7, 1);
    fill(x, P.white, 5, 1, 2, 2);
  });
  S.tile(SMR.T.FLAG, function (x) {
    fill(x, P.white, 0, 1, 12, 9);
    fill(x, P.red, 1, 2, 10, 7);
    fill(x, P.white, 3, 4, 5, 3);
    fill(x, P.red, 4, 5, 3, 1);
  });

  /* ==================================================================
   * BACKGROUND SCENERY (drawn behind tiles, on the ground line)
   * ================================================================ */
  function scenery(theme) {
    if (theme === 'underground') return { a: '#005050', b: '#008080', c: '#40d0d0', e: '#003030' };
    if (theme === 'castle' || theme === 'boss') return { a: '#303030', b: '#585858', c: '#8c8c8c', e: '#181818' };
    return { a: P.greenDk, b: P.green, c: P.greenLt, e: '#004000' };
  }

  /* hills: dome + two little "windows" */
  S.decor('hill', function (x, tp, w, h) {
    const s = scenery(tp.__theme);
    dome(x, w, h, s.b, s.e, s.c);
    /* flatten the very top so it reads as the classic stepped hill */
    fill(x, s.e, 0, 0, w, 1);
    const cx = (w / 2) | 0;
    dots(x, [[cx - 8, h - 8, 3, 3], [cx + 5, h - 8, 3, 3]], s.a);
    dots(x, [[cx - 7, h - 7, 1, 1], [cx + 6, h - 7, 1, 1]], s.c);
  });

  /* bushes: three overlapping domes */
  S.decor('bush', function (x, tp, w, h) {
    const s = scenery(tp.__theme);
    dome(x, w, h, s.b, s.e, s.c);
    dome(x, (w * 0.55) | 0, (h * 0.75) | 0, s.b, s.e, s.c);
    x.save();
    x.translate(((w * 0.5) | 0) - ((w * 0.28) | 0), 0);
    dome(x, (w * 0.55) | 0, (h * 0.9) | 0, s.b, s.e, s.c);
    x.restore();
    fill(x, s.a, 0, h - 3, w, 3);
    dots(x, [[(w * 0.25) | 0, h - 6, 4, 2], [(w * 0.62) | 0, h - 6, 4, 2]], s.c);
  });

  /* clouds: white domes with a pale-blue underside */
  S.decor('cloud', function (x, tp, w, h) {
    const body = P.white, edge = P.skyDk, shade = P.skyDk;
    dome(x, w, h, body, edge, shade);
    dome(x, (w * 0.6) | 0, (h * 0.8) | 0, body, edge, shade);
    x.save();
    x.translate(((w * 0.5) | 0) - ((w * 0.3) | 0), 0);
    dome(x, (w * 0.6) | 0, (h * 0.95) | 0, body, edge, shade);
    x.restore();
    fill(x, shade, 0, h - 2, w, 2);
  });

  /* cave stalactites / rocks for underground backdrops */
  S.decor('rock', function (x, tp, w, h) {
    const s = scenery('underground');
    dome(x, w, h, s.a, s.e, s.b);
    fill(x, s.e, 0, h - 2, w, 2);
  });

  /* the goal castle - drawn once per level, 80x80 */
  S.decor('castle', function (x, tp, w, h) {
    const wall = '#b53120', lite = P.tan, dark = P.brownDk, edge = P.black;
    /* base block */
    fill(x, wall, 0, 24, 80, 56);
    /* battlements on the base */
    for (let i = 0; i < 5; i++) fill(x, wall, i * 16 + 2, 16, 12, 9);
    /* tower */
    fill(x, wall, 24, 2, 32, 23);
    for (let i = 0; i < 3; i++) fill(x, wall, 26 + i * 10, 0, 8, 6);
    /* brick lines */
    for (let y = 30; y < 80; y += 8) fill(x, dark, 0, y, 80, 1);
    for (let y = 24; y < 80; y += 8) {
      const off = ((y / 8) | 0) % 2 ? 8 : 0;
      for (let bx = off; bx < 80; bx += 16) fill(x, dark, bx, y, 1, 8);
    }
    for (let y = 8; y < 24; y += 8) fill(x, dark, 24, y, 32, 1);
    /* door + windows */
    fill(x, P.black, 32, 56, 16, 24);
    fill(x, P.black, 34, 52, 12, 6);
    fill(x, P.black, 12, 34, 8, 10);
    fill(x, P.black, 60, 34, 8, 10);
    fill(x, P.black, 36, 12, 8, 9);
    /* top highlights */
    fill(x, lite, 0, 24, 80, 1);
    for (let i = 0; i < 5; i++) fill(x, lite, i * 16 + 2, 16, 12, 1);
    fill(x, lite, 24, 2, 1, 23);
    for (let i = 0; i < 3; i++) fill(x, lite, 26 + i * 10, 0, 8, 1);
  });

  /* a small decorative flag for the title screen */
  S.decor('flagbig', function (x, tp, w, h) {
    fill(x, P.lgray, 0, 0, 3, h);
    fill(x, P.gray, 2, 0, 1, h);
    fill(x, P.white, 3, 2, 22, 14);
    fill(x, P.red, 4, 3, 20, 12);
    fill(x, P.white, 8, 6, 10, 6);
    fill(x, P.red, 10, 8, 6, 2);
  });
})();
