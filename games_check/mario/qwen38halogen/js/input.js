/* =====================================================================
 * input.js - keyboard + gamepad + touch, with per-frame edge detection
 * ===================================================================== */
SMR.Input = (function () {
  const down = {}, held = {}, touch = {};
  let padIndex = null;

  const KEYS = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    Space: 'jump', KeyZ: 'jump', KeyJ: 'jump',
    ShiftLeft: 'run', ShiftRight: 'run', KeyX: 'run', KeyK: 'run',
    Enter: 'start', NumpadEnter: 'start',
    KeyP: 'pause', Escape: 'pause',
    KeyM: 'mute', KeyC: 'crt', KeyR: 'restart',
    Digit1: 'one', Digit2: 'two'
  };

  function set(name, v) {
    if (!name) return;
    if (v && !held[name]) down[name] = true;
    held[name] = !!v;
  }

  function onKey(e, v) {
    const n = KEYS[e.code];
    if (!n) return;
    if (n === 'jump' || n === 'start' || n === 'pause' || n === 'mute' ||
        n === 'crt' || n === 'restart' || n === 'run' ||
        ['left', 'right', 'up', 'down'].indexOf(n) >= 0) e.preventDefault();
    set(n, v);
    SMR.Input.needsAudio = true;
  }

  function bind(target) {
    window.addEventListener('keydown', e => onKey(e, true), { passive: false });
    window.addEventListener('keyup', e => onKey(e, false), { passive: false });
    window.addEventListener('blur', () => {
      for (const k in held) held[k] = false;
      for (const k in touch) touch[k] = false;
    });
    window.addEventListener('gamepadconnected', e => { padIndex = e.gamepad.index; });
    window.addEventListener('gamepaddisconnected', () => { padIndex = null; });

    /* touch buttons */
    target.querySelectorAll('#touch [data-key]').forEach(btn => {
      const key = btn.getAttribute('data-key');
      const on = ev => { ev.preventDefault(); touch[key] = true; btn.classList.add('held'); SMR.Input.needsAudio = true; };
      const off = ev => { ev.preventDefault(); touch[key] = false; btn.classList.remove('held'); };
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointercancel', off);
      btn.addEventListener('pointerleave', off);
      btn.addEventListener('contextmenu', e => e.preventDefault());
    });
  }

  /* merge gamepad + touch into the held map, then compute edges */
  function poll() {
    /* gamepad */
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads();
      let gp = null;
      for (let i = 0; i < pads.length; i++) if (pads[i]) { gp = pads[i]; break; }
      if (gp) {
        const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
        const b = gp.buttons;
        const pressed = i => b[i] && (b[i].pressed || b[i].value > 0.5);
        set('left', ax < -0.4 || pressed(14));
        set('right', ax > 0.4 || pressed(15));
        set('down', ay > 0.5 || pressed(13));
        set('up', ay < -0.5 || pressed(12));
        set('jump', pressed(0) || pressed(1));
        set('run', pressed(2) || pressed(3) || pressed(5) || pressed(7));
        set('start', pressed(9) || pressed(8));
        set('pause', pressed(9));
      }
    }
    for (const k in touch) if (touch[k]) set(k, true);
  }

  /* called once per logic frame, AFTER the game has read the edges */
  function endFrame() { for (const k in down) down[k] = false; }

  return {
    bind, poll, endFrame,
    down: n => !!held[n],
    pressed: n => !!down[n],
    needsAudio: false,
    clear() { for (const k in held) held[k] = false; for (const k in down) down[k] = false; }
  };
})();
