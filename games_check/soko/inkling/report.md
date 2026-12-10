# Soko 100 — generation report

Generated: 2026-12-10 23:35

## Provenance

All levels come from the classic Sokoban level collections archived at
http://www.sneezingtiger.com/sokoban/levels.html (free-distribution terms),
stored in the original machine format (`#` wall · `.` goal · `$` box · `@` player · `*` box on goal · `+` player on goal · space = floor).

| Collection | Author | Year | Levels in game |
|---|---|---|---|
| Mas Sasquatch | David Skinner | 1999 | 2 |
| Microban | David Skinner | 2000 | 40 |
| Microcosmos | Aymeric du Peloux | 2000 | 25 |
| Sasquatch | David Skinner | 1999 | 3 |
| sokogen | Jacques Duthen | 1999 | 30 |

Total: 100 levels · 64 internet-solution-verified · 36 solver-verified

## Verification

Every selected level was checked by replaying its proven solution forward on the map; a level is kept only when every box ends up on a goal (`replay_verify.py`).

- Microban (40) and Microcosmos (25) solutions come from Joris Wit's published solution list
  (joriswit.nl, Sokoban++), replay-verified against the classic level data.
- sokogen (30), Sasquatch (3) and Mas Sasquatch (2) solutions come from a parallel pushes-only A* solver
  (`solve_levels.py`), replay-verified.

Levels whose published solutions failed to replay (e.g. Microcosmos #39, a broken entry in the published list)
  are excluded; no level is included without a proven solution.

## Difficulty order

Levels are sorted by optimal push count (ascending). The in-game star rating:

- 3 stars = optimal pushes
- 2 stars = ≤ optimal + 30% (min +2)
- 1 star = otherwise

## Files

- `index.html` — the game (self-contained).
- `levels.json` — the 100 levels + optimal pushes + solutions.
- `verified_levels.json` — all 278 levels with replay-verified solutions.
- `classic_levels.json` — all 423 classic levels, unmodified.
- `joriswit_solutions.json` — published solutions (unverified until replayed).
- `results.json` — raw A* solver output.
- `build.py` — this script (selection + build).
- `solve_levels.py` / `run_solver.py` — the A* solver and its parallel driver.
- `replay_verify.py` — replays every stored solution forward on the map.
