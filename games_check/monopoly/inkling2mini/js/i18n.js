/* ==========================================================================
   i18n — UI strings EN / RU
   ========================================================================== */
const STR = {
  en: {
    appTitle: "Monopoly",
    subtitle: "Classic Edition",
    newGame: "New game",
    helpTitle: "How to play",
    rules: "Rules",
    gotIt: "Got it",
    language: "Language",
    confirmNew: "Start a new game? The current game will be lost.",
    // setup
    setupTitle: "New game",
    setupSubtitle: "Hot-seat Monopoly — share the device with your friends.",
    playerCount: "Players",
    human: "Human",
    bot: "Bot",
    namePlaceholder: "Name",
    start: "Start game",
    needPlayers: "Choose at least 2 players.",
    gameCover: "Welcome to Classic Monopoly",
    goalText: "Be the last player who can pay — bankrupt everyone else.",
    // game screen
    roll: "Roll dice",
    thinking: "thinking",
    takeTurn: "Your turn — tap the board or the big button",
    // buy modal
    buyTitle: "Buy property?",
    buySubtitle: "This property is undeveloped.",
    buy: "Buy",
    pass: "Pass",
    cannotAfford: "Not enough cash to buy.",
    // jail
    bail: "Pay $50",
    gojf: "🎟 Get Out of Jail Free",
    rollDoubles: "Roll for doubles",
    jailTitle: "In jail",
    jailSub: "You may pay $50, use a card, or roll doubles.",
    stayInJail: "Stay in jail — go to the bank next round",
    // property modal
    owner: "Owner",
    unowned: "Unowned",
    mortgaged: "Mortgaged",
    buildHouse: "🏠 Build house ($%)",
    buildHotel: "🏨 Build hotel ($%)",
    sellHouse: "Sell house (+$%)",
    sellHotel: "Sell hotel (+$%)",
    mortgage: "Mortgage (+$%)",
    unmortgage: "Unmortgage (-$%)",
    houses: "Houses",
    owned: "Owned",
    hotelWord: "Hotel",
    price: "Price",
    rentTable: "Rent (base / 1H / 2H / 3H / hotel)",
    railroadRent: "Rent per railroad owned",
    utilityRent: "Rent on both utilities",
    close: "Close",
    tapHint: "Tap any space for details",
    youOwn: "You own this",
    notYourTurn: "It is not your turn",
    errBuildNeedSet: "You need the full color set to build.",
    errNoMoney: "Not enough money.",
    errUneven: "Build evenly — first raise the properties with fewer houses.",
    errMax: "This property already has a hotel.",
    errSellNeedHouses: "No houses to sell here.",
    errCantMortgage: "Cannot mortgage a property with houses or a hotel.",
    errMortgaged: "Cannot build while a property of this set is mortgaged.",
    errNotEnoughBuildings: "No houses in the bank.",
    errNotMortgaged: "This property is not mortgaged.",
    errAlreadyMortgaged: "Already mortgaged.",
    // log messages
    msgRolled: "{name} rolled {d1} + {d2} = {sum}",
    msgDoubles: "Doubles! {name} rolls again.",
    msgThreeDoubles: "{name} rolled three doubles in a row and goes to jail!",
    msgPassedGo: "{name} passed GO and collected $200.",
    msgBought: "{name} bought {prop} for ${price}.",
    msgPassedBuy: "{name} passed on {prop}.",
    msgRentPaid: "{name} pays {to} ${rent} rent for {prop}.",
    msgRentBank: "{name} pays the Bank ${rent} rent for {prop}.",
    msgRailroadPaid: "{name} pays {to} ${rent} railroad fare.",
    msgUtilityPaid: "{name} pays {to} ${rent} utility fare.",
    msgMortgagedRent: "{prop} is mortgaged — no rent.",
    msgJustVisiting: "{name} is just visiting the jail.",
    msgFreeParking: "{name} is resting at Free Parking.",
    msgTaxIncome: "{name} pays the $200 income tax.",
    msgTaxLuxury: "{name} pays the $100 luxury tax.",
    msgToJail: "{name} was sent to jail!",
    msgJailCard: "{name} drew a “Go to Jail” card and went to jail!",
    msgJailBail: "{name} paid $50 bail and walked free.",
    msgJailCardUse: "{name} used a Get-Out-of-Jail-Free card.",
    msgJailDoubles: "{name} rolled doubles and left jail!",
    msgJailFail: "{name} rolled {d1}+{d2} — no doubles. Jail attempt {n}/3.",
    msgJailNeedBail: "{name} used the 3rd jail attempt — pays $50 and leaves.",
    msgBuiltHouse: "{name} built a house on {prop}.",
    msgBuiltHotel: "{name} built a hotel on {prop}!",
    msgSoldHouse: "{name} sold a house on {prop} (+${amount}).",
    msgSoldHotel: "{name} sold a hotel on {prop} (+${amount}).",
    msgMortgaged: "{name} mortgaged {prop} (+${amount}).",
    msgUnmortgaged: "{name} unmortgaged {prop} (-${amount}).",
    msgBankrupt: "💥 {name} is bankrupt!",
    msgBankruptBank: "All of {name}'s property returns to the Bank.",
    msgBankruptTo: "All of {name}'s property goes to {to}.",
    msgWin: "🏆 {name} wins the game!",
    msgTurnStart: "▶ {name}'s turn.",
    msgCardDrawn: "{name} drew a card:",
    msgCardMoney: "{name} gets ${amount}.",
    msgCardPay: "{name} pays ${amount}.",
    msgCardCollect: "{name} collects ${amount} from every player.",
    msgCardSend: "{name} was sent to jail.",
    msgCardWait: "{name} advances to {prop}.",
    msgCardBack: "{name} goes back {n} spaces.",
    msgCardRepairs: "{name} pays for repairs: ${amount}.",
    msgCardGive: "{name} gives {to} ${amount}.",
    msgGetOutCard: "{name} keeps a Get Out of Jail Free card.",
    msgTaxBank: "{name} pays the Bank ${amount}.",
    cardTitle: "Card",
    errTitle: "Oops",
    rulesText: "1. Roll the dice.\n2. Move forward and collect $200 whenever you pass GO.\n3. Buy unowned property.\n4. Pay rent to owners.\n5. Build houses/hotels on full color sets — evenly, not on mortgaged properties.\n6. Mortgage unimproved properties to raise cash.\n7. Jail: pay $50, use a card, or roll doubles. 3 failed rolls = forced bail.\n8. Three doubles in one turn = jail.\n9. Be the last player who can pay.",
    msgAutoSell: "{name} sold a house to make ends meet (+${amount}).",
    msgAutoMortgage: "{name} mortgaged {prop} (+${amount}).",
    msgBotBuy: "{name} bought {prop} for ${price}.",
    msgBotDecline: "{name} passed on {prop}.",
    // center panel
    youAreInJail: "In jail",
    diceRoll: "Dice",
    sum: "Sum",
    goSalary: "Collect $200 passing GO",
    // winner
    winnerTitle: "Winner",
    playAgain: "Play again",
    finalScore: "Final score",
    netWorth: "Net worth",
    propertyTaken: "{to} took everything.",
    // misc
    bank: "Bank",
    you: "You",
    notEnough: "Not enough money",
    newGameBtn: "New game",
    rulesBtn: "Rules",
    helpBtn: "Help",
    restart: "Restart",
  },

  ru: {
    appTitle: "Монополия",
    subtitle: "Классическое издание",
    newGame: "Новая игра",
    helpTitle: "Как играть",
    rules: "Правила",
    gotIt: "Понятно",
    language: "Язык",
    confirmNew: "Начать новую игру? Текущая игра будет потеряна.",
    // setup
    setupTitle: "Новая игра",
    setupSubtitle: "Классическая «Монополия» — играйте всем в одном кресле.",
    playerCount: "Игроков",
    human: "Человек",
    bot: "Компьютер",
    namePlaceholder: "Имя",
    start: "Начать игру",
    needPlayers: "Нужно выбрать минимум 2 игрока.",
    gameCover: "Добро пожаловать в Классическую Монополию",
    goalText: "Станьте последним, кто может платить — обанкротите всех соперников.",
    // game screen
    roll: "Бросить кубики",
    thinking: "думает",
    takeTurn: "Ваш ход",
    // buy modal
    buyTitle: "Купить владение?",
    buySubtitle: "Это имущество ещё не развито.",
    buy: "Купить",
    pass: "Пропустить",
    cannotAfford: "Недостаточно денег.",
    // jail
    bail: "Заплатить $50",
    gojf: "🎟 Выход из тюрьмы",
    rollDoubles: "🎲 Бросить дубли",
    jailTitle: "Тюрьма",
    jailSub: "Заплатите $50, используйте карту или бросьте дубли.",
    stayInJail: "Остаться в тюрьме",
    // property modal
    owner: "Владелец",
    unowned: "Не продано",
    mortgaged: "Заложено",
    buildHouse: "🏠 Построить дом ($%)",
    buildHotel: "🏨 Построить отель ($%)",
    sellHouse: "Продать дом (+$%)",
    sellHotel: "Продать отель (+$%)",
    mortgage: "Заложить (+$%)",
    unmortgage: "Выкупить (-$%)",
    houses: "Дома",
    owned: "Владений",
    hotelWord: "Отель",
    price: "Цена",
    rentTable: "Аренда (база / 1Д / 2Д / 3Д / отель)",
    railroadRent: "Аренда по количеству вокзала",
    utilityRent: "Аренда обеих коммунальных служб",
    close: "Закрыть",
    tapHint: "Нажмите на любую клетку — подробности",
    youOwn: "Вы владеете этим",
    notYourTurn: "Сейчас не ваш ход",
    errBuildNeedSet: "Нужно полное цветовое сочетание.",
    errNoMoney: "Недостаточно денег.",
    errUneven: "Стройте поровну — сначала поднять меньше строенные поля.",
    errMax: "Здесь уже отель.",
    errSellNeedHouses: "Нет домов для продажи.",
    errCantMortgage: "Нельзя заложить поле с домами или отелем.",
    errMortgaged: "Нельзя строить, пока поле сочетания заложено.",
    errNotEnoughBuildings: "В банке нет домов.",
    errNotMortgaged: "Это поле не заложено.",
    errAlreadyMortgaged: "Уже заложено.",
    // log messages
    msgRolled: "{name} бросил {d1} + {d2} = {sum}",
    msgDoubles: "Дубль! {name} бросает ещё раз.",
    msgThreeDoubles: "Три дубля подряд! {name} отправляется в тюрьму!",
    msgPassedGo: "{name} прошел СТАРТ и получил $200.",
    msgBought: "{name} купил {prop} за ${price}.",
    msgPassedBuy: "{name} отказался от {prop}.",
    msgRentPaid: "{name} платит {to} за {prop} ${rent}.",
    msgRentBank: "{name} платит Банку за {prop} ${rent}.",
    msgRailroadPaid: "{name} платит {to} вокзальной платы ${rent}.",
    msgFreeParking: "{name} отдыхает на свободной парковке.",
    msgJustVisiting: "{name} просто посетил тюрьму.",
    msgToJail: "{name} отправлен в тюрьму!",
    msgJailCard: "{name} вытяннул карту «В тюрьму» и отправился в тюрьму!",
    msgJailBail: "{name} заплатил $50 и вышел из тюрьмы.",
    msgJailCardUse: "{name} использовал карту «Выход из тюрьмы».",
    msgJailDoubles: "{name} выбросил дубли и вышел из тюрьмы!",
    msgJailFail: "{name} бросил {d1}+{d2} — без дубля. Попытка {n}/3.",
    msgJailNeedBail: "{name} использовал 3-ю попытку — платит $50 и выходит.",
    msgBankrupt: "💥 {name} обанкротился!",
    msgBankruptBank: "Все имущество {name} возвращается Банку.",
    msgBankruptTo: "Все имущество {name} переходит к {to}.",
    msgWin: "🏆 {name} выиграл игру!",
    msgTurnStart: "▶ Ход {name}.",
    msgCardDrawn: "{name} вытяннул карту:",
    msgCardMoney: "{name} получает ${amount}.",
    msgCardPay: "{name} платит ${amount}.",
    msgCardCollect: "{name} получает по ${amount} от всех игроков.",
    msgCardSend: "{name} отправлен в тюрьму.",
    msgCardWait: "{name} движется к {prop}.",
    msgCardBack: "{name} отступает на {n} поля.",
    msgCardRepairs: "{name} платит за ремонт: ${amount}.",
    msgCardGive: "{name} даёт {to} ${amount}.",
    msgGetOutCard: "{name} собирает карту «Выход из тюрьмы».",
    msgTaxBank: "{name} платит Банку ${amount}.",
    cardTitle: "Карта",
    errTitle: "Ошибка",
    rulesText: "1. Бросить кубики.\n2. Двигайтесь вперёд и получайте $200 при прохождении СТАРТА.\n3. Покупайте непроданную собственность.\n4. Платите аренду владельцам.\n5. Стройте дома/отели на полном цветовом наборе — поровну, с недостроенных объектов.\n6. Залог недостроенных объектов для пополнения денег.\n7. Тюрьма: заплатить $50, использовать карту или бросить дубли. 3 неудачных попытки — принудительная порука $50.\n8. Три дубля за один ход — в тюрьму.\n9. Станьте последним, кто может платить.",
    msgAutoSell: "{name} продал дом в нужный момент (+${amount}).",
    msgAutoMortgage: "{name} заложил {prop} (+${amount}).",
    msgBuiltHouse: "{name} построил дом на {prop}.",
    msgBuiltHotel: "{name} построил отель на {prop}!",
    msgMortgaged: "{name} заложил {prop} (+${amount}).",
    msgMortgagedRent: "{prop} заложено — аренды нет.",
    msgSoldHouse: "{name} продал дом на {prop} (+${amount}).",
    msgSoldHotel: "{name} продал отель на {prop} (+${amount}).",
    msgUnmortgaged: "{name} выкупил {prop} (-${amount}).",
    msgBotBuy: "{name} купил {prop} за ${price}.",
    msgBotDecline: "{name} отказался от {prop}.",
    // center panel
    youAreInJail: "В тюрьме",
    diceRoll: "Кубики",
    sum: "Сумма",
    goSalary: "Получите $200 при прохождении СТАРТА",
    // winner
    winnerTitle: "Победитель",
    playAgain: "Играть снова",
    finalScore: "Итоги",
    netWorth: "Стоимость активов",
    propertyTaken: "{to} получает всё.",
    // misc
    bank: "Банк",
    you: "Вы",
    notEnough: "Недостаточно денег",
    newGameBtn: "Новая игра",
    rulesBtn: "Правила",
    helpBtn: "Помощь",
    restart: "Заново",
  },
};

