#!/usr/bin/env python3
"""Sokoban solver.

Two-stage optimal search:
  stage 1: minimum number of pushes  (0/1-cost A*)
  stage 2: minimum number of moves among push-optimal solutions (A*, moves-cost,
           with hard prune pushes + h_push > P*)

Pruning: precomputed "free" square set (simple deadlocks) via reverse push-BFS
from the targets.  Heuristic: min-cost assignment of boxes to targets by
Manhattan distance (subset DP, boxes <= 6).

Usage:
  python3 solver.py level.txt            -> prints JSON result for one level
  echo "map" | python3 solver.py -       -> reads level from stdin
"""
import heapq
import itertools
import json
import sys

DIRS = {"u": (0, -1), "d": (0, 1), "l": (-1, 0), "r": (1, 0)}
DIRVEC = list(DIRS.items())


def parse(lines):
    w = max(len(r) for r in lines)
    h = len(lines)
    walls, targets, boxes = set(), set(), set()
    player = None
    for y, row in enumerate(lines):
        for x, c in enumerate(row):
            if c == "#":
                walls.add((x, y))
            elif c == ".":
                targets.add((x, y))
            elif c == "@":
                player = (x, y)
            elif c == "+":
                player = (x, y)
                targets.add((x, y))
            elif c == "$":
                boxes.add((x, y))
            elif c == "*":
                boxes.add((x, y))
                targets.add((x, y))
            elif c in " -_":
                pass
            else:
                raise ValueError(f"bad char {c!r}")
    if player is None:
        raise ValueError("no player @")
    if len(boxes) != len(targets):
        raise ValueError(f"{len(boxes)} boxes vs {len(targets)} targets")
    return {"w": w, "h": h, "walls": walls, "targets": targets,
            "boxes": boxes, "player": player}


def to_lines(g):
    rows = []
    for y in range(g["h"]):
        row = []
        for x in range(g["w"]):
            p = (x, y)
            if p in g["walls"]:
                row.append("#")
            elif p in g["boxes"] and p in g["targets"]:
                row.append("*")
            elif p in g["boxes"]:
                row.append("$")
            elif p == g["player"]:
                row.append("+" if p in g["targets"] else "@")
            elif p in g["targets"]:
                row.append(".")
            else:
                row.append(" ")
        rows.append("".join(row).rstrip())
    while rows and not rows[-1]:
        rows.pop()
    return rows


def free_set(g):
    """Squares from which a box can ever reach a target (reverse push-BFS)."""
    walls, targets = g["walls"], g["targets"]
    F = set(targets)
    stack = list(targets)
    while stack:
        s = stack.pop()
        for dx, dy in DIRS.values():
            sp = (s[0] - dx, s[1] - dy)          # box pushed from sp toward s
            if sp in walls:
                continue
            if (sp[0] - dx, sp[1] - dy) in walls:  # player standing spot
                continue
            if sp not in F:
                F.add(sp)
                stack.append(sp)
    return F


def assign_h(boxes, targets):
    """Min sum of Manhattan distances over all box->target bijections."""
    boxes = tuple(sorted(boxes))
    n = len(boxes)
    ts = list(targets)
    INF = 1 << 30
    dp = [0] + [INF] * ((1 << n) - 1)
    for mask in range(1 << n):
        k = mask.bit_count()
        if k >= n:
            continue
        bx, by = boxes[k]
        base = dp[mask]
        for i in range(n):
            if (mask >> i) & 1:
                continue
            tx, ty = ts[i]
            nm = mask | (1 << i)
            c = base + abs(bx - tx) + abs(by - ty)
            if c < dp[nm]:
                dp[nm] = c
    return dp[(1 << n) - 1]


