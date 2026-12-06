# Monopoly Classic · Монополия Классик

A complete, touch-friendly Monopoly board game for the browser. Everything is self-contained: no build step, no external assets, no network connection required after downloading the files.

## Play

Open `index.html` in a modern browser. That's it.

For a local HTTP server:

```bash
python3 -m http.server 8080
```

Then visit <http://localhost:8080>.

## Features

- Classic 40-space Monopoly board and rules
- English and Russian interface, property names, cards, rules and log
- 2–4 players: pass-and-play, computer opponents, or a mix
- Touch-first controls, large tap targets and mobile bottom-sheet dialogs
- Responsive board that fits desktop, tablet and phone screens
- Dice rolls, doubles and three-doubles jail rule
- Buying property and open auctions
- Rent, colour-group monopolies, railroads and utilities
- Houses and hotels with even-build rules
- Mortgages, redemptions and automatic emergency fundraising
- Chance and Community Chest cards
- Jail, bail and Get Out of Jail Free cards
- Cash/property trading with other players
- Bankruptcy, asset transfer and winner screen
- Game log, property title deeds and tap-to-inspect board spaces
- Lightweight generated sound effects with a mute control

## Touch support

- Board spaces are real buttons and can be tapped to inspect any title deed.
- Primary controls stay inside the board's centre, within thumb reach on phones.
- Dialogs turn into bottom sheets on narrow screens and scroll independently.
- Inputs use mobile keyboards and numeric keypads where appropriate.
- Safe-area insets are respected on notched phones.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page shell, setup screen and board container |
| `styles.css` | Responsive layout, board art, touch UI and animations |
| `data.js` | Board data, cards, translations and rules |
| `game.js` | Game engine, AI, auction/trade flows and rendering |
| `favicon.svg` | App icon |
