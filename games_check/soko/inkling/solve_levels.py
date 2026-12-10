#!/usr/bin/env python3
"""Parallel A* solver for classic Sokoban levels (from sneezingtiger.com classic sets).

For each level it computes:
  - solvable (bool)
  - optimal pushes
  - a replayed forward solution (move sequence) + move count

Approach: pushes-only A* over (boxes, player) states.
Heuristic: sum of Manhattan distance from each box to nearest goal (admissible).
"""
import json, heapq, sys, time, math
from multiprocessing import Pool

def parse_level(rows):
    h = len(rows)
    w = max(len(r) for r in rows)
    walls, goals, boxes = set(), set(), set()
    player = None
    for y, row in enumerate(rows):
        for x, c in enumerate(row.ljust(w)):
            if c == '#':
                walls.add((x, y))
            elif c == '.':
                goals.add((x, y))
            elif c == '$':
                boxes.add((x, y))
            elif c == '*':
                boxes.add((x, y)); goals.add((x, y))
            elif c == '+':
                goals.add((x, y)); player = (x, y)
            elif c == '@':
                player = (x, y)
    assert player is not None, 'no player'
    return {'w': w, 'h': h, 'walls': frozenset(walls), 'goals': frozenset(goals),
            'boxes0': frozenset(boxes), 'player0': player}

def dead_corner(box, walls, goals):
    x, y = box
    if box in goals:
        return False
    horiz = (x - 1, y) in walls and (x + 1, y) in walls
    vert = (x, y - 1) in walls and (x, y + 1) in walls
    return horiz and vert

def heuristic(boxes, goals):
    gl = list(goals)
    total = 0
    for bx, by in boxes:
        best = None
        for gx, gy in gl:
            d = abs(bx - gx) + abs(by - gy)
            if best is None or d < best:
                best = d
        total += best
    return total

def bfs_reachable(grid, boxes, player):
    """All cells the player can reach (excluding box cells and walls)."""
    walls, goals = grid['walls'], grid['goals']
    w, h = grid['w'], grid['h']
    seen = {player}
    frontier = [player]
    while frontier:
        x, y = frontier.pop()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if nx < 0 or ny < 0 or nx >= w or ny >= h:
                continue
            if (nx, ny) in walls or (nx, ny) in boxes:
                continue
            if (nx, ny) in seen:
                continue
            seen.add((nx, ny))
            frontier.append((nx, ny))
    return seen

def solve(grid, timeout=90, node_cap=800000):
    walls = grid['walls']; goals = grid['goals']; boxes0 = grid['boxes0']; p0 = grid['player0']
    w, h = grid['w'], grid['h']
    if not boxes0:
        return {'solvable': True, 'pushes': 0, 'moves': 0, 'solution': ''}
    for b in boxes0:
        if dead_corner(b, walls, goals):
            return {'solvable': False, 'reason': 'corner'}

    start_boxes = tuple(sorted(boxes0))
    start_state = (p0[0], p0[1], start_boxes)
    heap = [(heuristic(boxes0, goals), 0, start_state)]
    best = {start_state: 0}
    heap_pushes = {start_state: 0}
    parent = {}
    nodes = 0
    t0 = time.time()

    while heap:
        f, heap_cost, state = heapq.heappop(heap)
        px, py, bx = state
        boxes = set(bx)
        pushes_so_far = best.get(state, 0)
        # stale heap entry (a better path to this state was found later)
        if heap_pushes.get(state, float('inf')) > pushes_so_far:
            continue
        if time.time() - t0 > timeout:
            return {'solvable': False, 'reason': 'timeout', 'nodes': nodes}
        if nodes > node_cap:
            return {'solvable': False, 'reason': 'cap', 'nodes': nodes}
        nodes += 1

        if all(b in goals for b in boxes):
            # found optimal pushes; reconstruct
            seq = []
            cur = state
            pushes = 0
            while parent.get(cur) is not None:
                prev, push_info = parent[cur]
                seq.append(push_info)
                pushes += 1
                cur = prev
            seq.reverse()
            moves, solution = expand_solution(grid, start_boxes, seq, p0)
            return {'solvable': True, 'pushes': pushes, 'moves': moves,
                    'solution': solution, 'nodes': nodes}

        # walkable player cells (excluding boxes)
        reachable = bfs_reachable(grid, boxes, (px, py))
        cur_h = heuristic(boxes, goals)
        for box in boxes:
            bx_, by_ = box
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                # push side = opposite direction
                side = (bx_ - dx, by_ - dy)
                if side not in reachable:
                    continue
                beyond = (bx_ + dx, by_ + dy)
                if beyond[0] < 0 or beyond[1] < 0 or beyond[0] >= w or beyond[1] >= h:
                    continue
                if beyond in walls:
                    continue
                if beyond in boxes:
                    continue
                new_boxes = frozenset((boxes - {box}) | {beyond})
                if dead_corner(beyond, walls, goals):
                    continue
                # new player pos = box's old cell
                new_state = (box[0], box[1], tuple(sorted(new_boxes)))
                old = best.get(new_state, float('inf'))
                new_pushes = pushes_so_far + 1
                if new_pushes < old:
                    best[new_state] = new_pushes
                    heap_pushes[new_state] = new_pushes
                    parent[new_state] = (state, (box[0], box[1], dx, dy))
                    new_f = heuristic(new_boxes, goals) + new_pushes
                    heapq.heappush(heap, (new_f, new_pushes, new_state))
    return {'solvable': False, 'reason': 'no-solution', 'nodes': nodes}

