/* =====================================================================
 * player.js - the plumber. Walk, run, skid, variable-height jump,
 * stomp-bounce, fireballs, star power, pipe entry, flagpole slide.
 * ===================================================================== */
(function () {
  const PH = SMR.PHYS, TS = SMR.TS, T = SMR.T, P = SMR.PAL;

  class Player {
    constructor(g, x, y) {
      this.g = g;
      this.w = 12; this.h = 16;
      /* (x, y) is where the FEET land */
      this.x = x; this.y = y - this.h;
      this.vx = 0; this.vy = 0;
      this.size = 'small';               /* small | big | fire */
      this.facing = 1;
      this.onGround = false;
      this.jumping = false;
      this.anim = 0; this.dist = 0;
      this.skid = false;
      this.invul = 0; this.star = 0;
      this.freeze = 0;                   /* frames of control lock */
      this.state = 'normal';             /* normal|pipe|flag|walkoff|dead|win */
      this.dead = false;
      this.stateT = 0;
      this.jumpHeld = false;
      this.buffer = 0;
      this.pipeDir = 0;
      this.flagX = 0;
      this.spawnX = x; this.spawnY = y;
    }

    get big() { return this.size !== 'small'; }
    get cx() { return this.x + this.w / 2; }
    get cy() { return this.y + this.h / 2; }

    setSize(sz) {
      const wasBig = this.big;
      this.size = sz;
      const h = sz === 'small' ? 16 : 30;
      if (h !== this.h) {
        this.y += this.h - h;
        this.h = h;
      }
      return wasBig !== this.big;
    }

    /* ---------------- death ------------------------------------- */
    die() {
      if (this.dead) return;
      this.dead = true;
      this.state = 'dead';
      this.stateT = 0;
      this.vx = 0; this.vy = 0;
      this.g.onPlayerDead();
      SMR.Audio.stop();
      SMR.Audio.sfx('die');
    }

    hurt() {
      if (this.invul > 0 || this.star > 0 || this.dead) return;
      if (this.size !== 'small') {
        this.setSize('small');
        this.invul = 130;
        this.freeze = 22;
        SMR.Audio.sfx('hurt');
      } else this.die();
    }

    grow(kind) {
      if (this.size === 'small') {
        this.setSize('big');
        SMR.Audio.sfx('power');
      } else {
        SMR.Audio.sfx('coin');
      }
      this.size = kind === 'bloom' ? 'fire' : (this.size === 'small' ? 'big' : this.size);
      if (kind === 'bloom' && this.size !== 'fire') { this.size = 'fire'; SMR.Audio.sfx('power'); }
      this.freeze = 14;
      this.g.freeze = 12;
    }

    /* ---------------- main update -------------------------------- */
    update(input) {
      const g = this.g;
      this.stateT++;
      if (this.invul > 0) this.invul--;
      if (this.star > 0) {
        this.star--;
        if (this.star === 120 && g.music) g.music('ground');
        if (this.star <= 0 && g.music) g.music(g.themeSong());
      }

      switch (this.state) {
        case 'dead': return this.updateDead();
        case 'pipe': return this.updatePipe();
        case 'flag': return this.updateFlag();
        case 'walkoff': return this.updateWalkoff();
        case 'win': this.vx = 0; return;
      }

      if (this.freeze > 0) {
        this.freeze--;
        this.vx = 0;
        this.vy = Math.min(this.vy + PH.GRAV_FALL, PH.MAX_FALL);
        SMR.Phys.move(this, g.level);
        this.checkHazards();
        return;
      }

      /* ---------------- horizontal ------------------------------ */
      const wantRun = input.down('run');
      const maxSpd = wantRun ? PH.RUN_MAX : PH.WALK_MAX;
      const accel = wantRun ? PH.RUN_ACCEL : PH.ACCEL;
      const L = input.down('left'), R = input.down('right');

      this.skid = false;
      if (L && !R) {
        if (this.vx > 0.05 && this.onGround) { this.skid = true; this.vx -= PH.SKID; }
        else if (this.vx > -maxSpd) this.vx -= accel;
        this.facing = -1;
      } else if (R && !L) {
        if (this.vx < -0.05 && this.onGround) { this.skid = true; this.vx += PH.SKID; }
        else if (this.vx < maxSpd) this.vx += accel;
        this.facing = 1;
      } else {
        if (this.vx > 0) this.vx = Math.max(0, this.vx - PH.FRICTION);
        else if (this.vx < 0) this.vx = Math.min(0, this.vx + PH.FRICTION);
      }
      if (!this.onGround && Math.abs(this.vx) > maxSpd) {
        this.vx = SMR.approach(this.vx, SMR.sign(this.vx) * maxSpd, PH.AIR_DRAG);
      }
      this.vx = SMR.clamp(this.vx, -PH.RUN_MAX, PH.RUN_MAX);

      /* ---------------- jump ------------------------------------ */
      if (input.pressed('jump')) this.buffer = 6;
      if (this.buffer > 0) this.buffer--;
      if (this.buffer > 0 && this.onGround) {
        const fast = Math.abs(this.vx);
        this.vy = PH.JUMP_V - (PH.JUMP_V_RUN - PH.JUMP_V) * SMR.clamp(fast / PH.RUN_MAX, 0, 1);
        this.onGround = false;
        this.jumping = true;
        this.buffer = 0;
        this.jumpHeld = true;
        SMR.Audio.sfx(this.big ? 'bigjump' : 'jump');
      }
      if (!input.down('jump')) this.jumpHeld = false;
      if (this.vy >= 0) this.jumping = false;

      /* gravity: three rates, exactly the trick that gives the
         original its short-hop-vs-full-jump contrast */
      if (this.jumping && this.jumpHeld && this.vy < 0) this.vy += PH.GRAV_HOLD;
      else if (this.vy < 0) this.vy += PH.GRAV_RISE;
      else this.vy += PH.GRAV_FALL;
      if (this.vy > PH.MAX_FALL) this.vy = PH.MAX_FALL;

      /* ---------------- fireballs -------------------------------- */
      if (input.pressed('run') && this.size === 'fire') g.throwFire(this);

      /* ---------------- move ------------------------------------- */
      /* remember where the feet were: the stomp test compares this
         with the enemy's cap so a fast fall cannot count as a hit */
      this.prevBottom = this.y + this.h;
      const r = SMR.Phys.move(this, g.level);
      this.onGround = r.floor || SMR.Phys.onGround(this, g.level, 0);
      if (r.floor) { this.jumping = false; }
      if (r.ceil || r.hits.length) g.bonk(this, SMR.Phys.bestHeadHit(r, this));

      this.dist += Math.abs(this.vx);
      this.anim++;

      /* ---------------- world interaction ------------------------ */
      this.checkHazards();
      this.checkPipes(input);
      this.checkGoal();

      if (this.x < 0) { this.x = 0; this.vx = 0; }
      if (this.y > SMR.VIEW_H + 24) this.die();
    }

    checkHazards() {
      if (this.star > 0 || this.dead) return;
      const x0 = Math.floor((this.x + 2) / TS), x1 = Math.floor((this.x + this.w - 3) / TS);
      const y0 = Math.floor((this.y + 1) / TS), y1 = Math.floor((this.y + this.h - 1) / TS);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        if (SMR.DEADLY.has(this.g.level.t(tx, ty))) { this.die(); return; }
      }
    }

    checkPipes(input) {
      if (!input.down('down') || !this.onGround || this.state !== 'normal') return;
      const tx = Math.floor((this.x + this.w / 2) / TS);
      const ty = Math.floor((this.y + this.h + 1) / TS);
      if (SMR.WARPTOP.has(this.g.level.t(tx, ty))) {
        const w = this.g.level.warps.find(w => w.tx === tx || w.tx + 1 === tx);
        if (w) {
          this.state = 'pipe'; this.stateT = 0; this.vx = 0; this.vy = 0;
          this.pipeWarp = w;
          this.x = tx * TS + 2;
          SMR.Audio.jingle('pipe');
        }
      }
    }

    updatePipe() {
      this.stateT++;
      this.y += 0.7;
      if (this.stateT > 34) {
        this.state = 'normal';
        this.g.enterWarp(this.pipeWarp);
      }
    }

    checkGoal() {
      const g = this.g;
      if (!g.level.goal || this.state !== 'normal') return;
      const gl = g.level.goal;
      const poleX = gl.tx * TS;
      if (this.x + this.w >= poleX + 4 && this.x <= poleX + 12 && this.y + this.h > gl.ty * TS - 8) {
        this.grabFlag(poleX, gl.ty);
      }
    }

    grabFlag(poleX, baseTy) {
      const g = this.g;
      this.state = 'flag';
      this.stateT = 0;
      this.vx = 0; this.vy = 0;
      this.x = poleX - 4;
      this.flagBottom = (baseTy + 1) * TS - this.h;
      this.poleX = poleX;
      g.scoreFlag(Math.max(0, this.flagBottom - this.y));
      SMR.Audio.stop();
      SMR.Audio.jingle('flag');
    }

    updateFlag() {
      this.stateT++;
      if (this.y < this.flagBottom) { this.y = Math.min(this.flagBottom, this.y + 2.4); return; }
      if (this.stateT > 34) {
        this.state = 'walkoff';
        this.stateT = 0;
        this.facing = 1;
      }
    }

    updateWalkoff() {
      this.stateT++;
      this.vx = 0.9;
      this.vy = Math.min(this.vy + PH.GRAV_FALL, PH.MAX_FALL);
      SMR.Phys.move(this, this.g.level);
      this.dist += Math.abs(this.vx);
      this.anim++;
      if (this.stateT > 110 || this.x > this.g.castleDoorX()) {
        this.state = 'win';
        this.g.levelComplete();
      }
    }

    updateDead() {
      this.stateT++;
      if (this.stateT === 1) { this.vy = 0; }
      if (this.stateT > 26) {
        this.vy = Math.min(this.vy + 0.32, 7);
        this.y += this.vy;
      }
      if (this.stateT > 170) this.g.lifeLost();
    }

    /* ---------------- rendering ---------------------------------- */
    get palName() {
      if (this.star > 0) return SMR.STAR_PALS[Math.floor(this.star / 4) % SMR.STAR_PALS.length];
      if (this.size === 'fire') return 'fire';
      return 'mario';
    }

    frameName() {
      const b = this.big ? 'big' : 'small';
      if (this.dead) return 'm_' + b + '_dead';
      if (this.state === 'flag') return 'm_big_jump'.replace('big', b);
      if (!this.onGround) return 'm_' + b + '_jump';
      if (this.skid) return 'm_' + b + '_skid';
      if (Math.abs(this.vx) < 0.06) return 'm_' + b + '_stand';
      const cyc = Math.floor(this.dist / Math.max(3, 11 - Math.abs(this.vx) * 5)) % 3;
      return 'm_' + b + '_run' + cyc;
    }

    draw(ctx, cam) {
      if (this.invul > 0 && (this.invul >> 1) % 2 === 0 && !this.dead) return;
      if (this.state === 'pipe' && this.stateT > 22) return;   /* slipped in */
      const name = this.frameName();
      const img = SMR.Sprites.get(name, this.palName);
      let X = Math.round(this.x - cam) - 2;
      let Y = Math.round(this.y) - (this.big ? 2 : 0);
      if (this.state === 'pipe') {
        /* only the top half is visible while descending */
        ctx.save();
        ctx.beginPath();
        ctx.rect(X - 4, Y - 40, 24, (Math.floor((this.y + this.h) / 16) * 16) - Y + 4 - 40 + 40);
        ctx.clip();
      }
      if (this.facing < 0) {
        ctx.save();
        ctx.translate(X + 16, Y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0);
        ctx.restore();
      } else ctx.drawImage(img, X, Y);
      if (this.state === 'pipe') ctx.restore();
    }
  }

  SMR.Player = Player;
})();
