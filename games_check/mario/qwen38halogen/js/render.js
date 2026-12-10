/* =====================================================================
 * render.js - world + HUD drawing
 * Background layering follows the original: flat backdrop, then
 * scenery (hills / bushes / clouds / cave rocks) on the ground line,
 * then tiles, then sprites. Everything scrolls 1:1 - no parallax.
 * ===================================================================== */
(function () {
  const TS = SMR.TS, T = SMR.T, P = SMR.PAL, S = SMR.Sprites;

  SMR.Game.prototype.tickBumps = function () {
    const b = this.level.bumps;
    for (const k in b) {
      b[k].t++;
      if (b[k].t > 14) delete b[k];
    }
  };

  const _updateEntities = SMR.Game.prototype.updateEntities;
  SMR.Game.prototype.updateEntities = function (withPlayer) {
    _updateEntities.call(this, withPlayer);
    this.tickBumps();
  };

  function bumpOffset(t) {
    /* quick up-and-back nudge, like a NES block bonk */
    const p = t / 14;
    return -Math.round(Math.sin(p * Math.PI) * 6);
  }

  SMR.Game.prototype.render = function () {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    let ox = 0, oy = 0;
    if (this.shake > 0) {
      ox = ((this.shake * 7919) % 5) - 2;
      oy = ((this.shake * 104729) % 3) - 1;
    }
    ctx.save();
    ctx.translate(ox, oy);

    switch (this.state) {
      case 'title': this.drawTitle(ctx); break;
      case 'howto': this.drawHowto(ctx); break;
      case 'intro': this.drawWorld(ctx); this.drawIntro(ctx); break;
      case 'complete': this.drawWorld(ctx); this.drawHUD(ctx); this.drawComplete(ctx); break;
      case 'gameover': this.drawWorld(ctx); this.drawHUD(ctx); this.drawGameOver(ctx); break;
      case 'ending': this.drawWorld(ctx); this.drawEnding(ctx); break;
      case 'bossdown': this.drawWorld(ctx); this.drawHUD(ctx); this.drawBossDown(ctx); break;
      case 'pause': this.drawWorld(ctx); this.drawHUD(ctx); this.drawPause(ctx); break;
      default: this.drawWorld(ctx); this.drawHUD(ctx);
    }
    ctx.restore();
  };

  /* ---------------------------------------------------------------- */
  SMR.Game.prototype.drawWorld = function (ctx) {
    const lv = this.level, cam = Math.round(this.camX);
    const th = SMR.THEMES[lv.theme] || SMR.THEMES.overworld;

    ctx.fillStyle = th.bg;
    ctx.fillRect(-8, -8, SMR.VIEW_W + 16, SMR.VIEW_H + 16);

    /* scenery behind the tiles */
    for (const d of lv.decor) {
      if (d.x + d.w < cam - 8 || d.x > cam + SMR.VIEW_W + 8) continue;
      ctx.drawImage(S.getDecor(d.kind, lv.theme, d.w, d.h), Math.round(d.x - cam), Math.round(d.y));
    }

    /* goal castle sits behind the masonry */
    if (lv.castle) {
      ctx.drawImage(S.getDecor('castle', lv.theme, 80, 80),
        Math.round(lv.castle.x * TS - cam), Math.round(lv.castle.y * TS));
    }

    /* tiles */
    const qf = Math.floor(this.timer / 9) % 4;
    const lf = Math.floor(this.timer / 14) % 2;
    const x0 = Math.max(0, Math.floor(cam / TS) - 1);
    const x1 = Math.min(lv.w - 1, x0 + 18);
    for (let ty = 0; ty < lv.h; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const ch = lv.t(tx, ty);
        if (ch === T.EMPTY) continue;
        const X = tx * TS - cam;
        let Y = ty * TS;
        const bp = lv.bumps[tx + ',' + ty];
        if (bp) Y += bumpOffset(bp.t);
        if (ch === T.COIN) {
          const f = Math.floor((this.timer + tx * 4) / 6) % 4;
          ctx.drawImage(S.get('coin' + f, 'gold'), X + 2, Y);
          continue;
        }
        if (ch === T.HIDDEN || ch === T.HONE) continue;      /* invisible */
        if (ch === T.QUEST || ch === T.QMUSH || ch === T.QSTAR || ch === T.QTEN) {
          ctx.drawImage(S.getTile(ch, lv.theme, qf), X, Y);
          continue;
        }
        if (ch === T.LAVA) { ctx.drawImage(S.getTile(ch, lv.theme, lf), X, Y); continue; }
        ctx.drawImage(S.getTile(ch, lv.theme, 0), X, Y);
      }
    }

    /* sprites */
    for (const e of this.ents) {
      if (e.x + e.w < cam - 24 || e.x > cam + SMR.VIEW_W + 24) continue;
      if (e instanceof SMR.Entities.Popup) continue;
      e.draw(ctx, cam);
    }
    if (this.player && this.state !== 'intro') this.player.draw(ctx, cam);
    for (const e of this.ents) if (e instanceof SMR.Entities.Popup) e.draw(ctx, cam);
  };

  /* ---------------------------------------------------------------- */
  SMR.Game.prototype.drawHUD = function (ctx) {
    if (this.level && this.level.bonus) {
      SMR.textC(ctx, 'COIN VAULT', SMR.VIEW_W / 2, 8, P.white, 1, P.black);
      SMR.textC(ctx, 'FIND THE PIPE', SMR.VIEW_W / 2, 20, P.lgray, 1, P.black);
      return;
    }
    const y = 8;
    SMR.text(ctx, 'MARIO', 16, y, P.white, 1);
    SMR.text(ctx, SMR.pad(this.score, 6), 16, y + 10, P.white, 1);

    ctx.drawImage(S.get('coin0', 'gold'), 84, y + 8);
    SMR.text(ctx, 'X' + SMR.pad(this.coins, 2), 100, y + 10, P.white, 1);

    SMR.text(ctx, 'WORLD', 140, y, P.white, 1);
    SMR.text(ctx, this.level ? this.level.id.replace('-', '') : '1-1', 148, y + 10, P.white, 1);

    SMR.text(ctx, 'TIME', 200, y, P.white, 1);
    const tcol = this.time <= 100 && (this.timer >> 3) % 2 ? P.redLt : P.white;
    SMR.text(ctx, SMR.pad(this.time, 3), 204, y + 10, tcol, 1);
  };

  /* lives / level card ------------------------------------------------ */
  SMR.Game.prototype.drawIntro = function (ctx) {
    ctx.fillStyle = P.black;
    ctx.fillRect(0, 0, SMR.VIEW_W, SMR.VIEW_H);
    const lv = this.level;
    SMR.textC(ctx, lv.name.split('  ')[0], SMR.VIEW_W / 2, 84, P.white, 2, P.black);
    if (lv.name.split('  ')[1]) SMR.textC(ctx, lv.name.split('  ')[1], SMR.VIEW_W / 2, 112, P.gold, 1, P.black);
    ctx.drawImage(S.get('m_small_stand', 'mario'), SMR.VIEW_W / 2 - 24, 132);
    SMR.text(ctx, 'X  ' + SMR.pad(Math.max(0, this.lives), 2), SMR.VIEW_W / 2 + 4, 138, P.white, 1);
    if (this.stateT > 40 && (this.timer >> 4) % 2) SMR.textC(ctx, 'GO!', SMR.VIEW_W / 2, 170, P.lgray, 1);
  };

  SMR.Game.prototype.drawPause = function (ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(0, 0, SMR.VIEW_W, SMR.VIEW_H);
    SMR.textC(ctx, 'PAUSE', SMR.VIEW_W / 2, 104, P.white, 2, P.black);
    SMR.textC(ctx, 'P OR ENTER TO RESUME', SMR.VIEW_W / 2, 140, P.lgray, 1);
  };

  SMR.Game.prototype.drawComplete = function (ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.68)';
    ctx.fillRect(0, 0, SMR.VIEW_W, SMR.VIEW_H);
    SMR.textC(ctx, 'COURSE CLEAR!', SMR.VIEW_W / 2, 56, P.gold, 2, P.black);
    SMR.textC(ctx, this.level.name, SMR.VIEW_W / 2, 88, P.white, 1);
    SMR.textC(ctx, 'TIME X ' + SMR.pad(this.time, 3) + ' = ' + SMR.pad(this.timeBonus || 0, 5),
      SMR.VIEW_W / 2, 112, P.lgray, 1);
    SMR.textC(ctx, 'SHROOMS STOMPED  ' + this.stats.stomped, SMR.VIEW_W / 2, 130, P.lgray, 1);
    SMR.textC(ctx, 'SCORE  ' + SMR.pad(this.score, 6), SMR.VIEW_W / 2, 152, P.white, 1);
    if (this.stateT > 60 && (this.timer >> 4) % 2) SMR.textC(ctx, 'PUSH ENTER', SMR.VIEW_W / 2, 180, P.white, 1);
  };

  SMR.Game.prototype.drawBossDown = function (ctx) {
    if (this.stateT > 30) {
      ctx.fillStyle = 'rgba(0,0,0,' + Math.min(0.7, (this.stateT - 30) / 120) + ')';
      ctx.fillRect(0, 0, SMR.VIEW_W, SMR.VIEW_H);
    }
    if (this.stateT > 60) SMR.textC(ctx, 'MEGA SHROOM DOWN!', SMR.VIEW_W / 2, 110, P.gold, 2, P.black);
  };

  SMR.Game.prototype.drawGameOver = function (ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0.78)';
    ctx.fillRect(0, 0, SMR.VIEW_W, SMR.VIEW_H);
    SMR.textC(ctx, 'GAME OVER', SMR.VIEW_W / 2, 92, P.redLt, 2, P.black);
    SMR.textC(ctx, 'SCORE  ' + SMR.pad(this.score, 6), SMR.VIEW_W / 2, 124, P.white, 1);
    SMR.textC(ctx, 'HIGH   ' + SMR.pad(this.high, 6), SMR.VIEW_W / 2, 140, P.lgray, 1);
    if (this.stateT > 60 && (this.timer >> 4) % 2) SMR.textC(ctx, 'PUSH ENTER', SMR.VIEW_W / 2, 176, P.white, 1);
  };

  SMR.Game.prototype.drawEnding = function (ctx) {
    ctx.fillStyle = P.black;
    ctx.fillRect(0, 0, SMR.VIEW_W, SMR.VIEW_H);
    const t = this.stateT;
    SMR.textC(ctx, 'THE FORTRESS IS QUIET AGAIN', SMR.VIEW_W / 2, 34, P.gold, 1, P.black);
    SMR.textC(ctx, 'THE MUSHROOM KINGDOM', SMR.VIEW_W / 2, 62, P.white, 2, P.black);
    SMR.textC(ctx, 'IS SAFE', SMR.VIEW_W / 2, 86, P.white, 2, P.black);
    ctx.drawImage(S.get('m_big_stand', 'mario'), SMR.VIEW_W / 2 - 8, 104);
    SMR.textC(ctx, 'SCORE ' + SMR.pad(this.score, 6), SMR.VIEW_W / 2, 148, P.white, 1);
    SMR.textC(ctx, 'STOMPED ' + this.stats.stomped + '  COINS ' + this.stats.coins +
      '  LIVES ' + Math.max(0, this.lives), SMR.VIEW_W / 2, 164, P.lgray, 1);
    if (t > 60 && (this.timer >> 4) % 2) SMR.textC(ctx, 'PUSH ENTER', SMR.VIEW_W / 2, 196, P.white, 1);
    SMR.textC(ctx, 'ALL ART AND MUSIC GENERATED IN CODE',
      SMR.VIEW_W / 2, 224, P.gray, 1);
  };
})();