def _astar(g, push_cost, move_cost, max_pushes=None, max_nodes=600000):
    """A* over (player, frozenset(boxes)).

    Cost per action = push_cost if the move is a push else move_cost.
    Heuristic = assignment Manhattan (admissible for both metrics when the
    respective per-action cost >= 1).
    max_pushes: hard cap on pushes reached so far + h_push (prunes stage 2).
    Returns (pushes, moves, solution_str) or (None, None, None).
    """
    walls = g["walls"]
    ts = tuple(g["targets"])
    fts = frozenset(ts)
    F = free_set(g)
    start_boxes = frozenset(g["boxes"])
    start = (g["player"], start_boxes)
    if any(b not in F for b in start_boxes):
        return None, None, None
    h0 = assign_h(start_boxes, ts)
    counter = itertools.count()
    heap = [(h0 + push_cost * 0, 0, 0, 0, next(counter), start)]
    # entries: (f, g, pushes, moves, tiebreak, state)
    best = {start: (0, 0, 0)}  # state -> (g, pushes, moves)
    par = {start: (None, None)}
    hcache = {start_boxes: h0}
    nodes = 0
    goal = None
    while heap:
        f, gcur, pushes, moves, _, st = heapq.heappop(heap)
        if gcur > best[st][0] + 1e-9:
            continue
        if best.get(st) and (best[st][0] < gcur - 1e-9):
            continue
        nodes += 1
        if nodes > max_nodes:
            return None, None, None
        if st[1] == fts:
            goal = st
            break
        px, py = st[0]
        boxes = set(st[1])
        for name, (dx, dy) in DIRVEC:
            np_ = (px + dx, py + dy)
            if np_ in walls:
                continue
            if np_ in boxes:
                nb = (np_[0] + dx, np_[1] + dy)
                if nb in walls or nb in boxes:
                    continue
                if nb not in F:
                    continue  # corner/edge deadlock
                nboxes = frozenset(boxes - {np_} | {nb})
                npush = pushes + 1
                if max_pushes is not None and npush > max_pushes:
                    continue
                h = hcache.get(nboxes)
                if h is None:
                    h = assign_h(tuple(sorted(nboxes)), ts)
                    hcache[nboxes] = h
                nmove = moves + 1
                ng = gcur + push_cost + move_cost
                nstate = (np_, nboxes)
                b = best.get(nstate)
                if b is None or ng < b[0]:
                    best[nstate] = (ng, npush, nmove)
                    par[nstate] = (st, name)
                    heapq.heappush(heap, (ng + h, ng, npush, nmove, next(counter), nstate))
            else:
                nstate = (np_, frozenset(boxes))
                nmove = moves + 1
                ng = gcur + move_cost
                b = best.get(nstate)
                if b is None or ng < b[0]:
                    best[nstate] = (ng, pushes, nmove)
                    par[nstate] = (st, name)
                    heapq.heappush(heap, (ng + h0 * 0 + hcache.get(frozenset(boxes), h0), ng, pushes, nmove, next(counter), nstate))
    if goal is None:
        return None, None, None
    path = []
    st = goal
    while par[st][0] is not None:
        st, name = par[st]
        path.append(name)
    path.reverse()
    gcur, pushes, moves = best[goal]
    return pushes, moves, "".join(path)


def solve(g):
    """Full two-stage solve. Returns dict or None if unsolvable/too hard."""
    if len(g["boxes"]) > 6:
        return None
    p, m, sol = _astar(g, 1, 0, max_pushes=None)
    if p is None:
        return None
    if p == 0:
        return {"optimal_pushes": 0, "optimal_moves": 0, "solution": ""}
    p2, m2, sol2 = _astar(g, 0, 1, max_pushes=p)
    if p2 is None:  # should not happen; fall back to stage-1 path metrics
        p2, m2, sol2 = p, m, sol
    return {"optimal_pushes": p2, "optimal_moves": m2, "solution": sol2}


def verify_solution(g, sol):
    """Replay sol forward; True iff legal and ends solved."""
    walls, targets, boxes = g["walls"], g["targets"], set(g["boxes"])
    player = g["player"]
    for c in sol:
        if c not in DIRS:
            return False
        dx, dy = DIRS[c]
        np_ = (player[0] + dx, player[1] + dy)
        if np_ in walls:
            return False
        if np_ in boxes:
            nb = (np_[0] + dx, np_[1] + dy)
            if nb in walls or nb in boxes:
                return False
            boxes.remove(np_)
            boxes.add(nb)
        player = np_
    return boxes == targets


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    if sys.argv[1] == "-":
        lines = sys.stdin.read().splitlines()
    else:
        with open(sys.argv[1]) as f:
            lines = f.read().splitlines()
    g = parse(lines)
    res = solve(g)
    if res is None:
        print(json.dumps({"solvable": False}))
    else:
        ok = verify_solution(g, res["solution"])
        print(json.dumps({"solvable": True, **res, "verified": ok}))
