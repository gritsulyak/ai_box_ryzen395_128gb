// Headless smoke test for the Sokoban World game (runs under gjs).
// Stubs the DOM, evals the extracted game script, then:
//  1. replays every recorded solution through the real engine
//  2. exercises undo/redo and blocked moves
//  3. renders one frame for every theme / HK character / HK style
const Gio = imports.gi.Gio;

function utf8(bytes){
  let s = '';
  for (let i = 0; i < bytes.length;){
    const b = bytes[i];
    if (b < 0x80){ s += String.fromCharCode(b); i += 1; }
    else if ((b & 0xE0) === 0xC0){
      s += String.fromCharCode(((b & 0x1F) << 6) | (bytes[i + 1] & 0x3F)); i += 2;
    }
    else if ((b & 0xF0) === 0xE0){
      s += String.fromCharCode(((b & 0x0F) << 12) | ((bytes[i + 1] & 0x3F) << 6) |
                               (bytes[i + 2] & 0x3F)); i += 3;
    }
    else {
      const cp = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3F) << 12) |
                 ((bytes[i + 2] & 0x3F) << 6) | (bytes[i + 3] & 0x3F);
      i += 4;
      const v = cp - 0x10000;
      s += String.fromCharCode(0xD800 + (v >> 10), 0xDC00 + (v & 0x3FF));
    }
  }
  return s;
}

function readFile(p){
  const GLib = imports.gi.GLib;
  const res = GLib.file_get_contents(p);
  const ok = Array.isArray(res) ? res[0] : res;
  const bytes = Array.isArray(res) ? res[1] : null;
  if (!ok || !bytes) throw new Error('read fail: ' + p);
  return utf8(bytes);
}

function ctxStub(){
  return new Proxy({}, {
    get(t, k){
      if (typeof k === 'symbol') return undefined;
      if (k === 'createRadialGradient' || k === 'createLinearGradient')
        return () => ({ addColorStop(){} });
      if (!(k in t)) t[k] = () => {};
      return t[k];
    },
    set(t, k, v){ t[k] = v; return true; }
  });
}

const elCache = {};
function makeEl(tag){
  const t = {
    tagName: tag, style: {}, children: [], className: '', _html: '',
    textContent: '', title: '', width: 0, height: 0, clientWidth: 620,
    appendChild(c){ this.children.push(c); return c; },
    addEventListener(){}, removeEventListener(){},
    getAttribute(){ return null; },
    getContext(){ return ctxStub(); },
    onclick: null
  };
  Object.defineProperty(t, 'innerHTML', {
    get(){ return this._html; },
    set(v){ this._html = v; this.children = []; }
  });
  return new Proxy(t, {
    get(o, k){
      if (k in o) return o[k];
      return () => {};
    },
    set(o, k, v){ o[k] = v; return true; }
  });
}

globalThis.document = {
  getElementById(id){ if (!elCache[id]) elCache[id] = makeEl(id); return elCache[id]; },
  createElement(tag){ return makeEl(tag); },
  createTextNode(s){ return { nodeValue: s }; },
  addEventListener(){},
  querySelectorAll(){ return []; }
};
// gjs ships a non-replaceable `window` global; extend it in place instead
window.devicePixelRatio = 1;
window.innerHeight = 800;
window.addEventListener = function(){};
globalThis.localStorage = { getItem(){ return null; }, setItem(){} };
globalThis.performance = { now(){ return Date.now(); } };
globalThis.requestAnimationFrame = () => {};
globalThis.setTimeout = (fn) => { fn(); return 0; };

// ---- load the game ----
const src = readFile('game_extract.js');
(0, eval)(src);

// ---- tests ----
let fails = 0, checks = 0;
function check(cond, msg){
  checks++;
  if (!cond){ fails++; print('FAIL: ' + msg); }
}

check(Array.isArray(LEVELS) && LEVELS.length >= 100,
      'LEVELS count >= 100, got ' + (LEVELS ? LEVELS.length : 'none'));

// 1. replay every recorded solution through the engine
const sols = JSON.parse(readFile('solutions_for_test.json'));
const DIRS = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
check(sols.length === LEVELS.length, 'solution count matches levels');
for (let i = 0; i < LEVELS.length; i++){
  const s = sols[i];
  check(LEVELS[i].name === s.name, `level ${i + 1} name mismatch`);
  loadLevel(i);
  for (let j = 0; j < s.sol.length; j++){
    const d = DIRS[s.sol[j].toLowerCase()];
    doMove(d[0], d[1]);
  }
  check(state.won === true, `level ${i + 1} (${s.name}): not won after replay`);
  check(state.moves === s.sol.length,
        `level ${i + 1}: accepted ${state.moves}/${s.sol.length} moves`);
}
print(`replayed ${LEVELS.length} solutions through the engine`);

// 2. undo / redo / blocked moves
loadLevel(0); // "First Push": #####  #@$.#  #####
doMove(-1, 0);
check(state.px === 1, 'walk into wall blocked');
doMove(1, 0);
check(state.won === true, 'level 1 won after single push');
undo();
check(state.won === false && state.moves === 0 && state.pushes === 0, 'undo restores state');
redo();
check(state.won === true && state.moves === 1, 'redo re-applies move');
loadLevel(1); // Long Corridor
doMove(-1, 0);
check(state.px === 1, 'corridor wall blocks');
doMove(0, -1);
check(state.py === 1, 'walk up into open floor works');

// 3. render every theme (exercises all draw code paths)
const themes = ['classic', 'mario', 'hk', 'dizzy', 'pacman'];
let frames = 0;
for (const th of themes){
  theme = th;
  if (th === 'hk'){
    for (const c of THEMES.hk.chars){
      for (const st of THEMES.hk.styles){
        hkChar = c.id; hkStyle = st.id;
        loadLevel(3);
        render();
        frames++;
      }
    }
  } else {
    loadLevel(3);
    render();
    frames++;
  }
}
print(`rendered ${frames} frames across all themes/chars/styles`);

// 4. UI builders run without errors
theme = 'hk'; buildThemeBar(); buildHkBar(); buildLevelGrid();
theme = 'pacman'; buildThemeBar();
check(true, 'UI builders ran');

print(fails === 0
      ? `SMOKE TEST PASSED — ${checks} checks, 0 failures`
      : `SMOKE TEST FAILED — ${fails}/${checks} failures`);
imports.system.exit(fails === 0 ? 0 : 1);
