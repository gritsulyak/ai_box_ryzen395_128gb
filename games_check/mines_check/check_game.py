#!/usr/bin/env python3
"""Static + headless-Chrome checks for a generated Minesweeper game."""
import sys, os, re, json, glob, subprocess, tempfile, shutil


def main():
    d = os.path.abspath(sys.argv[1])
    out = {
        "dir": d, "html": None, "bytes": 0, "lines": 0, "features": {},
        "external_refs": [], "dom_cells": 0, "chrome_ok": False,
        "screenshot": None, "chrome_err": "",
    }
    htmls = sorted(glob.glob(os.path.join(d, "*.html")))
    if not htmls:
        out["error"] = "no html file" if not glob.glob(os.path.join(d, "**/*.html"), recursive=True) else "html only in subdir"
        finish(d, out)
        print(json.dumps(out, indent=2))
        return

    mainf = os.path.join(d, "index.html")
    if not os.path.exists(mainf):
        mainf = max(htmls, key=os.path.getsize)
    txt = open(mainf, encoding="utf-8", errors="replace").read()
    out["html"] = os.path.basename(mainf)
    out["bytes"] = len(txt)
    out["lines"] = txt.count("\n") + 1
    low = txt.lower()

    out["features"] = {
        "inline_css": "<style" in low,
        "inline_js": "<script" in low,
        "canvas": "<canvas" in low,
        "table_grid": "<table" in low,
        "contextmenu_handler": "contextmenu" in low,
        "flags": "flag" in low,
        "timer": "timer" in low or "setinterval" in low,
        "mine_counter": "mine" in low and ("counter" in low or "remaining" in low),
        "flood_or_reveal": "flood" in low or "reveal" in low,
        "first_click_safe": any(k in low for k in ("firstclick", "first_click", "first click", "isfirst")),
        "restart": "restart" in low or "new game" in low,
        "win_lose": ("win" in low and ("lose" in low or "loss" in low)) or "game over" in low,
    }
    out["external_refs"] = re.findall(r'(?:src|href)\s*=\s*["\'](https?://[^"\']+)', txt)

    scripts = re.findall(r"<script[^>]*>(.*?)</script>", txt, re.S | re.I)
    if scripts:
        open(os.path.join(d, "game.js"), "w", encoding="utf-8").write(max(scripts, key=len))

    profile = tempfile.mkdtemp(dir=d, prefix=".chrome-")
    chrome = ["google-chrome", "--headless=new", "--no-sandbox", "--disable-gpu",
              "--hide-scrollbars", "--allow-file-access-from-files",
              f"--user-data-dir={profile}", "--window-size=1280,900",
              "--virtual-time-budget=5000"]
    url = "file://" + mainf
    try:
        dom = subprocess.run(chrome + ["--dump-dom", url], capture_output=True,
                             text=True, timeout=120)
        open(os.path.join(d, "dom.html"), "w", encoding="utf-8").write(dom.stdout)
        out["chrome_ok"] = bool(dom.stdout.strip())
        pats = [r'class="[^"]*(?:cell|tile|square)[^"]*"',
                r"data-(?:row|col|index)=",
                r'<button[^>]*class="[^"]*(?:cell|tile)']
        out["dom_cells"] = max((len(re.findall(p, dom.stdout, re.I)) for p in pats), default=0)
        shot = os.path.join(d, "screenshot.png")
        subprocess.run(chrome + [f"--screenshot={shot}", url], capture_output=True,
                       text=True, timeout=120)
        if os.path.exists(shot) and os.path.getsize(shot) > 0:
            out["screenshot"] = "screenshot.png"
        out["chrome_err"] = (dom.stderr or "")[-800:]
    except Exception as e:
        out["chrome_err"] = str(e)[:800]
    finally:
        shutil.rmtree(profile, ignore_errors=True)

    finish(d, out)
    print(json.dumps(out, indent=2))


def finish(d, out):
    with open(os.path.join(d, "checks.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)


if __name__ == "__main__":
    main()
