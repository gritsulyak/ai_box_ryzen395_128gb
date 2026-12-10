#!/usr/bin/env python3
"""Extract the game <script> from index.html for gjs smoke testing,
and write a name->solution map for replay tests."""
import json
import re

html = open('index.html').read()
m = re.search(r'<script>(.*)</script>', html, re.S)
assert m, 'no script block'
src = m.group(1).replace('"use strict";', '', 1)  # keep var leakage in indirect eval
open('game_extract.js', 'w').write(src)

# solutions keyed by level name (from the verified pool order)
sols = json.load(open('../ornith122/_solutions.json'))
pool = json.load(open('levels_verified.json'))['levels']
assert len(pool) == len(sols)
# names are unique? verify_pool kept names; map name->sol via original pool order
orig = json.load(open('../ornith122/levels.json'))['levels']
orig_sols = dict(zip([l.get('name') or str(i) for i, l in enumerate(orig)], sols))
out = [{'name': lv['name'], 'sol': orig_sols.get(lv['name'], '')} for lv in pool]
missing = [o['name'] for o in out if not o['sol']]
json.dump(out, open('solutions_for_test.json', 'w'))
print(f'extracted {len(src)} chars of JS; {len(out)} solutions'
      + (f' MISSING: {missing}' if missing else ''))
