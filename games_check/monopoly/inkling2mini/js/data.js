/* ==========================================================================
   Classic Monopoly — game data (bilingual EN/RU)
   Board: 40 spaces, US classic layout. GO at bottom-right (pos 0),
   Jail at bottom-left (pos 10), Free Parking top-left (pos 20),
   Go To Jail top-right (pos 30). Movement is clockwise.
   ========================================================================== */

const GROUPS = {
  brown:    { cost: 50,  base: 2, tint: "#7b4a2f", en: "Brown",     ru: "Коричневый" },
  lightblue:{ cost: 50,  base: 4, tint: "#7ec8e3", en: "Light blue",ru: "Голубой" },
  orange:   { cost: 100, base: 6, tint: "#f5932c", en: "Orange",    ru: "Оранжевый" },
  red:      { cost: 100, base: 8, tint: "#e2483c", en: "Red",       ru: "Красный" },
  pink:     { cost: 150, base: 10,tint: "#e56aa0", en: "Pink",      ru: "Розовый" },
  darkblue: { cost: 200, base: 20,tint: "#2f57a5", en: "Dark blue", ru: "Тёмно-синий" },
};

/* rents indexed: 0 = base, 1..3 = 1..3 houses, 4 = hotel (4 houses converted) */
const RENTS = {
  brown:    [2, 10, 30, 90, 160],
  lightblue:[4, 20, 60, 180, 320],
  orange:   [6, 30, 90, 270, 450],
  red:      [8, 40, 100, 300, 550],
  pink:     [10, 50, 150, 450, 625],
  darkblue: [20, 100, 300, 900, 1200],
};

const RAILROAD_RENT = [25, 50, 100, 200];   // by number owned
const UTILITY_RENT_ONE = 4;                  // × dice total
const UTILITY_RENT_BOTH = 10;                // × dice total

const BOARD = [
  { t: "go" },
  { t: "prop", g: "brown", price: 60,  name: { en: "Mediterranean Avenue", ru: "Средиземноморская улица" } },
  { t: "chest" },
  { t: "prop", g: "brown", price: 60,  name: { en: "Baltic Avenue",        ru: "Балтийская улица" } },
  { t: "tax", amount: 200, name: { en: "Income Tax", ru: "Подоходный налог" } },
  { t: "rr", price: 200, name: { en: "Reading Railroad", ru: "Редингский вокзал" } },
  { t: "prop", g: "brown", price: 100, name: { en: "Oriental Avenue",      ru: "Восточная улица" } },
  { t: "chance" },
  { t: "prop", g: "lightblue", price: 100, name: { en: "Vermont Avenue",   ru: "Вермонтская улица" } },
  { t: "prop", g: "lightblue", price: 120, name: { en: "Connecticut Avenue", ru: "Коннектикутская улица" } },
  { t: "jail" },
  { t: "prop", g: "lightblue", price: 140, name: { en: "St. Charles Place", ru: "Плаза Сент-Шарля" } },
  { t: "util", price: 150, name: { en: "Electric Company", ru: "Электрокомпания" } },
  { t: "prop", g: "lightblue", price: 160, name: { en: "States Avenue",     ru: "Штатская улица" } },
  { t: "prop", g: "lightblue", price: 180, name: { en: "Virginia Avenue",   ru: "Виргинская улица" } },
  { t: "rr", price: 200, name: { en: "Pennsylvania Railroad", ru: "Пенсильванский вокзал" } },
  { t: "prop", g: "orange", price: 180, name: { en: "St. James Place",    ru: "Плаза Сент-Джеймса" } },
  { t: "chance" },
  { t: "prop", g: "orange", price: 200, name: { en: "Tennessee Avenue",   ru: "Улица Теннесси" } },
  { t: "prop", g: "orange", price: 220, name: { en: "New York Avenue",    ru: "Улица Нью-Йорка" } },
  { t: "free" },
  { t: "prop", g: "orange", price: 240, name: { en: "Kentucky Avenue",    ru: "Кентукская улица" } },
  { t: "chance" },
  { t: "prop", g: "red", price: 260, name: { en: "Indiana Avenue",       ru: "Индианская улица" } },
  { t: "prop", g: "red", price: 280, name: { en: "Illinois Avenue",      ru: "Иллинойская улица" } },
  { t: "rr", price: 200, name: { en: "B&O Railroad", ru: "Вокзал Б&О" } },
  { t: "prop", g: "red", price: 300, name: { en: "Atlantic Avenue",      ru: "Атлантическая улица" } },
  { t: "prop", g: "pink", price: 300, name: { en: "Ventnor Avenue",      ru: "Вентнорская улица" } },
  { t: "util", price: 150, name: { en: "Water Works", ru: "Водоканал" } },
  { t: "prop", g: "pink", price: 320, name: { en: "Marvin Gardens",       ru: "Марвин Гарденс" } },
  { t: "goto" },
  { t: "prop", g: "pink", price: 340, name: { en: "Pacific Avenue",       ru: "Тихоокеанская улица" } },
  { t: "chest" },
  { t: "prop", g: "red", price: 360, name: { en: "North Carolina Avenue", ru: "Улица Северной Каролины" } },
  { t: "prop", g: "red", price: 380, name: { en: "Pennsylvania Avenue", ru: "Пенсильванская улица" } },
  { t: "rr", price: 200, name: { en: "Short Line", ru: "Короткая ветка" } },
  { t: "prop", g: "darkblue", price: 400, name: { en: "Park Place",       ru: "Парк Плейс" } },
  { t: "chance" },
  { t: "prop", g: "darkblue", price: 400, name: { en: "Boardwalk",        ru: "Бордвок" } },
  { t: "tax", amount: 100, name: { en: "Luxury Tax", ru: "Налог на роскошь" } },
];

