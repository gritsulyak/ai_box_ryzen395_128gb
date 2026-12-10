/* =====================================================================
 * art_mario.js - the plumber. 16x16 small, 16x32 super.
 * Chars: R cap/shirt  S skin  H hair+moustache  O overalls  K black
 * Rows are written in a tiny run-length DSL: "5. 5R 6." -> 16 px.
 * ===================================================================== */
(function () {
  const S = SMR.Sprites;

  /* build a 16px row from "count+char" tokens; throws if not 16 wide */
  function L(spec) {
    /* a row with no digits is already literal pixel text - pass through */
    if (!/[0-9]/.test(spec)) {
      if (spec.length !== 16) throw new Error('literal row is ' + spec.length + 'px');
      return spec;
    }
    let s = '';
    const toks = spec.trim().length ? spec.trim().split(/\s+/) : [];
    for (const t of toks) {
      const n = parseInt(t.slice(0, -1), 10);
      const ch = t.slice(-1);
      if (!n || n < 0 || ch.length !== 1) throw new Error('bad row token "' + t + '"');
      s += ch.repeat(n);
    }
    if (s.length !== 16) throw new Error('row is ' + s.length + 'px: "' + spec + '" -> ' + s);
    return s;
  }
  const E16 = '.'.repeat(16);

  /* ---------------- small Mario head (7 rows) --------------------- */
  const HEAD = [
    L('5. 5R 6.'),
    L('4. 9R 3.'),
    L('4. 3H 2S 1K 1S 5.'),
    L('3. 1S 2H 3S 1K 3S 3.'),
    L('3. 1S 3H 2S 1K 3S 3.'),
    L('3. 1S 1H 2S 3K 3S 3.'),
    L('5. 6S 5.')
  ];

  /* ---------------- small bodies (9 rows) ------------------------- */
  const STAND = [
    L('4. 3R 1O 3R 5.'),
    L('3. 4R 2O 4R 3.'),
    L('2. 4R 4O 4R 2.'),
    L('2. 2S 8O 2S 2.'),
    L('2. 2S 8O 2S 2.'),
    L('3. 1S 8O 1S 3.'),
    L('4. 3O 2. 3O 4.'),
    L('3. 4O 2. 4O 3.'),
    L('2. 4H 4. 4H 2.')
  ];
  const RUN0 = [
    L('4. 3R 1O 4R 4.'),
    L('2. 5R 2O 5R 2.'),
    L('1. 2S 3R 4O 3R 2S 1.'),
    L('1. 3S 1. 6O 1. 3S 1.'),
    L('4. 8O 4.'),
    L('3. 4O 2. 4O 3.'),
    L('2. 4O 4. 3O 3.'),
    L('2. 3O 6. 4O 1.'),
    L('1. 4H 6. 4H 1.')
  ];
  const RUN1 = [
    L('4. 3R 1O 3R 5.'),
    L('3. 4R 2O 4R 3.'),
    L('2. 4R 4O 4R 2.'),
    L('1. 2S 1R 8O 1R 2S 1.'),
    L('1. 2S 1. 8O 1. 2S 1.'),
    L('4. 8O 4.'),
    L('4. 3O 2. 3O 4.'),
    L('3. 4O 2. 4O 3.'),
    L('2. 4H 4. 4H 2.')
  ];
  const RUN2 = [
    L('4. 3R 2O 3R 4.'),
    L('3. 4R 2O 4R 3.'),
    L('2. 4R 4O 4R 2.'),
    L('2. 1S 1R 8O 1R 1S 2.'),
    L('1. 2S 1. 8O 1. 2S 1.'),
    L('4. 8O 4.'),
    L('3. 4O 2. 4O 3.'),
    L('2. 4O 4. 4O 2.'),
    L('1. 4H 6. 4H 1.')
  ];
  const JUMP = [
    L('1. 1S 1. 4R 2O 4R 1. 1S 1.'),
    L('1. 2S 3R 4O 3R 2S 1.'),
    L('2. 1S 1. 8O 1. 1S 2.'),
    L('4. 8O 4.'),
    L('3. 4O 2. 4O 3.'),
    L('3. 3O 4. 3O 3.'),
    L('2. 4O 4. 4O 2.'),
    L('1. 4H 6. 4H 1.'),
    L(E16)
  ];
  const SKID = [
    L('4. 4R 2O 3R 3.'),
    L('2. 2S 3R 4O 3R 2.'),
    L('3. 1S 2. 8O 2.'),
    L('7. 7O 2.'),
    L('6. 8O 2.'),
    L('5. 4O 3. 2O 2.'),
    L('4. 4O 5. 2O 1.'),
    L('3. 4H 6. 2H 1.'),
    L(E16)
  ];
  const DEAD = [
    L(E16),
    L('5. 5R 6.'),
    L('4. 9R 3.'),
    L('4. 3H 5S 4.'),
    L('3. 1S 1H 1S 1K 2S 1K 3S 3.'),
    L('3. 1S 2H 7S 3.'),
    L('5. 2S 2K 2S 5.'),
    L('1. 1S 1. 4R 2O 4R 1. 1S 1.'),
    L('1. 2S 3R 4O 3R 2S 1.'),
    L('2. 1S 1. 8O 1. 1S 2.'),
    L('4. 8O 4.'),
    L('3. 4O 2. 4O 3.'),
    L('3. 3O 4. 3O 3.'),
    L('2. 4O 4. 4O 2.'),
    L('1. 4H 6. 4H 1.'),
    L(E16)
  ];

  /* ---------------- super Mario (16x32) --------------------------- */
  const BHEAD = [
    L('6. 5R 5.'),
    L('5. 9R 2.'),
    L('4. 11R 1.'),
    L('4. 3H 3S 1K 1S 4.'),
    L('3. 1S 2H 5S 1K 3S 1.'),
    L('3. 1S 3H 4S 1K 4S'),
    L('3. 1S 3H 4S 1K 4S'),
    L('3. 1S 2H 3S 3K 3S 1.'),
    L('4. 9S 3.'),
    L('5. 7S 4.')
  ];
  const BTORSO = [
    L('4. 3R 2O 3R 4.'),
    L('2. 5R 2O 5R 2.'),
    L('1. 6R 2O 6R 1.'),
    L('1. 5R 4O 5R 1.'),
    L('1. 2S 3R 4O 3R 2S 1.'),
    L('1. 3S 1. 6O 1. 3S 1.'),
    L('4. 1. 6O 1. 4.'),
    L('4. 8O 4.')
  ];
  const BLEGS = [
    L('4. 8O 4.'),
    L('4. 3O 2. 3O 4.'),
    L('4. 3O 2. 3O 4.'),
    L('4. 4O 1. 4O 3.'),
    L('3. 5O 1. 5O 2.'),
    L('3. 4O 3. 4O 2.'),
    L('2. 5O 3. 5O 1.'),
    L('2. 4O 5. 4O 1.'),
    L('2. 3O 7. 3O 1.'),
    L('1. 5H 5. 5H'),
    L('6H 5. 5H'),
    L(E16),
    L(E16),
    L(E16)
  ];
  const BLEGS_RUN0 = [
    L('4. 8O 4.'),
    L('3. 8O 5.'),
    L('2. 6O 3. 3O 2.'),
    L('1. 6O 5. 3O 1.'),
    L('1. 5O 6. 4O'),
    L('1. 5O 5. 4O 1.'),
    L('1. 4O 6. 4O 1.'),
    L('1. 4O 6. 4O 1.'),
    L('1. 4H 6. 4H 1.'),
    L('5H 6. 4H 1.'),
    L('5H 6. 5H'),
    L(E16),
    L(E16),
    L(E16)
  ];
  const BLEGS_RUN1 = [
    L('4. 8O 4.'),
    L('4. 8O 4.'),
    L('4. 3O 2. 3O 4.'),
    L('4. 3O 2. 3O 4.'),
    L('4. 3O 2. 3O 4.'),
    L('3. 4O 2. 4O 3.'),
    L('3. 4O 2. 4O 3.'),
    L('3. 4O 2. 4O 3.'),
    L('2. 5O 2. 5O 2.'),
    L('2. 5O 2. 5O 2.'),
    L('1. 6H 2. 6H 1.'),
    L('1. 6H 2. 6H 1.'),
    L('7H 2. 7H'),
    L('7H 2. 7H')
  ];
  const BLEGS_JUMP = [
    L('4. 8O 4.'),
    L('3. 9O 4.'),
    L('3. 4O 2. 4O 3.'),
    L('2. 4O 4. 4O 2.'),
    L('2. 4O 4. 4O 2.'),
    L('1. 5O 4. 5O 1.'),
    L('1. 4O 6. 4O 1.'),
    L('1. 4H 6. 4H 1.'),
    L('5H 6. 5H'),
    L('5H 6. 5H'),
    L(E16),
    L(E16),
    L(E16),
    L(E16)
  ];
  const BTORSO_SKID = [
    L('4. 4R 2O 3R 3.'),
    L('2. 2S 3R 4O 3R 2.'),
    L('3. 1S 2. 8O 2.'),
    L('7. 7O 2.'),
    L('6. 8O 2.'),
    L('5. 4O 3. 2O 2.'),
    L('4. 4O 5. 2O 1.'),
    L('4. 8O 4.')
  ];
  const BLEGS_SKID = [
    L('4. 8O 4.'),
    L('5. 7O 4.'),
    L('5. 7O 4.'),
    L('4. 6O 5. 1O'),
    L('4. 5O 5. 2O'),
    L('3. 5O 5. 3O'),
    L('3. 4O 5. 4O'),
    L('2. 5H 5. 4H'),
    L('1. 5H 5. 5H'),
    L('7H 5. 4H'),
    L('6H 5. 5H'),
    L(E16),
    L(E16),
    L(E16)
  ];

  /* ---------------- register -------------------------------------- */
  S.art('m_small_stand', HEAD.concat(STAND));
  S.art('m_small_run0', HEAD.concat(RUN0));
  S.art('m_small_run1', HEAD.concat(RUN1));
  S.art('m_small_run2', HEAD.concat(RUN2));
  S.art('m_small_jump', HEAD.concat(JUMP));
  S.art('m_small_skid', HEAD.concat(SKID));
  S.art('m_small_dead', DEAD);

  S.art('m_big_stand', BHEAD.concat(BTORSO, BLEGS));
  S.art('m_big_run0', BHEAD.concat(BTORSO, BLEGS_RUN0));
  S.art('m_big_run1', BHEAD.concat(BTORSO, BLEGS_RUN1));
  S.art('m_big_run2', BHEAD.concat(BTORSO, BLEGS_RUN0));
  S.art('m_big_jump', BHEAD.concat(BTORSO, BLEGS_JUMP));
  S.art('m_big_skid', BHEAD.concat(BTORSO_SKID, BLEGS_SKID));
  S.art('m_big_dead', DEAD.concat([E16, E16, E16, E16, E16, E16, E16, E16,
    E16, E16, E16, E16, E16, E16, E16, E16]));
})();
