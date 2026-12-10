# Sokoban World

A classic Sokoban game with **110 levels — every one verified solvable** — and
five selectable worlds. Single self-contained `index.html`; no network, no
dependencies. Open it in any browser.

## Worlds (character selection)

| Theme | Player | Boxes | Goals |
|---|---|---|---|
| 🧱 Classic | warehouse worker | wooden crates | goal dots |
| 🍄 Mario | **Mario** | **Koopa turtles** | **flowers** |
| 🎀 Hello Kitty | pick a character | gift box (character colors) | hearts |
| 🥚 Dizzy | Dizzy | treasure chests | magic circles |
| 👻 Pac-Man | **Pac-Man** (animated mouth) | **push the ghosts** (they turn scared-blue on goals) | glowing gates |

**Hello Kitty world** has its own selection bar:
- **Characters:** Hello Kitty, My Melody, Kuromi, Cinnamoroll, Pompompurin, Keroppi
- **Styles:** Pastel, Candy, Midnight (change walls/floor/hearts palette)

Theme, character, style, last level and progress are saved in `localStorage`.

## Controls

- **Arrows / WASD** move (touch: swipe the board or use the D-pad)
- **Z** undo · **Y** redo · **R** restart · **[ / ]** prev / next level
- **☰ Levels** opens the level picker (✓ = completed)

## Levels — solvability guarantee

All 110 levels come from a curated pool (Microban / Sasquatch sets) that ship
with a recorded winning move sequence. `verify_pool.py` **replays every
solution on the actual map**: every move must be legal (no walking into walls,
no illegal pushes) and the sequence must end with all boxes on goals — a
constructive proof of solvability for each level. Levels are then sorted by
difficulty (pushes, then moves).

As a second opinion, `solver.py` is an independent A* Sokoban solver
(bitmask states, admissible push-distance heuristic, sound recursive
freeze-deadlock pruning) used to cross-check levels without recorded solutions.

## Files

- `index.html` — the game (built artifact, play this)
- `template.html` — game source with `var LEVELS = [];` placeholder
- `build.py` — embeds `levels_verified.json` into the template → `index.html`
- `verify_pool.py` — replay-verifies the pool → `levels_verified.json`
- `solver.py` — independent A* solver (verification backstop)
- `test_solver.py`, `smoke_test.js` + `extract_for_test.py` — tests

## Rebuild / retest

```sh
python3 verify_pool.py        # replay-verify solutions -> levels_verified.json
python3 build.py              # -> index.html
python3 test_solver.py        # solver sanity tests
python3 extract_for_test.py && gjs smoke_test.js   # headless engine test
```