const CORNERS = {
  go:    { sub: { en: "Collect $200 passing GO", ru: "Получите $200 при прохождении СТАРТА" } },
  jail:  { sub: { en: "Just visiting",           ru: "Просто посетил" } },
  free:  { sub: { en: "Nothing happens",         ru: "Ничего не происходит" } },
  goto:  { sub: { en: "Send to Jail",            ru: "Отправиться в тюрьму" } },
};

/* ---- color groups: positions and build cost ------------------------------ */
const COLOR_GROUPS = {
  brown:    [1, 3, 6],
  lightblue:[8, 9, 11, 13, 14],
  orange:   [16, 18, 19, 21],
  red:      [23, 24, 26, 33, 34],
  pink:     [27, 29, 31],
  darkblue: [36, 38],
};
const POS_GROUP = {};
Object.keys(COLOR_GROUPS).forEach((g) => COLOR_GROUPS[g].forEach((p) => { POS_GROUP[p] = g; }));

const RAILROADS = [5, 15, 25, 35];
const UTILITIES = [12, 28];

/* ---- ------------------------------------------------------------------ */
/*  GO / JAIL / etc. special tile positions                                   */
/* ---- ------------------------------------------------------------------ */
const GO_POS = 0, JAIL_POS = 10, FREE_POS = 20, GOTO_POS = 30;
const START_CASH = 1500, GO_SALARY = 200, BAIL = 50, LUXURY_TAX = 100, INCOME_TAX = 200;

/* ==========================================================================
   Chance cards (classic 2008 redesign, 14 cards)
   effect objects are interpreted by game.js
   ========================================================================== */
