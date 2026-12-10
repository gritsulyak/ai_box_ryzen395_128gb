# Soko 100

A self-contained 100-level Sokoban game built from classic levels published on the internet,
every level with a proven, replay-verified solution.

**Open `index.html` in any browser — that's it.** No build step, no dependencies, no server.

## What's in it

- 100 classic levels (Microban / Microcosmos / sokogen / Sasquatch / Mas Sasquatch)
- Keyboard (arrows / WASD), swipe and d-pad controls, undo / restart / home / sound
- Star ratings based on optimal pushes, per-level progress saved in `localStorage`
- Level select grid, win overlay, levels sorted by difficulty

## How it was built

See `report.md` for the full provenance + verification summary. In short:

1. Classic level data (machine format) was extracted from the sneezingtiger.com archive —
   http://www.sneezingtiger.com/sokoban/levels.html (free-distribution terms).
2. Microban / Microcosmos solutions were taken from Joris Wit's published solution list
   (joriswit.nl, Sokoban++); sokogen / Sasquatch / Mas Sasquatch solutions come from a parallel
   pushes-only A* solver (`solve_levels.py`, `run_solver.py`).
3. Every solution was replayed forward on the map (`replay_verify.py`); levels whose solutions
   didn't replay cleanly were excluded. 100 levels selected (`build.py`); solutions are kept in
   `levels.json` for verification but stripped from the embedded game so they can't be seen via
   view-source.

## Files

- `index.html` — the game (self-contained; open this)
- `levels.json` — the 100 levels with solutions (for verification)
- `verified_levels.json` — all 278 levels with replay-verified solutions
- `classic_levels.json` — 423 classic levels, unmodified (source data)
- `report.md` — generation report
- `build.py` — selection + build script
- `solve_levels.py` / `run_solver.py` — parallel A* solver
- `replay_verify.py` — solution-replay verification
- `template.html` — game template (edit here, then rerun `build.py`)

## Controls

- Move: arrow keys / WASD / swipe / d-pad (touch)
- Undo: Z or U · Restart: R · Home: H · Escape

## Provenance & distribution

All levels are credit to their authors: **David Skinner** (Microban, Mas Sasquatch, Sasquatch,
Sasquatch III, 1999–2000), **Aymeric du Peloux** (Microcosmos, 2000), **Jacques Duthen** (sokogen,
1999). Sasquatch sets may be distributed free of charge provided David Skinner's name and e-mail
address (sasquatch@bentonrea.com) are kept. Level data is historical puzzle art, not for
commercial use. The game code is original.

Classic levels are published with authors' blessing: sneezingtiger.com/sokoban/levels.html.
