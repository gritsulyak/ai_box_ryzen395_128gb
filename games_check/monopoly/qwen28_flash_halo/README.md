# Monopoly · Монополия

A classic Monopoly board game that runs in any browser — desktop or mobile.
Классическая «Монополия» в браузере — на компьютере или телефоне.

## Features / Возможности

- 🎲 Full classic rules: properties, railroads, utilities, houses & hotels,
  rent (incl. full-color-set bonus), Chance & Community Chest cards, taxes,
  jail (bail / doubles / Get-Out-of-Jail-Free card), mortgages, building,
  bankruptcy and last-player-standing victory.
- 🌍 **English + Русский** — switch any time with the EN/RU button. The whole
  game (board, cards, log, UI) is translated. Russian street names follow the
  Moscow edition. Language is remembered between sessions.
- 📱 **Touch friendly** — big tap targets, no hover-only controls, responsive
  board that scales to any screen, tap any tile to see its details.
- 🤖 **Bots** — mix humans and bots (2–4 players). Bots buy, trade color sets,
  build, pay bail and can even go bankrupt.
- 🏠 **Estate manager** — build/sell houses, mortgage/unmortgage properties.

## How to run / Как запустить

No build step, no dependencies. Either:

- open `index.html` directly in a browser, or
- serve the folder: `python3 -m http.server 8000` → http://localhost:8000

## Rules notes / Примечания к правилам

- 2–4 players, $1500 starting cash, $200 for passing GO.
- If you decline to buy a property it simply stays on the board (no auction).
- Mortgages cost half the price; unmortgaging costs +10%.
- Houses must be built evenly across a color set; hotels top them off.
- Bankruptcy: assets are liquidated automatically first; the remainder is
  transferred to the creditor (or returns to the bank).

## Files

| File | Purpose |
|---|---|
| `index.html` | page structure |
| `style.css` | responsive / touch UI |
| `i18n.js` | EN/RU dictionaries + language switch |
| `data.js` | board tiles + Chance/Chest cards (bilingual) |
| `game.js` | game engine, bots, rendering |
