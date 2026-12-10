/* =====================================================================
 * SUPER MUSHROOM RUMBLE - constants
 * ---------------------------------------------------------------------
 * Everything here is modelled on the 1985 original's conventions:
 *   - NES internal resolution 256x240, 16x16 background tiles
 *   - 4 sub-palettes of 3 colours + shared backdrop (we keep one shared
 *     NES-ish palette and swap sprite palettes per level theme, exactly
 *     like the brown/blue/gray Goomba of the original)
 *   - 60 Hz fixed-step physics in pixels-per-frame, using the original's
 *     documented feel: walk max ~0.94 px/f, run max ~1.56 px/f, so a
 *     full screen (256px) crosses in ~4.5s at top speed.
 * ===================================================================== */
var SMR = {};

SMR.VERSION = '1.0';
SMR.TS = 16;                 // tile size
SMR.VIEW_W = 256;            // NES width
SMR.VIEW_H = 240;            // NES height
SMR.FPS = 60;
SMR.STEP = 1 / 60;

/* ---------------------------------------------------------------------
 * Palette: NES-accurate values (composite decode) used by Super Mario
 * Bros. Level 1: sky $22, brick $16, pipe green, coin gold, Mario red.
 * ------------------------------------------------------------------- */
SMR.PAL = {
  black:   '#000000',
  dgray:   '#3c3c3c',
  gray:    '#7c7c7c',
  lgray:   '#bcbcbc',
  white:   '#fcfcfc',

  sky:     '#5c94fc',   // $22 - the famous SMB sky blue
  skyDk:   '#3cbcfc',   // $12
  water:   '#0078f8',

  red:     '#d82800',
  redLt:   '#f83800',
  redDk:   '#a81000',

  orange:  '#c84c0c',   // $16 - ground / brick
  tan:     '#fca044',
  skin:    '#f8b888',
  brown:   '#ac7c00',
  brownDk: '#503000',

  gold:    '#f8d800',
  goldLt:  '#fce8a0',
  goldDk:  '#b88800',

  green:   '#00a844',   // pipe / bush green
  greenLt: '#80d010',
  greenDk: '#006800',

  blue:    '#0078f8',
  cyan:    '#3cbcfc',
  purple:  '#6844fc',
  pink:    '#f878f8',
  magenta: '#d800cc',
  lava:    '#f83800',
  lavaLt:  '#fca044'
};

/* ---------------------------------------------------------------------
 * Physics (px/frame @60fps). Tuned to the original's measured feel.
 * ------------------------------------------------------------------- */
SMR.PHYS = {
  /* horizontal */
  WALK_MAX:   0.98,     // original: 0.9375 px/f
  RUN_MAX:    1.62,     // original: 1.5625 px/f (dash held)
  ACCEL:      0.085,
  RUN_ACCEL:  0.11,
  FRICTION:   0.075,
  SKID:       0.20,     // turnaround is snappy - that is the SMB "feel"
  AIR_DRAG:   0.02,

  /* vertical */
  GRAV_HOLD:  0.215,    // while jump is held and still rising -> floaty
  GRAV_RISE:  0.42,     // jump released mid-rise -> short hop
  GRAV_FALL:  0.34,
  JUMP_V:    -4.35,     // base impulse
  JUMP_V_RUN:-5.15,     // bonus for running fast (classic variable jump)
  MAX_FALL:   6.4,
  STOMP_BOUNCE: -4.6,
  BOUNCE:     -3.2,

  /* enemies */
  ENEMY_WALK: 0.34,
  ENEMY_CHARGE: 1.05,
  SHELL:      3.6,
  FIREBALL_V: 3.4,
  FIREBALL_G: 0.32,
  FIREBALL_BOUNCE: -3.1,

  /* misc */
  CAM_LEAD:   96,       // player sits 96px from the left edge
  SPAWN_MARGIN: 32,     // entities activate one screen ahead
  DESCROLL:   20        // despawn this far behind camera
};

/* ---------------------------------------------------------------------
 * Tile table. Levels are authored with these characters.
 *   solid      : blocks movement from every side
 *   head       : also collides with a head bonk (hidden blocks do)
 *   breakable  : big Mario shatters it
 *   bumpable   : question/brick that bumps when hit
 *   deadly     : instant death on touch
 *   climbable  : flagpole
 * ------------------------------------------------------------------- */
