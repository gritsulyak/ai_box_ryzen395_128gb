#!/usr/bin/env python3
"""Verify a Sokoban level set.

Checks performed for every level:
  * well-formed parsing (one player, boxes == goals)
  * solvability + minimal push count (push-state BFS with deadlock pruning)
  * no decorative / buried walls (every wall borders reachable floor)
  * single connected play area

Set-wide checks:
  * uniqueness under the 8 dihedral symmetries (4 rotations x mirror).
    Canonical form is computed with the player position removed, so two
    levels that only differ by where the player starts are also caught.
  * similarity report: pairs sharing (box count, push count) whose shapes
    are close are reported for manual review.

Exit code is non-zero if any hard error (unsolvable, malformed, duplicate)
is found.
"""

import json
import os
import subprocess
import sys
from collections import deque

DIRS = [(-1, 0), (1, 0), (0, -1), (0, 1)]


# ---------------------------------------------------------------------------
# Parsing
# ---------------------------------------------------------------------------
def parse(rows):
    rows = [list(r) for r in rows]
    R, C = len(rows), max(len(r) for r in rows)
    rows = [r + [' '] * (C - len(r)) for r in rows]
    walls, goals, boxes = set(), set(), set()
    player = None
    for r in range(R):
        for c in range(C):
            ch = rows[r][c]
            if ch == '#':
                walls.add((r, c))
            elif ch == '.':
                goals.add((r, c))
            elif ch == '$':
                boxes.add((r, c))
            elif ch == '*':
                boxes.add((r, c))
                goals.add((r, c))
            elif ch == '@':
                player = (r, c)
            elif ch == '+':
                player = (r, c)
                goals.add((r, c))
    return R, C, walls, goals, boxes, player


# ---------------------------------------------------------------------------
# Grid geometry helpers (rotation / reflection / normalisation / canonical)
# ---------------------------------------------------------------------------
def rotate(g):
    R, C = len(g), len(g[0])
    return [''.join(g[R - 1 - j][i] for j in range(R)) for i in range(C)]


def reflect(g):
    return [row[::-1] for row in g]


def normalize(g):
    R, C = len(g), len(g[0])
    # trim all-space rows top / bottom
    top = 0
    while top < R and all(g[top][c] == ' ' for c in range(C)):
        top += 1
    bot = R - 1
    while bot >= top and all(g[bot][c] == ' ' for c in range(C)):
        bot -= 1
    rows = [g[r] for r in range(top, bot + 1)]
    # trim all-space columns left / right
    if not rows:
        return ()
    left, right = 0, C - 1
    while left < C and all(row[left] == ' ' for row in rows):
        left += 1
    while right >= left and all(row[right] == ' ' for row in rows):
        right -= 1
    return tuple(row[left:right + 1] for row in rows)


def dihedral_forms(g):
    forms = []
    cur = g
    for base in (cur, reflect(cur)):
        gg = base
        for _ in range(4):
            forms.append(gg)
            gg = rotate(gg)
    return forms


def canonical(rows, drop_player=True):
    g = [list(r) for r in rows]
    R, C = len(g), max(len(r) for r in g)
    g = [r + [' '] * (C - len(r)) for r in g]
    for r in range(R):
        for c in range(C):
            if drop_player and g[r][c] in '@+':
                g[r][c] = '.' if g[r][c] == '+' else ' '
    return min(normalize(form) for form in dihedral_forms([''.join(row) for row in g]))


# ---------------------------------------------------------------------------
# Deadlock squares
# ---------------------------------------------------------------------------
def dead_squares(R, C, walls, goals):
    def inb(p):
        return 0 <= p[0] < R and 0 <= p[1] < C

    live = set(goals)
    q = deque(goals)
    while q:
        t = q.popleft()
        for dr, dc in DIRS:
            s = (t[0] - dr, t[1] - dc)   # box could be pushed s -> t
            p = (t[0] - 2 * dr, t[1] - 2 * dc)  # player stands here
            if inb(s) and inb(p) and s not in walls and p not in walls and s not in live:
                live.add(s)
                q.append(s)
    dead = set()
    for r in range(R):
        for c in range(C):
            if (r, c) not in walls and (r, c) not in live:
                dead.add((r, c))
    return dead


