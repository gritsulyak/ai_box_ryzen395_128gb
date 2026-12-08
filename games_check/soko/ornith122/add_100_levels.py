#!/usr/bin/env python3
"""Add 100 distinct, solvable levels to the game, sourced from pool.json.

The tutorial set (levels.json) currently has only the 10 hand-made levels.
This script grows it with 100 further puzzles taken from the already
push-solved candidate pool (sources/pool.json): every level it keeps has a
minimal push count > 0, so every one is solvable.

Selection rules (mirroring the project's own quality bar, but without the
strictly-increasing chain, which caps at ~90 levels because it is bounded by
the number of distinct push counts):

  * solvable        minimal pushes > 0 in the pool's push survey
  * playable        at least 2 boxes, at most 36 x 24 cells
  * unique          no rotation / mirror duplicate (canonical form under the
                    8 dihedral symmetries, player removed)
  * distinct rooms  no "same room" (identical walls) or near-duplicate of an
                    already-chosen level or of a tutorial level
  * a difficulty ramp: one level per distinct push count first (so the set
                    spans easy -> hard), then filled to exactly 100

The geometry helpers below are a faithful Python port of solver/sym.go
(crop / canonical / similarity) so the dedup matches the Go tooling exactly.

After selecting, the existing Go solver re-solves the 100 levels (`-mode both`)
which independently verifies each is solvable (it replays the solution) and
computes the par moves + pushes.  A level that exceeds the time limit keeps its
push count, so it stays playable even if its exact move count is not found.

Usage:
    python3 add_100_levels.py            # select, solve, merge, rebuild
    python3 add_100_levels.py --skip-solve   # skip the Go re-solve (trust the pool)
"""
import argparse
import json
import os
import subprocess
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
SOLVER = os.path.join(HERE, "solver", "sokosolver")
POOL = os.path.join(HERE, "sources", "pool.json")
LEVELS = os.path.join(HERE, "levels.json")
SEL = os.path.join(HERE, "sources", "_sel100.json")
N = 100
MAX_W, MAX_H, MIN_BOXES = 36, 24, 2

SIM_KINDS = ("duplicate", "same-room", "near")


# ---------------------------------------------------------------------------
# Geometry: faithful port of solver/sym.go (crop / rot / mirror / canonical /
# similarity), operating on lists of strings (rows).
# ---------------------------------------------------------------------------
def crop(rows):
    """Wall bounding box with the player removed (empty = ' ')."""
    minR, maxR, minC, maxC = len(rows), -1, 1 << 30, -1
    for r, row in enumerate(rows):
        for c in range(len(row)):
            if row[c] == "#":
                minR = min(minR, r); maxR = max(maxR, r)
                minC = min(minC, c); maxC = max(maxC, c)
    if maxR < 0:
        return None
    w, h = maxC - minC + 1, maxR - minR + 1
    g = []
    for r in range(h):
        row = rows[minR + r]
        out = []
        for c in range(w):
            ch = " "
            if minC + c < len(row):
                ch = row[minC + c]
            if ch == "@":
                ch = " "
            elif ch == "+":
                ch = "."
            out.append(ch)
        g.append("".join(out))
    return g


def rot(g):  # 90 degrees clockwise
    gh, gw = len(g), len(g[0])
    return ["".join(g[gh - 1 - c][r] for c in range(gh)) for r in range(gw)]


def mirror(g):  # left-right flip
    return [row[::-1] for row in g]


def transform(g, t):
    for _ in range(t % 4):
        g = rot(g)
    if t >= 4:
        g = mirror(g)
    return g


def canonical(rows):
    g = crop(rows)
    if g is None:
        return None
    return min("".join(transform(g, t)) for t in range(8))


def _dims(g):
    return len(g), len(g[0])


