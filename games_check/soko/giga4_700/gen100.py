#!/usr/bin/env python3
"""Generate 100 new unique valid Sokoban levels and append them to LEVELS in sokoban.html."""
import random, re

def pad_rows(rows, width):
    return [r.ljust(width, ' ') for r in rows]

def normalize(rows):
    if not rows:
        return ""
    min_x=min_y=None
    max_x=max_y=0
    for y,r in enumerate(rows):
        for x,c in enumerate(r):
            if c!=' ':
                min_x=x if min_x is None else min(min_x,x)
                max_x=max(max_x,x)
                min_y=y if min_y is None else min(min_y,y)
                max_y=max(max_y,y)
    if min_x is None:
        return ""
    out=[]
    for y in range(min_y,max_y+1):
        out.append(rows[y][min_x:max_x+1])
    return "\n".join(out)

def reflect(rows):
    return [r[::-1] for r in rows]

def rotate(rows):
    h=len(rows); w=len(rows[0]) if rows else 0
    out=[[' ' for _ in range(h)] for _ in range(w)]
    for y in range(h):
        for x in range(w):
            out[x][h-1-y]=rows[y][x]
    return [''.join(r) for r in out]

def all_variants(rows):
    s=set(); cur=rows
    for _ in range(4):
        s.add(normalize(cur)); s.add(normalize(reflect(cur))); cur=rotate(cur)
    return s

def variants_of(rows):
    return all_variants(rows)

def count_level(lv):
    boxes=goals=player=0
    for r in lv:
        for c in r:
            if c=='$': boxes+=1
            elif c=='.' or c=='*': goals+=1
            elif c=='@' or c=='+': player+=1
    return boxes,goals,player

def valid(lv):
    boxes,goals,player=count_level(lv)
    return boxes==goals and player==1 and 1<=boxes<=6 and boxes>=1

def make_room(w,h,n,r):
    rows=[['#']*w for _ in range(h)]
    for y in range(1,h-1):
        for x in range(1,w-1):
            rows[y][x]=' '
    # internal walls
    for _ in range(r.randint(0,3)):
        wx=r.randint(2,w-3); wy=r.randint(2,h-3)
        if rows[wy][wx]==' ':
            rows[wy][wx]='#'
    cells=[(x,y) for y in range(1,h-1) for x in range(1,w-1) if rows[y][x]==' ']
    r.shuffle(cells)
    if len(cells)<2*n+1:
        return None
    for i in range(n):
        rows[cells[i][1]][cells[i][0]]='$'
        rows[cells[i+n][1]][cells[i+n][0]]='.'
    rows[cells[2*n][1]][cells[2*n][0]]='@'
    return [''.join(r) for r in rows]

