#!/usr/bin/env python3
"""Validate sprite grids in template.html: every row in a sprite must have
the same width, and chars must be defined in the palette (or '.')."""
import re
import sys

html = open('template.html').read()

# find SPR.x = spr([ ... ], { ... }); blocks
pat = re.compile(r'SPR\.(\w+)\s*=\s*spr\(\[(.*?)\],\s*\{(.*?)\}\);', re.S)
found = 0
bad = 0
for m in pat.finditer(html):
    name, rows_src, pal_src = m.groups()
    found += 1
    rows = re.findall(r'"([^"]*)"', rows_src)
    widths = {len(r) for r in rows}
    pals = set(re.findall(r'([A-Za-z]):"', pal_src))
    chars = set()
    for r in rows:
        chars |= set(r)
    chars.discard('.')
    missing = chars - pals
    status = 'OK'
    if len(widths) != 1:
        status = f'BAD widths={sorted(widths)}'
        bad += 1
    elif missing:
        status = f'BAD missing palette chars: {sorted(missing)}'
        bad += 1
    print(f'{name:10s} {len(rows)} rows x {max(widths) if widths else 0} cols  {status}')

# also heart sprite is defined via SPR.heart = spr([...]) - covered by same pattern
print(f'\n{found} sprites checked, {bad} bad')
sys.exit(1 if bad else 0)