let LANG = "en";
function setLang(l) { LANG = l === "ru" ? "ru" : "en"; }
function t(key, vars) {
  let s = (STR[LANG] && STR[LANG][key]) || STR.en[key] || key;
  if (vars) Object.keys(vars).forEach((k) => { s = s.replace(new RegExp("\\{" + k + "\\}", "g"), vars[k]); });
  return s;
}

function money(n) {
  return "$" + (n < 0 ? "-" : "") + Math.abs(n).toLocaleString("en-US");
}
function moneyU(n) { return (n < 0 ? "−" : "") + "$" + Math.abs(n).toLocaleString("en-US"); }

function tileName(pos) {
  const tile = BOARD[pos];
  if (tile.t === "go") return LANG === "ru" ? "СТАРТ" : "GO";
  if (tile.t === "jail") return LANG === "ru" ? "ТЮРЬМА" : "IN JAIL";
  if (tile.t === "free") return LANG === "ru" ? "БЕСПЛАТНАЯ ПАРКОВКА" : "FREE PARKING";
  if (tile.t === "goto") return LANG === "ru" ? "В ТЮРЬМУ" : "GO TO JAIL";
  if (tile.t === "chance") return LANG === "ru" ? "СЧАСТЬЕ" : "CHANCE";
  if (tile.t === "chest") return LANG === "ru" ? "ОБЩЕСТВЕННЫЙ СУНДУК" : "COMMUNITY CHEST";
  if (tile.name) return tile.name[LANG];
  return "";
}

function tileSub(pos) {
  const tile = BOARD[pos];
  if (tile.t === "go") return CORNERS.go.sub[LANG];
  if (tile.t === "jail") return CORNERS.jail.sub[LANG];
  if (tile.t === "free") return CORNERS.free.sub[LANG];
  if (tile.t === "goto") return CORNERS.goto.sub[LANG];
  if (tile.t === "tax") return money(tile.amount);
  if (tile.t === "chance") return LANG === "ru" ? "Карта Случайного состояния" : "Luck card";
  if (tile.t === "chest") return LANG === "ru" ? "Карта Общественного сундука" : "Community Chest card";
  if (tile.t === "rr") return "$" + tile.price;
  if (tile.t === "util") return "$" + tile.price;
  if (tile.t === "prop") return "$" + tile.price;
  return "";
}

function goText() { return t("goSalary"); }
function moneyFmt(n) { return "$" + Math.abs(n).toLocaleString("en-US"); }
function passGoAmount() { return 200; }
