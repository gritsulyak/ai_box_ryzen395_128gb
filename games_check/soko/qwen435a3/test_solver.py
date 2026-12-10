#!/usr/bin/env python3
"""Sanity tests for solver.py"""
from solver import solve

# solvable: push box right onto goal
print('A (expect dict):', solve(['#####', '#@$.#', '#####']))
# unsolvable: box wedged in corner, goal elsewhere
print('B (expect None):', solve(['######', '#$   #', '#  . #', '#  @ #', '######']))
# unsolvable: goal on bottom row unreachable (all down-pushes need player above = wall)
print('C (expect None):', solve(['######', '# $  #', '#@ . #', '######']))
# unsolvable: two boxes against top wall, no push possible (player can't get above)
print('D (expect None):', solve(['#######', '# $$  #', '#..   #', '#  @  #', '#######']))
# solvable: push along open floor
print('E (expect dict):', solve(['#######', '#     #', '# @$ .#', '#     #', '#######']))
# solvable: box on wall column pushed down onto goal below
print('F (expect dict):', solve(['#####', '# @ #', '#$  #', '#.  #', '#####']))