SMR.T = {
  EMPTY:  '.',
  GROUND: 'G',      // ground block (grass-topped dirt)
  DIRT:   'g',      // plain dirt block (no grass) - underground fill
  BRICK:  'B',
  BRICKM: 'b',      // brick that holds a powerup (still breakable)
  QUEST:  '?',      // ? block -> coin
  QMUSH:  'M',      // ? block -> mushroom / fire bloom
  QSTAR:  'S',      // ? block -> star
  QTEN:   'T',      // ? block -> up to 10 coins
  HIDDEN: 'h',      // invisible block w/ coin (solid only from below)
  HONE:   'H',      // invisible block w/ 1-up
  STONE:  'o',      // hard/uncrushable block
  USED:   'u',      // spent block
  COIN:   'c',      // coin in the air (collect, not solid)
  PIPE_L: 'p', PIPE_R: 'q',      // pipe top
  PIPE_BL: '[', PIPE_BR: ']',    // pipe body
  WARP_L: 'd', WARP_R: 'e',      // enterable pipe top (press DOWN)
  CASTLE: 'K',      // castle masonry block
  LAVA:   'L',
  SPIKE:  '^',
  POLE:   '|',      // flagpole
  POLETOP:'!',
  FLAG:   'f',
  CASTLEMARK: 'C'   // marks castle origin (drawn, not a tile)
};

SMR.SOLID = new Set([
  SMR.T.GROUND, SMR.T.DIRT, SMR.T.BRICK, SMR.T.BRICKM, SMR.T.QUEST,
  SMR.T.QMUSH, SMR.T.QSTAR, SMR.T.QTEN, SMR.T.STONE, SMR.T.USED,
  SMR.T.PIPE_L, SMR.T.PIPE_R, SMR.T.PIPE_BL, SMR.T.PIPE_BR,
  SMR.T.WARP_L, SMR.T.WARP_R, SMR.T.CASTLE
]);
SMR.BUMPABLE = new Set([SMR.T.BRICK, SMR.T.BRICKM, SMR.T.QUEST, SMR.T.QMUSH,
                        SMR.T.QSTAR, SMR.T.QTEN, SMR.T.HIDDEN, SMR.T.HONE]);
SMR.BREAKABLE = new Set([SMR.T.BRICK, SMR.T.BRICKM]);
SMR.DEADLY = new Set([SMR.T.LAVA, SMR.T.SPIKE]);
SMR.HIDDEN_T = new Set([SMR.T.HIDDEN, SMR.T.HONE]);
SMR.PIPETOP = new Set([SMR.T.PIPE_L, SMR.T.PIPE_R, SMR.T.WARP_L, SMR.T.WARP_R]);
SMR.WARPTOP = new Set([SMR.T.WARP_L, SMR.T.WARP_R]);

/* Level themes -> which tile palette + background colour to use */
SMR.THEMES = {
  overworld:  { bg: SMR.PAL.sky,   music: 'ground',  goomba: 'field',  sky: true  },
  underground:{ bg: SMR.PAL.black, music: 'cave',    goomba: 'cave',   sky: false },
  sky:        { bg: SMR.PAL.sky,   music: 'ground',  goomba: 'field',  sky: true  },
  castle:     { bg: SMR.PAL.black, music: 'castle',  goomba: 'castle', sky: false },
  boss:       { bg: SMR.PAL.black, music: 'boss',    goomba: 'castle', sky: false }
};

/* Enemy / object ids */
SMR.E = {
  GOOMBA: 'goomba', PARA: 'para', SPIKEY: 'spkey', CHARGER: 'charger',
  BOSS: 'boss', MARIO: 'mario'
};

SMR.SCORE = {
  COIN: 200, STOMP: 100, BRICK: 50, FIRE: 200, SHELL: 500,
  MUSHROOM: 1000, BLOOM: 1000, STAR: 1000, ONEUP: 1000, FLAG: 5000,
  TIME: 50, BOSS: 5000
};
SMR.COMBO = [100, 200, 400, 500, 800, 2000, 4000, 5000, 8000];

/* ---------------------------------------------------------------------
 * 5x7 bitmap font - hand-authored so the HUD is real pixel type, not
 * anti-aliased browser text. Uppercase only, like the NES original.
 * ------------------------------------------------------------------- */
