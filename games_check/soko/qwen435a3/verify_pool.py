#!/usr/bin/env python3
"""Replay-verify the level pool against recorded solutions.

For every level, simulates the recorded move string on the actual map:
every move must be legal (no walking into walls, no pushing a box into a
wall or another box) and the sequence must end with all boxes on goals.
This is a constructive proof of solvability — stronger and faster than any
search. Writes levels_verified.json for build.py.

Usage: python3 verify_pool.py [pool.json] [solutions.json] [out.json]
"""
import json
import sys

DIRS = {'u': (0, -1), 'd': (0, 1), 'l': (-1, 0), 'r': (1, 0)}


def replay(rows, sol):
    """Return (ok, reason, stats)."""
    walls, goals, boxes = set(), set(), set()
    player = None
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c == '#':
                walls.add((x, y))
            elif c == '@':
                player = (x, y)
            elif c == '$':
                boxes.add((x, y))
            elif c == '.':
                goals.add((x, y))
            elif c == '*':
                boxes.add((x, y))
                goals.add((x, y))
            elif c == '+':
                player = (x, y)
                goals.add((x, y))
    if player is None:
        return False, 'no player', None
    if len(boxes) != len(goals):
        return False, f'box/goal mismatch {len(boxes)}/{len(goals)}', None
    pushes = 0
    for n, ch in enumerate(sol):
        k = ch.lower()
        if k not in DIRS:
            return False, f'bad move char {ch!r} at {n}', None
        dx, dy = DIRS[k]
        nx, ny = player[0] + dx, player[1] + dy
        if (nx, ny) in walls:
            return False, f'move {n} into wall', None
        if (nx, ny) in boxes:
            bx, by = nx + dx, ny + dy
            if (bx, by) in walls or (bx, by) in boxes:
                return False, f'push {n} blocked', None
            boxes.remove((nx, ny))
            boxes.add((bx, by))
            pushes += 1
        player = (nx, ny)
    if not boxes <= goals:
        return False, f'ended unsolved ({len(boxes & goals)}/{len(goals)} on goals)', None
    return True, 'ok', {'moves': len(sol), 'pushes': pushes}


def main():
    pool_path = sys.argv[1] if len(sys.argv) > 1 else '../ornith122/levels.json'
    sol_path = sys.argv[2] if len(sys.argv) > 2 else '../ornith122/_solutions.json'
    out_path = sys.argv[3] if len(sys.argv) > 3 else 'levels_verified.json'
    data = json.load(open(pool_path))
    levels = data['levels'] if isinstance(data, dict) else data
    sols = json.load(open(sol_path))
    if len(sols) != len(levels):
        print(f'ERROR: {len(sols)} solutions vs {len(levels)} levels')
        sys.exit(1)
    ok_levels, bad = [], []
    for i, (lv, sol) in enumerate(zip(levels, sols)):
        name = lv.get('name') or f'Level {i + 1}'
        rows = lv['map'] if isinstance(lv.get('map'), list) else lv['map'].split('\n')
        rows = [r.rstrip() for r in rows]
        good, reason, stats = replay(rows, sol)
        if good:
            ok_levels.append({'name': name, 'map': rows,
                              'diff': (stats['pushes'], stats['moves'])})
            print(f'  [{i + 1:3d}] {name}: replay ok '
                  f'({stats["moves"]} moves, {stats["pushes"]} pushes)', flush=True)
        else:
            bad.append((name, reason))
            print(f'  [{i + 1:3d}] {name}: REPLAY FAILED — {reason}', flush=True)
    ok_levels.sort(key=lambda v: v['diff'])
    out = {'levels': [{'name': v['name'], 'map': v['map']} for v in ok_levels]}
    json.dump(out, open(out_path, 'w'), indent=1)
    print(f'\n{len(ok_levels)}/{len(levels)} levels replay-verified -> {out_path}')
    if bad:
        print('FAILED:', bad)
        sys.exit(1)


if __name__ == '__main__':
    main()
