# 🐙 OCTOPUS — Game & Watch Remake (1981)

A fan remake of Nintendo's **Octopus** Game & Watch (Wide Screen, July 1981),
built with plain HTML5 Canvas + CSS. No build step, no dependencies.

## Play

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8765
# then visit http://localhost:8765/
```

## How it plays (faithful to the original)

- You are the diver. Start at the salvage boat, sink to the treasure chest
  at the bottom-left, grab gems, and swim back to the boat.
- The giant octopus guards the chest with sweeping, randomly-retargeting
  tentacles. Touch one (or an ink cloud) and you lose one of your **3 divers**.
- **+10** per gem, **+30** bonus for returning to the boat with treasure.
- Scoring **200** and **500** restores any lost divers.
- **Game A** = slow, **Game B** = faster with a 6th tentacle and ink squirts.
- Speed rises every 100 points (up to level 8).

## Controls

| Input | Action |
|---|---|
| Arrow keys / WASD | Swim / sink / rise |
| Enter / Space | Start, pause, resume |
| `1` / `2` | Game A / Game B |
| `P` | Pause |
| `C` | Clock mode (like the original handheld) |
| `M` | Sound on/off |
| On-screen D-pad + buttons | Touch / mouse play |

The **COLOR** button toggles a bonus color mode; the default is the
authentic green-grey LCD look. High score is saved in `localStorage`.

Fan remake for fun — not affiliated with Nintendo.
