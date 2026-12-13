Build a complete, polished Sokoban game as a single self-contained file `index.html`
in this directory, plus a short `README.md`. It must work offline in a browser with no
build step, no server, no external files and no network requests.

Write the two files directly and immediately. Do NOT run commands, do NOT write helper
scripts, do NOT analyse or re-verify the levels, and do NOT read any other file.
The levels below are already verified solvable — copy them verbatim.

## Levels (use exactly this array, do not modify)

```js
const LEVELS = [{"id":1,"name":"Level 1","map":["####","#  #","#  #","#  #####","#.$$ $@#","#  . . #","#  #####","####"]},{"id":2,"name":"Level 2","map":["  ####","###  #","# $.@##","#  *  #","#  *  #","#######"]},{"id":3,"name":"Level 3","map":["#######","#     #","# .$  #","##.$###","#  @  #","# .$# #","#     #","#######"]},{"id":4,"name":"Level 4","map":["######","#  @ #","# #$ #","# .*.#","###$ #","#  * #","#    #","###  #","  ####"]},{"id":5,"name":"Level 5","map":["######","#    #####","#   $ $  #","###$...@ #","  #  #####","  ####"]},{"id":6,"name":"Level 6","map":["########","#  #  ##","# *#$.##","# * $. #","# @    #","#   ####","########"]},{"id":7,"name":"Level 7","map":[" ####"," #  #####"," #$   $ #"," # .#.  #","## ### ##","# $.#. #","# @   $#","#####  #","    ####"]},{"id":8,"name":"Level 8","map":["################","#  #  #  #  #  #","#  .  #  #  #  #","# $#  *  #  #  #","#  #  # @*  #$ #","#  #  #  #  .  #","#  #  #  #  #  #","################"]},{"id":9,"name":"Level 9","map":["  ####"," ##  #########"," #           #"," #  ##### ## ##","### ## # .$.$ #","# $@$  #      #","# . .  ########","########"]},{"id":10,"name":"Level 10","map":["########","#      #","# $.#..##","##$.$$@ #","# $.#   #","#   #####","#####"]},{"id":11,"name":"Level 11","map":["####### #####","#   ..###   #","#  ##.#     #","# @##$# $  ##","#      $ ###","#  #  #  #","#######  #","      ####"]},{"id":12,"name":"Level 12","map":["####","#  ####","#...  #","#.##  ##","#  $ $ #","###$ $ #","  #@   #","  ######"]},{"id":13,"name":"Level 13","map":[" ####"," #  ###"," # *  #"," # *#@#","## *  #","#  .$##","#    #","######"]},{"id":14,"name":"Level 14","map":["########","#    @ #","# $  $ #","## ## ##","# $# $#","#  .. #","## .. #"," ######"]},{"id":15,"name":"Level 15","map":["####","# @####","#     ##","# .#.  #","##$$$$ #","# . .###","#    #","######"]},{"id":16,"name":"Level 16","map":["   ####"," ###@ #"," #    ##","##$#.. #","#  $ # #","# # $  #","# ..#$##","##    #"," #  ###"," ####"]},{"id":17,"name":"Level 17","map":["######","#   ###","#   ####","## $ * ##","##$#... #","# $   @ #","#   ##  #","#########"]},{"id":18,"name":"Level 18","map":["########","#   .  #","# $ #  ##","# ** ** #","##  # $ #"," #  . @ #"," ########"]},{"id":19,"name":"Level 19","map":["######","#    ##","#.$$. ##","# .$$. ##","## .$$. #"," ## .$$.#","  ## @  #","   ######"]},{"id":20,"name":"Level 20","map":["    ####"," ####  ##"," #  # * ##","##.$#  * ##","#   @ * * #","#   #  *  #","######    #","    ###  ##","      ####"]}];
```

Classic format: `#` wall, space floor, `.` goal, `$` box, `*` box on goal,
`@` player, `+` player on goal.

## Features

- Grid rendering with clean tiles and a short movement animation.
- Keyboard: arrows/WASD, `Z` undo, `R` restart, `Esc` level select.
- Touch: swipe plus an on-screen d-pad; undo/restart/back buttons.
- HUD: level number and name, moves, pushes, best result in `localStorage`.
- Level select grid with completion marks; win overlay with next/replay.
- Undo restores the player and any pushed box; no walking through walls or boxes.
- Responsive layout for phone and desktop.

## Quality bar

- Vanilla HTML + CSS + JavaScript, all inline in `index.html`. No frameworks, no CDN.
- About 500-800 lines. No placeholders, no TODO text, no dead buttons, no console errors.
- `README.md`: what it is, how to open it, controls, and the level list.