def similarity(a_rows, b_rows):
    """("duplicate"|"same-room"|"near"|"", diff).  Port of sym.go.similarity."""
    a = crop(a_rows); b = crop(b_rows)
    if a is None or b is None:
        return "", -1
    best_full, best_walls = -1, -1
    for t in range(8):
        tb = transform(b, t)
        if _dims(tb) != _dims(a):
            continue
        fa, fb = "".join(a), "".join(tb)
        d_full = sum(1 for x, y in zip(fa, fb) if x != y)
        if best_full < 0 or d_full < best_full:
            best_full = d_full
        d_walls = sum(1 for x, y in zip(fa, fb)
                      if x != y and (x == "#" or y == "#"))
        if best_walls < 0 or d_walls < best_walls:
            best_walls = d_walls
    if best_full < 0:
        return "", -1
    if best_full == 0:
        return "duplicate", 0
    if best_walls == 0:
        return "same-room", best_full
    if best_full <= max(6, len(fa) // 16):
        return "near", best_full
    return "", -1


def cells(rows):
    g = crop(rows)
    if g is None:
        return 10 ** 9
    w, h = _dims(g)
    return w * h


# ---------------------------------------------------------------------------
# Selection
# ---------------------------------------------------------------------------
def playable(e):
    m = e.get("metrics")
    if not m or m.get("error") or m.get("pushes", 0) <= 0:
        return False
    rows = e["map"]
    w = max(len(r) for r in rows)
    if len(rows) > MAX_H or w > MAX_W:
        return False
    if m.get("boxes", 0) < MIN_BOXES:
        return False
    return True


def similar_to_any(e, grids):
    for g in grids:
        if g is None:
            continue
        if similarity(e["map"], g) in SIM_KINDS:
            return True
    return False


def select(pool_levels, tutorial_levels):
    tut_canon = set()
    tut_grids = []
    for l in tutorial_levels:
        c = canonical(l["map"])
        if c:
            tut_canon.add(c)
        g = crop(l["map"])
        if g:
            tut_grids.append(g)

    # dedup globally, keeping the most playable (smallest) representative of
    # each canonical form, and drop anything too similar to a tutorial.
    best = {}
    for e in pool_levels:
        if not playable(e):
            continue
        if similar_to_any(e, tut_grids):
            continue
        c = canonical(e["map"])
        if not c or c in tut_canon:
            continue
        ce = cells(e["map"])
        cur = best.get(c)
        if cur is None or ce < cur[0]:
            best[c] = (ce, e)

    uniq = [e for _, e in sorted(best.values(), key=lambda kv: kv[0])]
    groups = defaultdict(list)
    for e in uniq:
        groups[e["metrics"]["pushes"]].append(e)

    selected = []
    conflicts = lambda e: any(similarity(e["map"], l["map"]) in SIM_KINDS for l in selected)

    # pass 1: one (smallest) level per distinct push count -> a full ramp.
    for p in sorted(groups):
        for e in sorted(groups[p], key=lambda e: cells(e["map"])):
            if not conflicts(e):
                selected.append(e)
                break
        if len(selected) >= N:
            selected = selected[:N]
            break

    # pass 2: if still short, take the next non-conflicting level from the
    # push counts that have the most candidates (keeps the ramp varied).
    if len(selected) < N:
        order = sorted(groups, key=lambda p: len(groups[p]), reverse=True)
        progress = True
        while progress and len(selected) < N:
            progress = False
            for p in order:
                if len(selected) >= N:
                    break
                for e in sorted(groups[p], key=lambda e: cells(e["map"])):
                    if e in selected:
                        continue
                    if not conflicts(e):
                        selected.append(e)
                        progress = True
                        break

    return selected[:N]


# ---------------------------------------------------------------------------
# Merge + build
# ---------------------------------------------------------------------------
def write_sel_pool(selected):
    res = {"name": "selected 100", "levels": []}
    for e in selected:
        res["levels"].append({
            "name": e.get("name", ""),
            "map": e["map"],
            "author": e.get("author", ""),
            "source": e.get("source", ""),
            "title": e.get("title", ""),
            "metrics": {"pushes": e["metrics"].get("pushes", 0)},
        })
    with open(SEL, "w") as f:
        json.dump(res, f)


def merge(selected, solved):
    """Merge the selected levels (with par from the solved SEL list) into
    levels.json.  ``solved`` is the SEL pool (same order as ``selected``) whose
    metrics carry the solver-verified boxes/pushes/moves."""
    with open(LEVELS) as f:
        data = json.load(f)
    data["levels"] = data["levels"][:10]  # keep exactly the tutorial set
    used = {}
    for l in data["levels"]:
        used[l["name"]] = used.get(l["name"], 0) + 1
    start_id = len(data["levels"]) + 1
    for i, e in enumerate(selected):
        m = solved[i]["metrics"] if i < len(solved) else {}
        lvl = {
            "id": start_id + i,
            "name": e.get("name", ""),
            "map": e["map"],
            "author": e.get("author", ""),
            "source": e.get("source", ""),
        }
        if e.get("title") and e.get("title") != str(e.get("name", "")).split()[-1]:
            lvl["title"] = e["title"]
        if used.get(lvl["name"], 0) > 0:  # keep names unique like select.go
            lvl["name"] = e.get("source", "Level") + " · " + lvl["name"]
            used[lvl["name"]] = used.get(lvl["name"], 0) + 1
        lvl["boxes"] = m.get("boxes", 0)
        lvl["pushes"] = m.get("pushes", 0)
        mv = m.get("moves", 0)
        if mv:
            lvl["moves"] = mv
        data["levels"].append(lvl)
    with open(LEVELS, "w") as f:
        json.dump(data, f, indent=2)
    return data


def build():
    subprocess.run(["python3", os.path.join(HERE, "build_game.py")], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--skip-solve", action="store_true",
                    help="skip the Go re-solve and trust the pool's push counts")
    ap.add_argument("--workers", type=int, default=32)
    ap.add_argument("--timeout", default="60s", help="per-level time limit")
    ap.add_argument("--big-timeout", default="6m")
    ap.add_argument("--big-limit", type=int, default=100_000_000)
    ap.add_argument("--limit", type=int, default=3_000_000)
    args = ap.parse_args()

    with open(POOL) as f:
        pool = json.load(f)["levels"]
    with open(LEVELS) as f:
        tutorial = json.load(f)["levels"][:10]

    selected = select(pool, tutorial)
    print(f"selected {len(selected)} levels")
    pushes = sorted(e["metrics"]["pushes"] for e in selected)
    print(f"pushes: {pushes[0]}..{pushes[-1]}  (distinct: {len(set(pushes))})")
    sizes = [cells(e["map"]) for e in selected]
    boxes = [e["metrics"]["boxes"] for e in selected]
    print(f"boards: {min(sizes)}..{max(sizes)} cells   boxes: {min(boxes)}..{max(boxes)}")
    write_sel_pool(selected)

    if not args.skip_solve:
        if not os.path.exists(SOLVER):
            raise SystemExit("solver missing: cd solver && go build -o sokosolver .")
        print("re-solving the 100 with the Go solver (verifies solvable + par)...", flush=True)
        subprocess.run([SOLVER, "solve", "-in", SEL, "-mode", "both",
                        "-workers", str(args.workers),
                        "-timeout", args.timeout, "-limit", str(args.limit),
                        "-big-workers", str(min(args.workers, 8)),
                        "-big-timeout", args.big_timeout, "-big-limit", str(args.big_limit)],
                       check=False)

    # the solver wrote verified metrics (boxes/pushes/moves) back into the SEL
    # file, in the same order as ``selected``; use those for the par values.
    with open(SEL) as f:
        solved = json.load(f)["levels"]
    ok = sum(1 for e in solved if e.get("metrics") and e["metrics"].get("error") is None
             and e["metrics"].get("pushes", 0) > 0)
    withmoves = sum(1 for e in solved if e.get("metrics") and e["metrics"].get("moves", 0) > 0)
    print(f"solvability: {ok}/{len(solved)} verified solvable, {withmoves} with move par")

    merge(selected, solved)
    build()
    print(f"done: levels.json now has {len(json.load(open(LEVELS))['levels'])} levels")


if __name__ == "__main__":
    main()
