# Monopoly Classic — RU / EN · touch-friendly

A self-contained, single-file Monopoly board game. No build step, no dependencies — just open `monopoly.html` in a browser.

## Features
- **Bilingual**: Russian and English. Toggle RU/EN in the header; all game text, cards, properties and UI switch instantly.
- **Classic board**: the standard 40-square US layout — 22 properties, 4 railroads, 2 utilities, Chance/Community Chest, Income/Luxury tax, GO, Jail, Free Parking, Go To Jail.
- **Hot-seat multiplayer**: 2–4 players share one device (2 humans + optional AI bots by default).
- **Touch support**: viewport meta, large tappable controls (min 44–52px), `-webkit-tap-highlight-color:transparent`, `user-select:none`, haptic `navigator.vibrate` on actions. Works on phones/tablets.
- **Save/resume**: game state is persisted to `localStorage`.

## How to play
1. Open `monopoly.html` (double-click, or serve it locally).
2. Choose number of human players (2–4). Remaining slots are filled with AI bots. Optionally type comma-separated names.
3. Tap **ROLL** to throw the dice; the token moves automatically.
4. Land on an unowned property → **BUY** or **PASS**. Land on someone else's property → **PAY** rent.
5. **Chance** / **Community Chest** draw a card (in both languages).
6. **Jail**: roll doubles, pay $50, or use a Get-Out-of-Jail-Free card.
7. Bankruptcy eliminates a player; the last player standing wins.

## Controls
- `ROLL` — throw dice (disabled for AI turns and while in jail).
- `END TURN` — finish your turn.
- `⟳` (header) — start a new game.
- Player chips at the top show cash and who's active; tap a chip for a summary.

## Notes / known limits
- Houses/hotels are not implemented (simplified classic rules).
- Auctions, trading and mortgaging are omitted for clarity.
- No sound; haptic feedback only where supported.
- `file://` works in most browsers; if `localStorage` is blocked, the game still plays but won't resume on reload.

## Tech
- Vanilla HTML/CSS/JS in one file. Grid-based board (11×11), CSS `clamp()` for responsive sizing, ES5-friendly syntax.
- Russian text is authored in UTF-8 (no external fonts required).