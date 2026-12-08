#!/usr/bin/env python3
"""Generate a fresh, fully-solvable, complexity-sorted LEVELS array for sokoban.html.

This replaces the old naive random-placement generator (which produced many
unsolvable levels). The new generator uses reverse-pull scrambling from a
solved state, so every level is solvable by construction; an independent BFS
solver is used as a backstop filter. Levels are deduped across rotations /
reflections and sorted by increasing complexity, where complexity =
direction_changes + moves + 2*pushes measured on a real solution path.
"""
import random, re, json, os
from collections import deque

DIRS=[(1,0),(-1,0),(0,1),(0,-1)]

def shape_of(rows):
    W=max(len(r) for r in rows)
    return [''.join(ch if ch in '#.@$' else ' ' for ch in r.ljust(W,' ')) for r in rows]

def normalize(rows):
    if not rows: return ""
    min_x=min_y=None;max_x=max_y=0
    for y,r in enumerate(rows):
        for x,c in enumerate(r):
            if c!=' ':
                min_x=x if min_x is None else min(min_x,x);max_x=max(max_x,x)
                min_y=y if min_y is None else min(min_y,y);max_y=max(max_y,y)
    if min_x is None:return ""
    return "\n".join(rows[y][min_x:max_x+1] for y in range(min_y,max_y+1))
def reflect(rows):return [r[::-1] for r in rows]
def rotate(rows):
    h=len(rows);w=len(rows[0]) if rows else 0
    out=[[' ' for _ in range(h)] for _ in range(w)]
    for y in range(h):
        for x in range(w):out[x][h-1-y]=rows[y][x]
    return [''.join(r) for r in out]
def all_variants(rows):
    s=set();cur=rows
    for _ in range(4):
        s.add(normalize(cur));s.add(normalize(reflect(cur)));cur=rotate(cur)
    return s

def fmt(lv):
    return '[' + ', '.join(f'"{r}"' for r in lv) + ']'

def parse(lv):
    walls=set();boxes=set();goals=set();player=None
    for y,r in enumerate(lv):
        for x,c in enumerate(r):
            if c=='#':walls.add((x,y))
            elif c=='$':boxes.add((x,y))
            elif c=='.':goals.add((x,y))
            elif c=='@':player=(x,y)
            elif c=='*':boxes.add((x,y));goals.add((x,y))
            elif c=='+':goals.add((x,y));player=(x,y)
    return walls,boxes,goals,player

def is_corner(b,walls):
    x,y=b
    return ((x+1,y) in walls or (x-1,y) in walls) and ((x,y+1) in walls or (x,y-1) in walls)

def reach(p,boxes,walls):
    seen={p};dq=deque([p]);D=[(1,0),(-1,0),(0,1),(0,-1)]
    while dq:
        x,y=dq.popleft()
        for dx,dy in D:
            nx,ny=x+dx,y+dy
            if (nx,ny) in walls or (nx,ny) in boxes:continue
            if (nx,ny) in seen:continue
            seen.add((nx,ny));dq.append((nx,ny))
    return seen

def is_solvable(lv,limit=600000):
    walls,boxes,goals,player=parse(lv)
    if not boxes:return True
    for b in boxes:
        if b not in goals and is_corner(b,walls):return False
    start=(player,frozenset(boxes));seen={start};dq=deque([start]);found=False
    while dq:
        st=dq.popleft();p,b=st
        if all(x in goals for x in b):found=True;break
        if len(seen)>limit:break
        fr=reach(p,b,walls)
        for box in b:
            for dx,dy in DIRS:
                px2,py2=box[0]-dx,box[1]-dy
                if (px2,py2) not in fr:continue
                bx2,by2=box[0]+dx,box[1]+dy
                if (bx2,by2) in walls or (bx2,by2) in b:continue
                if (bx2,by2) not in goals and is_corner((bx2,by2),walls):continue
                nb=set(b);nb.remove(box);nb.add((bx2,by2))
                st2=((box[0],box[1]),frozenset(nb))
                if st2 in seen:continue
                seen.add(st2);dq.append(st2)
        for dx,dy in DIRS:
            nx,ny=p[0]+dx,p[1]+dy
            if (nx,ny) in walls or (nx,ny) in b:continue
            st2=((nx,ny),b)
            if st2 in seen:continue
            seen.add(st2);dq.append(st2)
    return found

