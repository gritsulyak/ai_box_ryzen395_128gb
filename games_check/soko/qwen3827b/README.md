# SokoBan — 6 themes · 120 levels · verified solvable

A complete, self-contained SokoBan game in a single HTML file.
No dependencies, no assets, no network — works offline, on desktop and on phones.

## Run

Just open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
# -> http://localhost:8000
```

## Controls

| Action    | Touch          | Keyboard        |
|-----------|----------------|-----------------|
| Move      | swipe          | Arrows / WASD   |
| Undo      | ⟲ button       | Z               |
| Restart   | ↺ button       | R               |
| Back      | ← button       | Esc             |

In-game HUD is intentionally minimal: level name, moves, pushes, undo/restart.
Everything else (theme, level, sound) lives on separate screens.

## Content

- **6 character themes** (each with its own hero, box, target, walls and floor):
  Classic, Tom & Jerry, Ну, погоди!, Popeye, Sailor Moon, Mickey Mouse.
  All sprites are drawn as canvas vectors — no image files.
- **120 levels**: 12 hand-crafted tutorials + 108 generated levels
  (2→6 boxes, growing rooms and push counts).
- 3-star rating: ≤ optimal pushes = 3★, ≤ 1.5× = 2★, else 1★.
  Best results, chosen theme and sound setting persist in `localStorage`.

## How solvability is proven (not just claimed)

Every level in `levels.json` carries `optimal_pushes` / `optimal_moves`,
and `solutions.json` holds an explicit forward solution (`u/d/l/r` string)
for each level.

1. **Tutorial levels 1–12** are hand-crafted (`tutorials.py`) and solved by
   `solver.py`.
2. **Levels 13–120** are built by *reverse play* (`gen_levels.py`): start
   from a solved state (boxes on targets) and apply a long random walk plus
   legal inverse-push moves. Reversing that action sequence is a valid
   solution *by construction*.
3. Every candidate level is then independently checked with `solver.py`:
   a push-based A* search (Manhattan min-assignment heuristic,
   simple-deadlock pruning) finds the **optimal** push count, a second A*
   finds the optimal move count among push-optimal solutions, and the
   solution string is **replayed forward** on the level map
   (`verify_solution`) — all 120 levels pass.

Regenerate / re-verify from scratch:

```bash
python3 gen_parallel.py [seed] [workers]   # rewrites levels.json + solutions.json
python3 build.py               # inlines levels into index.html
python3 smoke_test.py          # headless chromium test of the game logic
```

`generate_report.txt` records the seed and per-level verification summary.

## Files

| File                  | Purpose                                   |
|-----------------------|-------------------------------------------|
| `index.html`          | The game (self-contained)                 |
| `template.html`       | Game source with a `__LEVELS__` placeholder |
| `levels.json`         | 120 level maps + optimal pushes/moves     |
| `solutions.json`      | Verified forward solutions (evidence)     |
| `solver.py`           | Two-stage optimal A* Sokoban solver       |
| `gen_levels.py`       | Reverse-play level generator + verifier (serial core) |
| `gen_parallel.py`     | Parallel driver over the same core (fast path)        |
| `tutorials.py`        | The 12 hand-crafted tutorial levels       |
| `build.py`            | Inlines levels into `index.html`          |
| `smoke_test.py`       | Headless chromium smoke test of the game  |
| `generate_report.txt` | Generation/verification report            |
