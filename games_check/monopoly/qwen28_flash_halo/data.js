/* Board & cards data. Classic Monopoly board.
   t: go|prop|rr|util|chest|chance|tax|visit|jail|goto
   re: [base, 1house, 2house, 3house, 4house, hotel]
   (full color set rent = base × 2) */

const GROUPS = {
  brown:    { house: 50,  en: "Brown",      ru: "Коричневые" },
  lightblue:{ house: 50,  en: "Light blue", ru: "Голубые" },
  pink:     { house: 100, en: "Pink",       ru: "Розовые" },
  orange:   { house: 100, en: "Orange",     ru: "Оранжевые" },
  red:      { house: 150, en: "Red",        ru: "Красные" },
  yellow:   { house: 150, en: "Yellow",     ru: "Жёлтые" },
  green:    { house: 200, en: "Green",      ru: "Зелёные" },
  darkblue: { house: 200, en: "Dark blue",  ru: "Синие" }
};

const BOARD = [
  { t: "go" },
  { t: "prop", g: "brown", price: 60,  re: [2, 10, 30, 90, 160, 250],   en: "Mediterranean Avenue", ru: "Камергерский переулок" },
  { t: "chest" },
  { t: "prop", g: "brown", price: 60,  re: [4, 20, 60, 180, 320, 450],  en: "Baltic Avenue",        ru: "Театральная площадь" },
  { t: "tax", amount: 200, en: "Income Tax", ru: "Налог на доход" },
  { t: "rr", price: 200, en: "Reading Railroad",  ru: "Ленинградский вокзал" },
  { t: "prop", g: "lightblue", price: 100, re: [6, 30, 90, 270, 400, 550],  en: "Oriental Avenue",  ru: "Пятницкая улица" },
  { t: "chance" },
  { t: "prop", g: "lightblue", price: 100, re: [6, 30, 90, 270, 400, 550],  en: "Vermont Avenue",   ru: "Улица Рождественка" },
  { t: "prop", g: "lightblue", price: 120, re: [8, 40, 100, 300, 450, 600], en: "Connecticut Avenue", ru: "Кузнецкий Мост" },
  { t: "visit" },
  { t: "prop", g: "pink", price: 140, re: [10, 50, 150, 450, 625, 750],  en: "St. Charles Place",  ru: "Мясницкая улица" },
  { t: "util", price: 150, en: "Electric Company", ru: "Электростанция" },
  { t: "prop", g: "pink", price: 140, re: [10, 50, 150, 450, 625, 750],  en: "States Avenue",      ru: "Сретенка" },
  { t: "prop", g: "pink", price: 160, re: [12, 60, 180, 500, 700, 900],  en: "Virginia Avenue",    ru: "Покровка" },
  { t: "rr", price: 200, en: "Pennsylvania Railroad", ru: "Казанский вокзал" },
  { t: "prop", g: "orange", price: 180, re: [14, 70, 200, 550, 750, 950],  en: "St. James Place",  ru: "Старая Басманная" },
  { t: "chest" },
  { t: "prop", g: "orange", price: 180, re: [14, 70, 200, 550, 750, 950],  en: "Tennessee Avenue", ru: "Сущёвская улица" },
  { t: "prop", g: "orange", price: 200, re: [16, 80, 220, 600, 800, 1000], en: "New York Avenue",  ru: "Большая Лубянка" },
  { t: "free" },
  { t: "prop", g: "red", price: 220, re: [18, 90, 250, 700, 875, 1050],  en: "Kentucky Avenue",    ru: "Малая Бронная" },
  { t: "chance" },
  { t: "prop", g: "red", price: 220, re: [18, 90, 250, 700, 875, 1050],  en: "Indiana Avenue",     ru: "Тверская улица" },
  { t: "prop", g: "red", price: 240, re: [20, 100, 300, 750, 925, 1100], en: "Illinois Avenue",    ru: "Петровка" },
  { t: "rr", price: 200, en: "B. & O. Railroad", ru: "Курский вокзал" },
  { t: "prop", g: "yellow", price: 260, re: [22, 110, 330, 800, 975, 1150],  en: "Atlantic Avenue", ru: "Никитский бульвар" },
  { t: "prop", g: "yellow", price: 260, re: [22, 110, 330, 800, 975, 1150],  en: "Ventnor Avenue", ru: "Арбат" },
  { t: "util", price: 150, en: "Water Works", ru: "Водоканал" },
  { t: "prop", g: "yellow", price: 280, re: [24, 120, 360, 850, 1025, 1200], en: "Marvin Gardens", ru: "Смоленская площадь" },
  { t: "goto" },
  { t: "prop", g: "green", price: 300, re: [26, 130, 390, 900, 1100, 1275],  en: "Pacific Avenue",        ru: "Кутузовский проспект" },
  { t: "prop", g: "green", price: 300, re: [26, 130, 390, 900, 1100, 1275],  en: "North Carolina Avenue", ru: "Фрунзенская набережная" },
  { t: "chest" },
  { t: "prop", g: "green", price: 320, re: [28, 150, 450, 1000, 1200, 1400], en: "Pennsylvania Avenue",   ru: "Олимпийский проспект" },
  { t: "rr", price: 200, en: "Short Line", ru: "Белорусский вокзал" },
  { t: "chance" },
  { t: "prop", g: "darkblue", price: 350, re: [35, 175, 500, 1100, 1300, 1500], en: "Park Place",  ru: "Ленинградский проспект" },
  { t: "tax", amount: 100, en: "Luxury Tax", ru: "Налог на роскошь" },
  { t: "prop", g: "darkblue", price: 400, re: [50, 200, 600, 1400, 1700, 2000], en: "Boardwalk",  ru: "Красная площадь" }
];