def connectivity_ok(rows):
    if not rows:return False
    w=len(rows[0]);h=len(rows)
    walls=set((x,y) for y in range(h) for x in range(w) if rows[y][x]=='#')
    floor=[(x,y) for y in range(h) for x in range(w) if rows[y][x]==' ']
    if not floor:return False
    seen={floor[0]};dq=deque([floor[0]])
    while dq:
        x,y=dq.popleft()
        for dx,dy in DIRS:
            nx,ny=x+dx,y+dy
            if 0<=nx<w and 0<=ny<h and (nx,ny) not in walls and (nx,ny) not in seen:
                seen.add((nx,ny));dq.append((nx,ny))
    return len(seen)==len(floor)

def open_room(w,h,r):
    rows=[['#']*w for _ in range(h)]
    for y in range(1,h-1):
        for x in range(1,w-1):rows[y][x]=' '
    for _ in range(r.randint(0,2)):
        wx=r.randint(2,w-3);wy=r.randint(2,h-3)
        if rows[wy][wx]==' ':
            rows[wy][wx]='#'
            if not connectivity_ok(rows):rows[wy][wx]=' '
    if not connectivity_ok(rows):return open_room(w,h,r)
    return rows

def l_room(r):
    w=r.randint(9,13);h=r.randint(7,10)
    rows=[['#']*w for _ in range(h)]
    for x in range(1,w-1):rows[1][x]=' '
    for y in range(1,h-1):rows[y][w-2]=' '
    if not connectivity_ok(rows):return l_room(r)
    return rows

def ring_room(r):
    w=r.choice([11,13]);h=r.choice([9,11])
    rows=[['#']*w for _ in range(h)]
    for y in range(1,h-1):
        for x in range(1,w-1):rows[y][x]=' '
    iy1,iy2=h//2-1,h//2+1;ix1,ix2=w//2-1,w//2+1
    for y in range(iy1,iy2+1):
        for x in range(ix1,ix2+1):rows[y][x]='#'
    if not connectivity_ok(rows):return ring_room(r)
    return rows

def corridor_room(r):
    w=r.randint(9,15);h=5
    rows=[['#']*w for _ in range(h)]
    for y in range(1,4):
        for x in range(1,w-1):rows[y][x]=' '
    if not connectivity_ok(rows):return corridor_room(r)
    return rows

def cross_room(r):
    w=r.choice([11,13,15]);h=r.choice([9,11])
    rows=[['#']*w for _ in range(h)]
    cx=w//2;cy=h//2
    for x in range(1,w-1):rows[cy][x]=' '
    for y in range(1,h-1):rows[y][cx]=' '
    return rows

def zigzag_room(r):
    w=r.randint(9,12);h=r.randint(7,9)
    rows=[['#']*w for _ in range(h)]
    for y in range(1,h-1):
        if y%2==1:
            for x in range(1,w-1):rows[y][x]=' '
        else:
            for x in range(2,w-2):rows[y][x]=' '
    if not connectivity_ok(rows):return zigzag_room(r)
    return rows

ROOM_BUILDERS=[open_room,l_room,ring_room,corridor_room,cross_room,zigzag_room]

def floor_cells(rows):
    return [(x,y) for y in range(len(rows)) for x in range(len(rows[0])) if rows[y][x]==' ']

