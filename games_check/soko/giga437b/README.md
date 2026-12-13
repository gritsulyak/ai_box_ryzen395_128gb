# Sokoban — classic levels (GigaChat4)

A self-contained Sokoban game in a single file. Open `index.html` in any browser —
no build step, no server, no dependencies, no network.

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Move | Arrows / WASD | swipe or d-pad |
| Undo | `Z` | Undo button |
| Restart | `R` | Restart button |
| Level select | `Esc` | Level select button |

Moves, pushes and best results are kept in `localStorage`. The level grid marks
cleared levels; the win overlay offers next / replay.

## Levels

20 classic Microban III puzzles by **David W. Skinner**, used with the author's
permission (the `.sok` set is distributed for free by the Sokoban community).
The exact array is embedded in `index.html` as `LEVELS` and matches the verified
set one-to-one.

## Provenance

Built with **GigaChat4-37B-A4B** (Q8_0, q8_0 KV, MTP-3) through **OpenCode** on
the local llama.cpp/Vulkan stack in `../../llm_set/gigachat4-37b-a4b`, in an
empty working directory so no sibling implementation was visible. The prompt is
kept in `PROMPT.md`.

The model's first pass produced the UI and level data but had core gameplay
bugs, so the game logic was repaired afterwards:

- arrow keys were rotated (Left moved up),
- each move re-parsed the level, so pushed boxes never persisted,
- undo/history stored the post-move grid instead of the previous state,
- `*` / `+` (box/player on goal) were not parsed as goals,
- the HUD level, Escape-to-select and the d-pad grid were off by one,
- off-board cells rendered as walkable floor instead of void.

Verified after the fixes: all 20 levels parse with matching box/goal counts,
all are solver-verified solvable, pushes persist, undo restores boxes, win
detection fires, and the layout fits desktop and phone widths.
