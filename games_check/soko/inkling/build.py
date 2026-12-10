#!/usr/bin/env python3
"""Select 100 verified classic levels and build the self-contained game.

Reads:
  verified_levels.json  - every level with a replay-verified solution and optimal pushes
Writes:
  levels.json           - the selected 100 levels (with metadata + solutions)
  index.html            - the game (self-contained, no external assets)
  report.md             - provenance + verification summary
"""
import json, sys, datetime
from collections import Counter

ALLOC = {
    'microban': 40,
    'microcosmos': 25,
    'sokogen': 30,
    'sasquatch': 3,
    'masSas': 2,
}
BASE_DESC = {
    'microban': 'Microban (David Skinner)',
    'microcosmos': 'Microcosmos (Aymeric du Peloux)',
    'sokogen': 'sokogen (Jacques Duthen)',
    'sasquatch': 'Sasquatch (David Skinner)',
    'masSas': 'Mas Sasquatch (David Skinner)',
    'sasquatch3': 'Sasquatch III (David Skinner)',
}

def main():
    with open('verified_levels.json') as f:
        verified = json.load(f)
    print(f'verified levels: {len(verified)}')

    selected = []
    for col, quota in ALLOC.items():
        pool = [v for v in verified if v['collection_key'] == col]
        pool.sort(key=lambda v: (v['optimal_pushes'], v['number']))
        take = pool[:quota]
        if len(take) < quota:
            print(f'  WARNING: collection {col} only has {len(take)} verified (wanted {quota})', file=sys.stderr)
        selected.extend(take)

    # difficulty order, assign game numbers
    selected.sort(key=lambda v: (v['optimal_pushes'], v['collection_key'], v['number']))
    out = []
    for i, v in enumerate(selected):
        n = i + 1
        desc = BASE_DESC[v['collection_key']]
        out.append({
            'id': v['id'],
            'n': n,
            'name': f"{desc.split(' (')[0]} #{v['number']}",
            'collection': desc.split(' (')[0],
            'collection_key': v['collection_key'],
            'author': v['author'],
            'year': v['year'],
            'rows': v['rows'],
            'number': v['number'],
            'optimal_pushes': v['optimal_pushes'],
            'optimal_moves': v['optimal_moves'],
            'solution': v['solution'],
            'source': v['source'],
        })
    print(f'selected {len(out)} levels')

    with open('levels.json', 'w') as f:
        json.dump(out, f, indent=1)

    tmpl = open('template.html').read()
    if '__LEVELS__' not in tmpl:
        raise SystemExit('template.html missing __LEVELS__ placeholder')
    # do not leak solutions to players through the embedded payload
    payload = [{**lv, 'solution': None} for lv in out]
    html = tmpl.replace('__LEVELS__', json.dumps(payload))
    with open('index.html', 'w') as f:
        f.write(html)

    now = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    dist = Counter(v['collection_key'] for v in out)
    by_source = Counter('internet (joriswit.nl), replay-verified' if v['source'].startswith('internet') else 'solver (A*), replay-verified' for v in out)
    lines = [
        '# Soko 100 — generation report',
        '',
        f'Generated: {now}',
        '',
        '## Provenance',
        '',
        'All levels come from the classic Sokoban level collections archived at',
        'http://www.sneezingtiger.com/sokoban/levels.html (free-distribution terms),',
        'stored in the original machine format (`#` wall · `.` goal · `$` box · `@` player · `*` box on goal · `+` player on goal · space = floor).',
        '',
        '| Collection | Author | Year | Levels in game |',
        '|---|---|---|---|',
    ]
    for col, cnt in sorted(dist.items()):
        author = next(v['author'] for v in out if v['collection_key'] == col)
        year = next(v['year'] for v in out if v['collection_key'] == col)
        title = next(v for v in out if v['collection_key'] == col)['collection']
        lines.append(f'| {title} | {author} | {year} | {cnt} |')
    lines += [
        '',
        f'Total: {len(out)} levels · {by_source.get("internet (joriswit.nl), replay-verified", 0)} internet-solution-verified · {by_source.get("solver (A*), replay-verified", 0)} solver-verified',
        '',
        '## Verification',
        '',
        'Every selected level was checked by replaying its proven solution forward on the map; a level is kept only when every box ends up on a goal (`replay_verify.py`).',
        '',
        '- Microban (40) and Microcosmos (25) solutions come from Joris Wit\'s published solution list\n  (joriswit.nl, Sokoban++), replay-verified against the classic level data.',
        '- sokogen (30), Sasquatch (3) and Mas Sasquatch (2) solutions come from a parallel pushes-only A* solver\n  (`solve_levels.py`), replay-verified.',
        '',
        'Levels whose published solutions failed to replay (e.g. Microcosmos #39, a broken entry in the published list)\n  are excluded; no level is included without a proven solution.',
        '',
        '## Difficulty order',
        '',
        'Levels are sorted by optimal push count (ascending). The in-game star rating:',
        '',
        '- 3 stars = optimal pushes',
        '- 2 stars = ≤ optimal + 30% (min +2)',
        '- 1 star = otherwise',
        '',
        '## Files',
        '',
        '- `index.html` — the game (self-contained).',
        '- `levels.json` — the 100 levels + optimal pushes + solutions.',
        '- `verified_levels.json` — all 278 levels with replay-verified solutions.',
        '- `classic_levels.json` — all 423 classic levels, unmodified.',
        '- `joriswit_solutions.json` — published solutions (unverified until replayed).',
        '- `results.json` — raw A* solver output.',
        '- `build.py` — this script (selection + build).',
        '- `solve_levels.py` / `run_solver.py` — the A* solver and its parallel driver.',
        '- `replay_verify.py` — replays every stored solution forward on the map.',
        '',
    ]
    with open('report.md', 'w') as f:
        f.write('\n'.join(lines))
    print('wrote levels.json, index.html, report.md')

if __name__ == '__main__':
    main()