# ---------------------------------------------------------------------------
# Solver: minimal-push BFS over push states, pruned by dead squares
# ---------------------------------------------------------------------------
def reachable(pf, walls, boxes):
    seen = {pf}
    dq = deque([pf])
    while dq:
        cur = dq.popleft()
        for dr, dc in DIRS:
            n = (cur[0] + dr, cur[1] + dc)
            if n not in seen and n not in walls and n not in boxes:
                seen.add(n)
                dq.append(n)
    return seen


def solve(R, C, walls, goals, boxes, player):
    def inb(p):
        return 0 <= p[0] < R and 0 <= p[1] < C

    def is_wall(p):
        return (not inb(p)) or p in walls

    for b in boxes:  # box parked on a dead square -> unsolvable
        if b not in goals and (not inb(b) or b in walls) is False:
            if b in dead_squares(R, C, walls, goals):
                return None

    dead = dead_squares(R, C, walls, goals)
    init_region = reachable(player, walls, boxes)
    start_key = (frozenset(boxes), min(init_region))
    dist = {start_key: 0}
    q = deque([(frozenset(boxes), frozenset(init_region))])
    if frozenset(boxes).issubset(goals):
        return 0
    while q:
        bset, region = q.popleft()
        d = dist[(bset, min(region))]
        rset = region
        for box in bset:
            for dr, dc in DIRS:
                pstand = (box[0] - dr, box[1] - dc)
                dest = (box[0] + dr, box[1] + dc)
                if pstand not in rset:
                    continue
                if is_wall(dest) or dest in bset:
                    continue
                if dest in dead and dest not in goals:
                    continue
                newb = frozenset((bset - {box}) | {dest})
                newregion = reachable(box, walls, newb)
                key = (newb, min(newregion))
                if key not in dist:
                    dist[key] = d + 1
                    if newb.issubset(goals):
                        return d + 1
                    q.append((newb, newregion))
    return None


# ---------------------------------------------------------------------------
# Decorative-wall / connectivity check
# ---------------------------------------------------------------------------
def structural_checks(R, C, walls, player):
    def inb(p):
        return 0 <= p[0] < R and 0 <= p[1] < C

    reachable_floor = reachable(player, walls, set())
    all_floor = set()
    for r in range(R):
        for c in range(C):
            if (r, c) not in walls and inb((r, c)):
                all_floor.add((r, c))
    disconnected = all_floor - reachable_floor

    # A "floating" wall is one not connected (through other walls) to the
    # outer frame: i.e. a decorative island stuck into open space that does
    # not bound any playable area. Frame-connected walls (including the outer
    # border and interior dividers that touch it) are structural.
    frame = {(r, c) for (r, c) in walls
             if r == 0 or r == R - 1 or c == 0 or c == C - 1}
    connected = set()
    dq = deque(frame)
    while dq:
        cur = dq.popleft()
        if cur in connected:
            continue
        connected.add(cur)
        for dr, dc in DIRS:
            n = (cur[0] + dr, cur[1] + dc)
            if n in walls and n not in connected:
                dq.append(n)
    floating = walls - connected
    return disconnected, floating


