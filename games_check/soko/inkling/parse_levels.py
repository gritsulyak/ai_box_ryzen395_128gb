#!/usr/bin/env python3
"""Parse classic Sokoban level collections from sneezingtiger.com text pages."""
import re, json, sys

def strip_html(text):
    return re.sub(r'<[^>]+>', ' ', text)

def parse_file(path, source_name):
    raw = open(path, 'r', errors='replace').read()
    # work only inside <pre> blocks if present
    pre = re.findall(r'<pre[^>]*>(.*?)</pre>', raw, re.S | re.I)
    if pre:
        body = '\n'.join(pre)
    else:
        body = strip_html(raw)
    lines = body.split('\n')
    levels = []  # (num, grid_rows, title)
    cur_num = None
    cur_grid = []
    cur_title = None

    def flush():
        nonlocal cur_num, cur_grid, cur_title
        if cur_num is not None:
            # drop title and metadata lines, keep grid rows
            rows = []
            for ln in cur_grid:
                s = ln.rstrip()
                if s.strip() == '':
                    continue
                st = s.strip()
                if st.startswith(';') or st.startswith('"') or st.startswith("'"):
                    # metadata or quoted title line
                    if st.startswith("'") or st.startswith('"'):
                        cur_title = st.strip("'\"")
                    continue
                # skip lines that look like metadata markers like "; 7/33  A 0:15"
                rows.append(s)
            # title might be "'...'" captured; if no title captured, maybe a line
            # like "'MICROCOSMOS 01'" was stored — kept in cur_title
            rows = [r for r in rows]
            # drop fully-empty rows at beginning/end
            while rows and rows[0].strip() == '':
                rows.pop(0)
            while rows and rows[-1].strip() == '':
                rows.pop()
            if rows:
                levels.append({
                    'number': cur_num,
                    'source': source_name,
                    'title': cur_title,
                    'rows': rows,
                })
        cur_num = None
        cur_grid = []
        cur_title = None

    for ln in lines:
        m = re.match(r'^\s*Level\s+(\d+)\s*$', ln)
        if m:
            flush()
            cur_num = int(m.group(1))
            cur_grid = []
            cur_title = None
            continue
        if cur_num is not None:
            cur_grid.append(ln)
    flush()
    return levels


def main():
    files = [
        ('sasquatch_text.html', 'Sasquatch (David Skinner, 1999)'),
        ('masSas_text.html', 'Mas Sasquatch (David Skinner, 1999)'),
        ('microban_text.html', 'Microban (David Skinner, 2000)'),
        ('microcosmos_text.html', 'Microcosmos (Aymeric du Peloux, 2000)'),
        ('sokogen_text.html', 'sokogen (Jacques Duthen, 1999)'),
        ('sasquatch3_text.html', 'Sasquatch III (David Skinner, 2000)'),
    ]
    all_levels = []
    for path, src in files:
        try:
            lv = parse_file(path, src)
        except Exception as e:
            print(f'ERROR parsing {path}: {e}', file=sys.stderr)
            continue
        print(f'{path}: {len(lv)} levels')
        for l in lv:
            l['source_short'] = src.split(' ')[0]
            all_levels.append(l)
    with open('parsed_levels.json', 'w') as f:
        json.dump(all_levels, f, indent=1)
    print(f'total: {len(all_levels)}')


if __name__ == '__main__':
    main()
