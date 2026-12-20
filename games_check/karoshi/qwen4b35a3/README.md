# KAROSHI 2026 — Suicide Salaryman (Mobile Edition)

A mobile-first fan remake of the classic indie puzzle-platformer **Karoshi** by
Jesse Venbrux / YoYo Games (2008). In this game, the goal of every level is to
**kill your character — in the correct way**. Puzzles get progressively more
devious: decoy exits, timing hazards, bouncing bullets, button-opened lava pits.

Pure HTML5 canvas + vanilla JS. **One file. No dependencies. No build step.**

## Play it

### On your phone (easiest)
Serve the folder from your computer and open it on your phone's browser
(both on the same Wi-Fi):

```bash
cd games_check/karoshi/qwen4b35a3
python3 -m http.server 8080
# then on the phone: http://<computer-ip>:8080
```

Or just copy `index.html` to any static host (GitHub Pages, Netlify drop,
itch.io, etc.) and open the URL on your phone. It also works opened directly
as a local file on desktop browsers.

### Controls
| Input | Action |
|---|---|
| ◀ ▶ (touch) / ← → / A D | move |
| JUMP (touch) / Space / W / ↑ / Z | jump |
| FIRE (touch, gun levels) / F / X | shoot |
| R | restart level |
| Esc / ☰ | pause menu |
| M | mute |

Landscape recommended, portrait works too. Progress, best times and your
character customization are saved in `localStorage`.

## Features
- **15 hand-made levels** of escalating complexity: spikes → pits → lava →
  electricity → sawblades → self-inflicted gunshot (bullets bounce!) →
  decoy EXIT doors → crushing press → TNT → drowning → bear traps →
  sweeping lasers → lava gauntlets → blackout timing → the final
  button-and-gate boss office.
- **Character select & customization**: Salaryman, **Sailor**, Robot, Ninja;
  outfit color, skin tone, headwear (cap / party hat / top hat) and a name.
- **Wrong-death detection**: dying the wrong way respawns you with a snarky
  message — figuring out *how* to die is the puzzle.
- Touch controls with multi-touch, WebAudio sound effects, screen shake,
  particles, level timer + death counter, level select with best times.

## Credits & notes
- Original game series © **Jesse Venbrux** (venbrux.com). "Karoshi"
  (過劳死) = "death by overwork". This is an unofficial parody remake for
  mobile, made in 2026.
- Dark humor throughout; cartoon deaths only. A content warning screen is
  shown on first launch.