# ---------------------------------------------------------------------------
# Similarity heuristic
# ---------------------------------------------------------------------------
def hamming(a, b):
    if a == b:
        return 0
    if len(a) != len(b):
        return None
    if len(a[0]) != len(b[0]):
        return None
    d = 0
    for ra, rb in zip(a, b):
        for ca, cb in zip(ra, rb):
            if ca != cb:
                d += 1
    return d


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def _legacy_main():
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'levels.json')
    data = json.load(open(path))
    levels = data['levels']

    print("=== Sokoban level verification ===\n")
    info = []
    hard_errors = 0

    header = f"{'#':>3}  {'name':16} {'size':>9} {'box':>3} {'push':>4}  status"
    print(header)
    print('-' * len(header))

    for lvl in levels:
        lid = lvl['id']
        name = lvl['name'][:16]
        rows = lvl['map']
        try:
            R, C, walls, goals, boxes, player = parse(rows)
        except Exception as e:
            print(f"{lid:>3}  {name:16} MALFORMED: {e}")
            hard_errors += 1
            continue

        problems = []
        if player is None:
            problems.append("no player")
        if len(boxes) != len(goals):
            problems.append(f"box/goal mismatch ({len(boxes)}/{len(goals)})")

        push = None
        if player is not None and len(boxes) == len(goals) and len(boxes) > 0:
            push = solve(R, C, walls, goals, boxes, player)
            if push is None:
                problems.append("UNSOLVABLE")

        disc, floating = structural_checks(R, C, walls, player) if player else ([], set())
        if disc:
            problems.append(f"disconnected floor x{len(disc)}")
        if floating:
            problems.append(f"floating walls x{len(floating)}")

        canon = canonical(rows, drop_player=True)
        size = f"{C}x{R}"
        status = "OK" if not problems else "; ".join(problems)
        if problems:
            hard_errors += len([p for p in problems if p.startswith(('UNSOLVABLE', 'box/goal', 'no player', 'MALFORMED', 'disconnected'))])
        print(f"{lid:>3}  {name:16} {size:>9} {len(boxes):>3} {str(push):>4}  {status}")

        info.append({
            'id': lid, 'name': lvl['name'], 'R': R, 'C': C,
            'boxes': len(boxes), 'push': push, 'canon': canon,
        })

    # ---- set-wide uniqueness under dihedral group ----
    print("\n=== Uniqueness (dihedral, player-agnostic) ===")
    seen = {}
    dupes = 0
    for it in info:
        if it['canon'] is None:
            continue
        if it['canon'] in seen:
            dupes += 1
            print(f"  DUPLICATE: level {it['id']} ({it['name']}) == level {seen[it['canon']]}")
            hard_errors += 1
        else:
            seen[it['canon']] = it['id']
    if dupes == 0:
        print(f"  {len(info)} levels, all canonical forms distinct -> no rotation/mirror duplicates.")

    # ---- similarity report ----
    print("\n=== Similarity review (same box & push count) ===")
    flagged = 0
    for i in range(len(info)):
        for j in range(i + 1, len(info)):
            a, b = info[i], info[j]
            if a['boxes'] != b['boxes'] or a['push'] != b['push']:
                continue
            h = hamming(a['canon'], b['canon'])
            if h is None:
                continue
            total = sum(len(row) for row in a['canon'])
            if 0 < h <= max(4, total // 4):
                flagged += 1
                print(f"  SIMILAR: level {a['id']} ({a['name']}) vs {b['id']} ({b['name']}) "
                      f"diff cells={h}/{total}")
    if flagged == 0:
        print("  none.")

    print(f"\n=== RESULT: {'PASS' if hard_errors == 0 else f'FAIL ({hard_errors} hard errors)'} ===")
    sys.exit(1 if hard_errors else 0)


def main():
    """Delegate the full check to the parallel Go solver.

    The Go implementation is the single source of truth: it re-solves every
    level (minimal pushes AND minimal moves), replays each solution, checks the
    strictly-increasing par chain, and looks for duplicates / same-room /
    near-duplicate layouts under all 8 symmetries.  Extra command-line flags
    are forwarded, e.g. ``python3 verify.py -keep 10 -workers 16``.
    """
    here = os.path.dirname(os.path.abspath(__file__))
    solver = os.path.join(here, "solver", "sokosolver")
    if not os.path.exists(solver):
        sys.exit("error: %s is missing; build it with: cd solver && go build -o sokosolver ." % solver)
    cmd = [solver, "verify",
           "-levels", os.path.join(here, "levels.json"),
           "-keep", "10"] + sys.argv[1:]
    sys.exit(subprocess.call(cmd))


if __name__ == '__main__':
    main()
