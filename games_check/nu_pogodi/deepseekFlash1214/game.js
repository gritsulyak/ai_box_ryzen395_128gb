/* ==========================================================================
   НУ, ПОГОДИ! — Wolf Catches Eggs
   A faithful-in-spirit remake of the 1984 Elektronika IM-02 (itself a Soviet
   take on Nintendo's Game & Watch "Egg"): four hens, four chutes, one wolf
   with a basket, three misses, and a hare who softens a miss to ½.

   Vanilla JS + Canvas 2D. No libraries, no external assets, works offline.
   ========================================================================== */

(function () {
  "use strict";

  /* ======================================================================
     1. Constants, helpers, small utilities
     ====================================================================== */

  var W = 640;
  var H = 480;
  var S = 2; // backing-store scale: 1280 x 960 canvas, all drawing in 640 x 480 logical pixels

  var HUD_H = 80;
  var LANE_X = [128, 256, 384, 512];
  var LANE_COUNT = 4;
  var EGG_START_Y = 188;
  var CATCH_Y = 396;
  var GROUND_Y = 452;
  var FEET_Y = 470;
  var WOLF_OFFSET = 38;
  var CATCH_REACH = 44;
  var MISS_LIMIT = 6; // stored in half-misses: 6 halves = 3 full misses
  var WOLF_HAPPY_DUR = 0.3;
  var WOLF_SAD_DUR = 0.36;
  var TAU = Math.PI * 2;

  var FONT_STACK = '"Lato", "Avenir Next", "Segoe UI", "Trebuchet MS", "DejaVu Sans", sans-serif';

  var COL = {
    ink: "#1b271f",
    inkSoft: "rgba(27, 39, 31, 0.82)",
    lcd: "#bcc9a8",
    lcdLight: "#d5dec2",
    lcdDark: "#95a888",
    hud: "#a8b896",
    red: "#9f3328",
    redBright: "#b6382d"
  };

  var SEVEN = {
    "0": "abcdef",
    "1": "bc",
    "2": "abdeg",
    "3": "abcdg",
    "4": "bcfg",
    "5": "acdfg",
    "6": "acdefg",
    "7": "abc",
    "8": "abcdefg",
    "9": "abcdfg"
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function rand(lo, hi) {
    return lo + Math.random() * (hi - lo);
  }

  function pad(n, len) {
    var s = String(Math.max(0, Math.floor(n)));
    while (s.length < len) s = "0" + s;
    return s;
  }

  function easeOutCubic(t) {
    t = clamp(t, 0, 1);
    var p = 1 - t;
    return 1 - p * p * p;
  }

  function easeOutBack(t) {
    t = clamp(t, 0, 1);
    var c1 = 1.70158;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function font(weight, size, italic) {
    return (italic ? "italic " : "") + weight + " " + size + "px " + FONT_STACK;
  }

  function roundRectPath(c, x, y, w, h, r) {
    var tl, tr, br, bl;
    if (typeof r === "number") {
      tl = tr = br = bl = r;
    } else {
      tl = r[0];
      tr = r[1];
      br = r[2];
      bl = r[3];
    }
    tl = Math.min(tl, w / 2, h / 2);
    tr = Math.min(tr, w / 2, h / 2);
    br = Math.min(br, w / 2, h / 2);
    bl = Math.min(bl, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + tl, y);
    c.lineTo(x + w - tr, y);
    c.quadraticCurveTo(x + w, y, x + w, y + tr);
    c.lineTo(x + w, y + h - br);
    c.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    c.lineTo(x + bl, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - bl);
    c.lineTo(x, y + tl);
    c.quadraticCurveTo(x, y, x + tl, y);
    c.closePath();
  }

  /* Erase details out of the dynamic "LCD ink" layer, authentic segment-LCD style. */
  function punch(c, fn) {
    c.save();
    c.globalCompositeOperation = "destination-out";
    c.fillStyle = "#000";
    c.strokeStyle = "#000";
    fn(c);
    c.restore();
  }

  /* Letter-spaced text that works everywhere (no ctx.letterSpacing dependency). */
  function spacedText(c, text, x, y, spacing, align) {
    var chars = Array.from(String(text));
    var widths = [];
    var total = 0;
    var i;
    for (i = 0; i < chars.length; i++) {
      var w = c.measureText(chars[i]).width;
      widths.push(w);
      total += w;
    }
    total += spacing * Math.max(0, chars.length - 1);
    var cx = x;
    if (align === "center") cx = x - total / 2;
    else if (align === "right") cx = x - total;
    var prevAlign = c.textAlign;
    c.textAlign = "left";
    for (i = 0; i < chars.length; i++) {
      c.fillText(chars[i], cx, y);
      cx += widths[i] + spacing;
    }
    c.textAlign = prevAlign;
    return total;
  }

  function safeGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch (err) {
      /* private mode / file:// with storage disabled — fine, just don't persist */
    }
  }

  function loadHi(mode) {
    var raw = safeGet("nupogodi.hi." + mode);
    var n = parseInt(raw, 10);
    if (!isFinite(n)) return 0;
    return clamp(n, 0, 999);
  }

  /* ======================================================================
     2. DOM + state
     ====================================================================== */

  var consoleEl = document.getElementById("console");
  var canvas = document.getElementById("game");
  var ctx = canvas.getContext("2d");
  var srStatus = document.getElementById("sr-status");

  var inkCanvas = document.createElement("canvas");
  inkCanvas.width = W * S;
  inkCanvas.height = H * S;
  var inkCtx = inkCanvas.getContext("2d");

  var staticLayer = null;
  var audio = new window.PiezoAudio();
  var reduceMotion = false;
  try {
    reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (err) {
    reduceMotion = false;
  }

  var buttons = {};
  var buttonEls = Array.prototype.slice.call(document.querySelectorAll("[data-action]"));
  buttonEls.forEach(function (btn) {
    buttons[btn.dataset.action] = btn;
  });

  var state = {
    screen: "menu", // menu | ready | playing | paused | over | clock
    pausedFrom: null,
    gameType: "A",
    lastMode: "A",
    time: 0,
    score: 0,
    hi: { A: loadHi("A"), B: loadHi("B") },
    roundHiStart: 0,
    newRecord: false,
    missHalves: 0,
    restingLane: 0,
    desiredResting: 0,
    eggs: [],
    cracks: [],
    floats: [],
    sparkles: [],
    caught: [],
    layAnim: [0, 0, 0, 0],
    banner: null,
    screenShake: 0,
    penalClearFlash: 0,
    readyT: 0,
    readyDur: 1.45,
    readyBeeped: false,
    spawnTimer: 0,
    lastLane: -1,
    roundTime: 0,
    totalCatches: 0,
    spawnPaused: false,
    menuHover: null,
    menuCards: {
      A: { x: 74, y: 152, w: 234, h: 112 },
      B: { x: 332, y: 152, w: 234, h: 112 }
    },
    wolf: {
      x: LANE_X[1],
      fromX: LANE_X[1],
      targetX: LANE_X[1],
      targetLane: 1,
      moveT: 1,
      moveDur: 0.06,
      facing: 1,
      moving: false,
      runPhase: 0,
      happyT: 0,
      sadT: 0
    },
    hare: {
      active: false,
      pop: 0,
      timer: 8,
      dur: 0
    },
    clock: {
      spawnTimer: 0.8,
      spawnCount: 0
    },
    muted: safeGet("nupogodi.muted") === "1"
  };

  // Capture signing of state; audio starts muted-aware without needing a context yet.
  audio.setMuted(state.muted);

  function announce(text) {
    if (!srStatus) return;
    srStatus.textContent = "";
    window.setTimeout(function () {
      srStatus.textContent = text;
    }, 30);
  }

  /* ======================================================================
     3. Static printed backdrop (cached once)
     ====================================================================== */

  function buildStaticLayer() {
    var layer = document.createElement("canvas");
    layer.width = W * S;
    layer.height = H * S;
    var c = layer.getContext("2d");
    c.setTransform(S, 0, 0, S, 0, 0);
    drawStaticScene(c);
    staticLayer = layer;
  }

  function drawStaticScene(c) {
    // Base LCD stock
    c.fillStyle = COL.lcd;
    c.fillRect(0, 0, W, H);

    // Sky wash
    var sky = c.createLinearGradient(0, HUD_H, 0, 412);
    sky.addColorStop(0, "#cbd7c1");
    sky.addColorStop(0.5, "#bfcdaa");
    sky.addColorStop(1, "#b8c7a2");
    c.fillStyle = sky;
    c.fillRect(0, HUD_H, W, H - HUD_H);

    // Printed sun (top-right, behind the tree and HUD)
    c.save();
    c.globalAlpha = 0.8;
    c.fillStyle = "#e7cf8d";
    c.beginPath();
    c.arc(604, 130, 17, 0, TAU);
    c.fill();
    c.strokeStyle = "#c8a65c";
    c.lineWidth = 2.2;
    c.lineCap = "round";
    for (var r = 0; r < 8; r++) {
      var ang = (r / 8) * TAU + 0.2;
      c.beginPath();
      c.moveTo(604 + Math.cos(ang) * 22, 130 + Math.sin(ang) * 22);
      c.lineTo(604 + Math.cos(ang) * 28, 130 + Math.sin(ang) * 28);
      c.stroke();
    }
    c.restore();

    // Clouds
    drawCloud(c, 40, 204, 0.86);
    drawCloud(c, 304, 106, 0.7);
    drawCloud(c, 594, 208, 0.72);

    // Distant hills
    c.fillStyle = "#acc097";
    c.beginPath();
    c.moveTo(0, 370);
    c.bezierCurveTo(80, 346, 148, 360, 225, 372);
    c.bezierCurveTo(314, 386, 405, 350, 505, 364);
    c.bezierCurveTo(566, 372, 612, 364, 640, 356);
    c.lineTo(640, 414);
    c.lineTo(0, 414);
    c.closePath();
    c.fill();

    c.fillStyle = "#99b186";
    c.beginPath();
    c.moveTo(0, 392);
    c.bezierCurveTo(108, 374, 182, 386, 268, 394);
    c.bezierCurveTo(362, 403, 462, 380, 560, 390);
    c.bezierCurveTo(598, 394, 622, 392, 640, 388);
    c.lineTo(640, 416);
    c.lineTo(0, 416);
    c.closePath();
    c.fill();

    drawAppleTree(c);
    drawGround(c);
    drawChutes(c);
    drawCubbies(c);
    drawHareWindow(c);
    drawHudPlate(c);
  }

  function drawCloud(c, x, y, s) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.fillStyle = "rgba(242, 238, 218, 0.62)";
    c.beginPath();
    c.arc(-18, 2, 11, 0, TAU);
    c.arc(-3, -5, 15, 0, TAU);
    c.arc(15, 0, 12, 0, TAU);
    c.arc(26, 5, 9, 0, TAU);
    c.rect(-18, 2, 44, 12);
    c.fill();
    c.restore();
  }

  function drawAppleTree(c) {
    c.save();
    // trunk
    c.fillStyle = "#a4764c";
    c.strokeStyle = "#664a32";
    c.lineWidth = 2.6;
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(596, 416);
    c.bezierCurveTo(600, 386, 592, 362, 604, 334);
    c.lineTo(621, 334);
    c.bezierCurveTo(613, 364, 622, 388, 624, 416);
    c.closePath();
    c.fill();
    c.stroke();
    // branch
    c.lineWidth = 4.5;
    c.strokeStyle = "#8e6441";
    c.beginPath();
    c.moveTo(608, 356);
    c.quadraticCurveTo(592, 342, 581, 332);
    c.moveTo(614, 348);
    c.quadraticCurveTo(628, 336, 634, 326);
    c.stroke();

    // foliage clumps
    var clumps = [
      [599, 310, 26, "#78a067"],
      [626, 292, 24, "#6b945e"],
      [579, 286, 19, "#86aa72"],
      [628, 320, 21, "#6f9862"],
      [606, 338, 18, "#7da26b"],
      [584, 262, 15, "#6b945e"]
    ];
    for (var i = 0; i < clumps.length; i++) {
      var cl = clumps[i];
      c.fillStyle = cl[3];
      c.strokeStyle = "#4e724b";
      c.lineWidth = 2.2;
      c.beginPath();
      // scalloped leaf clump
      var cx = cl[0], cy = cl[1], rr = cl[2];
      c.arc(cx, cy, rr, 0, TAU);
      c.fill();
      c.stroke();
      c.fillStyle = cl[3];
      c.beginPath();
      c.arc(cx, cy, rr - 1.4, 0, TAU);
      c.fill();
    }
    // leaf highlights
    c.strokeStyle = "rgba(213, 228, 184, 0.5)";
    c.lineWidth = 2;
    c.lineCap = "round";
    var leaves = [[590, 304, 7], [620, 280, 6], [632, 318, 5], [602, 330, 5]];
    for (var l = 0; l < leaves.length; l++) {
      c.beginPath();
      c.arc(leaves[l][0], leaves[l][1], leaves[l][2], Math.PI * 1.05, Math.PI * 1.55);
      c.stroke();
    }
    // apples
    var apples = [[582, 286], [613, 268], [634, 301], [602, 321], [619, 305], [571, 266]];
    for (var a = 0; a < apples.length; a++) {
      c.fillStyle = "#c95a45";
      c.strokeStyle = "#8c3a2c";
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(apples[a][0], apples[a][1], 4.4, 0, TAU);
      c.fill();
      c.stroke();
      c.fillStyle = "rgba(255, 231, 200, 0.65)";
      c.beginPath();
      c.arc(apples[a][0] - 1.3, apples[a][1] - 1.4, 1.2, 0, TAU);
      c.fill();
    }
    c.restore();
  }

  function drawGround(c) {
    // main meadow
    var gg = c.createLinearGradient(0, 400, 0, 480);
    gg.addColorStop(0, "#90ad7b");
    gg.addColorStop(0.55, "#7f9f6e");
    gg.addColorStop(1, "#65885b");
    c.fillStyle = gg;
    c.beginPath();
    c.moveTo(0, 410);
    c.bezierCurveTo(88, 400, 150, 413, 240, 407);
    c.bezierCurveTo(330, 400, 420, 411, 500, 406);
    c.bezierCurveTo(560, 402, 610, 409, 640, 404);
    c.lineTo(640, 480);
    c.lineTo(0, 480);
    c.closePath();
    c.fill();

    // foreground shade strip
    c.fillStyle = "rgba(56, 92, 58, 0.26)";
    c.beginPath();
    c.moveTo(0, 452);
    c.bezierCurveTo(90, 444, 160, 456, 250, 452);
    c.bezierCurveTo(360, 447, 440, 458, 540, 452);
    c.bezierCurveTo(590, 449, 620, 454, 640, 450);
    c.lineTo(640, 480);
    c.lineTo(0, 480);
    c.closePath();
    c.fill();

    // deterministic grass tufts
    var seed = 4711;
    function rnd() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    c.save();
    c.lineCap = "round";
    for (var i = 0; i < 74; i++) {
      var gx = 8 + rnd() * 624;
      var gy = 416 + rnd() * 60;
      // keep the catching corridor & landing patches a little calmer
      if (Math.abs((gx % 128) - 0) < 22 && gy > 428 && gy < 462) continue;
      var len = 3.2 + rnd() * 5.4;
      c.strokeStyle = rnd() > 0.45 ? "rgba(64, 104, 63, 0.72)" : "rgba(173, 198, 142, 0.62)";
      c.lineWidth = 1.7;
      c.beginPath();
      c.moveTo(gx, gy);
      c.quadraticCurveTo(gx - 1.5, gy - len * 0.6, gx - 2.8, gy - len);
      c.moveTo(gx, gy);
      c.quadraticCurveTo(gx + 0.8, gy - len * 0.6, gx + 2.2, gy - len * 0.95);
      c.stroke();
    }
    c.restore();

    // printed daisies in the gaps between chutes
    var flowers = [
      [64, 436, 0.85, "#f4edda", "#dfad4d"],
      [192, 466, 0.78, "#f4edda", "#dfad4d"],
      [320, 444, 0.84, "#f4edda", "#dfad4d"],
      [448, 468, 0.78, "#f4edda", "#dfad4d"],
      [578, 436, 0.84, "#f4edda", "#dfad4d"],
      [30, 470, 0.65, "#e9b2aa", "#e0b04f"],
      [607, 470, 0.68, "#e9b2aa", "#e0b04f"]
    ];
    for (var f = 0; f < flowers.length; f++) {
      drawFlower(c, flowers[f][0], flowers[f][1], flowers[f][2], flowers[f][3], flowers[f][4]);
    }
  }

  function drawFlower(c, x, y, s, petal, center) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.strokeStyle = "rgba(70, 108, 66, 0.8)";
    c.lineWidth = 2;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(0, 12);
    c.quadraticCurveTo(-2, 4, 0, -2);
    c.stroke();
    c.fillStyle = petal;
    c.strokeStyle = "rgba(96, 88, 64, 0.45)";
    c.lineWidth = 1.1;
    for (var i = 0; i < 5; i++) {
      var a = (i / 5) * TAU - Math.PI / 2;
      c.beginPath();
      c.ellipse(Math.cos(a) * 4.8, -4 + Math.sin(a) * 4.8, 3.4, 2.3, a, 0, TAU);
      c.fill();
      c.stroke();
    }
    c.fillStyle = center;
    c.beginPath();
    c.arc(0, -4, 2.8, 0, TAU);
    c.fill();
    c.restore();
  }

  function drawChutes(c) {
    for (var lane = 0; lane < LANE_COUNT; lane++) {
      var cx = LANE_X[lane];
      // soft chute bed
      c.fillStyle = "rgba(246, 238, 214, 0.26)";
      c.beginPath();
      c.moveTo(cx - 31, 184);
      c.lineTo(cx - 34, 403);
      c.lineTo(cx + 34, 403);
      c.lineTo(cx + 31, 184);
      c.closePath();
      c.fill();

      // slats
      c.strokeStyle = "rgba(103, 75, 46, 0.34)";
      c.lineWidth = 2.4;
      c.lineCap = "round";
      for (var yy = 210; yy <= 384; yy += 35) {
        c.beginPath();
        c.moveTo(cx - 32.5, yy);
        c.quadraticCurveTo(cx, yy + 3.2, cx + 32.5, yy);
        c.stroke();
      }

      // two wooden rails
      var sign = lane === 0 || lane === 2 ? 1 : -1;
      drawRail(c, cx - 35, 182, cx - 29, 292, cx - 34, 404, sign);
      drawRail(c, cx + 35, 182, cx + 29, 292, cx + 34, 404, -sign);

      // little end caps
      c.fillStyle = "#6b4d34";
      c.beginPath();
      c.arc(cx - 34, 404, 4.6, 0, TAU);
      c.arc(cx + 34, 404, 4.6, 0, TAU);
      c.fill();
      c.fillStyle = "#c99a63";
      c.beginPath();
      c.arc(cx - 34.6, 402.6, 1.9, 0, TAU);
      c.arc(cx + 33.4, 402.6, 1.9, 0, TAU);
      c.fill();
    }
  }

  function drawRail(c, x0, y0, cx, cy, x1, y1, sign) {
    c.save();
    c.lineCap = "round";
    c.strokeStyle = "#6a4c33";
    c.lineWidth = 7.5;
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(cx, cy, x1, y1);
    c.stroke();
    c.strokeStyle = "#c9965e";
    c.lineWidth = 3.4;
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(cx, cy, x1, y1);
    c.stroke();
    c.strokeStyle = "rgba(246, 224, 180, 0.45)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(x0 - 1.2 * sign, y0 + 5);
    c.quadraticCurveTo(cx - 1.2 * sign, cy, x1 - 1.2 * sign, y1 - 6);
    c.stroke();
    c.restore();
  }

  function drawCubbies(c) {
    for (var lane = 0; lane < LANE_COUNT; lane++) {
      var cx = LANE_X[lane];
      var even = lane % 2 === 0;
      var roof = even ? "#c55b45" : "#cf9d49";
      var roofDark = even ? "#8a392c" : "#8b652b";

      // soft drop shadow inside the LCD print
      c.fillStyle = "rgba(62, 44, 24, 0.16)";
      roundRectPath(c, cx - 43, 104, 92, 73, [6, 6, 10, 10]);
      c.fill();

      // body
      c.fillStyle = "#f2e6c8";
      c.strokeStyle = "#60462f";
      c.lineWidth = 3;
      roundRectPath(c, cx - 46, 100, 92, 74, [6, 6, 11, 11]);
      c.fill();
      c.stroke();

      // inner bevel line
      c.strokeStyle = "rgba(255, 249, 231, 0.6)";
      c.lineWidth = 1.5;
      roundRectPath(c, cx - 42.5, 103.5, 85, 67, [4, 4, 8, 8]);
      c.stroke();

      // arched opening
      c.save();
      c.beginPath();
      c.moveTo(cx - 36, 174);
      c.lineTo(cx - 36, 137);
      c.quadraticCurveTo(cx - 36, 111, cx, 111);
      c.quadraticCurveTo(cx + 36, 111, cx + 36, 137);
      c.lineTo(cx + 36, 174);
      c.closePath();
      c.fillStyle = "#9caf92";
      c.fill();
      c.strokeStyle = "#60462f";
      c.lineWidth = 2.6;
      c.stroke();
      // inner shadow at the top of the niche
      c.clip();
      var shade = c.createLinearGradient(0, 111, 0, 156);
      shade.addColorStop(0, "rgba(42, 57, 43, 0.36)");
      shade.addColorStop(1, "rgba(42, 57, 43, 0)");
      c.fillStyle = shade;
      c.fillRect(cx - 40, 111, 80, 46);
      // two faint back boards
      c.strokeStyle = "rgba(60, 78, 58, 0.16)";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(cx - 40, 146);
      c.lineTo(cx + 40, 146);
      c.moveTo(cx - 40, 158);
      c.lineTo(cx + 40, 158);
      c.stroke();
      c.restore();

      // straw nest
      c.fillStyle = "#dcb968";
      c.strokeStyle = "#96703a";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(cx - 36, 174);
      c.lineTo(cx - 35, 164);
      c.lineTo(cx - 29, 168);
      c.lineTo(cx - 23, 160);
      c.lineTo(cx - 16, 166);
      c.lineTo(cx - 9, 159);
      c.lineTo(cx - 2, 165);
      c.lineTo(cx + 5, 159);
      c.lineTo(cx + 12, 166);
      c.lineTo(cx + 19, 160);
      c.lineTo(cx + 26, 167);
      c.lineTo(cx + 33, 163);
      c.lineTo(cx + 36, 174);
      c.closePath();
      c.fill();
      c.stroke();
      // straw strands
      c.strokeStyle = "rgba(122, 86, 40, 0.55)";
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(cx - 26, 171);
      c.lineTo(cx - 18, 168);
      c.moveTo(cx - 4, 172);
      c.lineTo(cx + 5, 168);
      c.moveTo(cx + 14, 172);
      c.lineTo(cx + 22, 168);
      c.stroke();

      // egg chute mouth at the bottom of the nest
      c.fillStyle = "#523d29";
      roundRectPath(c, cx - 15, 170, 30, 13, 3.5);
      c.fill();
      c.fillStyle = "#32261b";
      roundRectPath(c, cx - 10.5, 172, 21, 7.5, 2);
      c.fill();
      c.strokeStyle = "rgba(255, 236, 200, 0.28)";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(cx - 8.5, 173);
      c.lineTo(cx + 8.5, 173);
      c.stroke();

      // roof
      c.fillStyle = roof;
      c.strokeStyle = "#593d2a";
      c.lineWidth = 3;
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(cx - 57, 110);
      c.lineTo(cx, 86);
      c.lineTo(cx + 57, 110);
      c.closePath();
      c.fill();
      c.stroke();

      // roof tiles
      c.strokeStyle = roofDark;
      c.lineWidth = 2;
      c.lineCap = "round";
      c.globalAlpha = 0.72;
      c.beginPath();
      c.moveTo(cx - 29, 100);
      c.quadraticCurveTo(cx - 24, 106, cx - 20, 107);
      c.moveTo(cx - 6, 96);
      c.lineTo(cx - 4, 107);
      c.moveTo(cx + 17, 99);
      c.quadraticCurveTo(cx + 20, 104, cx + 26, 106);
      c.stroke();
      c.globalAlpha = 1;
      // roof ridge highlight
      c.strokeStyle = "rgba(255, 244, 214, 0.4)";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(cx - 45, 105);
      c.lineTo(cx - 4, 88.5);
      c.stroke();

      // tiny wooden knob
      c.fillStyle = "#6b4d34";
      c.beginPath();
      c.arc(cx, 84.5, 3.2, 0, TAU);
      c.fill();
      c.fillStyle = "#d0a05c";
      c.beginPath();
      c.arc(cx - 0.7, 83.7, 1.3, 0, TAU);
      c.fill();
    }
  }

  function drawHareWindow(c) {
    // supporting post
    c.fillStyle = "#a4744b";
    c.strokeStyle = "#5d422c";
    c.lineWidth = 2.4;
    roundRectPath(c, 31, 320, 14, 94, 3.5);
    c.fill();
    c.stroke();
    c.strokeStyle = "rgba(255, 236, 200, 0.34)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(34.5, 325);
    c.lineTo(34.5, 408);
    c.stroke();
    // small cross-brace
    c.strokeStyle = "#8c6442";
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(38, 372);
    c.lineTo(58, 394);
    c.stroke();

    // frame
    c.fillStyle = "#b98554";
    c.strokeStyle = "#5d422c";
    c.lineWidth = 3;
    roundRectPath(c, 4, 232, 64, 90, 9);
    c.fill();
    c.stroke();
    c.strokeStyle = "rgba(255, 240, 210, 0.38)";
    c.lineWidth = 1.8;
    roundRectPath(c, 8.5, 236.5, 55, 81, 6);
    c.stroke();

    // pale opening (so the dark LCD hare reads clearly)
    c.save();
    roundRectPath(c, 15, 251, 42, 60, 6);
    c.fillStyle = "#cdd5b7";
    c.fill();
    c.strokeStyle = "#4c3625";
    c.lineWidth = 2.8;
    c.stroke();
    c.clip();
    var sh = c.createLinearGradient(0, 251, 0, 276);
    sh.addColorStop(0, "rgba(48, 64, 46, 0.32)");
    sh.addColorStop(1, "rgba(48, 64, 46, 0)");
    c.fillStyle = sh;
    c.fillRect(15, 251, 42, 28);
    // tiny red-checked curtain edge
    c.fillStyle = "#c55b45";
    c.beginPath();
    c.moveTo(15, 251);
    c.lineTo(57, 251);
    c.lineTo(57, 257);
    c.quadraticCurveTo(50, 263, 43, 257);
    c.quadraticCurveTo(36, 263, 29, 257);
    c.quadraticCurveTo(22, 263, 15, 257);
    c.closePath();
    c.fill();
    c.strokeStyle = "rgba(102, 42, 30, 0.5)";
    c.lineWidth = 1.4;
    c.stroke();
    c.restore();

    // sill
    c.fillStyle = "#d6a773";
    c.strokeStyle = "#5d422c";
    c.lineWidth = 2.2;
    roundRectPath(c, 10, 306, 52, 9.5, 3);
    c.fill();
    c.stroke();

    // painted sign above the hatch
    c.fillStyle = "#f2e5c4";
    c.strokeStyle = "#5d422c";
    c.lineWidth = 2.4;
    roundRectPath(c, 2, 211, 70, 20, 6);
    c.fill();
    c.stroke();
    c.fillStyle = "#8d6a47";
    c.beginPath();
    c.arc(9.5, 221, 1.4, 0, TAU);
    c.arc(64.5, 221, 1.4, 0, TAU);
    c.fill();
    c.fillStyle = "#9c3127";
    c.font = font(900, 9.2);
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    spacedText(c, "½ MISS", 37, 224.8, 0.55, "center");
  }

  function drawHudPlate(c) {
    c.fillStyle = COL.hud;
    c.fillRect(0, 0, W, HUD_H);

    var hg = c.createLinearGradient(0, 0, 0, HUD_H);
    hg.addColorStop(0, "rgba(255, 255, 255, 0.1)");
    hg.addColorStop(1, "rgba(10, 22, 12, 0.07)");
    c.fillStyle = hg;
    c.fillRect(0, 0, W, HUD_H);

    // double rule under HUD
    c.fillStyle = COL.ink;
    c.globalAlpha = 0.86;
    c.fillRect(0, HUD_H - 3, W, 3);
    c.globalAlpha = 0.24;
    c.fillRect(0, HUD_H - 6, W, 1.5);
    c.globalAlpha = 1;

    // subtle printed separators between HUD zones
    c.strokeStyle = "rgba(27, 39, 31, 0.14)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(132, 12);
    c.lineTo(132, 66);
    c.moveTo(506, 12);
    c.lineTo(506, 66);
    c.stroke();
  }

  /* ======================================================================
     4. Dynamic printed hens (they bob, lay, and doze on the resting lane)
     ====================================================================== */

  function isRestingLane(lane) {
    if (state.screen === "menu" || state.screen === "clock") return false;
    return state.gameType === "A" && lane === state.restingLane;
  }

  // Which lane takes a break in Game A, matching the original's shifting unused chute.
  function restingLaneFor(halves) {
    if (halves <= 0) return 0;
    if (halves <= 2) return 3;
    if (halves <= 4) return 1;
    return 2;
  }

  function drawHens(c) {
    for (var lane = 0; lane < LANE_COUNT; lane++) {
      drawHen(c, lane, isRestingLane(lane));
    }
  }

  function drawHen(c, lane, sleeping) {
    var cx = LANE_X[lane];
    var dir = lane % 2 === 0 ? 1 : -1; // pairs face inward
    var phase = lane * 1.7 + 0.4;
    var bob = Math.sin(state.time * 2.05 + phase) * 1.25;
    var lay = state.layAnim[lane] || 0;
    var layWave = lay > 0 ? Math.sin(clamp(lay, 0, 1) * Math.PI) : 0;
    var drop = layWave * 5.2;
    var squash = 1 - layWave * 0.075;
    var bodyFill = lane % 2 === 0 ? "#f5eedb" : "#f2e8d0";
    var wingFill = lane % 2 === 0 ? "#e8d8b5" : "#e4d2ac";
    var outline = "#5e4630";
    var red = "#c5483a";

    c.save();
    c.translate(cx + dir * 2, 151 + bob + drop + (sleeping ? 2.5 : 0));
    c.scale(dir, squash);

    // tail feathers
    c.fillStyle = "#ede3cb";
    c.strokeStyle = outline;
    c.lineWidth = 2.3;
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(-19, -2);
    c.quadraticCurveTo(-32, -13, -28, -22);
    c.quadraticCurveTo(-22, -21, -20, -14);
    c.quadraticCurveTo(-24, -25, -17, -29);
    c.quadraticCurveTo(-12, -24, -13, -15);
    c.quadraticCurveTo(-14, -23, -8, -25);
    c.quadraticCurveTo(-5, -17, -9, -8);
    c.closePath();
    c.fill();
    c.stroke();

    // body
    c.fillStyle = bodyFill;
    c.beginPath();
    c.ellipse(-1, 1, 22, 19.5, -0.06, 0, TAU);
    c.fill();
    c.stroke();

    // wing (flaps a little when laying)
    c.save();
    c.translate(-4, 2);
    c.rotate(layWave * 0.34);
    c.fillStyle = wingFill;
    c.beginPath();
    c.moveTo(-9, -4);
    c.quadraticCurveTo(3, -9, 13, -2);
    c.quadraticCurveTo(11, 8, 0, 10);
    c.quadraticCurveTo(-8, 9, -9, -4);
    c.closePath();
    c.fill();
    c.stroke();
    c.lineWidth = 1.6;
    c.strokeStyle = "rgba(94, 70, 48, 0.52)";
    c.beginPath();
    c.moveTo(-2, 1);
    c.quadraticCurveTo(4, 3, 8, 1);
    c.moveTo(-3, 5);
    c.quadraticCurveTo(2, 7, 6, 5);
    c.stroke();
    c.restore();

    // neck + head
    c.fillStyle = bodyFill;
    c.strokeStyle = outline;
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(4, -11);
    c.quadraticCurveTo(6, -23, 12, -25);
    c.lineTo(23, -19);
    c.quadraticCurveTo(20, -7, 14, 0);
    c.closePath();
    c.fill();
    // clear the body seam under the neck before stroking the head
    c.beginPath();
    c.arc(16, -19, 12.4, 0, TAU);
    c.fill();
    c.stroke();

    // comb
    c.fillStyle = red;
    c.strokeStyle = "#813026";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(8, -28.5);
    c.quadraticCurveTo(5.5, -36, 10.5, -35.3);
    c.quadraticCurveTo(11.5, -39.5, 15, -35.2);
    c.quadraticCurveTo(19.5, -38.5, 20.5, -32);
    c.quadraticCurveTo(24.5, -33.5, 23.5, -28.5);
    c.closePath();
    c.fill();
    c.stroke();

    // wattle
    c.beginPath();
    c.ellipse(25, -9.5, 3.2, 4.8, 0.1, 0, TAU);
    c.fill();
    c.stroke();

    // beak
    c.fillStyle = "#dfa640";
    c.strokeStyle = "#7a5625";
    c.lineWidth = 1.9;
    c.beginPath();
    c.moveTo(25.5, -19.5);
    c.lineTo(36.5, -15.5);
    c.lineTo(25.5, -11.5);
    c.closePath();
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(27, -15.3);
    c.lineTo(33.5, -15.5);
    c.stroke();

    // cheek
    c.fillStyle = "rgba(211, 127, 113, 0.36)";
    c.beginPath();
    c.arc(11, -11.5, 3.6, 0, TAU);
    c.fill();

    // eye (closed when dozing)
    c.strokeStyle = COL.ink;
    c.fillStyle = COL.ink;
    c.lineWidth = 2;
    c.lineCap = "round";
    if (sleeping) {
      c.beginPath();
      c.arc(18.5, -21, 3.2, 0.15, Math.PI - 0.15);
      c.stroke();
    } else {
      c.beginPath();
      c.arc(18.5, -21, 2.1, 0, TAU);
      c.fill();
      c.fillStyle = "rgba(255, 251, 238, 0.85)";
      c.beginPath();
      c.arc(19.3, -21.8, 0.75, 0, TAU);
      c.fill();
    }

    c.restore();

    // floating "z z" for the resting hen (not mirrored)
    if (sleeping && state.screen !== "over") {
      c.save();
      c.fillStyle = "rgba(27, 39, 31, 0.72)";
      c.font = font(900, 11);
      c.textAlign = "left";
      var zt = (state.time * 0.7 + lane * 0.3) % 1;
      c.globalAlpha = 0.55 + 0.35 * Math.sin(zt * Math.PI);
      var zx = cx + 24 + dir * 4;
      var zy = 132 - zt * 9;
      c.fillText("z", zx, zy);
      c.font = font(900, 8.5);
      c.fillText("z", zx + 10, zy - 7);
      c.restore();
    }
  }

  /* ======================================================================
     5. Seven-segment digits, penalty chicks, eggs, hare
     ====================================================================== */

  function drawSevenSeg(c, x, y, w, h, t, digit, alpha) {
    var on = SEVEN[String(digit)] || "";
    c.save();
    if (alpha != null) c.globalAlpha *= alpha;
    c.fillStyle = COL.ink;
    var ht = t / 2;
    var gap = Math.min(2.1, t * 0.28);
    var ch = t * 0.52;
    var L = x + ht;
    var R = x + w - ht;
    var T = y + ht;
    var M = y + h / 2;
    var B = y + h - ht;

    function hseg(cy, x1, x2) {
      var a = x1 + gap;
      var b = x2 - gap;
      c.beginPath();
      c.moveTo(a + ch, cy - ht);
      c.lineTo(b - ch, cy - ht);
      c.lineTo(b, cy);
      c.lineTo(b - ch, cy + ht);
      c.lineTo(a + ch, cy + ht);
      c.lineTo(a, cy);
      c.closePath();
      c.fill();
    }

    function vseg(cx, y1, y2) {
      var a = y1 + gap;
      var b = y2 - gap;
      c.beginPath();
      c.moveTo(cx - ht, a + ch);
      c.lineTo(cx, a);
      c.lineTo(cx + ht, a + ch);
      c.lineTo(cx + ht, b - ch);
      c.lineTo(cx, b);
      c.lineTo(cx - ht, b - ch);
      c.closePath();
      c.fill();
    }

    if (on.indexOf("a") >= 0) hseg(T, L, R);
    if (on.indexOf("g") >= 0) hseg(M, L, R);
    if (on.indexOf("d") >= 0) hseg(B, L, R);
    if (on.indexOf("f") >= 0) vseg(L, T, M);
    if (on.indexOf("b") >= 0) vseg(R, T, M);
    if (on.indexOf("e") >= 0) vseg(L, M, B);
    if (on.indexOf("c") >= 0) vseg(R, M, B);
    c.restore();
  }

  function drawDigits(c, value, count, startX, y, w, h, t, gap, alpha) {
    var str = pad(value, count);
    for (var i = 0; i < count; i++) {
      drawSevenSeg(c, startX + i * (w + gap), y, w, h, t, str.charAt(i), alpha);
    }
  }

  var SCORE_LAYOUT = { x: 259, y: 12, w: 34, h: 56, t: 7.5, gap: 10 };
  var CLOCK_LAYOUT = { x: 240, y: 12, w: 30, h: 56, t: 6.8, gap: 7 };

  function clockParts() {
    var d = new Date();
    return {
      hh: pad(d.getHours(), 2),
      mm: pad(d.getMinutes(), 2)
    };
  }

  function drawClockDigits(c, active) {
    var p = clockParts();
    var lay = CLOCK_LAYOUT;
    drawSevenSeg(c, lay.x, lay.y, lay.w, lay.h, lay.t, p.hh.charAt(0), active ? 1 : null);
    drawSevenSeg(c, lay.x + (lay.w + lay.gap), lay.y, lay.w, lay.h, lay.t, p.hh.charAt(1), active ? 1 : null);
    drawSevenSeg(c, lay.x + (lay.w + lay.gap) * 2 + 12 + lay.gap, lay.y, lay.w, lay.h, lay.t, p.mm.charAt(0), active ? 1 : null);
    drawSevenSeg(c, lay.x + (lay.w + lay.gap) * 3 + 12 + lay.gap, lay.y, lay.w, lay.h, lay.t, p.mm.charAt(1), active ? 1 : null);
    c.save();
    c.fillStyle = COL.ink;
    if (active) c.globalAlpha *= state.time % 1 < 0.62 ? 1 : 0.22;
    c.beginPath();
    c.arc(lay.x + lay.w * 2 + lay.gap * 2 + 6, 31, 3.8, 0, TAU);
    c.arc(lay.x + lay.w * 2 + lay.gap * 2 + 6, 51, 3.8, 0, TAU);
    c.fill();
    c.restore();
  }

  /* Chick penalty mark: "full" = hatched chick, "half" = still hatching, "empty" = ghost. */
  function drawChickIcon(c, cx, cy, scale, kind, alpha, cutoutColor, onInkLayer) {
    c.save();
    c.translate(cx, cy);
    c.scale(scale, scale);
    if (alpha != null) c.globalAlpha *= alpha;
    c.fillStyle = COL.ink;
    c.strokeStyle = COL.ink;
    c.lineJoin = "round";
    c.lineCap = "round";

    function cut(fn) {
      if (onInkLayer) {
        punch(c, fn);
      } else {
        c.save();
        c.fillStyle = cutoutColor || COL.lcd;
        c.strokeStyle = cutoutColor || COL.lcd;
        fn(c);
        c.restore();
      }
    }

    if (kind === "empty") {
      // faint template mark: an egg silhouette with a crack
      c.beginPath();
      c.ellipse(0, 0, 9.5, 11.5, 0, 0, TAU);
      c.fill();
      cut(function (cc) {
        cc.lineWidth = 2;
        cc.beginPath();
        cc.moveTo(-7, 1);
        cc.lineTo(-3.5, -1.5);
        cc.lineTo(0, 1.5);
        cc.lineTo(3.5, -1.5);
        cc.lineTo(7, 1);
        cc.stroke();
      });
      c.restore();
      return;
    }

    if (kind === "half") {
      // egg with a peeking chick
      c.beginPath();
      c.moveTo(-11, 10.5);
      c.bezierCurveTo(-12.5, 6, -11.5, 2, -9.5, 0);
      c.lineTo(-6, 2.8);
      c.lineTo(-3, 0);
      c.lineTo(0, 2.9);
      c.lineTo(3, 0);
      c.lineTo(6, 2.8);
      c.lineTo(9.5, 0);
      c.bezierCurveTo(11.5, 2, 12.5, 6, 11, 10.5);
      c.bezierCurveTo(6.5, 13, -6.5, 13, -11, 10.5);
      c.closePath();
      c.fill();
      // peeking head
      c.beginPath();
      c.ellipse(0, -4.6, 7.2, 6.8, 0, 0, TAU);
      c.fill();
      // comb tufts
      c.beginPath();
      c.moveTo(-2, -10.8);
      c.lineTo(-0.5, -14.5);
      c.lineTo(1.5, -11.2);
      c.lineTo(4, -13.6);
      c.lineTo(5.2, -9.8);
      c.closePath();
      c.fill();
      cut(function (cc) {
        cc.beginPath();
        cc.arc(2.6, -5, 1.8, 0, TAU);
        cc.fill();
        cc.beginPath();
        cc.moveTo(7.5, -5);
        cc.lineTo(12, -3.6);
        cc.lineTo(7.5, -2.2);
        cc.closePath();
        cc.fill();
        cc.lineWidth = 1.7;
        cc.beginPath();
        cc.moveTo(-9.2, 5.2);
        cc.lineTo(-4.8, 3.2);
        cc.lineTo(-0.6, 5.2);
        cc.lineTo(3.4, 3.2);
        cc.lineTo(7.6, 5.2);
        cc.stroke();
      });
      c.restore();
      return;
    }

    // full chick
    c.beginPath();
    c.moveTo(-11, 11);
    c.bezierCurveTo(-12.5, 6.5, -11.5, 2.5, -9, 0.5);
    c.lineTo(-5.8, 3.3);
    c.lineTo(-2.8, 0.5);
    c.lineTo(0.3, 3.4);
    c.lineTo(3.4, 0.5);
    c.lineTo(6.3, 3.2);
    c.lineTo(9.4, 0.5);
    c.bezierCurveTo(12, 2.8, 12.8, 6.8, 11.2, 11);
    c.bezierCurveTo(6.5, 13.4, -6.5, 13.4, -11, 11);
    c.closePath();
    c.fill();
    // body
    c.beginPath();
    c.ellipse(-1.5, -2.6, 8.2, 8.6, -0.1, 0, TAU);
    c.fill();
    // head
    c.beginPath();
    c.arc(5.2, -10.4, 6.3, 0, TAU);
    c.fill();
    // comb
    c.beginPath();
    c.moveTo(1.6, -15.2);
    c.lineTo(3.6, -19.3);
    c.lineTo(5.8, -15.8);
    c.lineTo(8.8, -17.4);
    c.lineTo(9.2, -13.2);
    c.closePath();
    c.fill();
    // tiny wing/tail
    c.beginPath();
    c.moveTo(-8.2, -4.2);
    c.lineTo(-13.5, -6.4);
    c.lineTo(-9.6, -0.6);
    c.closePath();
    c.fill();
    cut(function (cc) {
      cc.beginPath();
      cc.arc(7.2, -11, 1.8, 0, TAU);
      cc.fill();
      cc.beginPath();
      cc.moveTo(10.2, -10.5);
      cc.lineTo(15.4, -9);
      cc.lineTo(10.2, -7.3);
      cc.closePath();
      cc.fill();
      cc.lineWidth = 1.7;
      cc.beginPath();
      cc.moveTo(-8.4, 5.4);
      cc.lineTo(-4.2, 3.4);
      cc.lineTo(0, 5.4);
      cc.lineTo(4.2, 3.4);
      cc.lineTo(8.2, 5.4);
      cc.stroke();
      cc.lineWidth = 1.5;
      cc.beginPath();
      cc.arc(-2.2, -2.8, 3.5, 0.2, 1.55);
      cc.stroke();
    });
    c.restore();
  }

  function eggPath(c, rx, ry) {
    c.beginPath();
    c.moveTo(0, -ry);
    c.bezierCurveTo(rx * 0.58, -ry, rx, -ry * 0.22, rx, ry * 0.25);
    c.bezierCurveTo(rx, ry * 0.72, rx * 0.58, ry, 0, ry);
    c.bezierCurveTo(-rx * 0.58, ry, -rx, ry * 0.72, -rx, ry * 0.25);
    c.bezierCurveTo(-rx, -ry * 0.22, -rx * 0.58, -ry, 0, -ry);
    c.closePath();
  }

  function drawGhostEgg(c, x, y) {
    c.save();
    c.translate(x, y);
    c.fillStyle = COL.ink;
    eggPath(c, 13.5, 16.5);
    c.fill();
    c.restore();
  }

  function drawInkEgg(c, x, y, scale, rot, alpha) {
    c.save();
    if (alpha != null) c.globalAlpha *= alpha;
    c.translate(x, y);
    c.rotate(rot || 0);
    c.scale(scale == null ? 1 : scale, scale == null ? 1 : scale);
    c.fillStyle = COL.ink;
    eggPath(c, 14.5, 17.5);
    c.fill();
    punch(c, function (cc) {
      cc.lineCap = "round";
      cc.lineWidth = 3;
      cc.beginPath();
      cc.arc(-2, 1.5, 9.2, Math.PI * 0.79, Math.PI * 1.27);
      cc.stroke();
      cc.beginPath();
      cc.arc(5, 8.3, 1.7, 0, TAU);
      cc.fill();
      cc.lineWidth = 2;
      cc.globalAlpha = 0.8;
      cc.beginPath();
      cc.arc(0, 0, 8.6, Math.PI * 1.82, Math.PI * 2.12);
      cc.stroke();
    });
    c.restore();
  }

  function drawGhostScene(c) {
    if (state.screen === "menu") return;
    var clock = state.screen === "clock";
    var lanes = clock ? [0, 1, 2, 3] : (state.gameType === "B" ? [0, 1, 2, 3] : [0, 1, 2, 3].filter(function (l) { return l !== state.restingLane; }));
    c.save();
    c.globalAlpha = 0.068;
    var ghostPositions = [0.26, 0.5, 0.74, 1];
    lanes.forEach(function (lane) {
      ghostPositions.forEach(function (p) {
        drawGhostEgg(c, LANE_X[lane], EGG_START_Y + (CATCH_Y - EGG_START_Y) * p);
      });
    });
    c.restore();

    c.save();
    c.globalAlpha = 0.1;
    if (clock) {
      drawClockDigits(c, false);
    } else {
      drawDigits(c, 888, 3, SCORE_LAYOUT.x, SCORE_LAYOUT.y, SCORE_LAYOUT.w, SCORE_LAYOUT.h, SCORE_LAYOUT.t, SCORE_LAYOUT.gap);
    }
    c.restore();
  }

  function drawHare(c) {
    var h = state.hare;
    if (!h.active && h.pop <= 0.002) return;
    var raw = clamp(h.pop, 0, 1);
    var pop = easeOutBack(raw);
    var yOff = (1 - raw) * 34;
    var wig = Math.sin(state.time * 9) * 0.055;

    c.save();
    // keep the hare inside the hatch opening
    roundRectPath(c, 15, 251, 42, 60, 6);
    c.clip();
    c.translate(37, 305 + yOff);
    c.fillStyle = COL.ink;
    c.strokeStyle = COL.ink;
    c.lineCap = "round";
    c.lineJoin = "round";

    // ears
    c.save();
    c.translate(-7.2, -38);
    c.rotate(-0.11 + wig);
    eggPath(c, 5, 13.2);
    c.fill();
    c.restore();
    c.save();
    c.translate(7.2, -39);
    c.rotate(0.13 - wig * 0.7);
    eggPath(c, 5, 13.2);
    c.fill();
    c.restore();

    // head
    c.beginPath();
    c.ellipse(0, -16.5, 15.2, 14.2, 0, 0, TAU);
    c.fill();
    // cheek tufts
    c.beginPath();
    c.moveTo(-14, -17);
    c.lineTo(-19.5, -13.5);
    c.lineTo(-14.8, -10);
    c.lineTo(-17.5, -5.5);
    c.lineTo(-10.5, -6);
    c.closePath();
    c.fill();

    // inner ears, eyes, nose, teeth
    punch(c, function (cc) {
      cc.save();
      cc.translate(-7.2, -38);
      cc.rotate(-0.11 + wig);
      cc.beginPath();
      cc.ellipse(0, 1.2, 2.1, 8.2, 0, 0, TAU);
      cc.fill();
      cc.restore();
      cc.save();
      cc.translate(7.2, -39);
      cc.rotate(0.13 - wig * 0.7);
      cc.beginPath();
      cc.ellipse(0, 1.2, 2.1, 8.2, 0, 0, TAU);
      cc.fill();
      cc.restore();
      cc.beginPath();
      cc.ellipse(-5.8, -19.5, 3.3, 4, 0, 0, TAU);
      cc.ellipse(5.8, -19.5, 3.3, 4, 0, 0, TAU);
      cc.fill();
      cc.beginPath();
      cc.moveTo(-2.7, -13.2);
      cc.lineTo(2.7, -13.2);
      cc.lineTo(0, -10.4);
      cc.closePath();
      cc.fill();
      cc.lineWidth = 1.6;
      cc.beginPath();
      cc.moveTo(0, -10.4);
      cc.lineTo(0, -7.4);
      cc.moveTo(-4.2, -7.4);
      cc.lineTo(4.2, -7.4);
      cc.moveTo(-2.1, -7.4);
      cc.lineTo(-2.1, -4.8);
      cc.moveTo(2.1, -7.4);
      cc.lineTo(2.1, -4.8);
      cc.stroke();
    });
    // pupils
    c.fillStyle = COL.ink;
    c.beginPath();
    c.arc(-4.9, -19, 1.75, 0, TAU);
    c.arc(6.7, -19, 1.75, 0, TAU);
    c.fill();
    // paws resting on the sill
    c.beginPath();
    c.ellipse(-10.5, -2, 5.4, 4.2, 0.1, 0, TAU);
    c.ellipse(10.5, -2, 5.4, 4.2, -0.1, 0, TAU);
    c.fill();
    punch(c, function (cc) {
      cc.lineWidth = 1.5;
      cc.beginPath();
      cc.moveTo(-12.4, -2);
      cc.lineTo(-12.4, 1);
      cc.moveTo(-8.8, -2);
      cc.lineTo(-8.8, 1);
      cc.moveTo(8.8, -2);
      cc.lineTo(8.8, 1);
      cc.moveTo(12.4, -2);
      cc.lineTo(12.4, 1);
      cc.stroke();
    });
    c.restore();

    // "½" cue bubble once the hare is properly out
    if (h.active && raw > 0.45) {
      c.save();
      c.globalAlpha *= clamp((raw - 0.45) * 3.2, 0, 1);
      var by = 203 - Math.sin(state.time * 5) * 1.2;
      c.fillStyle = COL.ink;
      c.beginPath();
      c.arc(63.5, by, 10.6, 0, TAU);
      c.fill();
      punch(c, function (cc) {
        cc.font = font(900, 12.5);
        cc.textAlign = "center";
        cc.textBaseline = "middle";
        cc.fillText("½", 63.5, by + 0.7);
      });
      c.restore();
    }
  }

  function drawHudInk(c) {
    c.save();
    c.textBaseline = "alphabetic";

    // HI label + value
    c.fillStyle = COL.ink;
    c.font = font(900, 10.5);
    c.globalAlpha = 0.82;
    spacedText(c, "HI", 15, 27.5, 0.5, "left");
    c.globalAlpha = 1;
    var hiVal = state.screen === "clock" ? Math.max(state.hi.A, state.hi.B) : state.hi[state.gameType];
    drawDigits(c, hiVal, 3, 47, 12, 12.5, 21, 3.1, 3);

    // penalty chicks (not in clock mode)
    if (state.screen !== "clock") {
      var xs = [27, 57, 87];
      for (var i = 0; i < 3; i++) {
        var full = state.missHalves >= (i + 1) * 2;
        var half = !full && state.missHalves === i * 2 + 1;
        var alpha = 0.12;
        if (full) alpha = 1;
        else if (half) alpha = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(state.time * 13));
        drawChickIcon(c, xs[i], 54.5, 0.8, full ? "full" : half ? "half" : "empty", alpha, null, true);
      }
    }

    // score / clock digits
    if (state.screen === "clock") {
      drawClockDigits(c, true);
    } else {
      drawDigits(c, state.score, 3, SCORE_LAYOUT.x, SCORE_LAYOUT.y, SCORE_LAYOUT.w, SCORE_LAYOUT.h, SCORE_LAYOUT.t, SCORE_LAYOUT.gap);
    }

    // right-hand mode label
    c.fillStyle = COL.ink;
    c.textAlign = "right";
    if (state.screen === "clock") {
      c.font = font(900, 15);
      spacedText(c, "TIME", 624, 30, 0.9, "right");
      c.globalAlpha = 0.76;
      c.font = font(800, 10);
      spacedText(c, "AUTO DEMO", 624, 49.5, 1.25, "right");
    } else {
      c.font = font(900, 15);
      spacedText(c, "GAME " + state.gameType, 624, 30, 0.65, "right");
      c.globalAlpha = 0.76;
      c.font = font(800, 10);
      spacedText(c, state.gameType === "A" ? "3 LANES · REST" : "4 LANES · FULL", 624, 49.5, 1.0, "right");
    }
    c.restore();
  }

  /* ======================================================================
     6. The wolf and his basket
     ====================================================================== */

  function drawWolf(c) {
    var w = state.wolf;
    var moving = w.moving;
    var run = w.runPhase;
    var happy = w.happyT > 0;
    var sad = !happy && w.sadT > 0;

    var bob = moving ? Math.abs(Math.sin(run)) * 3.0 : Math.sin(state.time * 2.1) * 1.0;
    var hop = 0;
    if (happy) {
      var hp = clamp(1 - w.happyT / WOLF_HAPPY_DUR, 0, 1);
      hop = Math.sin(hp * Math.PI) * 7;
    }
    var bodyX = w.x - w.facing * WOLF_OFFSET;
    var baseY = FEET_Y - bob - hop;

    c.save();
    c.translate(bodyX, baseY);
    c.scale(w.facing, 1);
    if (moving) c.rotate(0.022);
    var ink = COL.ink;
    c.fillStyle = ink;
    c.strokeStyle = ink;
    c.lineJoin = "round";
    c.lineCap = "round";

    // ---- bushy tail (behind everything)
    var wag = moving ? Math.sin(run * 0.5) * 4 : Math.sin(state.time * 2.4) * 2.5;
    c.save();
    c.translate(-16, -42);
    c.rotate(wag * 0.014 - 0.07);
    c.beginPath();
    c.moveTo(6, 6);
    c.bezierCurveTo(-10, 4, -18, -10, -34, -14);
    c.bezierCurveTo(-44, -16, -52, -24, -54, -38);
    c.bezierCurveTo(-44, -32, -38, -34, -34, -26);
    c.bezierCurveTo(-30, -34, -24, -34, -20, -24);
    c.bezierCurveTo(-14, -30, -8, -24, -4, -14);
    c.bezierCurveTo(0, -8, 4, -2, 6, 6);
    c.closePath();
    c.fill();
    punch(c, function (cc) {
      cc.lineWidth = 2.4;
      cc.beginPath();
      cc.moveTo(-14, -2);
      cc.quadraticCurveTo(-28, -8, -38, -22);
      cc.stroke();
      cc.globalAlpha = 0.7;
      cc.beginPath();
      cc.moveTo(-22, -14);
      cc.lineTo(-32, -22);
      cc.stroke();
    });
    c.restore();

    // ---- legs and big shoes
    var stride = moving ? Math.cos(run) : 0;
    var liftA = moving ? Math.max(0, Math.sin(run)) * 6 : 0;
    var liftB = moving ? Math.max(0, -Math.sin(run)) * 6 : 0;
    var swingA = stride * 11;
    var swingB = -stride * 11;

    c.lineWidth = 13.5;
    c.beginPath();
    c.moveTo(-10, -37);
    c.quadraticCurveTo(-15 + swingB * 0.5, -20, -17 + swingB, -6 - liftB);
    c.stroke();
    c.save();
    c.translate(-10 + swingB, -4 - liftB);
    c.beginPath();
    c.ellipse(0, 0, 16, 6.8, -0.06, 0, TAU);
    c.fill();
    c.restore();

    c.beginPath();
    c.moveTo(5, -37);
    c.quadraticCurveTo(11 + swingA * 0.5, -19, 11 + swingA, -6 - liftA);
    c.stroke();
    c.save();
    c.translate(17 + swingA, -4 - liftA);
    c.beginPath();
    c.ellipse(0, 0, 17, 7, 0.05, 0, TAU);
    c.fill();
    c.restore();

    punch(c, function (cc) {
      cc.lineWidth = 2;
      cc.beginPath();
      cc.moveTo(-19 + swingB, -6.2 - liftB);
      cc.lineTo(-5 + swingB, -7.4 - liftB);
      cc.moveTo(11 + swingA, -8 - liftA);
      cc.lineTo(26 + swingA, -7 - liftA);
      cc.stroke();
    });

    // ---- torso
    c.beginPath();
    c.moveTo(-9, -91);
    c.bezierCurveTo(-24, -84, -28, -62, -23, -46);
    c.bezierCurveTo(-20, -34, -14, -27, -2, -27);
    c.bezierCurveTo(11, -27, 20, -36, 20, -52);
    c.bezierCurveTo(20, -68, 13, -86, 2, -93);
    c.closePath();
    c.fill();

    punch(c, function (cc) {
      cc.lineWidth = 2.8;
      cc.beginPath();
      cc.moveTo(-21, -52);
      cc.quadraticCurveTo(-2, -45, 19, -53);
      cc.stroke();
      cc.lineWidth = 2.2;
      cc.beginPath();
      cc.moveTo(-12, -45);
      cc.quadraticCurveTo(-16, -37, -13, -29);
      cc.stroke();
      cc.beginPath();
      cc.moveTo(4, -45);
      cc.quadraticCurveTo(3, -36, 7, -29);
      cc.stroke();
      cc.beginPath();
      cc.moveTo(-10, -82);
      cc.quadraticCurveTo(-4, -74, -11, -66);
      cc.stroke();
    });

    // ---- ears
    c.beginPath();
    c.moveTo(-38, -116);
    c.quadraticCurveTo(-45, -136, -45, -151);
    c.quadraticCurveTo(-33, -144, -22, -127);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(-17, -123);
    c.quadraticCurveTo(-12, -143, -7, -157);
    c.quadraticCurveTo(7, -141, 9, -121);
    c.closePath();
    c.fill();

    // ---- cheek ruff
    c.beginPath();
    c.moveTo(-43, -108);
    c.lineTo(-54, -101);
    c.lineTo(-43, -97);
    c.lineTo(-50, -88);
    c.lineTo(-33, -88);
    c.closePath();
    c.fill();

    // ---- skull + neck + muzzle
    c.beginPath();
    c.ellipse(-17, -107, 28, 24, 0, 0, TAU);
    c.fill();
    c.beginPath();
    c.moveTo(-34, -94);
    c.quadraticCurveTo(-20, -84, -2, -86);
    c.quadraticCurveTo(4, -94, -4, -104);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(-8, -115);
    c.bezierCurveTo(8, -118, 21, -115, 29, -108);
    c.bezierCurveTo(34, -105, 34, -97, 30, -92);
    c.bezierCurveTo(25, -86, 13, -86, 2, -87);
    c.lineTo(-8, -88);
    c.closePath();
    c.fill();
    // top tuft
    c.beginPath();
    c.moveTo(-20, -130);
    c.lineTo(-14, -138);
    c.lineTo(-10, -129);
    c.lineTo(-4, -134);
    c.lineTo(-1, -124);
    c.closePath();
    c.fill();

    // inner ears
    punch(c, function (cc) {
      cc.beginPath();
      cc.moveTo(-38, -120);
      cc.quadraticCurveTo(-41, -133, -41, -142);
      cc.quadraticCurveTo(-32, -135, -25, -125);
      cc.closePath();
      cc.fill();
      cc.beginPath();
      cc.moveTo(-14, -125);
      cc.quadraticCurveTo(-11, -138, -8, -147);
      cc.quadraticCurveTo(1, -136, 4, -122);
      cc.closePath();
      cc.fill();
      // nose shine
      cc.beginPath();
      cc.ellipse(31, -105, 2.6, 1.8, -0.4, 0, TAU);
      cc.fill();
    });

    // ---- eye & brow
    if (happy) {
      punch(c, function (cc) {
        cc.lineWidth = 3.2;
        cc.beginPath();
        cc.arc(-9, -109, 7.2, Math.PI * 1.08, Math.PI * 1.92);
        cc.stroke();
      });
    } else {
      punch(c, function (cc) {
        cc.beginPath();
        cc.ellipse(-9, -110, 7.2, 8.2, 0, 0, TAU);
        cc.fill();
      });
      c.fillStyle = ink;
      c.beginPath();
      if (sad) c.arc(-8, -107.5, 2.8, 0, TAU);
      else c.arc(-5.5, -109, 3.1, 0, TAU);
      c.fill();
      punch(c, function (cc) {
        cc.lineWidth = 2.4;
        cc.beginPath();
        if (sad) {
          cc.moveTo(-18, -119);
          cc.lineTo(-2, -123);
        } else {
          cc.moveTo(-19, -122);
          cc.lineTo(-1, -118);
        }
        cc.stroke();
      });
    }

    // ---- mouth
    if (happy) {
      punch(c, function (cc) {
        cc.beginPath();
        cc.moveTo(6, -98);
        cc.quadraticCurveTo(18, -90, 31, -98);
        cc.quadraticCurveTo(29, -82, 17, -83);
        cc.quadraticCurveTo(8, -85, 6, -98);
        cc.closePath();
        cc.fill();
      });
      c.fillStyle = ink;
      c.beginPath();
      c.moveTo(18, -95);
      c.lineTo(23, -95);
      c.lineTo(21, -88);
      c.closePath();
      c.fill();
    } else if (sad) {
      punch(c, function (cc) {
        cc.lineWidth = 2.8;
        cc.beginPath();
        cc.moveTo(8, -89);
        cc.quadraticCurveTo(18, -95, 29, -90);
        cc.stroke();
      });
      c.fillStyle = ink;
      c.beginPath();
      c.moveTo(22, -91);
      c.lineTo(26, -91);
      c.lineTo(24, -86);
      c.closePath();
      c.fill();
    } else {
      punch(c, function (cc) {
        cc.beginPath();
        cc.moveTo(9, -98);
        cc.quadraticCurveTo(19, -93, 29, -98);
        cc.quadraticCurveTo(27, -86, 17, -86);
        cc.quadraticCurveTo(11, -88, 9, -98);
        cc.closePath();
        cc.fill();
      });
      c.fillStyle = ink;
      c.beginPath();
      c.moveTo(21.5, -94);
      c.lineTo(26.5, -94);
      c.lineTo(24, -88.5);
      c.closePath();
      c.fill();
    }

    // ---- basket (held out in front; catch point = local x 38)
    c.fillStyle = ink;
    c.strokeStyle = ink;
    // woven body
    c.beginPath();
    c.moveTo(8, -75);
    c.quadraticCurveTo(7, -53, 14, -37);
    c.quadraticCurveTo(17, -29, 27, -29);
    c.lineTo(49, -29);
    c.quadraticCurveTo(59, -29, 62, -37);
    c.quadraticCurveTo(69, -53, 68, -75);
    c.closePath();
    c.fill();
    // rim ring
    c.beginPath();
    c.ellipse(38, -76, 34.5, 10.5, 0, 0, TAU);
    c.fill();

    punch(c, function (cc) {
      // hollow mouth
      cc.beginPath();
      cc.ellipse(38, -76, 27.5, 6.6, 0, 0, TAU);
      cc.fill();
      // wicker weave clipped to body
      cc.save();
      cc.beginPath();
      cc.moveTo(13, -72);
      cc.quadraticCurveTo(13, -52, 19, -38);
      cc.quadraticCurveTo(22, -34, 29, -34);
      cc.lineTo(47, -34);
      cc.quadraticCurveTo(54, -34, 57, -38);
      cc.quadraticCurveTo(63, -52, 63, -72);
      cc.closePath();
      cc.clip();
      cc.lineWidth = 2.3;
      var yy;
      for (yy = -64; yy <= -44; yy += 10) {
        cc.beginPath();
        cc.moveTo(8, yy);
        cc.quadraticCurveTo(38, yy + 3.5, 68, yy);
        cc.stroke();
      }
      var ribs = [20, 29, 38, 47, 56];
      for (var r = 0; r < ribs.length; r++) {
        cc.beginPath();
        cc.moveTo(ribs[r], -78);
        cc.quadraticCurveTo(ribs[r] + 1.5, -54, ribs[r], -30);
        cc.stroke();
      }
      cc.restore();
      // rim shine
      cc.lineWidth = 2.3;
      cc.beginPath();
      cc.ellipse(38, -76, 31, 8, 0, Math.PI * 1.08, Math.PI * 1.42);
      cc.stroke();
    });

    // near arm gripping the left edge of the basket
    c.fillStyle = ink;
    c.strokeStyle = ink;
    c.lineWidth = 11;
    c.beginPath();
    c.moveTo(-7, -83);
    c.quadraticCurveTo(2, -64, 14, -64);
    c.stroke();
    c.beginPath();
    c.arc(15, -65, 6.6, 0, TAU);
    c.fill();
    punch(c, function (cc) {
      cc.lineWidth = 1.8;
      cc.beginPath();
      cc.moveTo(12, -68);
      cc.lineTo(18, -67);
      cc.moveTo(12, -62);
      cc.lineTo(18, -62);
      cc.stroke();
    });

    c.restore();
  }

  /* ======================================================================
     7. Ground effects: cracked eggs, chicks, caught eggs, floats
     ====================================================================== */

  function drawCrack(c, cr) {
    var p = cr.t / cr.dur;
    var alpha = p > 0.78 ? clamp((1 - p) / 0.22, 0, 1) : 1;
    var grow = easeOutCubic(clamp(cr.t / 0.14, 0, 1));
    c.save();
    c.globalAlpha *= alpha;
    c.fillStyle = COL.ink;
    c.strokeStyle = COL.ink;
    c.lineCap = "round";
    c.lineJoin = "round";

    // shell halves on the grass
    c.save();
    c.translate(cr.x - 13 - Math.min(1, p * 3) * 6, cr.y + 1);
    c.rotate(-0.32);
    c.beginPath();
    c.moveTo(-10, 2);
    c.quadraticCurveTo(-8, -6, 0, -7);
    c.lineTo(2, -3.5);
    c.lineTo(5, -6.5);
    c.lineTo(7, -2.5);
    c.lineTo(10, -4.5);
    c.quadraticCurveTo(11, 0, 10, 3);
    c.quadraticCurveTo(0, 7, -10, 2);
    c.closePath();
    c.fill();
    c.restore();
    c.save();
    c.translate(cr.x + 13 + Math.min(1, p * 3) * 6, cr.y + 2);
    c.rotate(0.28);
    c.beginPath();
    c.moveTo(-10, 2);
    c.quadraticCurveTo(-9, -3, -7, -6);
    c.lineTo(-4, -2.5);
    c.lineTo(-1, -6.5);
    c.lineTo(2, -2.5);
    c.lineTo(5, -5.5);
    c.quadraticCurveTo(10, -3, 10, 3);
    c.quadraticCurveTo(0, 7, -10, 2);
    c.closePath();
    c.fill();
    c.restore();

    // yolk puddle (quickly spreading splat)
    c.beginPath();
    c.ellipse(cr.x, cr.y + 5, 9 + 12 * grow, 3.6 + 2.4 * grow, 0, 0, TAU);
    c.fill();
    // splash bits at impact
    if (cr.t < 0.34) {
      var sp = cr.t / 0.34;
      var drops = [
        [-22, -22, 4.5, 3.2],
        [-8, -30, 3.4, 2.6],
        [10, -28, 4.2, 2.8],
        [24, -20, 3.4, 2.5],
        [28, -8, 2.8, 2.2],
        [-28, -9, 2.8, 2.1]
      ];
      for (var i = 0; i < drops.length; i++) {
        var dx = drops[i][0];
        var dy = drops[i][1];
        c.beginPath();
        c.ellipse(cr.x + dx * (0.45 + sp * 0.75), cr.y + 2 + dy * (1 - sp * 0.6) - 12 * sp * (1 - sp), drops[i][2] * (1 - sp * 0.55), drops[i][3] * (1 - sp * 0.55), 0, 0, TAU);
        c.fill();
      }
    }

    // hare-assisted half miss: a little chick hatches and scurries away
    if (cr.half) {
      var cp = clamp((cr.t - 0.06) / 0.95, 0, 1);
      if (cp > 0 && cp < 1) {
        var cx = cr.x + cr.dir * cp * 64;
        var cy = cr.y - 8 - Math.abs(Math.sin(cp * 23)) * 3.2;
        var step = Math.sin(cp * 28);
        c.save();
        c.translate(cx, cy);
        c.scale(cr.dir, 1);
        // legs
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(-2, 8);
        c.lineTo(-2 + step * 3, 14);
        c.moveTo(3, 8);
        c.lineTo(3 - step * 3, 14);
        c.stroke();
        // body
        c.beginPath();
        c.ellipse(0, 1, 8.4, 7, 0, 0, TAU);
        c.fill();
        // head
        c.beginPath();
        c.arc(6.5, -5, 5.6, 0, TAU);
        c.fill();
        // comb
        c.beginPath();
        c.moveTo(3.5, -9.5);
        c.lineTo(5, -13);
        c.lineTo(6.8, -10);
        c.lineTo(9, -11.6);
        c.lineTo(9.4, -8);
        c.closePath();
        c.fill();
        // tail
        c.beginPath();
        c.moveTo(-7, -1);
        c.lineTo(-12, -4);
        c.lineTo(-8, 2);
        c.closePath();
        c.fill();
        // cutout eye and beak
        punch(c, function (cc) {
          cc.beginPath();
          cc.arc(8.2, -5.6, 1.6, 0, TAU);
          cc.fill();
          cc.beginPath();
          cc.moveTo(11, -5.2);
          cc.lineTo(15.5, -3.9);
          cc.lineTo(11, -2.6);
          cc.closePath();
          cc.fill();
          cc.lineWidth = 1.4;
          cc.beginPath();
          cc.arc(0.5, 1, 3, 0.2, 1.5);
          cc.stroke();
        });
        c.restore();
      }
    }
    c.restore();
  }

  function drawInkLayer(c) {
    c.setTransform(S, 0, 0, S, 0, 0);
    c.clearRect(0, 0, W, H);
    c.globalAlpha = 1;

    drawHare(c);
    drawHudInk(c);

    // Ground effects first, so the wolf stands in front where they meet.
    for (var i = 0; i < state.cracks.length; i++) drawCrack(c, state.cracks[i]);

    // Caught eggs (their lower half gets covered by the basket rim punched out in drawWolf)
    for (var j = 0; j < state.caught.length; j++) {
      var ce = state.caught[j];
      var cp = clamp(ce.t / ce.dur, 0, 1);
      drawInkEgg(c, ce.x, CATCH_Y - 5 - cp * 3, 1 - cp * 0.22, 0, 1 - cp * 0.55);
    }

    if (state.screen !== "menu") drawWolf(c);

    // Falling / dropped eggs sit in front of the scene and the wolf's snout.
    for (var k = 0; k < state.eggs.length; k++) {
      var egg = state.eggs[k];
      var x = LANE_X[egg.lane];
      var y;
      var tilt;
      if (egg.state === "rolling") {
        var p = clamp(egg.progress, 0, 1);
        var settle = 1 - easeOutCubic(clamp((p - 0.82) / 0.18, 0, 1));
        x += Math.sin(p * Math.PI * 3.2 + egg.seed) * 2.8 * settle;
        y = EGG_START_Y + (CATCH_Y - EGG_START_Y) * p;
        tilt = Math.sin(p * Math.PI * 4 + egg.seed) * 0.15 * settle;
      } else {
        var dp = clamp(egg.dropT / egg.dropDur, 0, 1);
        y = CATCH_Y + (GROUND_Y - 4 - CATCH_Y) * (1 - (1 - dp) * (1 - dp));
        tilt = dp * 0.8 * (egg.lane % 2 === 0 ? 1 : -1);
      }
      drawInkEgg(c, x, y, 1, tilt, 1);
    }
  }

  function drawFloats(c) {
    var i;
    for (i = 0; i < state.sparkles.length; i++) {
      var s = state.sparkles[i];
      var sp = clamp(s.t / s.dur, 0, 1);
      var sx = s.x + s.vx * s.t;
      var sy = s.y + s.vy * s.t + 38 * s.t * s.t;
      c.save();
      c.globalAlpha = 1 - sp;
      c.translate(sx, sy);
      c.rotate(s.rot + s.t * 3.4);
      c.fillStyle = COL.ink;
      var r = s.size;
      c.beginPath();
      c.moveTo(0, -r);
      c.quadraticCurveTo(r * 0.22, -r * 0.22, r, 0);
      c.quadraticCurveTo(r * 0.22, r * 0.22, 0, r);
      c.quadraticCurveTo(-r * 0.22, r * 0.22, -r, 0);
      c.quadraticCurveTo(-r * 0.22, -r * 0.22, 0, -r);
      c.closePath();
      c.fill();
      c.restore();
    }
    for (i = 0; i < state.floats.length; i++) {
      var f = state.floats[i];
      var p = clamp(f.t / f.dur, 0, 1);
      var pop = easeOutBack(clamp(f.t / 0.14, 0, 1));
      c.save();
      c.globalAlpha = clamp((1 - p) * 2.2, 0, 1);
      c.translate(f.x, f.y - p * 20);
      c.scale(pop, pop);
      c.font = font(900, f.size || 16, true);
      c.textAlign = "center";
      c.textBaseline = "alphabetic";
      c.lineJoin = "round";
      c.lineWidth = 4.5;
      c.strokeStyle = COL.lcdLight;
      c.strokeText(f.text, 0, 0);
      c.fillStyle = COL.ink;
      c.fillText(f.text, 0, 0);
      c.restore();
    }
  }

  /* ======================================================================
     8. Screen overlays: menu, ready, banners, pause, game over
     ====================================================================== */

  function drawEggGlyph(c, x, y, s, fill, stroke) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.fillStyle = fill;
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 2.2 / s;
    }
    eggPath(c, 12, 15);
    c.fill();
    if (stroke) c.stroke();
    c.restore();
  }

  function drawModeCard(c, mode, hover, compact) {
    var card = state.menuCards[mode];
    var x = card.x, y = card.y, w = card.w, h = card.h;
    var inverted = hover;
    var fg = inverted ? COL.lcdLight : COL.ink;
    c.save();
    c.fillStyle = inverted ? COL.ink : "rgba(246, 240, 222, 0.26)";
    roundRectPath(c, x, y, w, h, 13);
    c.fill();
    c.strokeStyle = COL.ink;
    c.lineWidth = 3.2;
    c.stroke();
    // inner hairline
    c.strokeStyle = inverted ? "rgba(213, 222, 194, 0.32)" : "rgba(27, 39, 31, 0.24)";
    c.lineWidth = 1.3;
    roundRectPath(c, x + 5.5, y + 5.5, w - 11, h - 11, 9);
    c.stroke();

    c.fillStyle = fg;
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.font = font(900, compact ? 32 : 31, true);
    c.fillText("GAME " + mode, x + 16, y + 41);
    c.font = font(800, compact ? 10.8 : 10.6);
    c.globalAlpha *= 0.88;
    spacedText(c, mode === "A" ? "3 LANES · EASY START" : "4 LANES · FULL COOP", x + 17.5, y + 61, compact ? 0.85 : 1.0, "left");
    c.globalAlpha /= 0.88;

    c.font = font(900, compact ? 11.8 : 11.4);
    spacedText(c, "BEST " + pad(state.hi[mode], 3), x + 17.5, y + 100, 1.0, "left");

    // mini chute diagram on the right
    var n = mode === "A" ? 3 : 4;
    var right = x + w - 21;
    var left = right - (n - 1) * 13.5;
    c.strokeStyle = fg;
    c.globalAlpha *= inverted ? 0.72 : 0.5;
    c.lineWidth = 2;
    c.lineCap = "round";
    for (var i = 0; i < n; i++) {
      var lx = left + i * 13.5;
      c.beginPath();
      c.moveTo(lx, y + 26);
      c.lineTo(lx, y + 87);
      c.stroke();
    }
    c.globalAlpha /= inverted ? 0.72 : 0.5;
    var eggYs = mode === "A" ? [62, 76, 49] : [51, 67, 80, 61];
    for (var e = 0; e < n; e++) {
      drawEggGlyph(c, left + e * 13.5, y + eggYs[e], 0.64, fg, null);
    }
    // woven basket waiting at the bottom of the mini chutes
    var bx = (left + right) / 2;
    c.fillStyle = fg;
    roundRectPath(c, bx - 19, y + 87, 38, 13, [3, 3, 7, 7]);
    c.fill();
    c.fillStyle = inverted ? COL.ink : "rgba(246, 240, 222, 0.75)";
    c.fillRect(bx - 14, y + 92, 28, 1.6);
    c.fillRect(bx - 5, y + 90, 1.6, 8);
    c.fillRect(bx + 3.4, y + 90, 1.6, 8);

    c.restore();
  }

  function drawMenu(c) {
    var compact = canvas.clientWidth > 0 && canvas.clientWidth < 470;
    var g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#c9d4b8");
    g.addColorStop(0.55, "#bdcba9");
    g.addColorStop(1, "#b0c09c");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);

    // soft vignette
    var vg = c.createRadialGradient(320, 230, 150, 320, 240, 430);
    vg.addColorStop(0, "rgba(255, 255, 255, 0)");
    vg.addColorStop(1, "rgba(25, 42, 28, 0.2)");
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);

    // decorative ghost eggs in the corners
    c.save();
    c.globalAlpha = 0.07;
    drawGhostEgg(c, 52, 420);
    drawGhostEgg(c, 500, 58);
    drawGhostEgg(c, 595, 64);
    drawGhostEgg(c, 44, 62);
    c.restore();

    // printed frame
    c.strokeStyle = COL.ink;
    c.lineWidth = 2.4;
    c.globalAlpha = 0.86;
    roundRectPath(c, 12, 12, W - 24, H - 24, 12);
    c.stroke();
    c.globalAlpha = 0.26;
    c.lineWidth = 1.2;
    roundRectPath(c, 18, 18, W - 36, H - 36, 8);
    c.stroke();
    c.globalAlpha = 1;

    c.save();
    c.textBaseline = "alphabetic";
    c.fillStyle = COL.ink;
    // top microcopy
    c.globalAlpha = 0.78;
    c.font = font(800, 9.2);
    spacedText(c, "ЭЛЕКТРОНИКА ИМ-02", 30, 36, 2.0, "left");
    spacedText(c, "WIDE SCREEN LCD · 1984", 610, 36, 2.0, "right");
    c.globalAlpha = 1;

    // title
    c.textAlign = "center";
    c.font = font(900, 69, true);
    c.fillStyle = COL.ink;
    c.fillText("НУ, ПОГОДИ!", 320, 104);
    // tiny red accent line under the title
    c.strokeStyle = COL.red;
    c.lineWidth = 4;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(262, 112);
    c.quadraticCurveTo(320, 118, 378, 112);
    c.stroke();

    // red ribbon subtitle
    c.fillStyle = COL.redBright;
    roundRectPath(c, 167, 120, 306, 25, 12.5);
    c.fill();
    c.fillStyle = "#f3ecd8";
    c.font = font(900, 12.3);
    spacedText(c, "WOLF CATCHES EGGS", 320, 137.2, 2.55, "center");

    // little eggs flanking the ribbon
    drawEggGlyph(c, 141, 132.5, 0.8, COL.ink, null);
    drawEggGlyph(c, 498, 132.5, 0.8, COL.ink, null);

    // mode cards
    drawModeCard(c, "A", state.menuHover === "A", compact);
    drawModeCard(c, "B", state.menuHover === "B", compact);

    // rules
    c.fillStyle = COL.ink;
    c.textAlign = "center";
    c.font = font(900, compact ? 14.2 : 13.8);
    spacedText(c, "HARE PEEKS OUT? A MISS = ½  ·  3 MISSES = GAME OVER", 320, 302, compact ? 0.25 : 0.35, "center");
    c.globalAlpha = 0.84;
    c.font = font(800, compact ? 13.0 : 12.4);
    spacedText(c, "200 & 500 CATCHES CLEAR MISSES  ·  EVERY 100 RESETS TEMPO", 320, 324, 0.22, "center");
    c.globalAlpha = 1;

    // prompt outline box
    var boxH = compact ? 39 : 37;
    roundRectPath(c, 172, 340, 296, boxH, boxH / 2);
    c.fillStyle = "rgba(245, 239, 220, 0.4)";
    c.fill();
    c.strokeStyle = COL.ink;
    c.lineWidth = 2.5;
    c.stroke();
    var blink = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(state.time * 4.2));
    c.fillStyle = COL.ink;
    c.globalAlpha = blink;
    c.font = font(900, compact ? 15.2 : 14.2);
    spacedText(c, "PRESS GAME A / GAME B", 320, 364.2, 1.15, "center");
    c.globalAlpha = 1;

    // controls lines
    c.fillStyle = COL.ink;
    if (compact) {
      c.font = font(800, 12.2);
      c.globalAlpha = 0.86;
      spacedText(c, "TAP A LANE OR USE THE RED BUTTONS  ·  TAP A CARD TO PLAY", 320, 405, 0.2, "center");
      c.globalAlpha = 0.68;
      c.font = font(800, 11.2);
      spacedText(c, "TAP THE SCREEN TO START GAME A TOO", 320, 438, 0.75, "center");
    } else {
      c.font = font(800, 10.2);
      c.globalAlpha = 0.86;
      spacedText(c, "← → / A D  MOVE   ·   1–4  JUMP   ·   TAP A LANE   ·   SPACE  PAUSE   ·   M  SOUND", 320, 403, 0.28, "center");
      c.globalAlpha = 0.68;
      c.font = font(800, 9.6);
      spacedText(c, "TAP A CARD TO PLAY  ·  TAP THE SCREEN TO START GAME A", 320, 438, 0.95, "center");
    }
    c.restore();
  }

  function stickerText(c, text, x, y, size, strokeW, italic) {
    c.save();
    c.font = font(900, size, italic);
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    c.lineJoin = "round";
    c.lineWidth = strokeW || 8;
    c.strokeStyle = COL.lcdLight;
    c.strokeText(text, x, y);
    c.fillStyle = COL.ink;
    c.fillText(text, x, y);
    c.restore();
  }

  function drawReadyOverlay(c) {
    var showGo = state.readyT >= 0.82;
    c.save();
    c.textAlign = "center";
    c.fillStyle = COL.ink;
    c.font = font(900, 12.5);
    c.globalAlpha = 0.86;
    var sub = "GAME " + state.gameType + "  ·  " + (state.gameType === "A" ? "3 LANES" : "4 LANES");
    c.lineJoin = "round";
    c.lineWidth = 6;
    c.strokeStyle = COL.lcdLight;
    c.font = font(900, 12.5);
    // halo via strokeText works for whole string (no custom letter spacing needed)
    c.strokeText(spacedTextHalo(sub), 320, 224);
    c.fillText(spacedTextHalo(sub), 320, 224);
    c.restore();

    if (showGo) {
      var t = clamp((state.readyT - 0.82) / 0.16, 0, 1);
      c.save();
      c.translate(320, 282);
      c.scale(1 + 0.12 * (1 - easeOutCubic(t)), 1 + 0.12 * (1 - easeOutCubic(t)));
      stickerText(c, "GO!", 0, 0, 66, 11, true);
      c.restore();
      stickerText(c, "CATCH THEM IN THE BASKET!", 320, 318, 11, 6, false);
    } else {
      var pulse = 1 + 0.025 * Math.sin(state.time * 9);
      c.save();
      c.translate(320, 282);
      c.scale(pulse, pulse);
      stickerText(c, "READY...", 0, 0, 54, 10, true);
      c.restore();
      stickerText(c, "THE HENS ARE WARMING UP", 320, 318, 11, 6, false);
    }
  }

  // tiny helper: spacedText currently has no stroke variant, so use native text for halo copy
  function spacedTextHalo(text) {
    return text;
  }

  function drawBanner(c) {
    var b = state.banner;
    if (!b) return;
    var p = clamp(b.t / b.dur, 0, 1);
    var pop = easeOutBack(clamp(b.t / 0.2, 0, 1));
    var out = p > 0.82 ? clamp((1 - p) / 0.18, 0, 1) : 1;
    c.save();
    c.font = font(900, 23, true);
    var tw = c.measureText(b.title).width;
    c.font = font(800, 10.5);
    var sw = b.sub ? c.measureText(b.sub).width * 1.12 : 0;
    var bw = clamp(Math.max(tw + 64, sw + 44, 260), 250, 470);
    var bh = b.sub ? 62 : 44;
    var cy = 220;
    c.globalAlpha = out;
    c.translate(320, cy);
    c.scale(pop, pop);
    c.fillStyle = COL.ink;
    roundRectPath(c, -bw / 2, -bh / 2, bw, bh, 12);
    c.fill();
    // little LCD-color stitch notches
    c.fillStyle = "rgba(213, 222, 194, 0.32)";
    roundRectPath(c, -bw / 2 + 6, -bh / 2 + 5, bw - 12, bh - 10, 8);
    c.fillStyle = "rgba(0,0,0,0)";
    c.strokeStyle = "rgba(213, 222, 194, 0.34)";
    c.lineWidth = 1.5;
    roundRectPath(c, -bw / 2 + 6, -bh / 2 + 5, bw - 12, bh - 10, 8);
    c.stroke();
    c.fillStyle = COL.lcdLight;
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    c.font = font(900, 23, true);
    c.fillText(b.title, 0, b.sub ? -1 : 8);
    if (b.sub) {
      c.globalAlpha = out * 0.9;
      c.font = font(800, 10.5);
      spacedText(c, b.sub, 0, 18, 1.25, "center");
    }
    c.restore();
  }

  function drawPauseOverlay(c) {
    c.save();
    c.fillStyle = "rgba(188, 201, 168, 0.72)";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#c4d0b2";
    c.strokeStyle = COL.ink;
    c.lineWidth = 4;
    roundRectPath(c, 150, 162, 340, 156, 17);
    c.fill();
    c.stroke();
    c.strokeStyle = "rgba(27, 39, 31, 0.25)";
    c.lineWidth = 1.5;
    roundRectPath(c, 158, 170, 324, 140, 12);
    c.stroke();
    c.fillStyle = COL.ink;
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    c.font = font(900, 44, true);
    c.fillText("PAUSED", 320, 224);
    c.font = font(900, 10.5);
    spacedText(c, "TAP SCREEN OR PRESS P TO RESUME", 320, 254, 1.15, "center");
    c.globalAlpha = 0.66;
    c.font = font(800, 9.5);
    spacedText(c, "GAME " + state.gameType + "  ·  " + state.score + " CAUGHT", 320, 282, 1.2, "center");
    c.restore();
  }

  function drawGameOverOverlay(c) {
    c.save();
    c.fillStyle = "rgba(188, 201, 168, 0.82)";
    c.fillRect(0, 0, W, H);
    var px = 110, py = 62, pw = 420, ph = 356;
    c.fillStyle = "#c6d2b4";
    c.strokeStyle = COL.ink;
    c.lineWidth = 4.2;
    roundRectPath(c, px, py, pw, ph, 19);
    c.fill();
    c.stroke();
    c.strokeStyle = "rgba(27, 39, 31, 0.25)";
    c.lineWidth = 1.5;
    roundRectPath(c, px + 8, py + 8, pw - 16, ph - 16, 13);
    c.stroke();

    c.fillStyle = COL.ink;
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    c.font = font(900, 9.2);
    c.globalAlpha = 0.72;
    spacedText(c, "ЭЛЕКТРОНИКА ИМ-02  ·  GAME " + state.gameType, 320, 90, 1.6, "center");
    c.globalAlpha = 1;
    c.font = font(900, 45, true);
    c.fillText("GAME OVER", 320, 140);

    // three full chicks
    for (var i = 0; i < 3; i++) {
      drawChickIcon(c, 282 + i * 38, 168, 1.02, "full", 1, "#c6d2b4", false);
    }

    c.font = font(900, 9.6);
    c.globalAlpha = 0.76;
    spacedText(c, "SCORE", 320, 204, 2.0, "center");
    c.globalAlpha = 1;

    // big score digits with ghost 888
    var layout = { x: 320 - (3 * 38 + 2 * 10) / 2, y: 212, w: 38, h: 64, t: 8.5, gap: 10 };
    c.save();
    c.globalAlpha = 0.11;
    drawDigits(c, 888, 3, layout.x, layout.y, layout.w, layout.h, layout.t, layout.gap);
    c.restore();
    drawDigits(c, state.score, 3, layout.x, layout.y, layout.w, layout.h, layout.t, layout.gap);

    c.fillStyle = COL.ink;
    c.font = font(900, 11.5);
    spacedText(c, "BEST " + pad(state.hi[state.gameType], 3), 320, 301, 1.2, "center");

    if (state.newRecord) {
      c.fillStyle = COL.redBright;
      c.font = font(900, 12.5, true);
      var bl = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(state.time * 8));
      c.globalAlpha = bl;
      spacedText(c, "★ NEW RECORD! ★", 320, 321, 1.3, "center");
      c.globalAlpha = 1;
    } else {
      c.globalAlpha = 0.72;
      c.font = font(900, 11.5, true);
      spacedText(c, "НУ, ПОГОДИ!", 320, 321, 1.3, "center");
      c.globalAlpha = 1;
    }

    // retry prompt
    roundRectPath(c, 158, 337, 324, 34, 17);
    c.fillStyle = "rgba(246, 240, 222, 0.42)";
    c.fill();
    c.strokeStyle = COL.ink;
    c.lineWidth = 2.2;
    c.stroke();
    c.fillStyle = COL.ink;
    c.font = font(900, 10.8);
    spacedText(c, "PRESS GAME A / B OR TAP TO RETRY", 320, 358.8, 0.85, "center");
    c.restore();
  }

  /* ======================================================================
     9. Game rules & simulation
     ====================================================================== */

  function setBanner(title, sub, dur) {
    state.banner = { title: title, sub: sub || "", t: 0, dur: dur || 1.5 };
  }

  function resetWolf(lane) {
    var w = state.wolf;
    w.x = LANE_X[lane];
    w.fromX = w.x;
    w.targetX = w.x;
    w.targetLane = lane;
    w.moveT = 1;
    w.moveDur = 0.06;
    w.facing = 1;
    w.moving = false;
    w.runPhase = 0;
    w.happyT = 0;
    w.sadT = 0;
  }

  function startGame(type) {
    audio.unlock();
    var mode = type === "B" ? "B" : "A";
    state.gameType = mode;
    state.lastMode = mode;
    state.score = 0;
    state.missHalves = 0;
    state.restingLane = 0;
    state.desiredResting = 0;
    state.roundHiStart = state.hi[mode];
    state.newRecord = false;
    state.eggs = [];
    state.cracks = [];
    state.floats = [];
    state.sparkles = [];
    state.caught = [];
    state.layAnim = [0, 0, 0, 0];
    state.banner = null;
    state.menuHover = null;
    state.screenShake = 0;
    state.penalClearFlash = 0;
    state.roundTime = 0;
    state.spawnTimer = 0;
    state.lastLane = -1;
    state.spawnPaused = false;
    state.readyT = 0;
    state.readyDur = 1.45;
    state.readyBeeped = false;
    state.pausedFrom = null;
    state.hare = { active: false, pop: 0, timer: 0, dur: 0, nextIn: rand(8, 11) };
    resetWolf(1);
    state.screen = "ready";
    audio.start();
    syncUI();
    announce("Game " + mode + " ready. " + (mode === "A" ? "Three lanes." : "Four lanes."));
  }

  function beginPlaying() {
    state.screen = "playing";
    state.readyT = 0;
    state.spawnTimer = 0.34;
    state.roundTime = 0;
    state.hare.active = false;
    state.hare.pop = 0;
    state.hare.dur = 0;
    state.hare.timer = state.hare.nextIn || rand(8, 11);
    state.wolf.x = state.wolf.targetX;
    state.wolf.moveT = 1;
    state.wolf.moving = false;
    audio.go();
    syncUI();
    announce("Go! Catch the eggs.");
  }

  function startClock() {
    if (state.screen === "clock") return;
    audio.unlock();
    state.gameType = state.lastMode || "A";
    state.eggs = [];
    state.cracks = [];
    state.floats = [];
    state.sparkles = [];
    state.caught = [];
    state.layAnim = [0, 0, 0, 0];
    state.banner = null;
    state.missHalves = 0;
    state.score = 0;
    state.screenShake = 0;
    state.menuHover = null;
    state.hare = { active: false, pop: 0, timer: 4.5, dur: 0 };
    state.clock = { spawnTimer: 0.7, spawnCount: 0 };
    state.spawnPaused = false;
    resetWolf(1);
    state.screen = "clock";
    audio.mode();
    syncUI();
    announce("Time mode. Wolf is catching eggs by himself. Press Game A or Game B to play.");
  }

  function pauseGame() {
    if (state.screen !== "playing" && state.screen !== "ready") return;
    state.pausedFrom = state.screen;
    state.screen = "paused";
    state.menuHover = null;
    syncUI();
    announce("Paused.");
  }

  function resumeGame() {
    if (state.screen !== "paused") return;
    state.screen = state.pausedFrom || "playing";
    state.pausedFrom = null;
    syncUI();
    announce("Resumed.");
  }

  function togglePause() {
    if (state.screen === "paused") {
      audio.unlock();
      audio.click();
      resumeGame();
    } else if (state.screen === "playing" || state.screen === "ready") {
      audio.unlock();
      audio.click();
      pauseGame();
    }
  }

  function toggleMute(force) {
    audio.unlock();
    state.muted = typeof force === "boolean" ? force : !state.muted;
    audio.setMuted(state.muted);
    safeSet("nupogodi.muted", state.muted ? "1" : "0");
    if (!state.muted) audio.click();
    syncUI();
    announce(state.muted ? "Sound off." : "Sound on.");
  }

  function moveWolfTo(lane, silent) {
    if (state.screen !== "playing" && state.screen !== "clock") return;
    lane = clamp(Math.floor(lane), 0, LANE_COUNT - 1);
    var w = state.wolf;
    if (lane === w.targetLane && w.moveT >= 1) return;
    if (lane === w.targetLane) return;
    var oldX = w.x;
    w.fromX = oldX;
    w.targetLane = lane;
    w.targetX = LANE_X[lane];
    w.moveT = 0;
    var dist = Math.abs(lane - (oldX === LANE_X[0] ? 0 : oldX === LANE_X[1] ? 1 : oldX === LANE_X[2] ? 2 : 3));
    w.moveDur = 0.052 + Math.min(2, dist - 1) * 0.012;
    if (w.targetX > oldX + 0.5) w.facing = 1;
    else if (w.targetX < oldX - 0.5) w.facing = -1;
    w.moving = true;
    if (!silent) audio.move();
  }

  function moveWolfBy(dir) {
    if (state.screen !== "playing") return;
    moveWolfTo(state.wolf.targetLane + dir);
  }

  function updateWolfMove(dt) {
    var w = state.wolf;
    if (w.moveT < 1) {
      w.moveT = Math.min(1, w.moveT + dt / w.moveDur);
      var e = easeOutCubic(w.moveT);
      w.x = w.fromX + (w.targetX - w.fromX) * e;
      w.runPhase += dt * 26;
      if (w.moveT >= 1) {
        w.x = w.targetX;
        w.moving = false;
      } else {
        w.moving = true;
      }
    } else {
      w.x = w.targetX;
      w.moving = false;
    }
  }

  function currentTempo() {
    var A = state.gameType === "A";
    var within = Math.min(1, (state.score % 100) / 70);
    var hundreds = Math.floor(state.score / 100);
    var boost = 1 - Math.min(0.16, hundreds * 0.02);
    var travelBase = A ? 2.25 : 2.05;
    var intervalBase = A ? 1.04 : 0.9;
    return {
      travel: travelBase * (1 - 0.52 * within) * boost,
      interval: intervalBase * (1 - 0.5 * within) * boost
    };
  }

  function updateHare(dt) {
    var h = state.hare;
    if (h.active) {
      h.pop = Math.min(1, h.pop + dt * 5.2);
      h.dur -= dt;
      if (h.dur <= 0) {
        h.active = false;
        h.timer = state.screen === "clock" ? rand(10, 15) : rand(8.5, 12.5);
        if (state.screen === "playing") audio.hareOut();
      }
    } else {
      h.pop = Math.max(0, h.pop - dt * 6.5);
      h.timer -= dt;
      if (h.timer <= 0) {
        h.active = true;
        h.pop = 0;
        h.dur = rand(4.7, 6.3);
        if (state.screen === "playing") {
          audio.hareIn();
          announce("Hare! A miss now costs only half.");
        }
      }
    }
  }

  function updateRestingLane() {
    if (state.gameType !== "A") {
      state.desiredResting = -1;
      return;
    }
    var desired = restingLaneFor(state.missHalves);
    state.desiredResting = desired;
    if (state.restingLane !== desired) {
      var busy = state.eggs.some(function (e) { return e.lane === desired; });
      if (!busy) state.restingLane = desired;
    }
  }

  function activeLanes() {
    if (state.screen === "clock" || state.gameType === "B") return [0, 1, 2, 3];
    return [0, 1, 2, 3].filter(function (l) { return l !== state.restingLane; });
  }

  function spawnEgg(lane, duration, opts) {
    opts = opts || {};
    var egg = {
      lane: lane,
      progress: opts.progress || 0,
      duration: duration,
      state: "rolling",
      tick: Math.floor((opts.progress || 0) / 0.34),
      dropT: 0,
      dropDur: 0.14,
      half: false,
      autoMiss: !!opts.autoMiss,
      seed: rand(0, TAU)
    };
    state.eggs.push(egg);
    state.layAnim[lane] = 1;
    return egg;
  }

  function updateSpawning(dt) {
    if (state.spawnPaused) return;
    state.spawnTimer -= dt;
    if (state.spawnTimer > 0) return;

    var clock = state.screen === "clock";
    var lanes = activeLanes();
    var pendingRest = -1;
    if (!clock && state.gameType === "A" && state.restingLane !== state.desiredResting && state.desiredResting >= 0) {
      pendingRest = state.desiredResting;
    }

    var free = lanes.filter(function (lane) {
      if (lane === pendingRest) return false;
      return !state.eggs.some(function (e) { return e.lane === lane && e.state === "rolling" && e.progress < 0.62; });
    });
    // Do not starve the pending-rest lane forever: it is only excluded while a falling egg is in it.
    if (pendingRest >= 0) {
      var pendingBusy = state.eggs.some(function (e) { return e.lane === pendingRest; });
      if (!pendingBusy) {
        state.restingLane = pendingRest;
        lanes = activeLanes();
        free = lanes.filter(function (lane) {
          return !state.eggs.some(function (e) { return e.lane === lane && e.state === "rolling" && e.progress < 0.62; });
        });
      }
    }
    if (!free.length) {
      state.spawnTimer = 0.09;
      return;
    }
    // Prefer completely empty lanes, and avoid repeating the last lane when possible.
    var empty = free.filter(function (lane) {
      return !state.eggs.some(function (e) { return e.lane === lane; });
    });
    var pool = empty.length ? empty : free;
    var choices = pool.length > 1 ? pool.filter(function (l) { return l !== state.lastLane; }) : pool;
    if (!choices.length) choices = pool;
    var lane = choices[Math.floor(Math.random() * choices.length)];

    var travel, interval;
    if (clock) {
      travel = rand(2.2, 2.45);
      interval = rand(1.42, 1.62);
    } else {
      var tempo = currentTempo();
      travel = tempo.travel * rand(0.965, 1.035);
      interval = tempo.interval * rand(0.84, 1.16);
    }

    var autoMiss = false;
    if (clock) {
      state.clock.spawnCount++;
      autoMiss = state.clock.spawnCount % 6 === 4;
    }
    spawnEgg(lane, travel, { autoMiss: autoMiss });
    state.lastLane = lane;
    state.spawnTimer = interval;
    if (!clock) audio.lay();
    else audio.rollTick();
  }

  function advanceScore() {
    state.score += 1;
    var wrapped = false;
    if (state.score > 999) {
      state.score = 0;
      wrapped = true;
    }
    if (!wrapped && state.score > state.hi[state.gameType]) {
      state.hi[state.gameType] = state.score;
      safeSet("nupogodi.hi." + state.gameType, state.hi[state.gameType]);
    }

    if (wrapped) {
      setBanner("SCORE ROLLOVER!", "999+  ·  BACK TO 000", 1.95);
      audio.rollover();
      announce("Score rollover! Back to zero.");
    } else if (state.score === 200 || state.score === 500) {
      var had = state.missHalves > 0;
      state.missHalves = 0;
      state.penalClearFlash = 0.5;
      setBanner(state.score + " CAUGHT!", had ? "PENALTIES CLEARED!" : "MILESTONE!", 1.65);
      audio.penaltyClear();
      if (had) announce("Penalties cleared!");
    } else if (state.score > 0 && state.score % 100 === 0) {
      setBanner(state.score + " CAUGHT!", "TEMPO RESETS", 1.45);
      audio.milestone();
      announce(state.score + " catches! Tempo resets.");
    }
  }

  function onCatch(egg) {
    state.caught.push({ x: state.wolf.x, t: 0, dur: 0.24 });
    state.wolf.happyT = WOLF_HAPPY_DUR;
    state.wolf.sadT = 0;
    if (state.screen === "clock") {
      audio.softCatch();
      return;
    }
    state.totalCatches++;
    var before = state.score;
    advanceScore();
    audio.catch();
    if (state.score > before || (before === 999 && state.score === 0)) {
      state.floats.push({ type: "text", x: state.wolf.x, y: CATCH_Y - 36, text: before === 999 ? "999!" : "+1", t: 0, dur: 0.56, size: before === 999 ? 17 : 16 });
    }
    for (var i = 0; i < 5; i++) {
      var ang = rand(-Math.PI, 0);
      var sp = rand(26, 58);
      state.sparkles.push({
        x: state.wolf.x + rand(-22, 22),
        y: CATCH_Y - 22 + rand(-8, 8),
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 10,
        t: 0,
        dur: rand(0.28, 0.44),
        size: rand(3, 5.4),
        rot: rand(0, Math.PI)
      });
    }
  }

  function onMissImpact(egg) {
    var x = LANE_X[egg.lane];
    var half = !!egg.half;
    state.cracks.push({
      x: x,
      y: GROUND_Y,
      t: 0,
      dur: 1.25,
      half: half,
      dir: egg.lane < 2 ? -1 : 1
    });
    state.wolf.sadT = WOLF_SAD_DUR;
    state.wolf.happyT = 0;

    if (state.screen === "clock") {
      audio.softMiss();
      return;
    }

    state.screenShake = 0.22;
    var added = half ? 1 : 2;
    state.missHalves = Math.min(MISS_LIMIT, state.missHalves + added);
    state.floats.push({ type: "text", x: x, y: GROUND_Y - 32, text: half ? "−½" : "−1", t: 0, dur: 0.68, size: 15 });

    if (state.missHalves >= MISS_LIMIT) {
      endGame();
    } else {
      if (half) audio.halfMiss();
      else audio.miss();
      announce(half ? "Half miss. The hare made that cost only half." : "Miss! One chick.");
    }
  }

  function endGame() {
    state.screen = "over";
    state.pausedFrom = null;
    state.eggs = [];
    state.banner = null;
    state.hare.active = false;
    state.hare.pop = 0;
    state.newRecord = state.score > state.roundHiStart && state.score > 0;
    audio.gameOver();
    syncUI();
    announce("Game over. Score " + state.score + "." + (state.newRecord ? " New record!" : ""));
  }

  function updateEggs(dt) {
    for (var i = state.eggs.length - 1; i >= 0; i--) {
      var egg = state.eggs[i];
      if (egg.state === "rolling") {
        egg.progress += dt / egg.duration;
        while (egg.tick < 2 && egg.progress >= (egg.tick + 1) * 0.34) {
          egg.tick++;
          if (state.screen === "playing") audio.rollTick();
        }
        if (egg.progress >= 1) {
          egg.progress = 1;
          var caught = Math.abs(LANE_X[egg.lane] - state.wolf.x) <= CATCH_REACH;
          if (caught) {
            state.eggs.splice(i, 1);
            onCatch(egg);
            continue;
          }
          egg.state = "drop";
          egg.dropT = 0;
          egg.dropDur = 0.14;
          egg.half = state.screen === "playing" ? !!state.hare.active : !!egg.autoMiss;
        }
      } else if (egg.state === "drop") {
        egg.dropT += dt;
        if (egg.dropT >= egg.dropDur) {
          state.eggs.splice(i, 1);
          onMissImpact(egg);
        }
      }
    }
  }

  function updateClockAuto() {
    // Keep the hare peeking now and then, purely for the clock-mode picture.
    var eggs = state.eggs.filter(function (e) { return e.state === "rolling"; });
    var wolf = state.wolf;

    // If a planned "miss" egg is getting close, make sure the wolf is elsewhere.
    var dodge = null;
    for (var i = 0; i < eggs.length; i++) {
      if (eggs[i].autoMiss && eggs[i].progress > 0.58) {
        if (!dodge || eggs[i].progress > dodge.progress) dodge = eggs[i];
      }
    }
    if (dodge) {
      if (Math.abs(wolf.targetX - LANE_X[dodge.lane]) < 70) {
        // pick the best alternative lane: one with another egg, else the nearest far lane
        var best = -1;
        var bestScore = -1;
        for (var lane = 0; lane < LANE_COUNT; lane++) {
          if (lane === dodge.lane) continue;
          var score = -Math.abs(lane - wolf.targetLane) * 0.2;
          for (var j = 0; j < eggs.length; j++) {
            if (!eggs[j].autoMiss && eggs[j].lane === lane && eggs[j].progress < 0.92) score += 2;
          }
          if (score > bestScore) {
            bestScore = score;
            best = lane;
          }
        }
        if (best >= 0 && best !== wolf.targetLane) moveWolfTo(best, true);
      }
      return;
    }

    // Otherwise line up under the nearest catchable egg.
    var target = null;
    for (var k = 0; k < eggs.length; k++) {
      if (eggs[k].autoMiss) continue;
      if (eggs[k].progress < 0.34) continue;
      if (!target || eggs[k].progress > target.progress) target = eggs[k];
    }
    if (target && target.lane !== wolf.targetLane) {
      moveWolfTo(target.lane, true);
    }
  }

  function updateBanner(dt) {
    if (!state.banner) return;
    state.banner.t += dt;
    if (state.banner.t >= state.banner.dur) state.banner = null;
  }

  function updateVisuals(dt) {
    var i;
    for (i = 0; i < LANE_COUNT; i++) {
      state.layAnim[i] = Math.max(0, state.layAnim[i] - dt * 2.8);
    }
    state.wolf.happyT = Math.max(0, state.wolf.happyT - dt);
    state.wolf.sadT = Math.max(0, state.wolf.sadT - dt);
    state.screenShake = Math.max(0, state.screenShake - dt);
    state.penalClearFlash = Math.max(0, state.penalClearFlash - dt);
    for (i = state.cracks.length - 1; i >= 0; i--) {
      state.cracks[i].t += dt;
      if (state.cracks[i].t >= state.cracks[i].dur) state.cracks.splice(i, 1);
    }
    for (i = state.floats.length - 1; i >= 0; i--) {
      state.floats[i].t += dt;
      if (state.floats[i].t >= state.floats[i].dur) state.floats.splice(i, 1);
    }
    for (i = state.caught.length - 1; i >= 0; i--) {
      state.caught[i].t += dt;
      if (state.caught[i].t >= state.caught[i].dur) state.caught.splice(i, 1);
    }
    for (i = state.sparkles.length - 1; i >= 0; i--) {
      state.sparkles[i].t += dt;
      if (state.sparkles[i].t >= state.sparkles[i].dur) state.sparkles.splice(i, 1);
    }
  }

  function update(dt) {
    state.time += dt;
    if (state.screen === "paused") return;
    updateVisuals(dt);

    if (state.screen === "ready") {
      updateWolfMove(dt);
      state.readyT += dt;
      if (!state.readyBeeped && state.readyT >= 0.8) {
        state.readyBeeped = true;
        audio.readyTick();
      }
      if (state.readyT >= state.readyDur) beginPlaying();
      return;
    }

    if (state.screen === "playing") {
      updateWolfMove(dt);
      state.roundTime += dt;
      updateHare(dt);
      updateRestingLane();
      updateSpawning(dt);
      updateEggs(dt);
      updateBanner(dt);
      return;
    }

    if (state.screen === "clock") {
      updateWolfMove(dt);
      updateHare(dt);
      updateSpawning(dt);
      updateClockAuto();
      updateEggs(dt);
      return;
    }

    // menu and game over: keep the wolf settled and visuals fading
    state.wolf.x = state.wolf.targetX;
    state.wolf.moving = false;
  }

  /* ======================================================================
     10. Rendering pipeline
     ====================================================================== */

  function render() {
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#101912";
    ctx.fillRect(0, 0, W, H);

    if (state.screen === "menu") {
      drawMenu(ctx);
      return;
    }

    var shakeX = 0, shakeY = 0;
    if (state.screenShake > 0 && !reduceMotion) {
      var amp = Math.min(1, state.screenShake / 0.22) * 3.6;
      shakeX = Math.sin(state.time * 97) * amp;
      shakeY = Math.cos(state.time * 74) * amp * 0.65;
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);

    // printed layer
    if (staticLayer) ctx.drawImage(staticLayer, 0, 0, W, H);

    // printed hens + lane state overlay
    drawHens(ctx);

    if (state.screen !== "clock" && state.gameType === "A") {
      drawRestingLane(ctx, state.restingLane);
    }

    // ghost LCD segments under the active ink
    drawGhostScene(ctx);

    // active ink layer, punched for true LCD negative-space details
    drawInkLayer(inkCtx);
    ctx.save();
    ctx.globalAlpha = 0.94;
    ctx.drawImage(inkCanvas, 0, 0, W, H);
    ctx.restore();

    // little flourishes live above the ink layer
    drawFloats(ctx);

    ctx.restore();

    // overlays
    if (state.screen === "ready") drawReadyOverlay(ctx);
    if (state.screen === "playing" && state.banner) drawBanner(ctx);
    if (state.screen === "paused") drawPauseOverlay(ctx);
    if (state.screen === "over") drawGameOverOverlay(ctx);
  }

  function drawRestingLane(c, lane) {
    if (lane < 0) return;
    var cx = LANE_X[lane];
    c.save();
    // lightly fade the printed chute
    c.fillStyle = "rgba(49, 71, 54, 0.24)";
    c.beginPath();
    c.moveTo(cx - 40, 184);
    c.lineTo(cx - 42, 406);
    c.lineTo(cx + 42, 406);
    c.lineTo(cx + 40, 184);
    c.closePath();
    c.fill();
    // diagonal hatch
    c.beginPath();
    c.moveTo(cx - 40, 184);
    c.lineTo(cx - 42, 406);
    c.lineTo(cx + 42, 406);
    c.lineTo(cx + 40, 184);
    c.closePath();
    c.clip();
    c.strokeStyle = "rgba(35, 56, 42, 0.2)";
    c.lineWidth = 3;
    for (var d = -430; d < 430; d += 22) {
      c.beginPath();
      c.moveTo(cx + d, 180);
      c.lineTo(cx + d + 200, 410);
      c.stroke();
    }
    c.restore();

    // "RESTING" plate
    c.save();
    c.fillStyle = "rgba(188, 201, 168, 0.94)";
    c.strokeStyle = "rgba(27, 39, 31, 0.72)";
    c.lineWidth = 2;
    roundRectPath(c, cx - 35, 208, 70, 22, 11);
    c.fill();
    c.stroke();
    c.fillStyle = COL.ink;
    c.font = font(900, 8.6);
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    spacedText(c, "RESTING", cx, 222.4, 1.0, "center");
    c.restore();
  }

  /* ======================================================================
     11. UI state, input binding, keyboard & touch
     ====================================================================== */

  function syncUI() {
    var screen = state.screen;
    var inGame = screen === "ready" || screen === "playing" || screen === "paused" || screen === "over";
    var activeA = inGame && state.gameType === "A";
    var activeB = inGame && state.gameType === "B";
    var activeClock = screen === "clock";

    buttons.gameA.classList.toggle("is-active", activeA);
    buttons.gameB.classList.toggle("is-active", activeB);
    buttons.clock.classList.toggle("is-active", activeClock);
    buttons.gameA.setAttribute("aria-pressed", String(activeA));
    buttons.gameB.setAttribute("aria-pressed", String(activeB));
    buttons.clock.setAttribute("aria-pressed", String(activeClock));

    var canPause = screen === "ready" || screen === "playing" || screen === "paused";
    buttons.pause.disabled = !canPause;
    buttons.pause.classList.toggle("is-active", screen === "paused");
    buttons.pause.setAttribute("aria-pressed", String(screen === "paused"));
    buttons.pause.setAttribute("aria-label", screen === "paused" ? "Resume game" : "Pause game");

    buttons.sound.classList.toggle("is-muted", state.muted);
    buttons.sound.setAttribute("aria-pressed", String(!state.muted));
    buttons.sound.setAttribute("aria-label", state.muted ? "Unmute sound" : "Mute sound");

    consoleEl.dataset.screen = screen;
  }

  function doAction(action) {
    audio.unlock();
    switch (action) {
      case "left":
        if (state.screen === "playing") moveWolfBy(-1);
        break;
      case "right":
        if (state.screen === "playing") moveWolfBy(1);
        break;
      case "lane1":
        if (state.screen === "playing") moveWolfTo(0);
        break;
      case "lane4":
        if (state.screen === "playing") moveWolfTo(3);
        break;
      case "gameA":
        startGame("A");
        break;
      case "gameB":
        startGame("B");
        break;
      case "clock":
        startClock();
        break;
      case "sound":
        toggleMute();
        break;
      case "pause":
        togglePause();
        break;
      default:
        break;
    }
  }

  buttonEls.forEach(function (btn) {
    var action = btn.dataset.action;

    btn.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      if (btn.disabled) return;
      ev.preventDefault();
      btn.classList.add("is-pressed");
      try {
        btn.setPointerCapture(ev.pointerId);
      } catch (err) {
        /* ignore */
      }
      doAction(action);
    });

    function release() {
      btn.classList.remove("is-pressed");
    }
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
    btn.addEventListener("lostpointercapture", release);
    btn.addEventListener("pointerleave", function (ev) {
      if (ev.buttons === 0) release();
    });

    // Keyboard activation (Tab to focus, then Enter/Space) arrives as a click with detail 0.
    btn.addEventListener("click", function (ev) {
      if (ev.detail === 0 && !btn.disabled) doAction(action);
    });

    btn.addEventListener("contextmenu", function (ev) {
      ev.preventDefault();
    });
  });

  function canvasPoint(ev) {
    var r = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - r.left) / r.width) * W,
      y: ((ev.clientY - r.top) / r.height) * H
    };
  }

  function hitMenuCard(x, y) {
    var modes = ["A", "B"];
    for (var i = 0; i < modes.length; i++) {
      var c = state.menuCards[modes[i]];
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return modes[i];
    }
    return null;
  }

  function nearestLane(x) {
    var best = 0;
    var bestD = Infinity;
    for (var i = 0; i < LANE_COUNT; i++) {
      var d = Math.abs(x - LANE_X[i]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  canvas.addEventListener("pointerdown", function (ev) {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    ev.preventDefault();
    audio.unlock();
    try {
      canvas.focus({ preventScroll: true });
    } catch (err) {
      /* older browsers */
    }
    var p = canvasPoint(ev);

    if (state.screen === "menu") {
      var card = hitMenuCard(p.x, p.y);
      startGame(card || "A");
    } else if (state.screen === "playing") {
      moveWolfTo(nearestLane(p.x));
    } else if (state.screen === "paused") {
      audio.click();
      resumeGame();
    } else if (state.screen === "over") {
      startGame(state.lastMode || "A");
    }
    // ready: let the countdown play out; clock: mode buttons start a game
  });

  canvas.addEventListener("pointermove", function (ev) {
    if (ev.pointerType === "touch") return;
    if (state.screen !== "menu") return;
    var p = canvasPoint(ev);
    var hover = hitMenuCard(p.x, p.y);
    if (hover !== state.menuHover) state.menuHover = hover;
  });

  canvas.addEventListener("pointerleave", function () {
    if (state.menuHover !== null) state.menuHover = null;
  });

  window.addEventListener("keydown", function (ev) {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    var tag = document.activeElement && document.activeElement.tagName;
    var onButton = tag === "BUTTON";
    var onFormControl = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

    if (onButton && (ev.code === "Space" || ev.code === "Enter" || ev.code === "NumpadEnter")) {
      // Let the focused button handle its own native activation.
      return;
    }
    if (onFormControl) return;

    switch (ev.code) {
      case "ArrowLeft":
      case "KeyA":
        if (state.screen === "playing") {
          ev.preventDefault();
          audio.unlock();
          moveWolfBy(-1);
        } else if (!ev.repeat && state.screen === "menu" && ev.code === "KeyA") {
          ev.preventDefault();
          startGame("A");
        }
        break;
      case "ArrowRight":
      case "KeyD":
        if (state.screen === "playing") {
          ev.preventDefault();
          audio.unlock();
          moveWolfBy(1);
        }
        break;
      case "Digit1":
      case "Numpad1":
        if (state.screen === "playing") {
          ev.preventDefault();
          audio.unlock();
          moveWolfTo(0);
        }
        break;
      case "Digit2":
      case "Numpad2":
        if (state.screen === "playing") {
          ev.preventDefault();
          audio.unlock();
          moveWolfTo(1);
        }
        break;
      case "Digit3":
      case "Numpad3":
        if (state.screen === "playing") {
          ev.preventDefault();
          audio.unlock();
          moveWolfTo(2);
        }
        break;
      case "Digit4":
      case "Numpad4":
        if (state.screen === "playing") {
          ev.preventDefault();
          audio.unlock();
          moveWolfTo(3);
        }
        break;
      case "KeyP":
      case "Escape":
        if (!ev.repeat) {
          ev.preventDefault();
          togglePause();
        }
        break;
      case "KeyM":
        if (!ev.repeat) {
          ev.preventDefault();
          toggleMute();
        }
        break;
      case "Space":
      case "Enter":
      case "NumpadEnter":
        if (ev.repeat) break;
        ev.preventDefault();
        audio.unlock();
        if (state.screen === "menu") startGame("A");
        else if (state.screen === "over") startGame(state.lastMode || "A");
        else if (state.screen === "clock") startGame(state.lastMode || "A");
        else if (state.screen === "playing" || state.screen === "ready" || state.screen === "paused") togglePause();
        break;
      case "KeyB":
        if (!ev.repeat && state.screen === "menu") {
          ev.preventDefault();
          startGame("B");
        }
        break;
      default:
        break;
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden && (state.screen === "playing" || state.screen === "ready")) {
      pauseGame();
    }
  });

  /* ======================================================================
     12. Main loop, debug API, boot
     ====================================================================== */

  var lastTs = 0;

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.05) dt = 0.05;
    update(dt);
    render();
    window.requestAnimationFrame(frame);
  }

  // Small inspection / test surface (also handy for tinkering in DevTools).
  window.NuPogodi = {
    getState: function () {
      return {
        screen: state.screen,
        pausedFrom: state.pausedFrom,
        gameType: state.gameType,
        lastMode: state.lastMode,
        score: state.score,
        hi: { A: state.hi.A, B: state.hi.B },
        missHalves: state.missHalves,
        restingLane: state.restingLane,
        desiredResting: state.desiredResting,
        wolf: {
          x: state.wolf.x,
          lane: state.wolf.targetLane,
          targetX: state.wolf.targetX,
          facing: state.wolf.facing,
          moving: state.wolf.moving
        },
        eggs: state.eggs.map(function (e) {
          return {
            lane: e.lane,
            progress: e.progress,
            state: e.state,
            half: !!e.half,
            autoMiss: !!e.autoMiss,
            duration: e.duration
          };
        }),
        hare: { active: state.hare.active, pop: state.hare.pop, timer: state.hare.timer, dur: state.hare.dur },
        banner: state.banner ? { title: state.banner.title, sub: state.banner.sub, t: state.banner.t } : null,
        newRecord: state.newRecord,
        muted: state.muted,
        mode: state.screen === "clock" ? "clock" : state.gameType,
        tempo: currentTempo()
      };
    },
    startGame: function (mode) { startGame(mode === "B" ? "B" : "A"); },
    startClock: function () { startClock(); },
    togglePause: function () { togglePause(); },
    resume: function () { resumeGame(); },
    pause: function () { pauseGame(); },
    toggleMute: function (force) { toggleMute(force); },
    moveLane: function (dir) { moveWolfBy(dir); },
    setLane: function (lane) { if (state.screen === "playing") moveWolfTo(lane); },
    getAudioInfo: function () {
      return {
        hasContext: !!audio.ctx,
        contextState: audio.ctx ? audio.ctx.state : "none",
        muted: audio.muted
      };
    },
    debug: {
      setScore: function (n) { state.score = clamp(Math.floor(n), 0, 999); },
      setMissHalves: function (n) {
        state.missHalves = clamp(Math.floor(n), 0, MISS_LIMIT);
        state.desiredResting = state.gameType === "A" ? restingLaneFor(state.missHalves) : -1;
      },
      setHare: function (active, duration) {
        state.hare.active = !!active;
        state.hare.pop = active ? 1 : 0;
        state.hare.dur = active ? (duration == null ? 8 : duration) : 0;
      },
      setHi: function (a, b) {
        state.hi.A = clamp(Math.floor(a || 0), 0, 999);
        state.hi.B = clamp(Math.floor(b || 0), 0, 999);
        safeSet("nupogodi.hi.A", state.hi.A);
        safeSet("nupogodi.hi.B", state.hi.B);
      },
      spawnEgg: function (lane, duration, opts) {
        opts = opts || {};
        return spawnEgg(clamp(lane | 0, 0, 3), duration || 1.5, opts);
      },
      clearEggs: function () { state.eggs = []; },
      setSpawning: function (paused) { state.spawnPaused = !!paused; },
      forceResting: function (lane) {
        state.restingLane = lane;
        state.desiredResting = lane;
      }
    }
  };

  buildStaticLayer();
  syncUI();
  window.requestAnimationFrame(frame);
})();
