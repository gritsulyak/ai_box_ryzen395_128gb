#!/usr/bin/env python3
"""Independent Sokoban solver (BFS) used to verify every shipped level.

Map chars (standard XSB notation):
  # wall, @ player, $ box, . goal, * box on goal, + player on goal, space floor.

Performance: linear cell indices on a wall-padded grid, box sets as bitmasks.
Deadlock pruning (all SOUND — a "solvable" verdict is always trustworthy):
  * recursive freeze deadlock (a box that can provably never move again,
    off-goal => dead; cyclic mutual blocks are treated as frozen, which is
    sound because mutually-blocking boxes can never move),
  * 2x2 box freeze created by a push (dead unless every box in it is on goal).
"None" means provably unsolvable; TimeoutError means the budget was hit.

Usage:
  python3 solver.py verify <levels.json>
"""
import json
import sys
import time
from collections import deque

MAX_STATES = 3_000_000
TIME_LIMIT = 20.0  # seconds per level


class Level:
    def __init__(self, lines):
        rows = [r.rstrip() for r in lines]
        H = len(rows)
        W = max((len(r) for r in rows), default=0)
        # padded grid: 1-cell wall border so neighbour math never goes OOB
        self.H, self.W = H + 2, W + 2
        WP = self.W
        self.wall = [False] * (self.H * self.W)
        self.goal = [False] * (self.H * self.W)
        self.boxes = 0
        self.player = -1
        nbox = ngoal = 0
        for y in range(self.H):  # wall border
            for x in range(self.W):
                if y == 0 or y == self.H - 1 or x == 0 or x == self.W - 1:
                    self.wall[y * WP + x] = True
        for y in range(H):
            row = rows[y]
            for x in range(len(row)):
                c = row[x]
                i = (y + 1) * WP + (x + 1)
                if c == '#':
                    self.wall[i] = True
                elif c == '@':
                    self.player = i
                elif c == '$':
                    self.boxes |= 1 << i
                    nbox += 1
                elif c == '.':
                    self.goal[i] = True
                    ngoal += 1
                elif c == '*':
                    self.boxes |= 1 << i
                    self.goal[i] = True
                    nbox += 1
                    ngoal += 1
                elif c == '+':
                    self.player = i
                    self.goal[i] = True
                    ngoal += 1
        if self.player < 0:
            raise ValueError('no player')
        if nbox == 0:
            raise ValueError('no boxes')
        if nbox != ngoal:
            raise ValueError(f'box/goal mismatch: {nbox} vs {ngoal}')
        # push targets: push_to[i*4+d] = cell a box at i lands on when pushed d
        self.push_to = [-1] * (self.H * self.W * 4)
        for i in range(self.H * self.W):
            for d, (dx, dy) in enumerate(((1, 0), (-1, 0), (0, 1), (0, -1))):
                self.push_to[i * 4 + d] = i + dx + dy * WP
        self.off = (1, -1, WP, -WP)  # move offsets by direction
        # direction order: 0=right 1=left 2=down 3=up
        self.dirs = ((1, 0), (-1, 0), (0, 1), (0, -1))


