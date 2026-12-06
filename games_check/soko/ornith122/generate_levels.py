#!/usr/bin/env python3
"""Build the level set from David W. Skinner's freely distributable sets.

This is a thin, reproducible pipeline wrapper around the parallel Go solver
(``solver/sokosolver``), which does all the heavy lifting:

  fetch    download the .sok collections (cached in sources/raw)
  import   parse them into a candidate pool (sources/pool.json)
  solve    find exact minimal pushes + minimal moves for every candidate
           (parallel A*; results are cached back into the pool, so re-running
           this script resumes where it left off)
  select   pick the longest chain whose required pushes AND moves strictly
           increase from one level to the next, never repeating a layout
           (under all 8 symmetries) or a near-duplicate room
  verify   re-solve the finished set and check every invariant
  build    regenerate index.html from levels.json

Skinner's licence: "These sets may be freely distributed provided they remain
properly credited."  Every sourced level keeps its author/source metadata and
the game shows the credit line.

Usage:
    python3 generate_levels.py                # full pipeline (slow first run)
    python3 generate_levels.py --build-only   # just rebuild index.html
    python3 generate_levels.py --skip-solve   # reuse solved pool
"""
import argparse
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SOLVER = os.path.join(HERE, "solver", "sokosolver")
POOL = os.path.join(HERE, "sources", "pool.json")
RAW = os.path.join(HERE, "sources", "raw")
LEVELS = os.path.join(HERE, "levels.json")


def run(args):
    print("+", " ".join(args), flush=True)
    subprocess.run(args, check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workers", type=int, default=os.cpu_count() or 4,
                    help="parallel solver workers (default: all cores)")
    ap.add_argument("--timeout", default="20s", help="stage-1 per-level timeout")
    ap.add_argument("--limit", type=int, default=2_000_000,
                    help="stage-1 per-level state limit")
    ap.add_argument("--big-timeout", default="3m",
                    help="stage-2 timeout for levels that exceed stage 1")
    ap.add_argument("--big-limit", type=int, default=100_000_000,
                    help="stage-2 per-level state limit")
    ap.add_argument("--per-push", type=int, default=3,
                    help="full-solve this many levels per distinct push count")
    ap.add_argument("--skip-fetch", action="store_true")
    ap.add_argument("--skip-import", action="store_true")
    ap.add_argument("--skip-survey", action="store_true",
                    help="skip the push-only survey (reuse existing pool metrics)")
    ap.add_argument("--skip-solve", action="store_true",
                    help="skip full push+move solving of the shortlist")
    ap.add_argument("--skip-select", action="store_true")
    ap.add_argument("--skip-verify", action="store_true")
    ap.add_argument("--build-only", action="store_true",
                    help="only regenerate index.html from levels.json")
    args = ap.parse_args()

    if not os.path.exists(SOLVER):
        sys.exit("error: %s is missing; build it with: cd solver && go build -o sokosolver ." % SOLVER)

    shortlist = os.path.join(HERE, "sources", "shortlist.json")

    if not args.build_only:
        if not args.skip_fetch:
            run([SOLVER, "fetch", "-dir", RAW])
        if not args.skip_import:
            run([SOLVER, "import", "-dir", RAW, "-out", POOL])
        if not args.skip_survey:
            # Minimal pushes are cheap; survey a broad pool first so that the
            # expensive exact-move search only runs on a small shortlist.
            run([SOLVER, "solve", "-in", POOL, "-mode", "push",
                 "-workers", str(args.workers),
                 "-timeout", args.timeout, "-limit", str(args.limit),
                 "-max-boxes", "40", "-max-w", "40", "-max-h", "32"])
        run([SOLVER, "shortlist", "-in", POOL, "-out", shortlist,
             "-per-push", str(args.per_push)])
        if not args.skip_solve:
            run([SOLVER, "solve", "-in", shortlist,
                 "-workers", str(args.workers),
                 "-timeout", args.timeout, "-limit", str(args.limit)])
        if not args.skip_select:
            run([SOLVER, "select", "-pool", shortlist, "-levels", LEVELS])
        if not args.skip_verify:
            run([SOLVER, "verify", "-levels", LEVELS, "-keep", "10"])

    run([sys.executable, os.path.join(HERE, "build_game.py")])


if __name__ == "__main__":
    main()
