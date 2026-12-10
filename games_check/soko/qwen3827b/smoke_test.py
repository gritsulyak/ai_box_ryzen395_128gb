#!/usr/bin/env python3
"""Headless smoke test: inline tiny levels into the template, run JS checks
in headless chromium, dump results."""
import json
import re
import subprocess
import sys

built = "--built" in sys.argv
if built:
    src = open("index.html").read()
    html = src  # already has real levels inlined
    MINLEVELS = 100
else:
    TPL = open("template.html").read()
    LV = [
        {"id": 1, "name": "T1", "map": ["#####", "#@$.#", "#####"],
         "optimal_pushes": 1, "optimal_moves": 2},
        {"id": 2, "name": "T2", "map": ["#######", "#@    #", "# $ . #", "#######"],
         "optimal_pushes": 2, "optimal_moves": 5},
    ]
    payload = json.dumps(LV, separators=(",", ":"))
    html = TPL.replace("__LEVELS__", payload)
    MINLEVELS = 2

TEST = """
<script>
const MINLEVELS = __MIN__;
(async () => {
  const out = [];
  const ok = (n, c) => out.push((c ? "PASS " : "FAIL ") + n);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    const mv = async (dx, dy) => { anim.t = 1; tryMove(dx, dy); await sleep(60); anim.t = 1; };
    // grid built?
    ok("level grid matches", document.querySelectorAll("#lvl-grid .lvl").length === LEVELS.length);
    ok("themes registered 6", THEMES.length === 6);
    // start level 1 (1x push)
    startLevel(0);
    ok("L1 player 1,1", G.player === "1,1");
    ok("L1 box 2,1", G.boxes.has("2,1"));
    await mv(1, 0);
    ok("L1 push -> box on target", G.boxes.has("3,1"));
    ok("L1 won", G.won === true);
    ok("L1 pushes=1", G.pushes === 1);
    await sleep(500);
    ok("win overlay on", document.getElementById("win").classList.contains("on"));
    // restart -> level 2
    startLevel(1);
    ok("L2 reset moves=0", G.moves === 0 && G.won === false);
    await mv(0, 1);  // walk down
    ok("L2 walk", G.player === "1,2" && G.moves === 1 && G.pushes === 0);
    await mv(1, 0);  // push right
    ok("L2 push", G.player === "2,2" && G.boxes.has("3,2") && G.pushes === 1);
    undo();
    ok("L2 undo", G.player === "1,2" && G.boxes.has("2,2") && G.pushes === 0 && G.moves === 1);
    // game canvas pixel check
    render();
    const gpx = cx2.getImageData(0, 0, cv.width, cv.height).data;
    const gcolors = new Set();
    for (let i = 0; i < gpx.length; i += 4 * 97) gcolors.add(gpx[i] + "," + gpx[i+1] + "," + gpx[i+2]);
    ok("game canvas has art", gcolors.size > 6);
    // all themes render without throwing
    for (const t of THEMES) {
      themeId = t.id;
      render();
    }
    ok("all themes render", true);
    // pixel diversity: each theme card must actually draw distinct art
    for (const t of THEMES) {
      themeId = t.id;
      buildCharGrid();
      const c = document.querySelector("#char-grid .char canvas");
      const px = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      const colors = new Set();
      for (let i = 0; i < px.length; i += 4 * 37) colors.add(px[i] + "," + px[i+1] + "," + px[i+2]);
      ok(`theme ${t.id} preview has art`, colors.size > 6);
    }
    // level set integrity
    let bad = 0;
    for (const lv of LEVELS) {
      let boxes = 0, targets = 0, player = 0, walls = 0;
      for (const row of lv.map) for (const ch of row) {
        if (ch === "#") walls++;
        else if (ch === "$") boxes++;
        else if (ch === "*") { boxes++; targets++; }
        else if (ch === ".") targets++;
        else if (ch === "@") player++;
        else if (ch === "+") { player++; targets++; }
      }
      if (boxes !== targets || player !== 1 || !lv.optimal_pushes) bad++;
    }
    ok(`all ${LEVELS.length} levels consistent (need >= ${MINLEVELS})`,
       bad === 0 && LEVELS.length >= MINLEVELS);
    // char grid builds
    buildCharGrid();
    ok("char grid 6 cards", document.querySelectorAll("#char-grid .char").length === 6);
  } catch (e) {
    out.push("FAIL exception: " + e.message + " @ " + (e.stack || "").split(String.fromCharCode(10))[1]);
  }
  const pre = document.createElement("pre");
  pre.id = "testout";
  pre.textContent = "TESTRESULTS " + out.join(" | ");
  document.body.appendChild(pre);
})();
</script>
"""
html = html.replace("</body>",
                    TEST.replace("__MIN__", str(MINLEVELS)) + "\n</body>")
open("soko_test_tmp.html", "w").write(html)

r = subprocess.run(
    ["chromium", "--headless", "--no-sandbox", "--disable-gpu",
     "--virtual-time-budget=8000", "--dump-dom",
     "file://" + __import__("os").path.abspath("soko_test_tmp.html")],
    capture_output=True, text=True, timeout=60)
m = re.search(r'<pre id="testout">([^<]*)</pre>', r.stdout, re.S)
if not m:
    print("NO TEST OUTPUT; stderr tail:")
    print(r.stderr[-2000:])
    sys.exit(2)
res = m.group(1)
print(res)
import os
try: os.remove("soko_test_tmp.html")
except OSError: pass
sys.exit(0 if "FAIL" not in res and res.count("PASS") >= 22 else 1)