const CHANCE_CARDS = [
  { t: "adv", pos: 38, en: "Advance to Boardwalk.", ru: "Вперёд — до Бордвок." },
  { t: "advpass", pos: 24, en: "Advance to Illinois Avenue. If you pass GO, collect $200.", ru: "Вперёд — до Иллинойской улицы. Проходя СТАРТ — получите $200." },
  { t: "advpass", pos: 14, en: "Advance to Virginia Avenue. If you pass GO, collect $200.", ru: "Вперёд — до Виргинской улицы. Проходя СТАРТ — получите $200." },
  { t: "rr_ride", en: "Take a ride to the nearest Railroad. If unowned, you may buy it. If owned, pay double fare.", ru: "Доедьте до ближайшего вокзала. Если не продан — можно купить. Если занят — заплатить двойную плату." },
  { t: "util_ride", en: "Advance to the nearest Utility. If unowned, you may buy it. If owned, throw dice and pay 10× the amount.", ru: "Перейдите к ближайшей коммунальной службе. Если не продана — можно купить. Если занята — бросьте кубики и заплатите в 10 раз больше." },
  { t: "money", amount: 50, en: "Bank pays you a dividend of $50.", ru: "Банк выплачивает дивиденд $50." },
  { t: "repairs", house: 25, hotel: 100, en: "Make general repairs on all your property: $25 per house, $100 per hotel.", ru: "Сделайте общие ремонтные работы на всей собственности: $25 за дом, $100 за отель." },
  { t: "getout", en: "Get Out of Jail Free. This card may be kept until needed.", ru: "Выход из тюрьмы за бесплатно. Карту можно сохранить до нужного момента." },
  { t: "back", pos: 3, en: "Go back 3 spaces.", ru: "Отступите на 3 поля назад." },
  { t: "gotojail", en: "Go to Jail. Do not pass GO. Do not collect $200.", ru: "Отправиться в тюрьму. Не проходить СТАРТ. Не получать $200." },
  { t: "repairs", house: 40, hotel: 115, en: "You are assessed for street repairs: $40 per house, $115 per hotel.", ru: "Налог на ремонт улиц: $40 за дом, $115 за отель." },
  { t: "money", amount: 150, en: "Your building loan matures. Collect $150.", ru: "Строительный кредит погашен. Получите $150." },
  { t: "money", amount: 100, en: "You have won a crossword competition. Collect $100.", ru: "Вы победили в кроссворде. Получите $100." },
  { t: "spot", en: "X marks the spot. Advance to the nearest property. If unowned, you may buy it; if owned, pay rent.", ru: "Икс отмечает место. Перейдите к ближайшей собственности. Если не продана — можно купить; если занята — заплатить аренду." },
  { t: "advpass", pos: 11, en: "Advance to St. Charles Place. If you pass GO, collect $200.", ru: "Вперёд — до Плазы Сент-Шарля. Проходя СТАРТ — получите $200." },
];

const CHEST_CARDS = [
  { t: "money", amount: 200, en: "Bank error in your favor. Collect $200.", ru: "Ошибка банка в вашу пользу. Получите $200." },
  { t: "money", amount: -50, en: "Doctor's fee. Pay $50.", ru: "Плата за врача. Заплатить $50." },
  { t: "money", amount: 50, en: "From sale of stock you get $50.", ru: "От продажи акций вы получаете $50." },
  { t: "getout", en: "Get Out of Jail Free. This card may be kept until needed.", ru: "Выход из тюрьмы за бесплатно. Карту можно сохранить до нужного момента." },
  { t: "gotojail", en: "Go to Jail. Do not pass GO. Do not collect $200.", ru: "Отправиться в тюрьму. Не проходить СТАРТ. Не получать $200." },
  { t: "money", amount: 150, en: "Holiday fund matures. Receive $150.", ru: "Встреча праздничного фонда: получить $150." },
  { t: "money", amount: 20, en: "Income tax refund. Collect $20.", ru: "Возврат подоходного налога. Получите $20." },
  { t: "birthday", en: "It is your birthday. Collect $10 from every player.", ru: "У вас день рождения. Получите по $10 от каждого игрока." },
  { t: "money", amount: 100, en: "Life insurance matures. Collect $100.", ru: "Страхование жизни погашено. Получите $100." },
  { t: "money", amount: 100, en: "You inherit $100.", ru: "Вы наследовали $100." },
  { t: "money", amount: -100, en: "Hospital fees. Pay $100.", ru: "Оплата больницы. Заплатить $100." },
  { t: "money", amount: -50, en: "School tax. Pay $50.", ru: "Школьный налог. Заплатить $50." },
  { t: "money", amount: 25, en: "Receive $25 consultancy fee.", ru: "Получите $25 за консультацию." },
  { t: "repairs", house: 40, hotel: 115, en: "You are assessed for street repairs: $40 per house, $115 per hotel.", ru: "Налог на ремонт улиц: $40 за дом, $115 за отель." },
  { t: "adv", pos: 0, en: "Advance to GO (collect $200).", ru: "Перейти на СТАРТ (получить $200)." },
  { t: "opera", en: "Grand Opera Night. Collect $50 from every player.", ru: "Вечер большой оперы. Получите по $50 от каждого игрока." },
];

/* Token emojis (used for players' pieces) */
const TOKENS = ["🚗", "🚢", "🎩", "🐶"];
const PLAYER_COLORS = ["#2f7d4f", "#c0392b", "#2f5db0", "#d9a520"];
