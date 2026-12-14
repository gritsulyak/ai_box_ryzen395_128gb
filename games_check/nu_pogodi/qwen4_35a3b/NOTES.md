# NOTES — «Ну, погоди!» (Qwen4-35B-A3B)

## Время разработки / Timing

| Этап | Время (локальное) |
|---|---|
| Старт сессии, первая советская версия (960×540) | ~22:17 |
| Перерисовка под NES (256×240, пиксельный шрифт) | ~22:30 |
| Версия Game & Watch «Электроника ИМ-02» | ~22:44 |
| Доработка под реальные детали (заяц, корзина, легенда 1000 очков) + фикс конфликта клик/стрелки | ~22:55 |
| Фикс шрифта (Ц, Ё, Щ, Э, ·, M) — «ЯЙ?О» → «ЯЙЦО» | ~23:10 |
| Коммит `faad4f4` + push | ~23:15 |
| Индекс + коммит `5a7daa0` + push | ~23:16 |

- **Итого разработка обеих версий (G&W + NES): ≈ 1 час**, включая headless-проверку (пиксели, события, логика).
- **Redeploy на GitHub Pages: ≈ 1 минута** на push — workflow `.github/workflows/pages.yml`
  срабатывает автоматически на изменения в `games_check/**` и публикует каталог как artifact.

## Ссылки / Links

- Игра (Game & Watch): https://gritsulyak.github.io/ai_box_ryzen395_128gb/nu_pogodi/qwen4_35a3b/
- Игра (NES/Dendy): https://gritsulyak.github.io/ai_box_ryzen395_128gb/nu_pogodi/qwen4_35a3b/nes/
- Индекс: https://gritsulyak.github.io/ai_box_ryzen395_128gb/