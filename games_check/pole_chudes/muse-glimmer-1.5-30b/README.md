# Поле чудес — Field of Wonders

Browser remake of the Russian TV quiz «Поле чудес» (Field of Wonders), built by
**Muse Glimmer 1.5 30B**. RU/EN interface, no build step, no external assets.

## Play

Open `index.html` in a browser (or the deployed GitHub Pages link). Works on
desktop and mobile — the game screen is locked to `100dvh` on phones
(players strip, wheel + board, keyboard — everything on one screen, no
page scrolling, no horizontal overflow), with large touch targets and
on-screen keyboards.

## How it works (from the real show)

Researched from 1tv.ru and the Wikipedia article «The Field of Wonders»:

- **The host** — a tired chubby grey-haired SVG host with a squint, eye bags
  and a big fluffy grey moustache (drawn in `index.html`). He blinks and
  wiggles his lips and moustache whenever he speaks / sets the round task:
  spin, name a letter, «Есть такая буква!», «Вы банкрот!»…
- **The wheel (барабан)** — canvas wheel with point sectors 100–1000 plus
  specials: `0` (points kept, turn passes), **Банкрот** (score wiped),
  **Приз** (take a gift and leave the round, or +750 and stay), `+` (free
  letter by position), **Шанс** (free letter, no points), `×2` (double score).
- **Letters** — a hit reveals *every* occurrence and scores
  sector value × occurrences; the turn stays. A miss passes the turn.
- **Guessing the word** — possible at any time; a wrong guess eliminates
  you from the round. Three correct letters in a row earns a money chest.
- **Show structure** — full mode: 3 rounds + final (win ≥1 round to qualify)
  + prize shopping + **super game** (pick 4 letters, 60 seconds, lose the
  bought prizes if wrong). Quick mode: a single round.

## Theme & opponents

- **Only theme: 📚 Большой словарь / Big Dictionary.** Dictionary rounds
  give the word length and pre-reveal the first letter (no definitions exist
  for the 33k nouns).
- **Russian dictionary (`words-ru.js`)** — 32,924 words sourced from
  `danakt/russian-words`, filtered with `pymorphy3`: **common nouns only, in
  the singular nominative case**, 6–11 letters, `Ё→Е`.
- **English dictionary (`words-en.js`)** — 33,463 words sourced from
  `dwyl/english-words`, filtered with WordNet: **singular noun lemmas only**,
  6–11 letters.
- **Fixed cartoon cast** as opponents, each with their own skill and
  personality and an original **12×12 pixel portrait**: Винни-Пыж,
  Чуберашка, Мажа, Карлсен, Незнайко, Кот Леопольт (names altered by 1–2
  letters vs the original characters; pixel art is original, inspired by
  them, not copied). The characters gently wiggle/bob and periodically
  blink their eyes. They spin, guess letters by frequency + personality
  bias, take prizes, and try whole-word guesses when the board is mostly
  open.

## Files

| File | What |
|---|---|
| `index.html` | Studio layout, animated host SVG template, screens & modals |
| `styles.css` | Mobile-first styling, TV-studio theme, character animations |
| `data.js` | i18n strings, the Big Dictionary theme, bots + 12×12 sprites, prizes |
| `words-ru.js` / `words-en.js` | Singular-noun dictionaries: 32,924 RU / 33,463 EN |
| `game.js` | Wheel animation, turn state machine, bot AI, blinking sprites, super game |

State (language, sound, name, stats) persists in `localStorage`.

Live: https://gritsulyak.github.io/ai_box_ryzen395_128gb/pole_chudes/muse-glimmer-1.5-30b/