def scramble_level(room,n_boxes,steps,r):
    w=len(room[0]);h=len(room)
    floor=floor_cells(room);r.shuffle(floor)
    if len(floor)<n_boxes+1:return None,None
    goals=set(floor[:n_boxes])
    state_boxes=set(floor[:n_boxes]);ppos=floor[n_boxes]
    acts=[]
    tries=0
    while len(acts)<steps and tries<steps*10:
        tries+=1
        dx,dy=r.choice(DIRS)
        nx,ny=ppos[0]+dx,ppos[1]+dy
        if not(0<=nx<w and 0<=ny<h):continue
        if room[ny][nx]=='#':continue
        if (nx,ny) in state_boxes:
            px2,py2=ppos[0]-dx,ppos[1]-dy
            if not(0<=px2<w and 0<=py2<h):continue
            if room[py2][px2]=='#' or (px2,py2) in state_boxes:continue
            state_boxes.discard((nx,ny));state_boxes.add(ppos)
            ppos=(px2,py2)
            acts.append((dx,dy,True))
        else:
            ppos=(nx,ny);acts.append((dx,dy,False))
    if not acts:return None,None
    out=[]
    for y in range(h):
        row=[]
        for x in range(w):
            if room[y][x]=='#':row.append('#')
            elif (x,y) in state_boxes:row.append('*' if (x,y) in goals else '$')
            elif (x,y)==ppos:row.append('+' if (x,y) in goals else '@')
            elif (x,y) in goals:row.append('.')
            else:row.append(' ')
        out.append(''.join(row))
    fwd=list(reversed(acts))
    moves=len(fwd);pushes=sum(1 for _,_,p in fwd if p)
    dch=0;prev=None
    for d,_,_ in fwd:
        if prev is not None and d!=prev:dch+=1
        prev=d
    return out,dch+moves+2*pushes

def generate_one(r):
    b=r.choice(ROOM_BUILDERS)
    room=open_room(r.choice([7,9,11,13]),r.choice([5,7,9,11]),r) if b==open_room else b(r)
    n=r.randint(1,5);steps=r.randint(8,45)
    return scramble_level(room,n,steps,r)

def validate(lv):
    if not lv or len(lv)<3:return False
    b=g=p=loose=0
    for r in lv:
        for c in r:
            if c=='$':b+=1;loose+=1
            elif c=='.':g+=1
            elif c=='*':b+=1;g+=1
            elif c=='@':p+=1
            elif c=='+':p+=1;g+=1
    return b==g and p==1 and 1<=b<=6 and loose>0

def generate_levels(target=214,seed=20261208,verbose=False,initial_seen=None):
    r=random.Random(seed);seen=set(initial_seen or set());levels=[];attempts=0;max_a=400000
    while len(levels)<target and attempts<max_a:
        attempts+=1
        lv,comp=generate_one(r)
        if lv is None:continue
        if not validate(lv):continue
        if not is_solvable(lv):continue
        vs=all_variants(shape_of(lv))
        if any(v in seen for v in vs):continue
        for v in vs:seen.add(v)
        levels.append((comp,lv))
        if verbose and len(levels)%50==0:print("  have",len(levels),"attempts",attempts,flush=True)
    levels.sort(key=lambda t:t[0])
    return levels

def main():
    import sys
    target=int(sys.argv[1]) if len(sys.argv)>1 else 214
    html_path = sys.argv[2] if len(sys.argv)>2 else 'sokoban.html'
    lvls=generate_levels(target, verbose=True)
    lvlist=[lv for _,lv in lvls]
    js="var LEVELS = [\n" + ",\n".join(fmt(lv) for lv in lvlist) + "\n];\n"
    html=open(html_path).read()
    m=re.search(r'var LEVELS = ',html)
    if not m:
        print("Could not find var LEVELS in "+html_path);return
    i=html.index('[',m.start());depth=0;end=None
    for j in range(i,len(html)):
        if html[j]=='[':depth+=1
        elif html[j]==']':
            depth-=1
            if depth==0:end=j;break
    new_html=html[:m.start()]+js.rstrip('\n')+html[end+1:]
    open(html_path,'w').write(new_html)
    print(f"Wrote {len(lvlist)} levels to {html_path}")
    # final verification
    arr_text=new_html[m.start():]
    import json as _j
    ii=arr_text.index('[')
    dd=0;ee=None
    for j in range(ii,len(arr_text)):
        if arr_text[j]=='[':dd+=1
        elif arr_text[j]==']':
            dd-=1
            if dd==0:ee=j;break
    final=_j.loads(arr_text[ii:ee+1])
    print("re-read count:",len(final))

if __name__=='__main__':
    main()
