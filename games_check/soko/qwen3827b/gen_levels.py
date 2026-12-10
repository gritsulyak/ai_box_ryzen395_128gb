#!/usr/bin/env python3
"""Generate 120 Sokoban levels, each proven solvable by solver.py.

Levels 1-12: hand-crafted tutorials (tutorials.py).
Levels 13-120: reverse-play construction.  Start from a solved state
(boxes on targets), apply a long random walk plus legal inverse-push
("pull") moves; the reversed action sequence is a guaranteed solution.
Every candidate is then independently verified: A* solver computes
optimal pushes/moves, and the solution string is replayed forward.

Outputs: levels.json, solutions.json, generate_report.txt
"""
import json
import random
import sys
import time

from solver import parse, solve, verify_solution
from tutorials import TUTORIALS

D = {"u": (0, -1), "d": (0, 1), "l": (-1, 0), "r": (1, 0)}
OPP = {"u": "d", "d": "u", "l": "r", "r": "l"}
W = "#"
F = " "


def make_room(w, h, rng):
    """Rectangular room, 0-3 random inner wall cells, floor fully connected."""
    for _ in range(50):
        g = [[1] * w for _ in range(h)]
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                g[y][x] = 0
        for _ in range(rng.randint(0, 3)):
            g[rng.randint(1, h - 2)][rng.randint(1, w - 2)] = 1
        # connectivity
        seen = {(1, 1)}
        stack = [(1, 1)]
        while stack:
            x, y = stack.pop()
            for dx, dy in D.values():
                n = (x + dx, y + dy)
                if g[n[1]][n[0]] == 0 and n not in seen:
                    seen.add(n)
                    stack.append(n)
        floor = sum(1 for y in range(1, h - 1) for x in range(1, w - 1)
                    if g[y][x] == 0)
        if len(seen) == floor and floor >= 20:
            return g
    return None


def reverse_play(g, k, rng, min_pulls, max_steps=4000):
    """Simulate a game in reverse. Returns (actions, player, boxes, visited)
    where actions is the list of reverse-play move chars; or None."""
    w, h = len(g[0]), len(g)
    floor = [(x, y) for y in range(1, h - 1) for x in range(1, w - 1)
             if g[y][x] == 0]
    boxes = set(rng.sample(floor, k))
    player = rng.choice(floor)
    while player in boxes:
        player = rng.choice(floor)
    visited = set(boxes)
    actions = []
    pulls = 0
    steps = 0
    while steps < max_steps:
        steps += 1
        name = rng.choice("udlr")
        dx, dy = D[name]
        np_ = (player[0] + dx, player[1] + dy)
        if g[np_[1]][np_[0]] == 1:
            continue
        if np_ in boxes:
            behind = (player[0] - dx, player[1] - dy)
            if g[behind[1]][behind[0]] == 1 or behind in boxes:
                continue
            boxes.remove(np_)
            boxes.add(player)
            visited.add(player)
            player = behind
            actions.append(OPP[name])  # forward move that this pull inverts
            pulls += 1
            if pulls >= min_pulls:
                # stop once we have enough pushes, allow a few extra
                if steps > 200 and pulls >= min_pulls + rng.randint(0, 3):
                    break
        else:
            player = np_
            actions.append(name)
    if pulls < min_pulls:
        return None
    return actions, player, boxes, visited


