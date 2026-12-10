#!/usr/bin/env python3
"""Independent verification: replay each recorded solution forward on the map.

Reads levels.json; for every level, applies the stored solution string using
plain move rules and checks that the final state has all boxes on goals.
"""
import json, sys

def parse(rows):
    h = len(rows); w = max(len(r) for r in rows)
    walls, goals, boxes = set(), set(), set()
    player = None
    for y, row in enumerate(rows):
        for x, c in enumerate(row.ljust(w)):
            if c == '#': walls.add((x, y))
            elif c == '.': goals.add((x, y))
            elif c == '$': boxes.add((x, y))
            elif c == '*': boxes.add((x, y)); goals.add((x, y))
            elif c == '+': goals.add((x, y)); player = (x, y)
            elif c == '@': player = (x, y)
    return walls, goals, boxes, player

def replay(rows, solution):
    walls, goals, boxes, player = parse(rows)
    bx = set(boxes); p = player
    moves = 0
    for ch in solution:
        ch = ch.upper()
        dx, dy = {'L': (-1, 0), 'R': (1, 0), 'U': (0, -1), 'D': (0, 1)}[ch]
        nx, ny = p[0] + dx, p[1] + dy
        if (nx, ny) in walls:
            return None, ('blocked by wall' + f' at move {moves} ({ch})')
        if (nx, ny) in bx:
            bx2, by2 = nx + dx, ny + dy
            if (bx2, by2) in walls or (bx2, by2) in bx:
                return None, f'box blocked at move {moves} ({ch})'
            bx = (bx - {(nx, ny)}) | {(bx2, by2)}
        p = (nx, ny)
        moves += 1
    if all(b in goals for b in bx):
        return moves, None
    return None, 'not solved at end of solution'

def main():
    levels = json.load(open('levels.json'))
    ok = 0
    fails = []
    for lv in levels:
        sol = lv.get('solution')
        if not sol:
            fails.append((lv['id'], 'no solution stored'))
            continue
        moves, err = replay(lv['rows'], sol)
        if err:
            fails.append((lv['id'], err))
        else:
            ok += 1
    print(f'replayed OK: {ok}/{len(levels)}')
    for fid, err in fails:
        print(f'  FAIL {fid}: {err}')
    sys.exit(0 if not fails else 1)

if __name__ == '__main__':
    main()
