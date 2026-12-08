#!/usr/bin/env python3
"""Generate a fresh fully-solvable, complexity-sorted LEVELS array via gen_levels.

Usage: python3 gen100.py [target=100] [html_path=sokoban.html]

The old 'append N random levels' behavior produced unsolvable levels and broke the
monotonic-complexity rule, so this now regenerates the whole array sorted by complexity.
"""
import sys
from gen_levels import generate_levels, fmt
import re, json

def main():
    target=int(sys.argv[1]) if len(sys.argv)>1 else 100
    html_path=sys.argv[2] if len(sys.argv)>2 else 'sokoban.html'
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
    arr_text=new_html[m.start():]
    ii=arr_text.index('[');dd=0;ee=None
    for j in range(ii,len(arr_text)):
        if arr_text[j]=='[':dd+=1
        elif arr_text[j]==']':
            dd-=1
            if dd==0:ee=j;break
    final=json.loads(arr_text[ii:ee+1])
    print(f"Wrote {len(final)} levels to {html_path}")

if __name__=='__main__':
    main()