SMR.FONT = {
  '0':'01110/10001/10011/10101/11001/10001/01110',
  '1':'00100/01100/00100/00100/00100/00100/01110',
  '2':'01110/10001/00001/00010/00100/01000/11111',
  '3':'11110/00001/00001/01110/00001/00001/11110',
  '4':'00010/00110/01010/10010/11111/00010/00010',
  '5':'11111/10000/11110/00001/00001/10001/01110',
  '6':'00110/01000/10000/11110/10001/10001/01110',
  '7':'11111/00001/00010/00100/01000/01000/01000',
  '8':'01110/10001/10001/01110/10001/10001/01110',
  '9':'01110/10001/10001/01111/00001/00010/01100',
  'A':'01110/10001/10001/11111/10001/10001/10001',
  'B':'11110/10001/10001/11110/10001/10001/11110',
  'C':'01110/10001/10000/10000/10000/10001/01110',
  'D':'11100/10010/10001/10001/10001/10010/11100',
  'E':'11111/10000/10000/11110/10000/10000/11111',
  'F':'11111/10000/10000/11110/10000/10000/10000',
  'G':'01110/10001/10000/10111/10001/10001/01111',
  'H':'10001/10001/10001/11111/10001/10001/10001',
  'I':'11111/00100/00100/00100/00100/00100/11111',
  'J':'00011/00010/00010/00010/00010/10010/01100',
  'K':'10001/10010/10100/11000/10100/10010/10001',
  'L':'10000/10000/10000/10000/10000/10000/11111',
  'M':'10001/11011/10101/10101/10001/10001/10001',
  'N':'10001/11001/10101/10011/10001/10001/10001',
  'O':'01110/10001/10001/10001/10001/10001/01110',
  'P':'11110/10001/10001/11110/10000/10000/10000',
  'Q':'01110/10001/10001/10001/10101/10010/01101',
  'R':'11110/10001/10001/11110/10100/10010/10001',
  'S':'01111/10000/10000/01110/00001/00001/11110',
  'T':'11111/00100/00100/00100/00100/00100/00100',
  'U':'10001/10001/10001/10001/10001/10001/01110',
  'V':'10001/10001/10001/10001/10001/01010/00100',
  'W':'10001/10001/10001/10101/10101/11011/01010',
  'X':'10001/10001/01010/00100/01010/10001/10001',
  'Y':'10001/10001/01010/00100/00100/00100/00100',
  'Z':'11111/00001/00010/00100/01000/10000/11111',
  ' ':'00000/00000/00000/00000/00000/00000/00000',
  '.':'00000/00000/00000/00000/00000/01100/01100',
  ',':'00000/00000/00000/00000/01100/01100/11000',
  ':':'00000/01100/01100/00000/01100/01100/00000',
  '-':'00000/00000/00000/11111/00000/00000/00000',
  '+':'00000/00100/00100/11111/00100/00100/00000',
  '!':'00100/00100/00100/00100/00100/00000/00100',
  '?':'01110/10001/00001/00110/00100/00000/00100',
  "'":'00100/00100/00000/00000/00000/00000/00000',
  '/':'00001/00010/00010/00100/01000/01000/10000',
  '*':'00000/01010/11111/01010/00000/00000/00000',
  '(' :'00010/00100/01000/01000/01000/00100/00010',
  ')' :'01000/00100/00010/00010/00010/00100/01000',
  '=':'00000/00000/11111/00000/11111/00000/00000',
  '<':'00010/00100/01000/10000/01000/00100/00010',
  '>':'01000/00100/00010/00001/00010/00100/01000'
};

/* glyph cache: char -> {w:5,h:7,rows:[Uint8Array]} */
SMR._glyphs = null;
SMR.glyphs = function () {
  if (SMR._glyphs) return SMR._glyphs;
  const g = {};
  for (const ch in SMR.FONT) {
    const rows = SMR.FONT[ch].split('/').map(r => {
      const a = new Uint8Array(5);
      for (let i = 0; i < 5; i++) a[i] = r.charCodeAt(i) === 49 ? 1 : 0;
      return a;
    });
    g[ch] = rows;
  }
  SMR._glyphs = g;
  return g;
};

/* ---------------------------------------------------------------------
 * small utils
 * ------------------------------------------------------------------- */
SMR.clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
SMR.sign = v => v < 0 ? -1 : (v > 0 ? 1 : 0);
SMR.approach = (v, t, s) => v < t ? Math.min(v + s, t) : Math.max(v - s, t);
SMR.pad = (n, len) => { let s = String(Math.max(0, Math.floor(n))); while (s.length < len) s = '0' + s; return s; };
SMR.aabb = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/* Draw pixel text. scale 1 = 5x7 glyphs, 1px tracking. */
SMR.text = function (ctx, str, x, y, color, scale, shadow) {
  scale = scale || 1;
  str = String(str).toUpperCase();
  const G = SMR.glyphs();
  if (shadow) {
    SMR.text(ctx, str, x + scale, y + scale, shadow, scale, 0);
  }
  ctx.fillStyle = color || SMR.PAL.white;
  let cx = Math.round(x);
  const cy = Math.round(y);
  for (let i = 0; i < str.length; i++) {
    const g = G[str[i]] || G['?'];
    for (let r = 0; r < 7; r++) {
      const row = g[r];
      for (let c = 0; c < 5; c++) {
        if (row[c]) ctx.fillRect(cx + c * scale, cy + r * scale, scale, scale);
      }
    }
    cx += 6 * scale;
  }
  return cx - Math.round(x);
};
SMR.textW = (str, scale) => String(str).length * 6 * (scale || 1) - (scale || 1);
SMR.textC = function (ctx, str, cx, y, color, scale, shadow) {
  return SMR.text(ctx, str, Math.round(cx - SMR.textW(str, scale) / 2), y, color, scale, shadow);
};
