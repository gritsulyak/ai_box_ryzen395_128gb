#!/usr/bin/env python3
"""Headless-Chrome interaction tests for the three generated Minesweeper games."""
import json, os, re, html, subprocess, sys

BASE = os.path.dirname(os.path.abspath(__file__))
MODELS = {
    "qwen27_opencode": {"counter": "#mineCount"},
    "ornith_122b": {"counter": "#mine-count"},
    "flash_next": {"counter": "#mine-counter"},
}

HARNESS = """<!doctype html><meta charset="utf-8"><title>pending</title>
<body style="margin:0"><iframe id="f" src="../{model}/index.html" width="900" height="900"
  style="border:0"></iframe><pre id="result">pending</pre>
<script>
const CFG = {{counter: "{counter}", timer: "#timer", status: "#status", restart: "#restart"}};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const f = document.getElementById('f');
let started = false;

async function run() {{
  if (started) return; started = true;
  const d = f.contentDocument, w = f.contentWindow;
  const cells = () => Array.from(d.querySelectorAll('.cell'));
  const txt = s => {{ const e = d.querySelector(s); return e ? e.textContent.trim() : null; }};
  const status = () => txt(CFG.status) || '';
  const R = {{}};
  try {{
    R.cells = cells().length;
    R.counter0 = txt(CFG.counter);
    R.timer0 = txt(CFG.timer);

    cells()[0].dispatchEvent(new w.MouseEvent('click', {{bubbles: true}}));
    await sleep(80);
    R.revealedAfterFirst = d.querySelectorAll('.cell.revealed').length;
    R.statusFirst = status();

    const t0 = txt(CFG.timer);
    await sleep(1500);
    R.timerChanged = txt(CFG.timer) !== t0;

    let idx = -1;
    cells().forEach((c, i) => {{ if (!c.classList.contains('revealed')) idx = i; }});
    const before = txt(CFG.counter);
    cells()[idx].dispatchEvent(new w.MouseEvent('contextmenu', {{bubbles: true, cancelable: true}}));
    await sleep(60);
    R.flagged = cells()[idx].classList.contains('flagged');
    R.counterAfterFlag = txt(CFG.counter);
    cells()[idx].dispatchEvent(new w.MouseEvent('contextmenu', {{bubbles: true, cancelable: true}}));
    await sleep(60);
    R.flagRemoved = !cells()[idx].classList.contains('flagged');
    R.counterRestored = txt(CFG.counter) === before;

    d.querySelector(CFG.restart).dispatchEvent(new w.MouseEvent('click', {{bubbles: true}}));
    await sleep(100);
    R.afterRestartCells = cells().length;
    R.afterRestartRevealed = d.querySelectorAll('.cell.revealed').length;
    R.afterRestartCounter = txt(CFG.counter);
    R.afterRestartStatus = status();

    let clicks = 0;
    for (let i = 0; i < 100; i++) {{
      if (status()) break;
      const c = cells()[i];
      if (!c) break;
      c.dispatchEvent(new w.MouseEvent('click', {{bubbles: true}}));
      clicks++;
      await sleep(8);
    }}
    R.endClicks = clicks;
    R.endStatus = status();
    R.endMines = d.querySelectorAll('.mine,.boom,.mine-click,.mine-exploded,.mine-shown').length;
    R.won = /win/i.test(status());
  }} catch (e) {{
    R.error = String(e);
  }}
  const s = JSON.stringify(R);
  document.getElementById('result').textContent = s;
  document.title = 'R:' + s;
}}

f.addEventListener('load', () => setTimeout(run, 150));
setTimeout(run, 800);
</script>"""


def test(name, cfg):
    html_path = os.path.join(BASE, f"harness_{name}.html")
    with open(html_path, "w", encoding="utf-8") as fh:
        fh.write(HARNESS.format(model=name, counter=cfg["counter"]))
    profile = os.path.join(BASE, f".chrome_{name}")
    cmd = ["google-chrome", "--headless=new", "--no-sandbox", "--disable-gpu",
           "--allow-file-access-from-files", "--hide-scrollbars",
           f"--user-data-dir={profile}", "--window-size=1000,1000",
           "--virtual-time-budget=30000", "--dump-dom", "file://" + html_path]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    m = re.search(r'<pre id="result">(.*?)</pre>', p.stdout, re.S)
    raw = html.unescape(m.group(1)) if m else ""
    try:
        res = json.loads(raw)
    except Exception:
        res = {"error": "no result", "raw": raw[:400], "stderr": p.stderr[-300:]}
    return res


def main():
    out = {}
    for name, cfg in MODELS.items():
        print(f"--- {name} ---", flush=True)
        res = test(name, cfg)
        out[name] = res
        print(json.dumps(res, indent=1), flush=True)
    with open(os.path.join(BASE, "dom_results.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=2)


if __name__ == "__main__":
    main()
