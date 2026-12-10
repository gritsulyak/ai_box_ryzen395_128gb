#!/usr/bin/env python3
"""Render screenshots of each screen for visual inspection."""
import json
import os
import re
import subprocess
import sys

TPL = open("template.html").read()
LV = [
    {"id": 1, "name": "First Push", "map": ["#####", "#@$.#", "#####"],
     "optimal_pushes": 1, "optimal_moves": 1},
    {"id": 2, "name": "Walk Around", "map": ["#######", "#@    #", "# $ . #", "#######"],
     "optimal_pushes": 2, "optimal_moves": 3},
    {"id": 3, "name": "Straight Shot", "map": ["########", "#      #", "#  .   #",
     "#      #", "#  $   #", "#  @   #", "#      #", "########"],
     "optimal_pushes": 2, "optimal_moves": 2},
]
payload = json.dumps(LV, separators=(",", ":"))
base = TPL.replace("__LEVELS__", payload)

os.makedirs("shots", exist_ok=True)
screens = {
    "home": "show('scr-home');",
    "chars": "show('scr-char'); buildCharGrid();",
    "levels": "show('scr-levels'); buildLevelGrid();",
    "game": "startLevel(1); render();",
}
for name, js in screens.items():
    html = base.replace("</body>", f"""
<script>
setTimeout(() => {{ {js} }}, 100);
</script>
</body>""")
    fn = f"shots/page_{name}.html"
    open(fn, "w").write(html)
    out = f"shots/{name}.png"
    subprocess.run(["chromium", "--headless", "--no-sandbox", "--disable-gpu",
                    "--window-size=760,700", f"--virtual-time-budget={2500 if name=='game' else 1500}",
                    "--screenshot=" + os.path.abspath(out), "file://" + os.path.abspath(fn)],
                   capture_output=True, text=True, timeout=60)
    print(out, os.path.getsize(out))
