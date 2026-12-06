# Sokoban — ornith-122

A single-file browser Sokoban. It ships the 10 original hand-made tutorial
levels followed by a long chain of levels sourced from David W. Skinner's
freely distributable collections. Every level is solved and checked by a
parallel Go solver: both the minimal number of **pushes** and the minimal
number of **moves** strictly increase from one sourced level to the next.

## Play

Open `index.html` in any browser (it is fully self-contained).

- Move: **Arrow keys** / **WASD** / **HJKL**
- Undo: **U** or **Ctrl+Z** · Restart: **R**
- Level navigation: ◀ ▶ buttons (or the button on the win screen)
- **Mobile:** an on-screen D-pad appears automatically, the board is
  swipe-controlled, and the layout auto-fits the board to the free space.
- The HUD tracks moves, pushes and filled goals; the par line shows the
  solver-verified minimum moves / pushes for the level.

A corner-deadlock detector warns you if a box can never reach a goal.

## Levels

- Levels **1–10** are the original hand-made tutorial set (kept as authored).
- Levels **11 onward** come from Skinner's Microban I–IV and Sasquatch I–XI
  collections. They are ordered so that the minimal pushes and the minimal
  moves are *both* strictly larger than the previous level's.
- No two levels are the same puzzle: `verify` canonicalises every layout
  under all 8 dihedral symmetries (rotations + reflections, player position
  ignored) and also rejects "same room" and near-duplicate layouts.
- Every level is re-solved from scratch by the solver, and each solution is
  independently replayed, before the set is accepted.

The exact level list and par values live in `levels.json`.

### Credits / licence

The sourced levels are by **David W. Skinner** (Microban I–IV, Sasquatch I–XI),
downloaded from the collections hosted at <http://sokobano.de/en/levels.php>.
Skinner's sets may be freely distributed provided they remain properly
credited; the game shows the credit line and every level keeps its original
`author` / `source` / `title` metadata.

## Files

| file | purpose |
|------|---------|
| `index.html` | the playable game (generated; levels embedded) |
| `levels.json` | source level data: maps, par values, author/source metadata |
| `build_game.py` | regenerates `index.html` from `levels.json` |
| `solver/` | parallel Go solver (`sokosolver`) and the level-selection logic |
| `generate_levels.py` | reproducible build pipeline (fetch → survey → solve → select → verify → build) |
| `verify.py` | thin wrapper that runs the Go verifier on `levels.json` |
| `cdp_test.py` | end-to-end test: replays solver solutions in headless Chrome |
| `sources/raw/` | cached `.sok` source collections |
| `sources/pool.json` | candidate pool with solver metrics (resumable) |
| `sources/shortlist.json` | reduced pool used for the exact move search |

## Build / verify

The Go toolchain is required (developed with Go 1.27; no third-party modules).

```sh
# one-time: build the solver
cd solver && go build -o sokosolver . && cd ..

# full reproducible pipeline (slow first run, resumes afterwards)
python3 generate_levels.py

# or just the pieces
python3 build_game.py                 # regenerate index.html
python3 verify.py                     # re-solve + check monotonicity/uniqueness
python3 cdp_test.py                   # real-Chrome end-to-end play test
```

The solver is parallel (one goroutine per level) and supports two modes:

```sh
solver/sokosolver solve -in sources/pool.json -mode push   # cheap push survey
solver/sokosolver shortlist -in sources/pool.json -out sources/shortlist.json
solver/sokosolver solve -in sources/shortlist.json          # exact pushes + moves
solver/sokosolver select -pool sources/shortlist.json -levels levels.json
```

`solve` writes results back into the pool after each stage, so an interrupted
run resumes instead of starting over.
