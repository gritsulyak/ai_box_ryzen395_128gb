# Mario — Level 1 · Mushroom Plains

A tiny 8-bit-style Mario-style side-scrolling platformer in a single vanilla JS file —
untracked, unlicensed tribute in the spirit of the classic Level 1, with its own art,
music and level design. No Nintendo assets, no libraries, no build step.

## How to play

- **← / →** (or A / D) — run left and right
- **SPACE** (or Z / W / ↑) — jump; hold to jump higher, release early to jump shorter
- Reach the flagpole — climb the shaft, slide down the flag, level complete
- Stomp shrooms and the hopper from above; getting hit shrinks you to the small plumber,
  getting hit when small costs a life
- Grab the mushroom to go big; big plumber scores 1000 per mushroom
- Coin blocks, bricks, a hidden block and a pipe are on the way; two pits below
- P — pause · M — mute · C — scanlines · R — restart · Enter — start / retry

## Running

Open `index.html` in any modern browser, or drop the folder into any static host.
No install, no build. The whole game is self-contained:

- `game.js` (~2,500 lines, vanilla JS) — physics, level, sprites, music, UI, self-test
- `index.html` + `style.css` — page chrome and touch controls

## Self-test

`?test=1` runs a headless self-test after boot (13 assertions — level builds, spawns are
clean, the plumber lands and runs, jumping works, block bonking, enemy stomps, the flag
trigger and the win flow, pit death and respawn lives, positions finite). It dumps a
`<div id="selftest-results">` with PASS/FAIL per test. `?play=1` skips the title screen.

## Details

- HTML5 Canvas 2D, 256×240 (16px tiles, 15 rows), integer-scaled to the window
- Physics at a fixed 60 Hz timestep (`STEP = 1000/60`)
- Synthesized WebAudio music and SFX (no audio files)
- All pixel art drawn on canvas at boot and baked to offscreen sprites
- Level: two pits, a brick/question-block run, a floating coin arc, a 2-tile pipe,
  a four-step staircase and the flagpole (tile 101 of 108)
- Touch controls on tablets: hold ◀ ▶ to walk, tap jump
- `?play=1` skips the title screen straight into play

## Adaptation note

This is an original fan tribute — no Nintendo assets, no trademarks reused beyond an
homage. Art, music and level are generated for this project.
