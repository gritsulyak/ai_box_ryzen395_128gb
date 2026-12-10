/* =====================================================================
 * entities.js - enemies, items, projectiles, particles
 * The whole hostile cast is a mushroom, per the brief:
 *   goomba  walks and dies to one stomp
 *   para    hops and glides; one stomp takes the wings off
 *   spkey   barbed cap - stomping it hurts YOU
 *   charger spots you and sprints
 *   boss    MEGA SHROOM, 5 hits, spawns minions as it weakens
 * ===================================================================== */
(function () {
  const P = SMR.PAL, TS = SMR.TS, PH = SMR.PHYS, T = SMR.T;

  class Ent {
    constructor(g, x, y, w, h) {
      this.g = g; this.x = x; this.y = y; this.w = w; this.h = h;
      this.vx = 0; this.vy = 0;
      this.remove = false; this.kills = false; this.stompable = false;
      this.gravity = true;
    }
    get cx() { return this.x + this.w / 2; }
    get cy() { return this.y + this.h / 2; }
    hit(o) { return SMR.aabb(this, o); }
    fall() {
      if (!this.gravity) return;
      this.vy = Math.min(this.vy + PH.GRAV_FALL, PH.MAX_FALL);
    }
    /* walk with tile collision; returns collision result */
    walk() {
      this.fall();
      return SMR.Phys.move(this, this.g.level);
    }
  }

  /* ================================================================
   * mushroom enemies
   * ============================================================== */
  class Shroom extends Ent {
    constructor(g, x, y, kind) {
      super(g, x, y, 14, 14);
      this.kind = kind;
      this.x += 1; this.y += 2;
      this.vx = -PH.ENEMY_WALK;
      this.anim = 0;
      this.stompable = true;
      this.isEnemy = true;
      this.kills = true;
      this.hittableByFire = true;
      this.score = SMR.SCORE.STOMP;
    }
    pal() { return this.g.themePal(); }
    frame() { return (this.anim >> 3) & 1; }
    update() {
      this.anim++;
      const r = this.walk();
      if (r.left) this.vx = PH.ENEMY_WALK;
      else if (r.right) this.vx = -PH.ENEMY_WALK;
      if (this.y > SMR.VIEW_H + 64) this.remove = true;
    }
    /* generic 2-frame walk draw */
    draw(ctx, cam) {
      const f = this.frame();
      const img = SMR.Sprites.get(this.name() + f, this.pal());
      ctx.drawImage(img, Math.round(this.x - cam - 1), Math.round(this.y - 2));
    }
  }

  class Goomba extends Shroom {
    constructor(g, x, y) { super(g, x, y, 'goomba'); }
    name() { return 'goomba'; }
    /* squashed flat for a moment before it vanishes */
    squash() {
      this.squashed = true; this.vx = 0; this.gravity = false;
      this.squashT = 0;
    }
    update() {
      if (this.squashed) {
        if (++this.squashT > 24) this.remove = true;
        return;
      }
      super.update();
    }
    draw(ctx, cam) {
      const img = SMR.Sprites.get(this.squashed ? 'goomba_squash' : 'goomba' + this.frame(), this.pal());
      ctx.drawImage(img, Math.round(this.x - cam - 1),
        Math.round(this.y - 2 + (this.squashed ? 8 : 0)));
    }
  }

  class Para extends Shroom {
    constructor(g, x, y) {
      super(g, x, y, 'para');
      this.wings = true;
      this.vx = -PH.ENEMY_WALK * 1.15;
    }
    name() { return this.wings ? 'para' : 'goomba'; }
    pal() { return this.wings ? 'wing' : this.g.themePal(); }
    update() {
      this.anim++;
      if (this.wings) {
        this.fall();
        if (this.vy > 0.9) this.vy = 0.9;              /* glide */
      } else this.fall();
      const r = SMR.Phys.move(this, this.g.level);
      if (r.left) this.vx = PH.ENEMY_WALK * 1.15;
      else if (r.right) this.vx = -PH.ENEMY_WALK * 1.15;
      if (r.floor && this.wings) this.vy = -3.1;        /* hop */
      else if (r.floor && !this.wings) { /* landed */ }
      if (this.y > SMR.VIEW_H + 64) this.remove = true;
    }
    /* losing its wings turns it into an ordinary ground shroom */
    stomp(g) {
      if (this.wings) {
        this.wings = false;
        this.stompable = true;
        this.vy = -1.5;
        SMR.Audio.sfx('stomp');
        return false;                                  /* not dead yet */
      }
      return true;
    }
  }

  class Spkey extends Shroom {
    constructor(g, x, y) { super(g, x, y, 'spkey'); this.stompable = false; }
    name() { return 'spkey'; }
    pal() { return 'spkey'; }
  }

  class Charger extends Shroom {
    constructor(g, x, y) {
      super(g, x, y, 'charger');
      this.w = 12; this.h = 12; this.x += 1; this.y += 2;
      this.charge = 0;
    }
    name() { return 'charger'; }
    update() {
      this.anim++;
      const p = this.g.player;
      if (p && !p.dead) {
        const dx = p.cx - this.cx;
        const near = Math.abs(dx) < 56 && Math.abs(p.cy - this.cy) < 24;
        if (near && this.charge <= 0 && Math.sign(dx) !== 0) {
          this.charge = 70;
          this.vx = Math.sign(dx) * PH.ENEMY_CHARGE;
          SMR.Audio.sfx('blip');
        }
      }
      if (this.charge > 0) this.charge--;
      else if (this.vx === 0) this.vx = -PH.ENEMY_WALK;
      const r = this.walk();
      if (r.left) this.vx = PH.ENEMY_WALK;
      else if (r.right) this.vx = -PH.ENEMY_WALK;
      if (this.y > SMR.VIEW_H + 64) this.remove = true;
    }
  }

  /* ================================================================
   * MEGA SHROOM - the boss
   * ============================================================== */
  class Boss extends Ent {
    constructor(g, x, y) {
      super(g, x - 8, y, 32, 32);
      this.hp = 5;
      this.state = 'wake';
      this.t = 0;
      this.inv = 0;
      this.stompable = true;
      this.isEnemy = true;
      this.hittableByFire = true;
      this.face = -1;
      this.hopT = 90;
      this.kills = true;
      this.score = SMR.SCORE.BOSS;
      this.y = y - 16;
    }
    update() {
      this.t++;
      if (this.inv > 0) this.inv--;

      if (this.state === 'dying') {
        this.vy = Math.min(this.vy + 0.5, 8);
        this.y += this.vy;
        if (this.y > SMR.VIEW_H + 80) this.remove = true;
        return;
      }
      if (this.state === 'hurt') {
        if (this.t > 40) { this.state = 'walk'; this.t = 0; }
        this.vx = 0;
        this.fall();
        SMR.Phys.move(this, this.g.level);
        return;
      }

      const p = this.g.player;
      const dir = p ? (p.cx < this.cx ? -1 : 1) : this.face;
      this.face = dir;

      if (this.state === 'wake') {
        this.vx = dir * 0.5;
        if (this.t > 70) { this.state = 'walk'; this.t = 0; }
      } else {
        /* pace toward the player, then leap */
        this.vx = dir * 0.55;
        this.hopT--;
        const grounded = SMR.Phys.onGround(this, this.g.level, 0);
        if (this.hopT <= 0 && grounded) {
          this.vy = -6.6;
          this.vx = dir * 1.5;
          this.hopT = 110 + Math.floor(Math.random() * 50);
          this.state = 'leap';
        }
        if (this.state === 'leap' && grounded && this.vy === 0) {
          this.state = 'walk';
          SMR.Audio.sfx('bump');
          this.g.shake = 8;
          /* weakened bosses throw off minions */
          if (this.hp <= 3 && this.g.countKind('charger') < 4) {
            this.g.spawnKind('charger', this.x + (this.face * 22), this.y + 16);
          }
        }
      }
      this.fall();
      const r = SMR.Phys.move(this, this.g.level);
      if (r.left) this.vx = 0.6;
      else if (r.right) this.vx = -0.6;
    }
    hurt(fromStomp) {
      if (this.inv > 0 || this.state === 'dying') return false;
      this.hp--;
      this.inv = 45;
      this.t = 0;
      this.state = 'hurt';
      SMR.Audio.sfx('bossHit');
      this.g.shake = 6;
      if (this.hp <= 0) {
        this.state = 'dying';
        this.vy = -3;
        this.gravity = false;
        this.g.bossDefeated();
      } else if (this.hp <= 2 && this.g.countKind('charger') < 4) {
        this.g.spawnKind('charger', this.x + this.face * 24, this.y + 12);
      }
      return true;
    }
    draw(ctx, cam) {
      if (this.inv > 0 && (this.inv >> 1) % 2 === 0) return;   /* flash */
      const f = (this.t >> 4) & 1;
      const img = SMR.Sprites.get('boss' + f, this.g.themePal());
      const X = Math.round(this.x - cam), Y = Math.round(this.y);
      if (this.face > 0) {
        ctx.save(); ctx.translate(X + 32, Y); ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0); ctx.restore();
      } else ctx.drawImage(img, X, Y);
    }
  }

  /* ================================================================
   * items
   * ============================================================== */
  class PowerUp extends Ent {
    constructor(g, x, y, kind, fromBlock) {
      super(g, x, y, 15, 15);
      this.kind = kind;                    /* shroom | bloom | star | oneup */
      this.emerge = fromBlock ? 16 : 0;    /* px still to rise out of block */
      this.t = 0;
      this.gravity = kind !== 'bloom';
      this.collectable = true;
      this.isItem = true;
      if (kind === 'star') { this.vy = -2.2; this.vx = 0.7; }
      else if (kind !== 'bloom') this.vx = 0.55;
    }
    get artName() {
      return { shroom: 'shroom', bloom: 'bloom', star: 'star', oneup: 'oneup' }[this.kind];
    }
    update() {
      this.t++;
      if (this.emerge > 0) {
        const d = Math.min(1, this.emerge);
        this.y -= d; this.emerge -= d;
        return;
      }
      if (this.kind === 'bloom') return;
      this.fall();
      const r = SMR.Phys.move(this, this.g.level);
      if (r.left) this.vx = 0.55;
      else if (r.right) this.vx = -0.55;
      if (r.floor && this.kind === 'star') this.vy = -3.4;
      if (this.y > SMR.VIEW_H + 48) this.remove = true;
    }
    draw(ctx, cam) {
      const img = SMR.Sprites.get(this.artName, this.kind === 'star' ? 'gold' : 'item');
      ctx.drawImage(img, Math.round(this.x - cam), Math.round(this.y));
    }
  }

  class CoinPop extends Ent {
    constructor(g, x, y) {
      super(g, x, y, 12, 16);
      this.vy = -5.4; this.t = 0; this.gravity = false;
    }
    update() {
      this.t++;
      this.vy += 0.42;
      this.y += this.vy;
      if (this.t > 26) this.remove = true;
    }
    draw(ctx, cam) {
      const f = Math.floor(this.t / 3) % 4;
      ctx.drawImage(SMR.Sprites.get('coin' + f, 'gold'), Math.round(this.x - cam) - 2, Math.round(this.y));
    }
  }

  class Fireball extends Ent {
    constructor(g, x, y, dir) {
      super(g, x, y, 8, 8);
      this.vx = dir * PH.FIREBALL_V;
      this.vy = 0.6;
      this.t = 0;
      this.kills = true;
      this.isFire = true;
      this.bounces = 0;
    }
    update() {
      this.t++;
      this.vy = Math.min(this.vy + PH.FIREBALL_G, 5);
      const r = SMR.Phys.move(this, this.g.level);
      if (r.floor) { this.vy = PH.FIREBALL_BOUNCE; this.bounces++; }
      if (r.ceil || r.left || r.right || this.bounces > 8) {
        this.remove = true;
        this.g.puff(this.x + 4, this.y + 4);
      }
      if (this.y > SMR.VIEW_H + 32) this.remove = true;
    }
    draw(ctx, cam) {
      ctx.drawImage(SMR.Sprites.get('fire' + ((this.t >> 2) & 1), 'ball'),
        Math.round(this.x - cam), Math.round(this.y));
    }
  }

  class Shard extends Ent {
    constructor(g, x, y, vx, vy) {
      super(g, x, y, 8, 8);
      this.vx = vx; this.vy = vy; this.t = 0;
    }
    update() {
      this.t++;
      this.vy = Math.min(this.vy + 0.42, 7);
      const r = SMR.Phys.move(this, this.g.level);
      if (r.floor) this.vy = -3.1;
      if (this.t > 70) this.remove = true;
    }
    draw(ctx, cam) {
      ctx.save();
      ctx.translate(Math.round(this.x - cam) + 4, Math.round(this.y) + 4);
      ctx.rotate((this.t * 0.22) % (Math.PI * 2));
      ctx.drawImage(SMR.Sprites.get('shard', 'brick'), -4, -4);
      ctx.restore();
    }
  }

  class Popup extends Ent {
    constructor(g, x, y, text, color) {
      super(g, x, y, 1, 1);
      this.text = text; this.color = color || P.white; this.t = 0;
      this.gravity = false;
    }
    update() {
      this.t++;
      this.y -= 0.55;
      if (this.t > 46) this.remove = true;
    }
    draw(ctx, cam) {
      if (this.t > 30 && (this.t >> 1) % 2 === 0) return;
      SMR.textC(ctx, this.text, Math.round(this.x - cam), Math.round(this.y), this.color, 1);
    }
  }

  /* the flag that slides down the goal pole */
  class GoalFlag extends Ent {
    constructor(g, x, y) {
      super(g, x, y, 14, 12);
      this.gravity = false;
      this.targetY = y;
    }
    update() {
      if (this.y < this.targetY) this.y = Math.min(this.targetY, this.y + 1.6);
    }
    draw(ctx, cam) {
      ctx.drawImage(SMR.Sprites.get('flag', 'item'), Math.round(this.x - cam) - 12, Math.round(this.y));
    }
  }

  SMR.Entities = {
    Ent, Shroom, Goomba, Para, Spkey, Charger, Boss,
    PowerUp, CoinPop, Fireball, Shard, Popup, GoalFlag,
    FACTORY: {
      goomba: (g, x, y) => new Goomba(g, x, y),
      para: (g, x, y) => new Para(g, x, y),
      spkey: (g, x, y) => new Spkey(g, x, y),
      charger: (g, x, y) => new Charger(g, x, y),
      boss: (g, x, y) => new Boss(g, x, y)
    }
  };
})();
