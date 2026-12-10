/* =====================================================================
 * screens.js - title + how-to-play
 * ---------------------------------------------------------------------
 * Title layout follows the 1985 recipe: the level itself is the title
 * backdrop (sky, clouds, hills, bushes, ground, castle), the logo is
 * stacked pixel type with a hard drop shadow, the hero stands on the
 * ground with the enemy caste walking past, and the menu is plain
 * centred text with a power-up for a cursor.
 * ===================================================================== */
(function () {
  const TS = SMR.TS, T = SMR.T, P = SMR.PAL, S = SMR.Sprites, W = SMR.VIEW_W, H = SMR.VIEW_H;

  /* a static backdrop shared by the title and how-to screens.
     The title passes its own cloud layout: the logo is 141px wide, so
     anything behind it turns the type to mush. */
  const CLOUDS = [[18, 26, 48, 28], [96, 44, 32, 20], [158, 22, 48, 28], [214, 52, 32, 20]];
  const TITLE_CLOUDS = [[8, 22, 48, 28], [200, 18, 48, 28],
                        [10, 64, 32, 20], [214, 60, 32, 20]];

  function backdrop(ctx, theme, clouds) {
    const th = SMR.THEMES[theme];
    ctx.fillStyle = th.bg;
    ctx.fillRect(0, 0, W, H);
    for (const c of (clouds || CLOUDS)) {
      ctx.drawImage(S.getDecor('cloud', theme, c[2], c[3]), c[0], c[1]);
    }
    /* hills + bushes on the ground line */
    ctx.drawImage(S.getDecor('hill', theme, 80, 40), 6, gy() - 40);
    ctx.drawImage(S.getDecor('hill', theme, 48, 24), 150, gy() - 24);
    ctx.drawImage(S.getDecor('bush', theme, 48, 17), 96, gy() - 17);
    ctx.drawImage(S.getDecor('bush', theme, 32, 12), 216, gy() - 12);
    /* ground */
    const tile = S.getTile(T.GROUND, theme, 0);
    for (let x = 0; x < W; x += TS) {
      ctx.drawImage(tile, x, gy());
      ctx.drawImage(tile, x, gy() + TS);
    }
  }
  function gy() { return 13 * TS; }

  SMR.Game.prototype.drawTitle = function (ctx) {
    backdrop(ctx, 'overworld', TITLE_CLOUDS);

    /* the goal castle, watching over the menu */
    ctx.drawImage(S.getDecor('castle', 'overworld', 80, 80), 174, gy() - 80);

    /* hero + the enemies that keep coming */
    const bob = (this.timer >> 5) % 2;
    ctx.drawImage(S.get('m_big_stand', 'mario'), 28, gy() - 32 - bob);
    for (const t of (this.titleEnts || [])) {
      ctx.drawImage(S.get('goomba' + ((t.f >> 4) & 1), 'field'), Math.round(t.x), Math.round(t.y));
    }

    /* ---- logo: three stacked lines of chunky type with a hard shadow.
       SUPER is 58px, MUSHROOM 141px, RUMBLE 105px, all centred. ---- */
    SMR.textC(ctx, 'SUPER', W / 2, 18, P.white, 2, P.black);
    SMR.textC(ctx, 'MUSHROOM', W / 2, 40, P.redLt, 3, P.black);
    SMR.textC(ctx, 'RUMBLE', W / 2, 64, P.gold, 3, P.black);
    ctx.drawImage(S.get('goomba0', 'field'), 44, 68);
    ctx.drawImage(S.get('goomba1', 'field'), 196, 68);

    /* ---- high score ---- */
    SMR.textC(ctx, 'HIGH  ' + SMR.pad(this.high, 6), W / 2, 100, P.lgray, 1, P.black);

    /* ---- menu ---- */
    const items = ['1 PLAYER GAME', 'HOW TO PLAY'];
    for (let i = 0; i < items.length; i++) {
      const y = 124 + i * 16;
      const sel = this.menu === i;
      const col = sel ? P.white : P.gray;
      SMR.textC(ctx, items[i], W / 2 + 8, y, col, 1, P.black);
      if (sel) ctx.drawImage(S.get('shroom', 'item'), Math.round(W / 2 + 8 - 77 / 2) - 20, y - 4);
    }

    /* ---- prompts ---- */
    if ((this.timer >> 4) % 2) SMR.textC(ctx, 'PUSH ENTER', W / 2, 164, P.white, 1, P.black);
    SMR.textC(ctx, 'FAN TRIBUTE - ART AND MUSIC MADE IN CODE', W / 2, 196, P.white, 1, P.black);
    SMR.textC(ctx, 'NO ASSETS - ONE FOLDER - OPEN AND PLAY', W / 2, 224, P.black, 1);
  };

  SMR.Game.prototype.drawHowto = function (ctx) {
    backdrop(ctx, 'overworld');
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(0, 0, W, H);
    SMR.textC(ctx, 'HOW TO PLAY', W / 2, 12, P.gold, 2, P.black);

    /* two columns: label at x=14, value at x=80. At 6px per glyph a
       value may be 29 characters before it runs off the 256px screen. */
    const rows = [
      ['MOVE', 'LEFT / RIGHT ARROWS'],
      ['JUMP', 'SPACE - HOLD TO GO HIGHER'],
      ['RUN', 'SHIFT OR X WHILE MOVING'],
      ['FIRE', 'TAP RUN AS FIRE MARIO'],
      ['PIPE', 'STAND ON A PIPE + DOWN'],
      ['GOAL', 'GRAB THE FLAGPOLE']
    ];
    let y = 38;
    for (const r of rows) {
      SMR.text(ctx, r[0], 14, y, P.gold, 1);
      SMR.text(ctx, r[1], 80, y, P.white, 1);
      y += 12;
    }

    SMR.textC(ctx, 'THE MUSHROOM ARMY', W / 2, y + 4, P.gold, 1, P.black);
    y += 16;
    const foes = [
      ['goomba0', 'field', 'WALKS. ONE STOMP KILLS IT.'],
      ['para0', 'wing', 'HOPS. STOMP = LOSES WINGS.'],
      ['spkey0', 'spkey', 'SPIKY. NEVER STOMP IT.'],
      ['charger0', 'field', 'SPOTS YOU, THEN SPRINTS.']
    ];
    for (const f of foes) {
      ctx.drawImage(S.get(f[0], f[1]), 20, y - 3);
      SMR.text(ctx, f[2], 42, y, P.white, 1);
      y += 14;
    }

    SMR.textC(ctx, 'SHROOM GROWS   BLOOM BURNS   STAR RACES', W / 2, 208, P.lgray, 1, P.black);
    SMR.textC(ctx, '100 COINS = 1 UP   CHAIN STOMPS = MORE', W / 2, 220, P.lgray, 1, P.black);
    if ((this.timer >> 4) % 2) SMR.textC(ctx, 'ENTER TO GO BACK', W / 2, 232, P.white, 1, P.black);
  };
})();
