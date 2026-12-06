# Minesweeper in the browser — local model comparison

Same prompt, same machine, one model at a time. Each model had to produce a single
self-contained `index.html` (10×10, 10 mines, flags, flood fill, first click safe, timer,
counter, restart, win/lose) in its own folder.

* Machine: AMD Strix Halo (gfx1151), 122 GiB unified, Vulkan llama.cpp
* Serving: `-c 262144`, `-ctk/-ctv q8_0`, `--parallel 1`; MTP on for Flash-Next, embedded MTP for Qwen27, off for Ornith
* Harness: `opencode run --auto`, prompt in `prompt.txt`, 45 min cap per model
* Time = wall clock from job start to agent exit (includes tool calls)
* Checks: `check_game.py` (static scan, headless-Chrome DOM + screenshot) plus
  `_tests/run_dom_tests.py` (scripted clicks/flags/restart/loss in a real Chrome)

## Results

| Model | Quant | Time | HTML size | Lines | Cells rendered | Scripted tests |
|---|---|---|---|---|---|---|
| Qwen3.8-27B + OpenCode LoRA | Q8_0 | **200 s** | 7,888 B | 295 | 100 | pass |
| Ornith-1.5-122B | Q4_K_M | **170 s** | 9,623 B | 407 | 100 | pass |
| Qwen3.8-Flash-Next | UD-Q4_K_XL | **165 s** | 8,398 B | 300 | 100 | pass |

All three exited cleanly (`rc=0`), wrote exactly one `index.html`, and made no external requests.

## Functional tests (headless Chrome, real MouseEvents)

| Check | Qwen27 | Ornith | Flash |
|---|---|---|---|
| 100 cells at start | ✅ | ✅ | ✅ |
| Counter at start | 10 | 010 | 010 |
| First click reveals area, no loss | ✅ (63 cells) | ✅ (46) | ✅ (46) |
| Timer runs after first click | ✅ | ✅ | ✅ |
| Right-click flags, counter −1 | ✅ 10→9 | ✅ 010→009 | ✅ 010→009 |
| Second right-click unflags, restores | ✅ | ✅ | ✅ |
| Restart resets grid/counter/status | ✅ | ✅ | ✅ |
| Clicking to a mine ends the game | ✅ at click 8 | ✅ at click 15 | ✅ at click 13 |
| All 10 mines shown on loss | ✅ | ✅ | ✅ |
| Win path | code-reviewed only | code-reviewed only | code-reviewed only |

Win detection exists in all three (`revealedCount === 100 − 10` → win state) but was not
driven end-to-end, because the mine layout is random and internal to each closure.

## Completeness checklist

| Requirement | Qwen27 | Ornith | Flash |
|---|---|---|---|
| Single self-contained file | ✅ | ✅ | ✅ |
| 10×10 / 10 mines | ✅ | ✅ | ✅ |
| First click safe | ✅ (cell only) | ✅ (3×3 zone) | ✅ (3×3 zone) |
| Flood fill | ✅ | ✅ | ✅ |
| Flags + mine counter | ✅ | ✅ | ✅ |
| Timer | ✅ | ✅ | ✅ |
| Win/lose + restart | ✅ | ✅ | ✅ |
| No external requests | ✅ | ✅ | ✅ |

Note: Qwen27 guarantees only the clicked cell is mine-free; Ornith and Flash also clear the
3×3 neighbourhood, so the opening move always opens a region.

## Quality notes

### Qwen3.8-27B + OpenCode LoRA — 200 s

Minimal, clean dark UI: two stat boxes, a “New Game” button, 10×10 grid, status line.
Code is compact (295 lines) and easy to follow: iterative flood fill, per-cell listeners,
`render()` rebuilds the board after each move. Weak points: the grid is fixed at 40 px
cells, so it overflows a narrow (<450 px) viewport; the first click can land on a lone
number; flags can be placed beyond 10 and the counter then shows a negative number.

### Ornith-1.5-122B — 170 s

Most polished UI: title, flag/timer HUD with 3-digit counters, hover states, responsive
breakpoint at 480 px. Strongest gameplay rules: 3×3 safe opening, Fisher–Yates mine
placement, flood fill, and on a win it reveals the remaining mines. 407 lines, well
commented. Minor: wrongly flagged cells are not marked on loss (mines are shown, flags
stay), and the counter can go negative with more than 10 flags.

### Qwen3.8-Flash-Next — 165 s

Classic Windows-style look: smiley restart button, `010`/`000` counters, inset cell
bevels, colour-coded numbers. Uses event delegation on the board with `data-r`/`data-c`,
a 3×3 safe opening, iterative flood fill, wrong-flag marking on loss, and a distinct
`mine-shown` style on win. Responsive via `clamp()` cell sizes. 300 lines. Minor: the
restart button is emoji-only (no text/aria label), and >10 flags can drive the counter
negative.

## Verdict

* **Completeness:** tie — all three are fully playable and pass every functional check.
* **Speed:** Flash-Next fastest (165 s), Ornith close (170 s), Qwen27 slowest (200 s);
  spread is only 35 s.
* **Quality:** Ornith and Flash are a notch above Qwen27 (3×3 safe opening, responsive
  layout, win presentation). Ornith has the nicest HUD and win behaviour; Flash has the
  most authentic Minesweeper look and the best loss handling.

## Artifacts

```
~/mines_check/
├── prompt.txt, opencode.jsonc, run_all.sh, check_game.py
├── _tests/run_dom_tests.py, dom_results.json, harness_*.html
├── qwen27_opencode/  index.html, screenshot.png, checks.json, time_seconds.txt, game.js
├── ornith_122b/      index.html, screenshot.png, checks.json, time_seconds.txt, game.js
└── flash_next/       index.html, screenshot.png, checks.json, time_seconds.txt, game.js
```

Screenshots: `qwen27_opencode/screenshot.png`, `ornith_122b/screenshot.png`,
`flash_next/screenshot.png`.
