/* Localization: English + Russian */
const I18N = {
  en: {
    app_title: "MONOPOLY",
    setup_title: "New Game",
    setup_hint: "Choose 2–4 players. Bots play automatically.",
    add_player: "Add player",
    remove_player: "Remove",
    player: "Player",
    human: "Human",
    bot: "Bot",
    start_game: "Start game",
    new_game: "New game",
    roll_dice: "Roll dice",
    end_turn: "End turn",
    manage: "Manage estates",
    pay_bail: "Pay $50 bail",
    roll_doubles: "Roll for doubles",
    use_card: "Use Get Out of Jail Free card",
    buy: "Buy",
    decline: "Decline",
    ok: "OK",
    close: "Close",
    build: "Build",
    sell: "Sell",
    mortgage: "Mortgage",
    unmortgage: "Unmortgage",
    your_turn: "{name}: your turn",
    bot_thinking: "{name} is thinking…",
    buy_question: "Buy {prop} for ${price}?",
    card_title: "Card",
    chance: "CHANCE",
    chest: "COMMUNITY CHEST",
    property_info: "Property",
    price: "Price",
    rent: "Rent",
    with_set: "Full color set",
    house_cost: "House cost",
    mortgage_value: "Mortgage value",
    owner: "Owner",
    unowned: "Unowned",
    bank: "Bank",
    mortgaged: "Mortgaged",
    houses: "Houses",
    hotel: "Hotel",
    railroad: "Railroad",
    utility: "Utility",
    dice: "dice roll",
    no_props: "No properties yet",
    jail: "Jail",
    in_jail_msg: "{name} is in jail (turn {n}/3)",
    winner_msg: "🏆 {name} wins the game!",
    bankrupt_msg: "{name} is bankrupt!",
    not_enough_cash: "Not enough cash",
    cannot_build: "You need all properties of this color set (unmortgaged) and even building",
    go: "GO",
    go_short: "COLLECT $200 SALARY AS YOU PASS",
    visiting: "JUST VISITING",
    in_jail_label: "IN JAIL",
    free_parking: "FREE PARKING",
    go_to_jail: "GO TO JAIL",
    groups: {
      brown: "Brown", lightblue: "Light blue", pink: "Pink", orange: "Orange",
      red: "Red", yellow: "Yellow", green: "Green", darkblue: "Dark blue"
    },
    log: {
      started: "Game started. Good luck!",
      rolls: "{name} rolled {a} + {b} = {s}",
      moves: "{name} → {tile}",
      passgo: "{name} passed GO and collected $200",
      buy: "{name} bought {prop} for ${price}",
      decline: "{name} declined to buy {prop}",
      rent: "{name} paid ${amt} rent to {owner}",
      rent_bank: "{name} paid ${amt} rent (owner bankrupt)",
      tax: "{name} paid ${amt} in taxes",
      card: "{name} drew: {card}",
      to_jail: "{name} was sent to jail!",
      bail: "{name} paid $50 bail",
      jail_doubles: "{name} rolled doubles and left jail",
      jail_fail: "{name} failed to roll doubles",
      jail_three: "{name} served three turns and paid $50",
      use_card: "{name} used a Get Out of Jail Free card",
      build: "{name} built on {prop} for ${c}",
      sell_b: "{name} sold a building on {prop} for ${c}",
      mort: "{name} mortgaged {prop} (+${c})",
      unmort: "{name} unmortgaged {prop} for ${c}",
      receive: "{name} received ${amt} from the bank",
      pay: "{name} paid ${amt} to the bank",
      pay_each: "{name} paid ${amt} to each player",
      collect_each: "{name} collected ${amt} from each player",
      bankrupt: "💥 {name} is bankrupt!",
      win: "🏆 {name} wins the game!",
      trade: "{name} bought the rest of the {prop} set from {from} for ${price}",
      advance: "{name} advanced to {tile}",
      back: "{name} moved back 3 spaces",
      repairs: "{name} paid ${amt} for repairs"
    }
  },
  ru: {
    app_title: "МОНОПОЛИЯ",
    setup_title: "Новая игра",
    setup_hint: "Выберите 2–4 игроков. Боты играют автоматически.",
    add_player: "Добавить игрока",
    remove_player: "Убрать",
    player: "Игрок",
    human: "Человек",
    bot: "Бот",
    start_game: "Начать игру",
    new_game: "Новая игра",
    roll_dice: "Бросить кубики",
    end_turn: "Завершить ход",
    manage: "Управление",
    pay_bail: "Заплатить $50",
    roll_doubles: "Бросить на дубль",
    use_card: "Использовать карту «Освобождение»",
    buy: "Купить",
    decline: "Отказаться",
    ok: "ОК",
    close: "Закрыть",
    build: "Построить",
    sell: "Продать",
    mortgage: "Заложить",
    unmortgage: "Погасить залог",
    your_turn: "{name}: ваш ход",
    bot_thinking: "{name} думает…",
    buy_question: "Купить {prop} за ${price}?",
    card_title: "Карта",
    chance: "ШАНС",
    chest: "ОБЩАЯ КАЗНА",
    property_info: "Собственность",
    price: "Цена",
    rent: "Аренда",
    with_set: "Полный цвет",
    house_cost: "Стоимость дома",
    mortgage_value: "Залоговая цена",
    owner: "Владелец",
    unowned: "Не продана",
    bank: "Банк",
    mortgaged: "В залоге",
    houses: "Дома",
    hotel: "Отель",
    railroad: "Вокзал",
    utility: "Компании",
    dice: "бросок кубиков",
    no_props: "Пока нет собственности",
    jail: "Тюрьма",
    in_jail_msg: "{name} в тюрьме (ход {n}/3)",
    winner_msg: "🏆 {name} выигрывает игру!",
    bankrupt_msg: "{name} обанкротился!",
    not_enough_cash: "Недостаточно денег",
    cannot_build: "Нужны все участки цвета (без залога) и равная застройка",
    go: "СТАРТ",
    go_short: "ПРОХОДЯ ЧЕРЕЗ СТАРТ, ПОЛУЧИТЕ $200",
    visiting: "ПРОСТО ТАК",
    in_jail_label: "В ТЮРЬМЕ",
    free_parking: "БЕСПЛАТНАЯ СТОЯНКА",
    go_to_jail: "ОТПРАВИТЬСЯ В ТЮРЬМУ",
    groups: {
      brown: "Коричневые", lightblue: "Голубые", pink: "Розовые", orange: "Оранжевые",
      red: "Красные", yellow: "Жёлтые", green: "Зелёные", darkblue: "Синие"
    },
    log: {
      started: "Игра началась. Удачи!",
      rolls: "{name}: {a} + {b} = {s}",
      moves: "{name} → {tile}",
      passgo: "{name} прошёл через СТАРТ и получил $200",
      buy: "{name} купил {prop} за ${price}",
      decline: "{name} отказался покупать {prop}",
      rent: "{name} заплатил ${amt} аренды игроку {owner}",
      rent_bank: "{name} заплатил ${amt} аренды (владелец обанкротился)",
      tax: "{name} заплатил налогов ${amt}",
      card: "{name} вытянул карту: {card}",
      to_jail: "{name} отправлен в тюрьму!",
      bail: "{name} внёс залог $50",
      jail_doubles: "{name} выбросил дубль и вышел из тюрьмы",
      jail_fail: "{name} не выбросил дубль",
      jail_three: "{name} отсидел 3 хода и заплатил $50",
      use_card: "{name} использовал карту «Освобождение из тюрьмы»",
      build: "{name} построил на {prop} за ${c}",
      sell_b: "{name} продал здание на {prop} за ${c}",
      mort: "{name} заложил {prop} (+${c})",
      unmort: "{name} погасил залог {prop} за ${c}",
      receive: "{name} получил из банка ${amt}",
      pay: "{name} заплатил банку ${amt}",
      pay_each: "{name} заплатил каждому игроку по ${amt}",
      collect_each: "{name} получил от каждого игрока по ${amt}",
      bankrupt: "💥 {name} обанкротился!",
      win: "🏆 {name} выигрывает игру!",
      trade: "{name} выкупил остаток набора «{prop}» у {from} за ${price}",
      advance: "{name} переместился на {tile}",
      back: "{name} отступил на 3 клетки",
      repairs: "{name} заплатил ${amt} за ремонт"
    }
  }
};

let LANG = localStorage.getItem("mono_lang") ||
  ((navigator.language || "en").toLowerCase().startsWith("ru") ? "ru" : "en");

function t(key, params) {
  let s;
  if (key.includes(".")) {
    s = key.split(".").reduce((o, k) => (o == null ? o : o[k]), I18N[LANG]) ??
        key.split(".").reduce((o, k) => (o == null ? o : o[k]), I18N.en) ?? key;
  } else {
    s = I18N[LANG][key] ?? I18N.en[key] ?? key;
  }
  if (params) {
    for (const k in params) s = s.replaceAll("{" + k + "}", params[k]);
  }
  return s;
}

function tlog(key, params) { return t("log." + key, params); }

function setLang(lang) {
  LANG = lang;
  localStorage.setItem("mono_lang", lang);
  document.documentElement.lang = lang;
  document.querySelectorAll(".lang-btn").forEach(b =>
    b.classList.toggle("active", b.dataset.lang === lang));
  document.getElementById("appTitle").textContent = t("app_title");
  document.querySelectorAll("[data-i18n]").forEach(el =>
    el.textContent = t(el.dataset.i18n));
  if (typeof renderAll === "function") renderAll();
}