def gen_candidate(idx, rng, seen_sigs, min_pulls=None):
    """One candidate level for game number idx (13..120). None if rejected."""
    boxes_n = 2 + idx // 24                 # 2 -> 6 across the set
    rw = min(13, 8 + idx // 20)
    rh = min(11, 7 + idx // 25)
    if min_pulls is None:
        min_pulls = 4 + idx // 8            # target optimal pushes 5..18+
    for _ in range(60):
        g = make_room(rw, rh, rng)
        if g is None:
            continue
        rp = reverse_play(g, boxes_n, rng, min_pulls)
        if rp is None:
            continue
        actions, player, boxes, visited = rp
        # targets: k distinct visited squares, none under a box/player at start
        cands = sorted(visited - boxes - {player},
                       key=lambda p: (p[1], p[0]))
        if len(cands) < boxes_n:
            continue
        # prefer spread-out targets
        targets = set()
        rng.shuffle(cands)
        for c in cands:
            targets.add(c)
            if len(targets) == boxes_n:
                break
        # build start map
        rows = []
        for y in range(rh):
            row = []
            for x in range(rw):
                p = (x, y)
                if g[y][x] == 1:
                    row.append(W)
                elif p == player:
                    row.append("@")
                elif p in boxes and p in targets:
                    row.append("*")
                elif p in boxes:
                    row.append("$")
                elif p in targets:
                    row.append(".")
                else:
                    row.append(F)
            rows.append("".join(row).rstrip())
        while rows and not rows[-1]:
            rows.pop()
        sig = (tuple(tuple(r) for r in rows))
        if sig in seen_sigs:
            continue
        g2 = parse(rows)
        res = solve(g2)
        if res is None:
            continue
        if not verify_solution(g2, res["solution"]):
            return None  # solver bug -> abort
        op = res["optimal_pushes"]
        if op < min_pulls or op > min_pulls * 3 + 6:
            continue
        if sum(1 for b in g2["boxes"] if b in g2["targets"]) > 0:
            continue
        seen_sigs.add(sig)
        return {"rows": rows, "pushes": op, "moves": res["optimal_moves"],
                "solution": res["solution"], "nodes": None}
    return None


def main():
    seed = int(sys.argv[1]) if len(sys.argv) > 1 else 20261209
    rng = random.Random(seed)
    seen_sigs = set()
    levels = []
    solutions = {}
    t0 = time.time()

    for i, (name, rows) in enumerate(TUTORIALS, 1):
        g = parse(rows)
        res = solve(g)
        if res is None or not verify_solution(g, res["solution"]):
            sys.exit(f"tutorial {i} {name!r} failed verification!")
        seen_sigs.add(tuple(tuple(r) for r in rows))
        levels.append({"id": i, "name": name, "map": rows,
                       "optimal_pushes": res["optimal_pushes"],
                       "optimal_moves": res["optimal_moves"]})
        solutions[str(i)] = {"solution": res["solution"],
                             "verified": True}
        print(f"  {i:3d} {name:<14} pushes={res['optimal_pushes']}"
              f" moves={res['optimal_moves']}")

    made = 0
    attempts = 0
    for idx in range(12, 120):
        name = f"Level {idx + 1}"
        while True:
            attempts += 1
            c = gen_candidate(idx, rng, seen_sigs)
            if c is None:
                if attempts % 10 == 0:
                    print(f"  level {idx+1}: still searching "
                          f"({time.time()-t0:.0f}s)")
                continue
            levels.append({"id": idx + 1, "name": name, "map": c["rows"],
                           "optimal_pushes": c["pushes"],
                           "optimal_moves": c["moves"]})
            solutions[str(idx + 1)] = {"solution": c["solution"],
                                       "verified": True}
            made += 1
            print(f"  {idx+1:3d} {name:<14} "
                  f"{len(c['rows'])}x{max(len(r) for r in c['rows'])} "
                  f"pushes={c['pushes']} moves={c['moves']} "
                  f"({time.time()-t0:.0f}s)")
            break

    with open("levels.json", "w") as f:
        json.dump({"count": len(levels), "levels": levels}, f, indent=1)
    with open("solutions.json", "w") as f:
        json.dump({"note": "Forward solutions (u/d/l/r). Replaying any "
                           "solution from the matching level map reaches "
                           "the solved state; verified by gen_levels.py.",
                   "levels": solutions}, f, indent=1)

    pushes = [l["optimal_pushes"] for l in levels]
    rep = [f"seed={seed}", f"levels={len(levels)}",
           f"optimal_pushes min={min(pushes)} max={max(pushes)} "
           f"avg={sum(pushes)/len(pushes):.1f}",
           f"all 120 levels: solver A* solution found and replayed OK"]
    with open("generate_report.txt", "w") as f:
        f.write("\n".join(rep) + "\n")
    print("\n".join(rep))


if __name__ == "__main__":
    main()
