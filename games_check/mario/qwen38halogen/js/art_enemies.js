/* =====================================================================
 * art_enemies.js - the mushroom army + power-ups
 *   goomba  : the classic stompable shiitake (brown/blue/gray by theme)
 *   para    : winged shroom, hops and glides; loses wings when stomped
 *   spkey   : spore-shroom with a spiky cap - cannot be stomped
 *   charger : small red shroomling that sprints at you when it spots you
 *   boss    : MEGA SHROOM, 32x32
 * Chars: D outline  M body  L stem/feet  E eye-white  N pupil
 *        K black    R accent(red) V green  W white  F wing
 * ===================================================================== */
(function () {
  const S = SMR.Sprites;

  function L(spec, w) {
    w = w || 16;
    /* a row with no digits is already literal pixel text - pass through */
    if (!/[0-9]/.test(spec)) {
      if (spec.length !== w) throw new Error('literal row is ' + spec.length + 'px (want ' + w + ')');
      return spec;
    }
    let s = '';
    const t = spec.trim();
    if (t.length) {
      for (const tok of t.split(/\s+/)) {
        const n = parseInt(tok.slice(0, -1), 10);
        const ch = tok.slice(-1);
        if (!n || n < 0 || ch.length !== 1) throw new Error('bad row token "' + tok + '"');
        s += ch.repeat(n);
      }
    }
    if (s.length !== w) throw new Error('row is ' + s.length + 'px (want ' + w + '): "' + spec + '"');
    return s;
  }
  const E = '.'.repeat(16);

  /* move every pixel of one char by dx/dy - used to animate wings/feet
     (the original literally flipped one Goomba sprite to walk)          */
  function offsetChar(rows, ch, dx, dy) {
    const h = rows.length, w = rows[0].length;
    const g = rows.map(r => r.split(''));
    const out = rows.map(r => r.split('').map(c => (c === ch ? '.' : c)));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (g[y][x] !== ch) continue;
      const ny = y + dy, nx = x + dx;
      if (ny >= 0 && ny < h && nx >= 0 && nx < w && out[ny][nx] === '.') out[ny][nx] = ch;
    }
    return out.map(r => r.join(''));
  }

  /* ------------------------------------------------------------------
   * GOOMBA - dome cap, angry brows, tan stem, two feet
   * ---------------------------------------------------------------- */
  const GOOMBA_BODY = [
    L('5. 6D 5.'),
    L('3. 2D 8M 2D 1.'),
    L('2. 1D 10M 1D 2.'),
    L('1. 1D 12M 1D 1.'),
    L('1. 2D 2E 1D 4M 1D 2E 2D 1.'),
    L('1. 2D 1N 1E 1D 4M 1D 1E 1N 2D 1.'),
    L('1. 2D 2E 1D 4M 1D 2E 2D 1.'),
    L('1. 1D 4M 4K 4M 1D 1.'),
    L('2. 1D 4M 2K 4M 1D 2.'),
    L('3. 2D 6M 2D 3.'),
    L('4. 8L 4.'),
    L('3. 1L 2D 4L 2D 1L 3.'),
    L('3. 2L 1D 4L 1D 2L 3.')
  ];
  const FEET_A = [L('2. 4L 4. 4L 2.'), L('2. 4L 4. 4L 2.'), L('2. 3D 6. 3D 2.')];
  const FEET_B = [L('1. 5L 4. 4L 2.'), L('1. 5L 4. 4L 2.'), L('1. 4D 6. 3D 2.')];

  S.art('goomba0', GOOMBA_BODY.concat(FEET_A));
  S.art('goomba1', GOOMBA_BODY.concat(FEET_B));

  S.art('goomba_squash', [
    E, E, E, E, E, E, E, E, E,
    L('3. 10D 3.'),
    L('2. 1D 4M 2K 4M 1D 2.'),
    L('1. 1D 12M 1D 1.'),
    L('1. 1D 12M 1D 1.'),
    L('2. 12L 2.'),
    L('2. 3L 6. 3L 2.'),
    E
  ]);

  /* ------------------------------------------------------------------
   * PARA-SHROOM - same body, plus wings (char F) that flap
   * ---------------------------------------------------------------- */
  const PARA = [
    L('4. 6D 6.'),
    L('3. 2D 6M 2D 3.'),
    L('2F 1. 1D 8M 1D 1. 2F'),
    L('2F 1D 10M 1D 2F'),
    L('2F 2D 2E 1D 2M 1D 2E 2D 2F'),
    L('2F 2D 1N 1E 1D 2M 1D 1E 1N 2D 2F'),
    L('2F 2D 2E 1D 2M 1D 2E 2D 2F'),
    L('1. 1D 4M 4K 4M 1D 1.'),
    L('2. 1D 4M 2K 4M 1D 2.'),
    L('3. 2D 6M 2D 3.'),
    L('4. 8L 4.'),
    L('3. 1L 2D 4L 2D 1L 3.'),
    L('3. 2L 1D 4L 1D 2L 3.'),
    L('2. 4L 4. 4L 2.'),
    L('2. 4L 4. 4L 2.'),
    L('2. 3D 6. 3D 2.')
  ];
  S.art('para0', PARA);
  S.art('para1', offsetChar(PARA, 'F', 0, 2));

  /* ------------------------------------------------------------------
   * SPIKY SPORE-SHROOM - barbed cap, stomp hurts
   * ---------------------------------------------------------------- */
  const SPKEY = [
    L('2. 1R 2. 1R 2. 1R 2. 1R 2. 1R 1.'),
    L('2. 12D 2.'),
    L('1. 1D 2W 9R 1D 2.'),
    L('1. 1D 12R 1D 1.'),
    L('1. 1D 2E 8R 2E 1D 1.'),
    L('1. 1D 1E 1N 8R 1N 1E 1D 1.'),
    L('1. 1D 2E 8R 2E 1D 1.'),
    L('1. 1D 4R 4K 4R 1D 1.'),
    L('2. 1D 4L 2K 4L 1D 2.'),
    L('3. 2D 6L 2D 3.'),
    L('4. 8L 4.'),
    L('3. 1L 2D 4L 2D 1L 3.'),
    L('3. 2L 1D 4L 1D 2L 3.'),
    L('2. 4L 4. 4L 2.'),
    L('2. 4L 4. 4L 2.'),
    L('2. 3D 6. 3D 2.')
  ];
  S.art('spkey0', SPKEY);
  S.art('spkey1', SPKEY.slice(0, 13).concat([
    L('1. 5L 4. 4L 2.'), L('1. 5L 4. 4L 2.'), L('1. 4D 6. 3D 2.')
  ]));

  /* ------------------------------------------------------------------
   * SHROOMLING - small, red cap, charges
   * ---------------------------------------------------------------- */
  const CH = [
    E,
    L('5. 6D 5.'),
    L('3. 2D 8R 2D 1.'),
    L('1. 1D 12R 1D 1.'),
    L('1. 1D 1E 1N 8R 1N 1E 1D 1.'),
    L('1. 1D 1E 1N 8R 1N 1E 1D 1.'),
    L('1. 1D 12R 1D 1.'),
    L('2. 1D 4R 2K 4R 1D 2.'),
    L('3. 1D 8L 1D 3.'),
    L('3. 10L 3.'),
    L('3. 1L 2D 4L 2D 1L 3.'),
    L('2. 4L 4. 4L 2.'),
    L('2. 4L 4. 4L 2.'),
    L('2. 3D 6. 3D 2.'),
    E, E
  ];
  S.art('charger0', CH);
  S.art('charger1', CH.slice(0, 11).concat([
    L('1. 5L 4. 4L 2.'), L('1. 5L 4. 4L 2.'), L('1. 4D 6. 3D 2.'), E, E
  ]));

  /* ------------------------------------------------------------------
   * MEGA SHROOM (boss) - 32x32
   * ---------------------------------------------------------------- */
  const B = s => L(s, 32), E32 = '.'.repeat(32);
  const BOSS_A = [
    B('10. 12D 10.'),
    B('7. 3D 12M 3D 7.'),
    B('5. 2D 18M 2D 5.'),
    B('4. 1D 22M 1D 4.'),
    B('3. 1D 24M 1D 3.'),
    B('2. 1D 26M 1D 2.'),
    B('2. 1D 26M 1D 2.'),
    B('1. 1D 28M 1D 1.'),
    B('1. 1D 28M 1D 1.'),
    B('1. 1D 4E 1D 18M 1D 4E 1D 1.'),
    B('1. 1D 2E 2N 1D 18M 1D 2N 2E 1D 1.'),
    B('1. 1D 2E 2N 1D 18M 1D 2N 2E 1D 1.'),
    B('1. 1D 4E 1D 18M 1D 4E 1D 1.'),
    B('1. 1D 28M 1D 1.'),
    B('1. 1D 9M 10K 9M 1D 1.'),
    B('1. 1D 4M 2W 16M 2W 4M 1D 1.'),
    B('2. 1D 26M 1D 2.'),
    B('3. 1D 24M 1D 3.'),
    B('4. 2D 20M 2D 4.'),
    B('6. 20L 6.'),
    B('5. 22L 5.'),
    B('5. 22L 5.'),
    B('5. 2D 18L 2D 5.'),
    B('5. 22L 5.'),
    B('4. 1L 2D 5L 8. 5L 2D 1L 4.'),
    B('4. 8L 8. 8L 4.'),
    B('4. 8L 8. 8L 4.'),
    B('4. 8L 8. 8L 4.'),
    B('3. 9L 10. 9L 1.'),
    B('3. 9D 10. 9D 1.'),
    E32, E32
  ];
  const BOSS_B = BOSS_A.slice(0, 24).concat([
    B('6. 1L 2D 14L 2D 1L 6.'),
    B('6. 20L 6.'),
    B('6. 20L 6.'),
    B('6. 20L 6.'),
    B('6. 20D 6.'),
    E32, E32, E32
  ]);
  S.art('boss0', BOSS_A);
  S.art('boss1', BOSS_B);

  /* ------------------------------------------------------------------
   * POWER-UPS
   * ---------------------------------------------------------------- */
  const CAP = [
    L('4. 8D 4.'),
    L('3. 1D 8C 1D 3.'),
    L('2. 1D 10C 1D 2.'),
    L('2. 1D 1C 2W 4C 2W 1C 1D 2.'),
    L('1. 1D 1C 3W 4C 3W 1C 1D 1.'),
    L('1. 1D 1C 3W 4C 3W 1C 1D 1.'),
    L('1. 1D 2C 2W 4C 2W 2C 1D 1.'),
    L('2. 12D 2.')
  ];
  const STEM = [
    L('3. 1D 8E 1D 3.'),
    L('3. 1D 1N 6L 1N 1D 3.'),
    L('3. 1D 8L 1D 3.'),
    L('3. 1D 8L 1D 3.'),
    L('3. 1D 8L 1D 3.'),
    L('3. 1D 8L 1D 3.'),
    L('3. 1D 8L 1D 3.'),
    L('4. 8D 4.')
  ];
  /* C = cap colour: red for the Super Shroom, green for the 1-Up */
  S.art('shroom', CAP.concat(STEM));
  S.art('oneup', CAP.map(r => r.replace(/C/g, 'V')).concat(STEM));

  /* Fire Bloom - the "throw fireballs" flower */
  S.art('bloom', [
    L('5. 2D 2. 2D 5.'),
    L('4. 1R 2D 2W 2D 1R 4.'),
    L('3. 1R 1W 2D 2M 2D 1W 1R 3.'),
    L('3. 1W 2R 4M 2R 1W 3.'),
    L('2. 1W 2R 6M 2R 1W 2.'),
    L('2. 1W 2R 6M 2R 1W 2.'),
    L('3. 1W 2R 4M 2R 1W 3.'),
    L('3. 1R 1W 2D 2M 2D 1W 1R 3.'),
    L('4. 1R 2D 2W 2D 1R 4.'),
    L('5. 2D 2. 2D 5.'),
    L('7. 2V 7.'),
    L('6. 1V 1. 1V 7.'),
    L('4. 2V 1. 1V 8.'),
    L('3. 1V 2. 1V 9.'),
    L('4. 2V 10.'),
    L('6. 1V 9.')
  ]);

  /* Lucky Star */
  S.art('star', [
    L('7. 2M 7.'),
    L('6. 4M 6.'),
    L('5. 6M 5.'),
    L('4. 8M 4.'),
    L('1. 14M 1.'),
    L('1. 1N 12M 1N 1.'),
    L('1. 1N 12M 1N 1.'),
    L('2. 12M 2.'),
    L('3. 3M 4. 3M 3.'),
    L('3. 2M 6. 2M 3.'),
    L('2. 2M 8. 2M 2.'),
    L('1. 2M 10. 2M 1.'),
    L('1. 1M 12. 1M 1.'),
    E, E, E
  ]);

  /* ------------------------------------------------------------------
   * procedurally baked little sprites: coin, fireball, brick shard
   * ---------------------------------------------------------------- */
  /* coin: 4 spin frames, drawn as a narrowing gold disc */
  (function () {
    const widths = [12, 8, 4, 8];
    for (let f = 0; f < 4; f++) {
      const w = widths[f];
      const rows = [];
      for (let y = 0; y < 16; y++) {
        const t = (y - 7.5) / 8;
        let hw = Math.round((w / 2) * Math.sqrt(Math.max(0, 1 - t * t)));
        if (hw < 0) hw = 0;
        let row = '';
        for (let x = 0; x < 16; x++) {
          const c = x - 7.5;
          if (Math.abs(c) > hw) row += '.';
          else if (Math.abs(c) === hw) row += 'D';
          else if (c < -hw * 0.35 && c > -hw * 0.85) row += 'L';
          else row += 'M';
        }
        rows.push(row);
      }
      S.art('coin' + f, rows);
    }
  })();

  /* fireball: 2 frames of a spinning orange/gold ball (8x8) */
  for (let f = 0; f < 2; f++) {
    const rows = [];
    for (let y = 0; y < 8; y++) {
      let row = '';
      for (let x = 0; x < 8; x++) {
        const dx = (x - 3.5) / 3.5, dy = (y - 3.5) / 3.5;
        const d = dx * dx + dy * dy;
        let ch = '.';
        if (d <= 1) ch = 'R';
        if (d <= 0.45) ch = 'M';
        if (d <= 1 && d > 0.72) ch = 'D';
        const spin = ((x + y + f * 3) % 4 === 0) && d <= 0.8;
        if (spin) ch = 'L';
        row += ch;
      }
      rows.push(row);
    }
    S.art('fire' + f, rows);
  }

  /* brick shard (8x8) */
  S.art('shard', [
    'DDDDDDDD',
    'DMMMMMMD',
    'DMMMMMMD',
    'DMMMLMMD',
    'DMLLMDDD',
    'DDLLLDDD',
    'DDDD.DDD',
    'DDD...DD'
  ]);

  /* goal flag: a pennant that slides down the pole, hoist on the right
     so the pole edge lines up with the tile it is drawn against */
  (function () {
    const H = 14, W = 16, rows = [];
    for (let y = 0; y < H; y++) {
      const edge = 3 + Math.round(Math.abs(y - 6.5) * 1.55);
      let row = '';
      for (let x = 0; x < W; x++) {
        let ch = '.';
        if (x >= edge && x <= 13) ch = 'R';
        if (ch === 'R' && (y === 0 || y === H - 1 || x === edge)) ch = 'D';
        if (x >= 14) ch = 'D';                       /* the ring on the pole */
        if (ch === 'R' && x >= 9 && x <= 11 && y >= 5 && y <= 8) ch = 'W';
        row += ch;
      }
      rows.push(row);
    }
    S.art('flag', rows);
  })();
})();
