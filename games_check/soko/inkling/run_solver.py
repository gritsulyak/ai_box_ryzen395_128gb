#!/usr/bin/env python3
"""Run the parallel solver over classic_levels.json -> results.json"""
import json, sys, time
from multiprocessing import Pool
import solve_levels as sl

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else 'classic_levels.json'
    out = sys.argv[2] if len(sys.argv) > 2 else 'results.json'
    max_levels = int(sys.argv[3]) if len(sys.argv) > 3 else None
    timeout = float(sys.argv[4]) if len(sys.argv) > 4 else 120.0
    with open(src) as f:
        levels = json.load(f)
    if max_levels:
        levels = levels[:max_levels]
    # per-level cap/timeout via env var is simpler: pass through process()
    original_solve = sl.solve
    def solve_with_budget(grid, timeout=100, node_cap=1_500_000):
        return original_solve(grid, timeout=timeout, node_cap=node_cap)
    sl.solve = solve_with_budget
    args = [(i, lv) for i, lv in enumerate(levels)]
    t0 = time.time()
    with Pool(32) as pool:
        results = pool.map(sl.process, args)
    print(f'done in {time.time()-t0:.1f}s', flush=True)
    with open(out, 'w') as f:
        json.dump(results, f)
    ok = sum(1 for r in results if r.get('solvable'))
    print(f'solved: {ok}/{len(results)}', flush=True)

if __name__ == '__main__':
    main()
