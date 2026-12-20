# KAROSHI 2026 — Suicide Salaryman (mobile fan remake)

A playable, mobile-first HTML5 remake of the classic *Karoshi* puzzle-platformers.
Single file: `index.html` — no build step, no external assets.

> Fictional satire of overwork ("karōshi" = death by overwork). Deaths are
> non-graphic cartoon "clock-out" stamps. See the warning banner in-game.

## Research notes

Searched the web for details/screenshots (Wikipedia, Armor Games, CheatBook,
IndieFAQs). Findings:

- *Karoshi* series by Jesse Venbrux / YoYo Games: *Karoshi* (2008),
  *Karoshi: Suicide Salaryman* (Flash, 50 levels + boss, Arrows + Space),
  *Super Karoshi*, and *Mr. Karoshi* (iOS/Android, 2011).
- Core loop everywhere: the goal of every level is to make Mr. Karoshi,
  a Japanese salaryman, die. Dying clears the level; respawning is instant.
- Signature mechanics found in walkthroughs: pushable safes used as steps,
  floor buttons that drop safes, spikes and electric floors, a pistol whose
  bullets bounce off purple deflectors, wooden/explosive blocks, springs,
  wrap-around rooms, flipped controls, idle-death levels, X-platforms that
  vanish when all buttons are pressed, teleporters, and (in *Super Karoshi*)
  wandering colleagues and a flyable "Super" form.
- **No official 2026 edition exists.** Screenshot galleries (MobyGames,
  RAWG) were reachable only as listings, so no original screenshots were
  copied — all art here is drawn in code. This is an original fan remake
  inspired by those mechanics, with harder, combined puzzles.

## Play on mobile

1. Put `index.html` on any static host, or run locally:
   `python3 -m http.server 8000` and open `http://<your-ip>:8000/` on the phone.
2. Open it in a mobile browser (works offline once loaded — no network calls).
3. Use the on-screen ◀ ▶ / JUMP / FIRE / ↺ controls. Keyboard also works:
   arrows/WASD, Space jump, X/Z fire, R reset, M mute, Esc menu.

## What's in this version

- **13 levels**, escalating: single traps → push/button combos → guns and
  deflector loops → all-switch X-platforms → moving platform → final
  gun + spring + fan combo.
- **Character select:** 6 presets — Mr. Karoshi, Captain Karoshi
  ("suicide sailoryman"), Intern Tanaka, Boss Ito, Freeter Ren, HR-2026 robot.
- **Customize:** name, skin, shirt, pants, hair colour/style, hat
  (salary/sailor/beanie/cap/helmet/crown), accessory (tie/scarf/glasses).
  Saved in `localStorage`, along with level progress and death count.
- Sound effects via WebAudio (no audio files), level hints, level select
  with unlocks, death causes shown as "clock-out" stamps.

## Verification done

- `node --check` on the extracted game script — passes.
- Automated map validation: all 13 levels are 24×14, exactly one spawn each;
  button aligned under hanging safe, fans aligned over springs, deflector
  square closed, X-platform at floor level over a pit.
- Served locally and fetched with HTTP 200.
- Headless Chrome (puppeteer-core, mobile emulation 390×844 + touch):
  all 13 levels playtested to a death by scripted touch/keyboard input —
  walking, jumping, pushing safes, springs, guns, deflectors, switches,
  moving platform, wrap and flipped controls all complete. Zero page errors.
  (This caught and fixed: a boot crash that prevented the game loop from
  ever starting, pit falls killing the loop, safes/springs being unusable,
  deflectors spinning in place, unreachable L2/L7 platforms, and bullets
  being unable to hit the player.)