const CORNER_NAMES = {
  go:   { en: "GO", ru: "СТАРТ" },
  visit:{ en: "IN JAIL / JUST VISITING", ru: "ТЮРЬМА / ПРОСТО ТАК" },
  free: { en: "FREE PARKING", ru: "БЕСПЛАТНАЯ СТОЯНКА" },
  goto: { en: "GO TO JAIL", ru: "ОТПРАВИТЬСЯ В ТЮРЬМУ" }
};

function tileName(i) {
  const tile = BOARD[i];
  if (tile.en) return tile[LANG] || tile.en;
  if (CORNER_NAMES[tile.t]) return LANG === "ru" ? CORNER_NAMES[tile.t].ru : CORNER_NAMES[tile.t].en;
  if (tile.t === "chance") return t("chance");
  if (tile.t === "chest")  return t("chest");
  return "";
}

/* Cards. act types:
   goto: move to tile (collect GO) | rel: move back n
   money: +/- from bank | jail | getout | goout (collect card)
   nearest: {kind:'rr'|'util'} | repairs:{house,hotel}
   each: {amt} pay each | collect: {amt} collect each | spot (X marks) */
const CHANCE = [
  { en: "Advance to Boardwalk.", ru: "Вперёд на Красную площадь.", act: { goto: 39 } },
  { en: "Advance to New York Avenue. If you pass GO, collect $200.", ru: "Вперёд на Большую Лубянку. Проходя через СТАРТ, получите $200.", act: { goto: 19 } },
  { en: "Advance to Illinois Avenue.", ru: "Вперёд на Петровку.", act: { goto: 24 } },
  { en: "Advance to St. Charles Place. If you pass GO, collect $200.", ru: "Вперёд на Мясницкую улицу. Проходя через СТАРТ, получите $200.", act: { goto: 11 } },
  { en: "Take a ride to the nearest railroad. If unowned, you may buy it. If owned, pay double fare.", ru: "Доедьте до ближайшего вокзала. Если не продан — можете купить. Если продан — платите двойной тариф.", act: { nearest: "rr", dbl: true } },
  { en: "Advance to the nearest utility. If unowned you may buy it. If owned, throw dice and pay 10 times the amount.", ru: "Перейдите к ближайшей компании. Если не продана — можете купить. Если продана — бросьте кубики и заплатите в 10 раз больше.", act: { nearest: "util", x10: true } },
  { en: "Bank pays you dividend of $50.", ru: "Банк выплачивает вам дивиденды $50.", act: { money: 50 } },
  { en: "Make general repairs on all your property: $25 per house, $100 per hotel.", ru: "Сделайте общий ремонт всей собственности: $25 за дом, $100 за отель.", act: { repairs: { house: 25, hotel: 100 } } },
  { en: "Get out of Jail Free. This card may be kept until needed.", ru: "Освобождение из тюрьмы. Карту можно хранить до востребования.", act: { goout: true } },
  { en: "Go back 3 spaces.", ru: "Отступите на 3 клетки назад.", act: { rel: 3 } },
  { en: "Go to Jail. Do not pass GO, do not collect $200.", ru: "Отправляйтесь в тюрьму. Не проходите СТАРТ, не получайте $200.", act: { jail: true } },
  { en: "You are assessed for street repairs: $40 per house, $115 per hotel.", ru: "Налог на ремонт улиц: $40 за дом, $115 за отель.", act: { repairs: { house: 40, hotel: 115 } } },
  { en: "Your building loan matures. Collect $150.", ru: "Ваш строительный заём погашен. Получите $150.", act: { money: 150 } },
  { en: "You have won a crossword competition. Collect $100.", ru: "Вы победили в конкурсе кроссвордов. Получите $100.", act: { money: 100 } },
  { en: "X marks the spot. Advance to the nearest property. If unowned you may buy it; if owned, pay rent.", ru: "Икс отмечает место. Перейдите к ближайшей собственности. Если не продана — можете купить; если продана — заплатите аренду.", act: { spot: true } },
  { en: "Take a ride to the nearest railroad and pay double fare.", ru: "Доедьте до ближайшего вокзала и заплатите двойной тариф.", act: { nearest: "rr", dbl: true } }
];

