#!/usr/bin/env python3
"""Inline levels.json into template.html -> index.html (self-contained game)."""
import json

with open("levels.json") as f:
    data = json.load(f)
levels = [{k: lv[k] for k in ("id", "name", "map", "optimal_pushes", "optimal_moves")}
          for lv in data["levels"]]
payload = json.dumps(levels, separators=(",", ":"))
tpl = open("template.html").read()
assert "__LEVELS__" in tpl, "placeholder missing"
out = tpl.replace("__LEVELS__", payload)
with open("index.html", "w") as f:
    f.write(out)
print(f"index.html written: {len(out)} bytes, {len(levels)} levels")
