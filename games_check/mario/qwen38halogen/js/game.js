/* =====================================================================
 * game.js - state machine, world update, rules, scoring
 * Screens: title -> howto -> intro -> play -> pause -> complete -> ending
 * ===================================================================== */
(function () {
  const TS = SMR.TS, T = SMR.T, PH = SMR.PHYS, P = SMR.PAL;
  const E = SMR.Entities;

  class Game {
    constructor(canvas, hooks) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.ctx.imageSmoothingEnabled = false;
      this.hooks = hooks || {};
      this.timer = 0;
      this.state = 'title';
      this.stateT = 0;
      this.menu = 0;
      this.high = 0;
      try { this.high = parseInt(localStorage.getItem('smr.high') || '0', 10) || 0; } catch (e) {}
      this.score = 0; this.coins = 0; this.lives = 3;
      this.ents = [];
      this.level = null;
      this.player = null;
      this.camX = 0;
      this.shake = 0;
      this.freeze = 0;
      this.time = 400; this.timeAcc = 0;
      this.combo = 0;
      this.bossStarted = false;
      this.bossDown = false;
      this.lastLevelId = '1-1';
      this.stats = { stomped: 0, coins: 0, deaths: 0, blocks: 0 };
    }

    /* ================= helpers ==================================== */
    get theme() { return this.level ? this.level.theme : 'overworld'; }
    themePal() { return (SMR.THEMES[this.theme] || SMR.THEMES.overworld).goomba; }
    themeSong() { return (SMR.THEMES[this.theme] || SMR.THEMES.overworld).music; }
    music(name) { SMR.Audio.play(name); }
    saveHigh() {
      if (this.score > this.high) {
        this.high = this.score;
        try { localStorage.setItem('smr.high', String(this.high)); } catch (e) {}
      }
    }
    castleDoorX() {
      const c = this.level.castle;
      return c ? c.x * TS + 34 : this.level.w * TS;
    }

    /* ================= lifecycle ================================== */
    newGame() {
      this.score = 0; this.coins = 0; this.lives = 3;
      this.stats = { stomped: 0, coins: 0, deaths: 0, blocks: 0 };
      this.loadLevel('1-1');
      this.state = 'intro'; this.stateT = 0;
    }

    loadLevel(id, spawn) {
      const lv = SMR.Levels.build(id);
      this.level = lv;
      this.lastLevelId = id;
      this.ents = [];
      this.camX = 0;
      this.time = lv.time; this.timeAcc = 0;
      this.combo = 0;
      this.bossStarted = false; this.bossDown = false;
      this.ten = {};
      const st = spawn || lv.start || { x: 3 * TS, y: 12 * TS };
      this.player = new SMR.Player(this, st.x, st.y);
      this.pendingSpawns = lv.spawns.slice();
      this.music(this.themeSong());
      this.shake = 0; this.freeze = 0;
    }

    respawn() {
      this.loadLevel(this.lastLevelId);
      this.state = 'intro'; this.stateT = 0;
    }

    /* ================= spawning =================================== */
    activateSpawns() {
      const limit = this.camX + SMR.VIEW_W + SMR.PHYS.SPAWN_MARGIN;
      const keep = [];
      for (const s of this.pendingSpawns) {
        if (s.x <= limit) {
          const e = this.makeEnt(s.kind, s.x, s.y);
          if (e) this.ents.push(e);
        } else keep.push(s);
      }
      this.pendingSpawns = keep;
    }
    makeEnt(kind, x, y) {
      const f = E.FACTORY[kind];
      return f ? f(this, x, y) : null;
    }
    spawnKind(kind, x, y) {
      const e = this.makeEnt(kind, x, y);
      if (e) this.ents.push(e);
      return e;
    }
    countKind(kind) {
      let n = 0;
      for (const e of this.ents) if (e.kind === kind && !e.remove) n++;
      return n;
    }

    /* ================= main step ================================== */
    step() {
      this.timer++;
      SMR.Input.poll();
      const I = SMR.Input;

      if (I.pressed('mute')) { SMR.Audio.on = !SMR.Audio.on; if (this.hooks.onMute) this.hooks.onMute(); }
      if (I.pressed('crt')) { if (this.hooks.onCrt) this.hooks.onCrt(); }

      if (this.state === 'play' && I.pressed('pause')) {
        this.state = 'pause'; this.stateT = 0; SMR.Audio.stop(); SMR.Audio.sfx('pause');
      } else if (this.state === 'pause' && (I.pressed('pause') || I.pressed('start'))) {
        this.state = 'play'; this.stateT = 0; this.music(this.themeSong()); SMR.Audio.sfx('pause');
      }

      switch (this.state) {
        case 'title': this.updateTitle(); break;
        case 'howto':
          if (I.pressed('start') || I.pressed('jump') || I.pressed('pause')) { this.state = 'title'; this.stateT = 0; SMR.Audio.sfx('select'); this.music('title'); }
          break;
        case 'intro':
          if (++this.stateT > 110 || I.pressed('start') || I.pressed('jump')) { this.state = 'play'; this.stateT = 0; }
          break;
        case 'play': this.updatePlay(); break;
        case 'complete':
          this.stateT++;
          if (this.stateT > 200 || (this.stateT > 40 && I.pressed('start'))) this.afterComplete();
          break;
        case 'bossdown':
          this.stateT++;
          this.updateEntities(false);
          if (this.stateT > 170) { this.levelComplete(true); }
          break;
        case 'gameover':
          this.stateT++;
          if (this.stateT > 60 && (I.pressed('start') || I.pressed('jump'))) { this.state = 'title'; this.stateT = 0; this.music('title'); }
          break;
        case 'ending':
          this.stateT++;
          if (this.stateT > 90 && (I.pressed('start') || I.pressed('jump'))) { this.state = 'title'; this.stateT = 0; this.music('title'); }
          break;
      }
      if (this.shake > 0) this.shake--;
      SMR.Audio.step();
      SMR.Input.endFrame();
    }

    updateTitle() {
      this.stateT++;
      const I = SMR.Input;
      if (this.stateT === 1) this.music('title');
      /* demo shrooms stroll across the title screen */
      if (this.stateT % 90 === 0 && this.titleEnts && this.titleEnts.length < 4) {
        this.titleEnts.push({ x: SMR.VIEW_W + 8, y: 208 - 14, v: -0.45 - Math.random() * 0.4, f: 0 });
      }
      if (!this.titleEnts) this.titleEnts = [];
      for (const t of this.titleEnts) { t.x += t.v; t.f++; if (t.x < -20) t.remove = true; }
      this.titleEnts = this.titleEnts.filter(t => !t.remove);

      if (I.pressed('up') || I.pressed('down')) { this.menu = 1 - this.menu; SMR.Audio.sfx('blip'); }
      if (I.pressed('start') || I.pressed('jump')) {
        SMR.Audio.sfx('select');
        if (this.menu === 0) this.newGame();
        else { this.state = 'howto'; this.stateT = 0; SMR.Audio.stop(); }
      }
    }

    updatePlay() {
      if (this.freeze > 0) { this.freeze--; SMR.Audio.step(); return; }
      this.player.update(SMR.Input);
      if (this.player.dead) { this.state = 'dying'; return; }
      this.checkArena();
      this.updateEntities(true);
      this.updateCamera();
      this.collectTiles();
      this.updateTime();
    }

    updateEntities(withPlayer) {
      this.activateSpawns();
      for (const e of this.ents) e.update();
      this.ents = this.ents.filter(e => !e.remove);
      this.collide();
    }

    updateCamera() {
      const lv = this.level;
      const maxX = lv.w * TS - SMR.VIEW_W;
      let want = this.player.x - PH.CAM_LEAD;
      if (want > this.camX) this.camX = Math.min(want, maxX);
      if (this.camX < 0) this.camX = 0;
      if (this.camX > maxX) this.camX = maxX;
    }

    updateTime() {
      if (this.level.bonus) return;
      if (++this.timeAcc >= 24) {
        this.timeAcc = 0;
        this.time--;
        if (this.time === 100) SMR.Audio.sfx('blip');
        if (this.time <= 0) { this.time = 0; this.player.die(); }
      }
    }

    /* ================= boss arena ================================= */
    checkArena() {
      const a = this.level.bossArena;
      if (!a || this.bossStarted) return;
      /* the portcullis only drops once you are completely past it, so it
         can never catch you mid-stride */
      if (this.player.x + this.player.w > (a.door + 1) * TS) {
        this.bossStarted = true;
        for (let y = 1; y <= 12; y++) this.level.set(a.door, y, T.CASTLE);
        this.shake = 12;
        SMR.Audio.stop();
        this.music('boss');
        SMR.Audio.sfx('bossHit');
      }
    }
    bossDefeated() {
      this.bossDown = true;
      this.addScore(SMR.SCORE.BOSS, this.player.x, this.player.y - 20, '5000');
      this.state = 'bossdown'; this.stateT = 0;
      this.stats.stomped += 0;
      SMR.Audio.stop();
      SMR.Audio.jingle('complete');
    }

    /* ================= collisions ================================= */
    collide() {
      const p = this.player, En = E;
      const enemies = [], fires = [], items = [];
      for (const e of this.ents) {
        if (e.remove) continue;
        if (e.isEnemy) enemies.push(e);
        else if (e.isFire) fires.push(e);
        else if (e.isItem) items.push(e);
      }

      /* fireballs vs enemies */
      for (const f of fires) {
        for (const e of enemies) {
          if (e.remove || !e.hittableByFire) continue;
          if (SMR.aabb(f, e)) {
            f.remove = true;
            this.puff(f.x, f.y);
            if (e instanceof En.Boss) e.hurt(false);
            else this.killEnemy(e, SMR.SCORE.FIRE, 'fire');
            break;
          }
        }
      }

      if (!p || p.dead || p.state === 'pipe' || p.state === 'flag' || p.state === 'walkoff') return;

      /* items */
      for (const it of items) {
        if (SMR.aabb(p, it)) { it.remove = true; this.collectItem(it); }
      }

      /* enemies */
      for (const e of enemies) {
        if (e.remove) continue;
        if (!SMR.aabb(p, e)) continue;
        const boss = e instanceof En.Boss;
        const feet = p.y + p.h;
        /* you only squash a cap if your feet were above it a frame ago -
           that is what makes a fast fall feel fair instead of random */
        const wasAbove = p.prevBottom === undefined || p.prevBottom <= e.y + 4;
        const fromAbove = wasAbove && p.vy >= 0 && feet - e.y < e.h * 0.9;

        if (p.star > 0) {
          if (boss) { if (e.inv <= 0) e.hurt(false); continue; }
          this.killEnemy(e, SMR.SCORE.FIRE, 'star');
          continue;
        }
        if (fromAbove && e.stompable) {
          if (boss) {
            if (e.hurt(true)) { p.vy = PH.STOMP_BOUNCE; this.shake = 5; }
            continue;
          }
          const died = e.stomp ? e.stomp(this) : true;
          if (died) {
            if (e.squash) e.squash(); else e.remove = true;
            this.comboScore(e);
          }
          p.vy = SMR.Input.down('jump') ? -6.0 : PH.BOUNCE;
          p.jumping = true;
          continue;
        }
        if (e.kills || !e.stompable) {
          if (boss && (e.state === 'dying' || e.inv > 0)) continue;
          p.hurt();
        }
      }
    }

    comboScore(e) {
      const i = Math.min(this.combo, SMR.COMBO.length - 1);
      const pts = SMR.COMBO[i];
      this.combo++;
      if (this.combo > SMR.COMBO.length) {
        this.oneUp(e.x, e.y);
      } else {
        this.addScore(pts, e.x, e.y, String(pts));
      }
      this.stats.stomped++;
      SMR.Audio.sfx('stomp');
    }

    killEnemy(e, pts, how) {
      if (e.remove) return;
      e.remove = true;
      this.addScore(pts, e.x, e.y, String(pts));
      this.stats.stomped++;
      SMR.Audio.sfx(how === 'star' ? 'kick' : 'stomp');
    }

    collectItem(it) {
      const p = this.player;
      switch (it.kind) {
        case 'shroom':
          p.grow('shroom');
          this.addScore(SMR.SCORE.MUSHROOM, it.x, it.y, '1000');
          break;
        case 'bloom':
          p.grow('bloom');
          this.addScore(SMR.SCORE.BLOOM, it.x, it.y, '1000');
          break;
        case 'star':
          p.star = 640;
          this.music('star');
          this.addScore(SMR.SCORE.STAR, it.x, it.y, '1000');
          SMR.Audio.sfx('power');
          break;
        case 'oneup':
          this.oneUp(it.x, it.y);
          break;
      }
    }

    oneUp(x, y) {
      this.lives++;
      this.addScore(SMR.SCORE.ONEUP, x, y, '1-UP', P.greenLt);
      SMR.Audio.jingle('oneup');
    }

    throwFire(p) {
      let n = 0;
      for (const e of this.ents) if (e.isFire) n++;
      if (n >= 2) return;
      const x = p.facing > 0 ? p.x + p.w : p.x - 8;
      const f = new E.Fireball(this, x, p.y + p.h / 2 - 4, p.facing);
      this.ents.push(f);
      SMR.Audio.sfx('fire');
    }

    puff(x, y) { this.ents.push(new E.Popup(this, x, y, '*', P.goldLt)); }

    /* ================= tiles ====================================== */
    collectTiles() {
      const p = this.player, lv = this.level;
      const x0 = Math.floor(p.x / TS), x1 = Math.floor((p.x + p.w - 1) / TS);
      const y0 = Math.floor(p.y / TS), y1 = Math.floor((p.y + p.h - 1) / TS);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        if (lv.t(tx, ty) === T.COIN) {
          lv.set(tx, ty, T.EMPTY);
          this.addCoin();
          SMR.Audio.sfx('coin');
        }
      }
    }

    addCoin() {
      this.coins++;
      this.stats.coins++;
      this.score += SMR.SCORE.COIN;
      if (this.coins >= 100) { this.coins -= 100; this.oneUp(this.player.x, this.player.y); }
    }

    addScore(n, x, y, text, color) {
      this.score += n;
      if (text) this.ents.push(new E.Popup(this, x, y, text, color));
    }

    /* head bonk on a block */
    bonk(p, hit) {
      if (!hit) return;
      const lv = this.level, tx = hit.tx, ty = hit.ty;
      const ch = lv.t(tx, ty);
      if (!SMR.BUMPABLE.has(ch)) { SMR.Audio.sfx('bump'); return; }
      const key = tx + ',' + ty;
      const big = p.big;

      const reveal = item => {
        lv.set(tx, ty, T.USED);
        lv.addBump(tx, ty);
        this.stats.blocks++;
        if (item) {
          const pu = new E.PowerUp(this, tx * TS + 0.5, ty * TS - 1, item, true);
          this.ents.push(pu);
        }
      };

      switch (ch) {
        case T.QUEST:
          reveal(null); lv.addBump(tx, ty);
          this.popCoin(tx, ty); this.addCoin();
          SMR.Audio.sfx('coin');
          break;
        case T.QTEN: {
          const left = 10 - (this.ten[key] || 0);
          this.ten[key] = (this.ten[key] || 0) + 1;
          if (left <= 1) { lv.set(tx, ty, T.USED); }
          lv.addBump(tx, ty);
          this.popCoin(tx, ty); this.addCoin();
          SMR.Audio.sfx('coin');
          break;
        }
        case T.QMUSH:
          reveal(big ? 'bloom' : 'shroom');
          SMR.Audio.sfx('bump');
          break;
        case T.QSTAR:
          reveal('star');
          SMR.Audio.sfx('bump');
          break;
        case T.HIDDEN:
          reveal(null); lv.set(tx, ty, T.USED);
          this.popCoin(tx, ty); this.addCoin();
          SMR.Audio.sfx('coin');
          break;
        case T.HONE:
          lv.set(tx, ty, T.USED); lv.addBump(tx, ty);
          this.ents.push(new E.PowerUp(this, tx * TS + 0.5, ty * TS - 1, 'oneup', true));
          SMR.Audio.sfx('bump');
          break;
        case T.BRICK:
          if (big) this.breakBrick(tx, ty);
          else { lv.addBump(tx, ty); SMR.Audio.sfx('bump'); }
          break;
        case T.BRICKM:
          if (big) this.breakBrick(tx, ty);
          else { reveal(big ? 'bloom' : 'shroom'); SMR.Audio.sfx('bump'); }
          break;
        default:
          SMR.Audio.sfx('bump');
      }
      this.killRiders(tx, ty);
    }

    popCoin(tx, ty) {
      this.ents.push(new E.CoinPop(this, tx * TS + 2, ty * TS - 16));
    }

    breakBrick(tx, ty) {
      const lv = this.level;
      lv.set(tx, ty, T.EMPTY);
      this.stats.blocks++;
      this.score += SMR.SCORE.BRICK;
      const x = tx * TS, y = ty * TS;
      this.ents.push(new E.Shard(this, x, y, -1.4, -4.2));
      this.ents.push(new E.Shard(this, x + 8, y, 1.4, -4.2));
      this.ents.push(new E.Shard(this, x, y + 8, -1.4, -3.0));
      this.ents.push(new E.Shard(this, x + 8, y + 8, 1.4, -3.0));
      SMR.Audio.sfx('brick');
    }

    /* enemies standing on a block you just hit die, as in the original */
    killRiders(tx, ty) {
      const top = ty * TS;
      for (const e of this.ents) {
        if (!e.isEnemy || e.remove) continue;
        if (Math.abs((e.y + e.h) - top) > 3) continue;
        if (e.x + e.w < tx * TS - 6 || e.x > tx * TS + TS + 6) continue;
        if (e instanceof SMR.Entities.Boss) continue;
        e.remove = true;
        this.addScore(SMR.SCORE.SHELL, e.x, e.y, '400');
        SMR.Audio.sfx('kick');
      }
    }

    /* ================= warps / progression ======================== */
    enterWarp(w) {
      if (!w) return;
      SMR.Audio.jingle('pipe');
      this.loadLevel(w.to, { x: w.spawnX * TS, y: w.spawnY * TS });
      if (this.level.bonus) this.state = 'play';
      else { this.state = 'intro'; this.stateT = 0; }
    }

    scoreFlag(dropPx) {
      const band = Math.min(4, Math.floor(dropPx / 32));
      const pts = [400, 800, 2000, 4000, 5000][band];
      this.addScore(pts, this.player.x, this.player.y, String(pts));
      this.ents.push(new SMR.Entities.GoalFlag(this, this.level.goal.tx * TS - 2, this.player.y + 8));
      const g = this.ents[this.ents.length - 1];
      g.targetY = (this.level.goal.ty) * TS - 4;
    }

    onPlayerDead() { this.stats.deaths++; this.saveHigh(); }

    lifeLost() {
      this.lives--;
      if (this.lives < 0) {
        this.state = 'gameover'; this.stateT = 0;
        this.saveHigh();
        SMR.Audio.stop(); SMR.Audio.jingle('gameover');
      } else this.respawn();
    }

    levelComplete(fromBoss) {
      const bonus = this.time * SMR.SCORE.TIME;
      this.score += bonus;
      this.timeBonus = bonus;
      this.saveHigh();
      this.state = 'complete'; this.stateT = 0;
      SMR.Audio.stop();
      SMR.Audio.jingle('complete');
      this.completedFromBoss = !!fromBoss;
    }

    afterComplete() {
      const nxt = this.level.next;
      if (this.completedFromBoss || !nxt) {
        this.state = 'ending'; this.stateT = 0;
        this.saveHigh();
        SMR.Audio.play('title');
      } else {
        this.loadLevel(nxt);
        this.state = 'intro'; this.stateT = 0;
      }
    }
  }

  SMR.Game = Game;
})();