const CHEST = [
  { en: "Advance to GO (collect $200).", ru: "Перейдите на СТАРТ (получите $200).", act: { goto: 0 } },
  { en: "Bank error in your favor. Collect $200.", ru: "Ошибка банка в вашу пользу. Получите $200.", act: { money: 200 } },
  { en: "Doctor's fee. Pay $50.", ru: "Оплата врача. Заплатите $50.", act: { money: -50 } },
  { en: "From sale of stock you get $50.", ru: "От продажи акций вы получаете $50.", act: { money: 50 } },
  { en: "Get out of Jail Free. This card may be kept until needed.", ru: "Освобождение из тюрьмы. Карту можно хранить до востребования.", act: { goout: true } },
  { en: "Go to Jail. Do not pass GO, do not collect $200.", ru: "Отправляйтесь в тюрьму. Не проходите СТАРТ, не получайте $200.", act: { jail: true } },
  { en: "Holiday fund matures. Receive $150.", ru: "Праздничный фонд погашен. Получите $150.", act: { money: 150 } },
  { en: "Income tax refund. Collect $20.", ru: "Возврат подоходного налога. Получите $20.", act: { money: 20 } },
  { en: "It is your birthday. Collect $10 from every player.", ru: "У вас день рождения. Получите по $10 от каждого игрока.", act: { collect: 10 } },
  { en: "Life insurance matures. Collect $100.", ru: "Страховка погашена. Получите $100.", act: { money: 100 } },
  { en: "Hospital fees. Pay $100.", ru: "Оплата больницы. Заплатите $100.", act: { money: -100 } },
  { en: "School tax. Pay $50.", ru: "Школьный налог. Заплатите $50.", act: { money: -50 } },
  { en: "Receive $25 consultancy fee.", ru: "Получите $25 за консультацию.", act: { money: 25 } },
  { en: "You inherit $100.", ru: "Вы получили наследство $100.", act: { money: 100 } },
  { en: "You are assessed for street repairs: $40 per house, $115 per hotel.", ru: "Налог на ремонт улиц: $40 за дом, $115 за отель.", act: { repairs: { house: 40, hotel: 115 } } },
  { en: "Grand Opera Night. Collect $50 from every player.", ru: "Вечер большой оперы. Получите по $50 от каждого игрока.", act: { collect: 50 } }
];
