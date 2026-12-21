# Поле чудес — Field of Wonders

Browser remake of the Russian TV quiz «Поле чудес» (Field of Wonders), built by
**Muse Glimmer 1.5 30B**. RU/EN interface, no build step, no external assets.

## Play

Open `index.html` in a browser (or the deployed GitHub Pages link). Works on
desktop and mobile — the layout is mobile-first, with large touch targets,
a responsive canvas wheel, and on-screen keyboards.

## How it works (from the real show)

Researched from 1tv.ru and the Wikipedia article «The Field of Wonders»:

- **The host** — a mustached SVG host (drawn in `index.html`) who talks you
  through the game: spin, name a letter, «Есть такая буква!», «Вы банкрот!»…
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

## Themes & opponents

- **8 themes** (Мультфильмы, Животные, Космос, Еда, Сказки, Наука, Спорт,
  Природа), 6 words each per language — pick your theme on the start screen.
- **Fixed cartoon cast** as opponents, each with their own skill and
  personality: Винни-Пух / Pooh, Чебурашка, Маша / Masha, Карлсон / Karlsson,
  Незнайка / Nesnaika, Кот Леопольд / Leopold. They spin, guess letters by
  frequency + personality bias, take prizes, and try whole-word guesses
  when the board is mostly open.

## Files

| File | What |
|---|---|
| `index.html` | Studio layout, mustached host SVG, screens & modals |
| `styles.css` | Mobile-first styling, TV-studio theme |
| `data.js` | i18n strings, 8 themes × 48 words/lang, bots, prizes |
| `game.js` | Wheel animation, turn state machine, bot AI, super game |

State (language, sound, name, stats) persists in `localStorage`.