def expand_solution(grid, boxes0, push_seq, player0):
    """Replay push sequence: walk, push, walk, push...
    Returns (moves, solution string)."""
    walls = grid['walls']; boxes = set(boxes0); player = player0
    moves_seq = []
    for bx, by, dx, dy in push_seq:
        # walk to push side
        side = (bx - dx, by - dy)
        walk = shortest_path(grid, boxes, player, side)
        moves_seq.append(walk)
        # push move
        moves_seq.append('R' if dx == 1 else 'L' if dx == -1 else 'D' if dy == 1 else 'U')
        # update
        player = (bx, by)
        new_box = (bx + dx, by + dy)
        boxes = (boxes - {(bx, by)}) | {new_box}
    moves = ''.join(moves_seq)
    return len(moves), moves

def shortest_path(grid, boxes, start, goal):
    """BFS shortest path from player to goal cell (not through boxes)."""
    walls = grid['walls']
    w, h = grid['w'], grid['h']
    if start == goal:
        return ''
    seen = {start}
    from collections import deque
    queue = deque([(start, '')])
    while queue:
        (x, y), path = queue.popleft()
        for d, (dx, dy) in (('R', (1, 0)), ('L', (-1, 0)), ('D', (0, 1)), ('U', (0, -1))):
            nx, ny = x + dx, y + dy
            if nx < 0 or ny < 0 or nx >= w or ny >= h:
                continue
            if (nx, ny) in walls or (nx, ny) in boxes:
                continue
            if (nx, ny) == goal:
                return path + d
            if (nx, ny) in seen:
                continue
            seen.add((nx, ny))
            queue.append(((nx, ny), path + d))
    return ''  # unreachable (shouldn't happen)

def process(args):
    idx, level = args
    grid = parse_level(level['rows'])
    try:
        res = solve(grid)
    except Exception as e:
        res = {'solvable': False, 'reason': f'error: {e}'}
    res['id'] = idx
    res['level_number'] = level['number']
    res['collection'] = level['collection']
    return res

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else 'classic_levels.json'
    out = sys.argv[2] if len(sys.argv) > 2 else 'results.json'
    max_levels = int(sys.argv[3]) if len(sys.argv) > 3 else None
    with open(src) as f:
        levels = json.load(f)
    if max_levels:
        levels = levels[:max_levels]
    args = [(i, lv) for i, lv in enumerate(levels)]
    t0 = time.time()
    with Pool(32) as pool:
        results = pool.map(process, args)
    print(f'done in {time.time()-t0:.1f}s')
    with open(out, 'w') as f:
        json.dump(results, f)
    ok = sum(1 for r in results if r.get('solvable'))
    print(f'solved: {ok}/{len(results)}')

if __name__ == '__main__':
    main()