def make_corridor(w,r):
    h=5
    rows=[['#']*w for _ in range(h)]
    for x in range(1,w-1):
        for y in range(1,4):
            rows[y][x]=' '
    n=min(3,(w-4)//2)
    for i in range(n):
        rows[2][2+i]='$'
        rows[2][w-3-i]='.'
    rows[2][1]='@'
    return [''.join(r) for r in rows]

def make_symmetric(r):
    w=r.choice([9,11,13]); h=r.choice([7,9])
    half=w//2
    rows=[['#']*w for _ in range(h)]
    for y in range(1,h-1):
        for x in range(1,w-1):
            rows[y][x]=' '
    for _ in range(r.randint(1,3)):
        wx=r.randint(2,w-3); wy=r.randint(2,h-3)
        if wx!=half:
            rows[wy][wx]='#'; rows[wy][w-1-wx]='#'
    n=r.randint(2,3)
    placed=0
    cands=[]
    for y in range(1,h-1):
        for x in range(1,half):
            if rows[y][x]==' ' and rows[y][w-1-x]==' ':
                cands.append((x,y))
    r.shuffle(cands)
    for (x,y) in cands[:n]:
        rows[y][x]='$'; rows[y][w-1-x]='.'
    rows[h//2][half]='@'
    return [''.join(r) for r in rows]

def make_corner(r):
    w=r.randint(9,13); h=r.randint(7,10)
    rows=[['#']*w for _ in range(h)]
    for x in range(1,w-1):
        rows[1][x]=' '
    for y in range(1,h-1):
        rows[y][w-2]=' '
    rows[1][2]='$'
    rows[h-2][w-2]='.'
    rows[1][1]='@'
    return [''.join(r) for r in rows]

def make_double_room(r):
    w=r.randint(11,15); h=r.randint(7,9)
    rows=[['#']*w for _ in range(h)]
    for y in range(1,h-1):
        for x in range(1,w//2):
            rows[y][x]=' '
        for x in range(w//2+1,w-1):
            rows[y][x]=' '
    rows[h//2][w//2]=' '; rows[h//2][w//2+1]=' '
    rows[2][2]='$'
    rows[h-3][w-3]='.'
    rows[2][w-3]='@'
    return [''.join(r) for r in rows]

def make_cross(r):
    w=r.choice([11,13,15]); h=r.choice([9,11])
    rows=[['#']*w for _ in range(h)]
    cx=w//2; cy=h//2
    for x in range(1,w-1):
        rows[cy][x]=' '
    for y in range(1,h-1):
        rows[y][cx]=' '
    rows[cy][2]='$'; rows[cy][w-3]='.'
    rows[2][cx]='$'; rows[h-3][cx]='.'
    rows[cy][cx]='@'
    return [''.join(r) for r in rows]

def make_narrow(r):
    w=5; h=r.randint(9,13)
    rows=[['#']*w for _ in range(h)]
    for y in range(1,h-1):
        rows[y][1]=rows[y][2]=rows[y][3]=' '
    n=min(3,h-6)
    for i in range(n):
        rows[2+i*2][2]='$'
        rows[h-3-i*2][2]='.'
    rows[1][2]='@'
    return [''.join(r) for r in rows]

def make_diamond(r):
    size=r.choice([7,9])
    rows=[]
    mid=size//2
    for y in range(size):
        row=[]
        for x in range(size):
            if abs(x-mid)+abs(y-mid)<=mid+1:
                row.append(' ')
            else:
                row.append('#')
        rows.append(row)
    for x in range(size):
        rows[0][x]='#'; rows[size-1][x]='#'
    for y in range(size):
        rows[y][0]='#'; rows[y][size-1]='#'
    rows[mid-1][mid-1]='$'
    rows[mid+1][mid+1]='.'
    rows[mid][mid]='@'
    return [''.join(r) for r in rows]

def make_deadlock_free(w,h,n,r):
    rows=[['#']*w for _ in range(h)]
    for y in range(1,h-1):
        for x in range(1,w-1):
            rows[y][x]=' '
    cells=[(x,y) for y in range(1,h-1) for x in range(1,w-1)]
    r.shuffle(cells)
    if len(cells)<2*n+1:
        return None
    for i in range(n):
        rows[cells[i][1]][cells[i][0]]='$'
        rows[cells[i+n][1]][cells[i+n][0]]='.'
    rows[cells[2*n][1]][cells[2*n][0]]='@'
    return [''.join(r) for r in rows]

def make_ladder(r):
    """Vertical stack of small platforms."""
    w=7; h=r.randint(9,13)
    rows=[['#']*w for _ in range(h)]
    for y in range(1,h-1):
        for x in range(1,w-1):
            rows[y][x]=' '
    # add staggered walls
    for y in range(2,h-2,2):
        rows[y][3]='#'
    n=min(3,h-6)
    positions=[(x,y) for y in range(1,h-1) for x in range(1,w-1) if rows[y][x]==' ']
    r.shuffle(positions)
    if len(positions)<2*n+1:
        return None
    for i in range(n):
        rows[positions[i][1]][positions[i][0]]='$'
        rows[positions[i+n][1]][positions[i+n][0]]='.'
    rows[positions[2*n][1]][positions[2*n][0]]='@'
    return [''.join(r) for r in rows]

def make_ring(r):
    """Donut/ring shape."""
    w=r.choice([11,13]); h=r.choice([9,11])
    rows=[['#']*w for _ in range(h)]
    for y in range(1,h-1):
        for x in range(1,w-1):
            rows[y][x]=' '
    # inner block of walls
    iy1,iy2=h//2-1,h//2+1
    ix1,ix2=w//2-1,w//2+1
    for y in range(iy1,iy2+1):
        for x in range(ix1,ix2+1):
            rows[y][x]='#'
    cells=[(x,y) for y in range(1,h-1) for x in range(1,w-1) if rows[y][x]==' ']
    r.shuffle(cells)
    n=r.randint(2,3)
    if len(cells)<2*n+1:
        return None
    for i in range(n):
        rows[cells[i][1]][cells[i][0]]='$'
        rows[cells[i+n][1]][cells[i+n][0]]='.'
    rows[cells[2*n][1]][cells[2*n][0]]='@'
    return [''.join(r) for r in rows]

def make_zigzag(r):
    w=r.randint(9,12); h=r.randint(7,9)
    rows=[['#']*w for _ in range(h)]
    # zigzag horizontal corridors
    for i in range(h):
        rows[i][:] = ['#']*w
    for y in range(1,h-1):
        if y%2==1:
            for x in range(1,w-1):
                rows[y][x]=' '
        else:
            for x in range(2,w-2):
                rows[y][x]=' '
    cells=[(x,y) for y in range(1,h-1) for x in range(1,w-1) if rows[y][x]==' ']
    r.shuffle(cells)
    n=r.randint(2,3)
    if len(cells)<2*n+1:
        return None
    for i in range(n):
        rows[cells[i][1]][cells[i][0]]='$'
        rows[cells[i+n][1]][cells[i+n][0]]='.'
    rows[cells[2*n][1]][cells[2*n][0]]='@'
    return [''.join(r) for r in rows]

GENERATORS = [make_room, make_corridor, make_symmetric, make_corner, make_double_room,
              make_cross, make_narrow, make_diamond, make_deadlock_free, make_ladder,
              make_ring, make_zigzag]

def gen_one(r):
    gen=r.choice(GENERATORS)
    if gen==make_room:
        return make_room(r.choice([7,9,11]), r.choice([7,9]), r.randint(2,4), r)
    if gen==make_deadlock_free:
        return make_deadlock_free(r.choice([7,9,11]), r.choice([7,9,11]), r.randint(2,4), r)
    if gen==make_corridor:
        return make_corridor(r.randint(7,13), r)
    return gen(r)

def main():
    html=open('sokoban.html').read()
    m=re.search(r'var LEVELS = (\[.*?\]);', html, re.DOTALL)
    if not m:
        print("Could not find LEVELS array"); return
    existing_str=m.group(1)
    # parse existing level arrays
    existing_levels=[]
    # find top-level arrays by scanning
    blocks=re.findall(r'(?<!\])(\[(?:"[^"]*",?\s*)+\])\s*(?=,|$)', existing_str)
    for b in blocks:
        rows=re.findall(r'"([^"]*)"', b)
        if rows:
            existing_levels.append(rows)
    print("existing levels:", len(existing_levels))

    seen=set()
    for lv in existing_levels:
        for v in all_variants(lv):
            seen.add(v)

    new_levels=[]
    attempts=0
    r=random.Random(12345)
    while len(new_levels)<100 and attempts<200000:
        attempts+=1
        seed=r.randint(1,1000000)
        rr=random.Random(seed)
        try:
            lv=gen_one(rr)
        except Exception:
            continue
        if not lv or len(lv)<3:
            continue
        if not valid(lv):
            continue
        variants=all_variants(lv)
        if any(v in seen for v in variants):
            continue
        for v in variants:
            seen.add(v)
        new_levels.append(lv)
        if len(new_levels)%20==0:
            print("  generated", len(new_levels))

    print("total new levels:", len(new_levels))
    if len(new_levels)<100:
        print("WARNING: only", len(new_levels))

    new_js=[]
    for lv in new_levels:
        rows=', '.join(f'"{r}"' for r in lv)
        new_js.append('['+rows+']')

    body=existing_str.rstrip()
    if body.endswith('];'):
        body=body[:-2]
    elif body.endswith(']'):
        body=body[:-1]
    if not body.rstrip().endswith(','):
        body+=','
    body+='\n' + ',\n'.join(new_js) + '\n];'

    new_html=html.replace('var LEVELS = '+existing_str, 'var LEVELS = '+body, 1)
    open('sokoban.html','w').write(new_html)
    print("Updated sokoban.html")

    # verify
    m2=re.search(r'var LEVELS = (\[.*?\]);', open('sokoban.html').read(), re.DOTALL)
    cnt=0
    txt=m2.group(1)
    # count level arrays by tracking bracket depth of top-level [...]
    depth=0; start=None; blocks=[]
    for i,ch in enumerate(txt):
        if ch=='[':
            if depth==0:
                start=i
            depth+=1
        elif ch==']':
            depth-=1
            if depth==0 and start is not None:
                blocks.append(txt[start:i+1]); start=None
    print("total levels now:", len(blocks))

if __name__=='__main__':
    main()