def solve(lines, max_states=MAX_STATES, time_limit=TIME_LIMIT):
    """A* over push count. Heuristic: multi-source BFS distance from every
    cell to the nearest goal, ignoring other boxes (admissible & consistent
    lower bound on pushes). Returns {'moves','pushes','states','secs'} with a
    real solution, or None if the search space is provably exhausted."""
    import heapq
    lv = Level(lines)
    WP = lv.W
    wall, goal, off = lv.wall, lv.goal, lv.off
    push_to = lv.push_to
    N = lv.H * lv.W
    t0 = time.time()

    # multi-source BFS: dist[i] = min pushes (boxes ignored) to nearest goal
    dist = [-1] * N
    dq = deque()
    for i in range(N):
        if goal[i]:
            dist[i] = 0
            dq.append(i)
    while dq:
        i = dq.popleft()
        di = dist[i] + 1
        for d in range(4):
            j = i + off[d]
            if not wall[j] and dist[j] < 0:
                dist[j] = di
                dq.append(j)

    def has_box(mask, i):
        return (mask >> i) & 1

    def blocked(mask, j, vis):
        """Can a box at j never move out of the way (wall or frozen box)?"""
        if wall[j]:
            return True
        if has_box(mask, j):
            if j in vis:
                return True  # cycle => treat as frozen (sound)
            return frozen(mask, j, vis)
        return False

    def frozen(mask, i, vis):
        """Box at i can never move again."""
        vis.add(i)
        v_imp = blocked(mask, i + WP, vis) and blocked(mask, i - WP, vis)
        if not v_imp:
            return False
        h_imp = blocked(mask, i + 1, vis) and blocked(mask, i - 1, vis)
        return h_imp

    def push_dead(mask, b, nb):
        """mask AFTER the push; box moved b->nb. True if provably dead."""
        if goal[nb]:
            return False
        if frozen(mask, nb, set()):
            return True
        # 2x2 freeze created by this push (quads containing nb)
        for ox, oy in ((0, 0), (-1, 0), (0, -1), (-1, -1)):
            i0 = nb + ox + oy * WP
            quad = (i0, i0 + 1, i0 + WP, i0 + WP + 1)
            if all(has_box(mask, q) for q in quad) and not all(goal[q] for q in quad):
                return True
        return False

    def box_sum_h(mask):
        h = 0
        m = mask
        while m:
            b = (m & -m).bit_length() - 1
            m &= m - 1
            if dist[b] < 0:
                return -1  # a box region without any goal: unsolvable
            h += dist[b]
        return h

    mask0 = lv.boxes
    # win pre-check
    m = mask0
    solved = True
    while m:
        b = (m & -m).bit_length() - 1
        m &= m - 1
        if not goal[b]:
            solved = False
            break
    if solved:
        return {'moves': 0, 'pushes': 0, 'states': 1, 'secs': 0.0}

    h0 = box_sum_h(mask0)
    if h0 < 0:
        return None
    # initial freeze check
    m = mask0
    while m:
        b = (m & -m).bit_length() - 1
        m &= m - 1
        if not goal[b] and frozen(mask0, b, set()):
            return None

    heap = [(h0, 0, lv.player, mask0, 0)]  # f, pushes, player, mask, moves
    best = {(lv.player, mask0): 0}
    expanded = 0
    while heap:
        f, pushes, p, mask, moves = heapq.heappop(heap)
        key = (p, mask)
        if best.get(key, 1 << 30) < pushes:
            continue  # stale entry
        expanded += 1
        for d in range(4):
            np = p + off[d]
            if wall[np]:
                continue
            if has_box(mask, np):
                nb = push_to[np * 4 + d]
                if wall[nb] or has_box(mask, nb) or dist[nb] < 0:
                    continue
                nmask = (mask & ~(1 << np)) | (1 << nb)
                if push_dead(nmask, np, nb):
                    continue
                nkey = (np, nmask)
                npush = pushes + 1
                if best.get(nkey, 1 << 30) <= npush:
                    continue
                # win check
                win = True
                m = nmask
                while m:
                    b = (m & -m).bit_length() - 1
                    m &= m - 1
                    if not goal[b]:
                        win = False
                        break
                if win:
                    return {'moves': moves + 1, 'pushes': npush,
                            'states': expanded, 'secs': round(time.time() - t0, 2)}
                best[nkey] = npush
                nh = (f - pushes) + (dist[nb] - dist[np])  # incremental h
                heapq.heappush(heap, (npush + nh, npush, np, nmask, moves + 1))
            else:
                nkey = (np, mask)
                if best.get(nkey, 1 << 30) <= pushes:
                    continue
                best[nkey] = pushes
                heapq.heappush(heap, (f, pushes, np, mask, moves + 1))
        if expanded % 50000 == 0:
            if expanded > max_states:
                raise TimeoutError('state budget exhausted')
            if time.time() - t0 > time_limit:
                raise TimeoutError('time limit exhausted')
    return None


def verify_file(path, verbose=True):
    data = json.load(open(path))
    levels = data['levels'] if isinstance(data, dict) else data
    results, fails, timeouts = [], [], []
    for i, lv in enumerate(levels):
        name = lv.get('name', f'#{lv.get("id", i + 1)}')
        map_ = lv['map'] if isinstance(lv.get('map'), list) else lv['map'].split('\n')
        map_ = [r.rstrip() for r in map_]
        try:
            r = solve(map_)
        except TimeoutError as e:
            timeouts.append(name)
            if verbose:
                print(f'  [{i + 1}] {name}: TIMEOUT ({e})', flush=True)
            continue
        except Exception as e:
            fails.append((name, str(e)))
            if verbose:
                print(f'  [{i + 1}] {name}: ERROR {e}', flush=True)
            continue
        if r is None:
            fails.append((name, 'unsolvable'))
            if verbose:
                print(f'  [{i + 1}] {name}: UNSOLVABLE', flush=True)
        else:
            results.append({'name': name, **r})
            if verbose:
                print(f'  [{i + 1}] {name}: ok moves={r["moves"]} pushes={r["pushes"]} '
                      f'states={r["states"]} {r["secs"]}s', flush=True)
    print(f'\nverified {len(results)}/{len(levels)} solvable', flush=True)
    if fails:
        print('FAILURES:', fails)
    if timeouts:
        print('TIMEOUTS:', timeouts)
    return results, fails, timeouts


if __name__ == '__main__':
    if len(sys.argv) >= 3 and sys.argv[1] == 'verify':
        verify_file(sys.argv[2])
    else:
        print(__doc__)
