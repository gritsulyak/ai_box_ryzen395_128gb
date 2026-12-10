#!/usr/bin/env python3
"""Parallel level generation.

Splits the 108 generated levels (idx 12..119) across worker processes,
each with its own RNG stream.  Merges in level order, removes accidental
duplicate boards (regenerated serially), writes levels.json /
solutions.json / generate_report.txt.
"""
import json
import multiprocessing as mp
import os
import random
import sys
import time

from solver import parse, solve, verify_solution
from tutorials import TUTORIALS
from gen_levels import gen_candidate


def worker(args):
    my_idxs, seed, chunk = args
    rng = random.Random(seed * 100003 + chunk * 7919)
    seen = set()
    out = []
    for idx in my_idxs:
        for relax in range(20):
            ml = max(1, 4 + idx // 8 - relax)
            c = gen_candidate(idx, rng, seen, min_pulls=ml)
            if c is not None:
                out.append((idx, c))
                break
        else:
            raise RuntimeError(f"idx {idx} failed all relaxations")
    return out


def main():
    seed = int(sys.argv[1]) if len(sys.argv) > 1 else 20261209
    nworkers = int(sys.argv[2]) if len(sys.argv) > 2 else 14
    t0 = time.time()

    levels, solutions, seen_sigs = [], {}, set()
    for i, (name, rows) in enumerate(TUTORIALS, 1):
        g = parse(rows)
        res = solve(g)
        assert res is not None and verify_solution(g, res["solution"]), \
            f"tutorial {i} failed"
        seen_sigs.add(tuple(tuple(r) for r in rows))
        levels.append({"id": i, "name": name, "map": rows,
                       "optimal_pushes": res["optimal_pushes"],
                       "optimal_moves": res["optimal_moves"]})
        solutions[str(i)] = {"solution": res["solution"], "verified": True}
    print(f"tutorials done in {time.time()-t0:.1f}s", flush=True)

    idxs = list(range(12, 120))
    chunks = [idxs[i::nworkers] for i in range(nworkers)]
    jobs = [(c, seed, k) for k, c in enumerate(chunks)]

    with mp.get_context("fork").Pool(nworkers) as pool:
        results = pool.map(worker, jobs)
    print(f"workers done in {time.time()-t0:.1f}s", flush=True)

    by_idx = {}
    for res in results:
        for idx, c in res:
            by_idx[idx] = c

    rng2 = random.Random(seed + 777)
    for idx in idxs:
        c = by_idx.get(idx)
        guard = 0
        while True:
            if c is None or tuple(tuple(r) for r in c["rows"]) in seen_sigs:
                guard += 1
                print(f"idx {idx+1}: {'missing' if c is None else 'duplicate'}"
                      f" - regenerating (try {guard})", flush=True)
                for relax in range(20):
                    ml = max(1, 4 + idx // 8 - relax)
                    c = gen_candidate(idx, rng2, seen_sigs, min_pulls=ml)
                    if c is not None:
                        break
                if c is None:
                    sys.exit(f"fatal: idx {idx} ungeneratable")
            else:
                break
        seen_sigs.add(tuple(tuple(r) for r in c["rows"]))
        g2 = parse(c["rows"])
        assert verify_solution(g2, c["solution"]), f"idx {idx} verify failed"
        levels.append({"id": idx + 1, "name": f"Level {idx + 1}",
                       "map": c["rows"], "optimal_pushes": c["pushes"],
                       "optimal_moves": c["moves"]})
        solutions[str(idx + 1)] = {"solution": c["solution"], "verified": True}

    with open("levels.json", "w") as f:
        json.dump({"count": len(levels), "levels": levels}, f, indent=1)
    with open("solutions.json", "w") as f:
        json.dump({"note": "Forward solutions (u/d/l/r). Replaying any "
                           "solution from the matching level map reaches "
                           "the solved state; verified with solver.py "
                           "(A* + forward replay) at generation time.",
                   "levels": solutions}, f, indent=1)

    pushes = [l["optimal_pushes"] for l in levels]
    boxes = [sum(1 for r in l["map"] for ch in r if ch in "$*") for l in levels]
    rep = [f"seed={seed}", f"workers={nworkers}", f"levels={len(levels)}",
           f"optimal_pushes min={min(pushes)} max={max(pushes)} "
           f"avg={sum(pushes)/len(pushes):.1f}",
           f"boxes per level min={min(boxes)} max={max(boxes)}",
           f"elapsed={time.time()-t0:.0f}s",
           "all levels: A* optimal solution found + forward replay OK"]
    with open("generate_report.txt", "w") as f:
        f.write("\n".join(rep) + "\n")
    print("\n".join(rep))


if __name__ == "__main__":
    main()
