# Classic Monopoly — RU/EN touch edition

A faithful, classic US-style Monopoly build, bilingual (English + Russian) and touch-friendly, with no build step. Runs from `file://` or any static server.

## Features

- **Classic rules**: 40-square US board, GO at bottom-right, Jail at bottom-left, Free Parking top-left, Go To Jail top-right.
- **2–4 players**, hot-seat (share the device), optional bots.
- **Full-color set ownership** — rents, houses/hotels, even building, 32 houses / 12 hotels in bank.
- **Railroads (4)** with 25/50/100/200 rent; **Utilities (2)** at 4× / 10× dice total.
- **Chance (15) and Community Chest (16)** cards: money, advance/go back, nearest railroad/utility ride, "X marks the spot", repairs, birthday/opera, jail-free card, go-to-jail.
- **Jail**: pay $50 bail, use a Get-Out-of-Jail-Free card, or roll doubles. Three failed rolls → forced $50 bail. Three straight doubles in a turn → straight to jail.
- **Mortgages/unmortgages** (50% payout, 55% unmortgage), rent, income tax $200, luxury tax $100, GO salary $200, pass-GO collection during forward movement only.
- **Bankruptcy**: all assets transfer to the creditor (or bank); buildings returned to bank; winner modal with final score.
- **Auto-raise funds**: sell houses/hotels or mortgage undeveloped properties when low on cash.
- **Bilingual RU/EN**, instant toggle from the header (persisted). All UI, board tiles, cards, log entries and modals translate.
- **Touch-first**: big 44px+ targets, tap-any-tile details, haptics via `navigator.vibrate` (guarded), `touch-action: manipulation`, safe-area insets, no hover-only interactions.
- **Auto-save** after every mutation — resume exactly where you left off.

## Running

Open `index.html` directly in any modern browser, or serve the folder:

```bash
python3 -m http.server 8080
# then open http://localhost:8080
```

No build, no dependencies, no network.

## How to play

1. Pick a player count (2–4), name/toggle humans and bots.
2. Tap **Start** — the current player's chip lights up.
3. Tap the big **Roll dice** button (or wait for a bot).
4. If you land on an unowned property, choose **Buy** or **Pass**.
5. Pay rent, taxes and cards as they come up. Tap any tile for details and to build/sell/mortgage it (owning it and it being your turn).
6. Last player who can pay wins — bankrupt everyone.

## Controls

| Action | How |
| --- | --- |
| Roll dice | Big button in the center panel (human turns only) |
| Property details / actions | Tap any tile |
| Player details | Tap a chip above the board |
| Language | Header **RU/EN** button |
| New game | Header **New game** button (asks for confirmation) |
| Rules | Header **?** button |

## Rules notes

- Full-color-set doubling is NOT applied (classic 2000s edition uses fixed rents; this build uses American classic rents — base / 1H / 2H / 3H / hotel).
- Even building: houses go on the property with the fewest houses in the set (ties allowed). You cannot build on a property still under mortgage (no set with a mortgaged property may be built).
- Hotels: at 4 houses you may buy a hotel (hotel costs the same as a house). Hotel costs 2× the house cost to sell.
- A mortgaged property earns no rent and cannot be developed, sold, or mortaged again.
- Railroad & utility mortgages are allowed; rent is 0 while mortgaged.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Setup screen + game layout |
| `css/style.css` | All styling (responsive, touch targets, safe areas) |
| `js/data.js` | Board, rents, groups, cards |
| `js/i18n.js` | EN/RU dictionary + helpers |
| `js/game.js` | Engine & UI |

No external assets — system fonts only.

---

notes human: built several hours; referred to others; 29 tok/s ; some logic errors after first prompt:
able to buy property not on with; all prop reported as owned; no button enabled on prompt;
