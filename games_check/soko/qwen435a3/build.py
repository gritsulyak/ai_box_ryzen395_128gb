#!/usr/bin/env python3
"""Build index.html: embed the replay-verified level pool into template.html.

Levels come from levels_verified.json (produced by verify_pool.py, which
replays a winning move sequence for every level on the actual map — a
constructive proof of solvability). Falls back to verifying the raw pool
with the A* solver if that file is missing.

Usage: python3 build.py
"""
import json
import os
import sys

TEMPLATE = 'template.html'
OUT = 'index.html'
MARKER = 'var LEVELS = [];'


def load_verified():
    if os.path.exists('levels_verified.json'):
        data = json.load(open('levels_verified.json'))
        levels = data['levels'] if isinstance(data, dict) else data
        return [{'name': lv['name'], 'map': lv['map']} for lv in levels], 'replay-verified pool'
    # fallback: verify raw pool with the A* solver
    from solver import solve
    data = json.load(open('../ornith122/levels.json'))
    pool = data['levels'] if isinstance(data, dict) else data
    out = []
    for i, lv in enumerate(pool):
        rows = [r.rstrip() for r in (lv['map'] if isinstance(lv.get('map'), list)
                                     else lv['map'].split('\n'))]
        try:
            r = solve(rows)
        except Exception:
            continue
        if r:
            out.append({'name': lv.get('name') or f'Level {i + 1}', 'map': rows,
                        'diff': (r['pushes'], r['moves'])})
    out.sort(key=lambda v: v['diff'])
    return [{'name': v['name'], 'map': v['map']} for v in out], 'A*-verified pool'


def main():
    levels, source = load_verified()
    if not levels:
        print('ERROR: no verified levels!')
        sys.exit(1)
    tpl = open(TEMPLATE).read()
    if MARKER not in tpl:
        print(f'ERROR: marker {MARKER!r} not found in {TEMPLATE}')
        sys.exit(1)
    payload = json.dumps(levels, separators=(',', ':'))
    out = tpl.replace(MARKER, 'var LEVELS = ' + payload + ';')
    open(OUT, 'w').write(out)
    print(f'wrote {OUT}: {len(levels)} levels ({source}), {len(out) // 1024} KiB')


if __name__ == '__main__':
    main()
