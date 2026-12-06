/* UI strings, EN + RU */
(function (root) {
  'use strict';

  var STRINGS = {
    en: {
      appTitle: 'Monopoly',
      subtitle: 'Classic Edition',
      newGame: 'New game',
      rules: 'Rules',
      help: 'Help',
      helpTitle: 'How to play',
      gotIt: 'Got it',
      helpText:
        '<b>Goal:</b> be the last player who can pay — bankrupt everyone else.<br>' +
        '<b>Your turn:</b> press 🎲 to roll and move. Doubles let you roll again.<br>' +
        '<b>Buying:</b> land on an unowned property and choose Buy, or Pass.<br>' +
        '<b>Rent:</b> landing on a rival\u2019s property costs rent. Own a full color set to double the base rent.<br>' +
        '<b>Building:</b> with a full color set, tap your property to build houses (evenly) and hotels.<br>' +
        '<b>Cash:</b> mortgage or sell houses when you need money; debts are settled automatically.<br>' +
        '<b>Jail:</b> pay $50, use a Get-Out-of-Jail-Free card, or roll doubles (3 tries).<br>' +
        '<b>Buy from a player:</b> tap a property owned by someone else and press “Buy from …” to offer double the printed price.<br>' +
        '<b>Trading:</b> computer players may also offer to buy streets you need.<br>' +
        '<b>Winning:</b> the last solvent player wins; if it drags on, net worth decides.',
      language: 'Language',
      // setup
      setupTitle: 'New game',
      playerCount: 'Players',
      namePlaceholder: 'Name',
      typeHuman: 'Human',
      typeBot: 'Computer',
      start: 'Start game',
      playersNeeded: 'You need at least 2 players.',
      // controls
      roll: '🎲 Roll dice',
      rollAgain: '🎲 Roll again (doubles!)',
      buy: 'Buy',
      pass: 'Pass',
      payJail: '💵 Pay $50',
      rollDoubles: '🎲 Roll for doubles',
      useGojf: '🎟 Get Out of Jail Free',
      botThinking: '🤖 Computer is thinking…',
      yourTurn: 'Your turn',
      turnOf: '{name}\u2019s turn',
      inJailBadge: 'in jail',
      gojfBadge: '🎟 ×{n}',
      bankruptBadge: 'bankrupt',
      // property modal
      price: 'Price',
      rent: 'Rent',
      rentFullSet: 'Full color set',
      rent1: '1 house',
      rent2: '2 houses',
      rent3: '3 houses',
      rent4: '4 houses',
      rentHotel: 'Hotel',
      rentRR1: '1 Railroad',
      rentRR2: '2 Railroads',
      rentRR3: '3 Railroads',
      rentRR4: '4 Railroads',
      rentUtil1: 'One utility: 4× dice',
      rentUtil2: 'Both utilities: 10× dice',
      houseCost: 'House cost',
      mortgageValue: 'Mortgage value',
      owner: 'Owner',
      bank: 'Bank',
      unowned: 'Unowned',
      mortgaged: 'MORTGAGED',
      build: '🏠 Build house',
      buildHotel: '🏨 Build hotel',
      sellHouse: 'Sell house',
      mortgage: 'Mortgage',
      unmortgage: 'Unmortgage',
      houses: 'Houses',
      hotelWord: 'Hotel',
      close: 'Close',
      yourPropertyHint: 'Tap your properties during your turn to build, sell or mortgage.',
      buyFromOwner: 'Buy from {name} — ${price}',
      tradeDone: 'Bought {prop} for ${price}.',
      // build errors
      errNotOwner: 'You do not own this property.',
      errNotYourTurn: 'You can only manage properties on your turn.',
      errNeedSet: 'You need the full color set to build.',
      errMortgagedGroup: 'Cannot build while a property of the set is mortgaged.',
      errUneven: 'Build evenly: raise the properties with fewest houses first.',
      errMax: 'This property already has a hotel.',
      errNoMoney: 'Not enough money.',
      errSellUneven: 'Sell evenly: remove houses from the most built properties first.',
      errNothingToSell: 'No houses to sell here.',
      errMortgaged: 'Cannot mortgage a property that has buildings in its color set.',
      errAlreadyMortgaged: 'Already mortgaged.',
      errNotMortgaged: 'Not mortgaged.',
      errUnmortgageMoney: 'Not enough money to lift the mortgage.',
      errNotProperty: 'That is not a property.',
      errGameOver: 'The game is over.',
      errOwnProperty: 'You already own this property.',
      errUnowned: 'Nobody owns this property.',
      errTradeHasHouses: 'The owner has houses here — sell them before buying.',
      errTradeMortgaged: 'This property is mortgaged and cannot be traded.',
      // log messages
      msgRolled: '{name} rolled {d1} + {d2} = {sum}',
      msgDoubles: 'Doubles! {name} rolls again.',
      msgThreeDoubles: 'Three doubles in a row — {name} goes to jail!',
      msgPassedGo: '{name} passed GO and collected $200.',
      msgBought: '{name} bought {prop} for ${price}.',
      msgPassedBuy: '{name} passed on {prop}.',
      msgCantAfford: '{name} cannot afford {prop} (${price}).',
      msgOwnProperty: '{name} landed on their own property.',
      msgPaidRent: '{name} paid {to} ${rent} rent for {prop}.',
      msgPaidRentBank: '{name} paid the Bank ${rent} for {prop}.',
      msgRentMortgaged: '{prop} is mortgaged — no rent.',
      msgGoToJailSquare: '{name} was sent to jail!',
      msgGoToJailCard: '{name} drew a "Go to Jail" card and was sent to jail!',
      msgJailVisit: '{name} is just visiting.',
      msgTaxIncome: '{name} paid ${amount} income tax.',
      msgTaxLuxury: '{name} paid ${amount} luxury tax.',
      msgFreeParking: '{name} is resting at Free Parking.',
      msgDrawnCard: '{name} drew a card:',
      msgCardPay: '{name} pays ${amount} (card).',
      msgCardPayTo: '{name} paid {to} ${amount} (card).',
      msgJailPaid: '{name} paid $50 and walked free.',
      msgJailCard: '{name} used a "Get Out of Jail Free" card.',
      msgJailDoubles: '{name} rolled doubles and left jail!',
      msgJailFail: '{name} failed to roll doubles ({n}/3) and stays in jail.',
      msgJailThirdFail: '{name} failed a third time, paid $50 and moved.',
      msgBuilt: '{name} built a house on {prop}.',
      msgHotelBuilt: '{name} built a hotel on {prop}!',
      msgHouseSold: '{name} sold a house on {prop} (+${amount}).',
      msgMortgaged: '{name} mortgaged {prop} for ${amount}.',
      msgUnmortgaged: '{name} lifted the mortgage on {prop} for ${amount}.',
      msgAutoSellHouse: 'To raise money, {name} sold a house on {prop} (+${amount}).',
      msgAutoMortgage: 'To raise money, {name} mortgaged {prop} (+${amount}).',
      msgBankrupt: '💥 {name} went bankrupt!',
      msgBankruptToBank: 'All of {name}\u2019s property returns to the Bank.',
      msgBankruptToPlayer: '{name} handed everything over to {to}.',
      msgWin: '🏆 {name} wins the game!',
      msgTurnStart: '▶ {name}\u2019s turn.',
      msgTrade: '{name} bought {prop} from {to} for ${price} (trade).',
      msgTradeOffer: '{name} offers ${price} for your {prop}.',
      msgTradeAccepted: '{name} bought {prop} from {to} for ${price} (trade).',
      msgTradeDeclined: '{name} declined to sell {prop}.',
      offerTitle: 'Trade offer',
      offerText: '{name} wants to buy your {prop} for ${price}.',
      accept: 'Accept',
      decline: 'Decline',
      msgTimeUp: 'The game has dragged on — the winner is decided by net worth!',
      // misc
      chance: 'Chance',
      chest: 'Community Chest',
      chanceShort: 'CHANCE',
      chestShort: 'COMMUNITY CHEST',
      goText: 'Collect $200 salary as you pass',
      jailVisiting: 'Just visiting',
      goToJailText: 'Go directly to Jail',
      freeparkingText: 'Nothing happens here',
      taxIncomeText: 'Pay $200',
      taxLuxuryText: 'Pay $75',
      money: 'Money',
      property: 'Property',
      boardOf: 'Board',
      rulesText:
        '<b>Goal:</b> be the last player solvent, driving everyone else bankrupt.<br>' +
        '<b>Turn:</b> roll two dice and move. Roll doubles to roll again; three doubles in a row sends you to Jail.<br>' +
        '<b>Buying:</b> land on an unowned property and buy it from the Bank, or pass.<br>' +
        '<b>Rent:</b> landing on another player\u2019s property means paying rent. A full color set doubles the base rent and allows building.<br>' +
        '<b>Building:</b> houses must be built and sold evenly across a full color set; 4 houses + cost = hotel.<br>' +
        '<b>Mortgages:</b> raise cash for half the price; lift later for 10% interest. Mortgaged properties earn no rent.<br>' +
        '<b>Jail:</b> pay $50, use a "Get Out of Jail Free" card, or roll doubles (max 3 attempts; after the third failure you pay $50 and move).<br>' +
        '<b>Railroads</b> earn $25/50/100/200 by how many you own. <b>Utilities</b> earn 4× (one) or 10× (both) the dice roll.<br>' +
        '<b>Bankruptcy:</b> if you cannot pay, your property is automatically sold/mortgaged; if that\u2019s not enough, you are out of the game.<br>' +
        '<b>Trading:</b> to keep the game moving, computer players may buy missing streets of a color set from each other — and from you — at double the printed price.',
      tapHint: 'Tap any space for details',
      dice: 'Dice',
      sum: 'Sum',
      vs: 'vs',
      playAgain: 'Play again',
      winnerIs: 'Winner',
      confirmNewGame: 'Start a new game? The current game will be lost.'
    },

    ru: {
      appTitle: 'Монополия',
      subtitle: 'Классическое издание',
      newGame: 'Новая игра',
      rules: 'Правила',
      help: 'Помощь',
      helpTitle: 'Как играть',
      gotIt: 'Понятно',
      helpText:
        '<b>Цель:</b> последним остаться тем, кто может платить — разорите всех соперников.<br>' +
        '<b>Ваш ход:</b> нажмите 🎲, чтобы бросить кубики и двинуться. Дубль — бросок ещё раз.<br>' +
        '<b>Покупка:</b> встаньте на свободную недвижимость и выберите «Купить» или «Отказаться».<br>' +
        '<b>Аренда:</b> чужая недвижимость — платите аренду. Полный комплект цвета удваивает базовую аренду.<br>' +
        '<b>Стройка:</b> с полным комплектом цвета нажмите на своё свойство, чтобы строить дома (поровну) и отели.<br>' +
        '<b>Деньги:</b> закладывайте или продавайте дома, когда не хватает; долги списываются автоматически.<br>' +
        '<b>Тюрьма:</b> заплатите $50, используйте карту «Бесплатный выход» или бросайте дубли (3 попытки).<br>' +
        '<b>Купить у игрока:</b> нажмите на чужую недвижимость и выберите «Купить у …» — предложите двойную цену.<br>' +
        '<b>Сделки:</b> компьютерные игроки тоже могут предлагать выкупить нужные вам улицы.<br>' +
        '<b>Победа:</b> выигрывает последний платёжеспособный игрок; если игра затянулась — решает стоимость активов.',
      language: 'Язык',
      setupTitle: 'Новая игра',
      playerCount: 'Игроки',
      namePlaceholder: 'Имя',
      typeHuman: 'Игрок',
      typeBot: 'Компьютер',
      start: 'Начать игру',
      playersNeeded: 'Нужно минимум 2 игрока.',
      roll: '🎲 Бросить кубики',
      rollAgain: '🎲 Бросить ещё (дубль!)',
      buy: 'Купить',
      pass: 'Отказаться',
      payJail: '💵 Заплатить $50',
      rollDoubles: '🎲 Бросок на дубли',
      useGojf: '🎟 Выйти из тюрьмы бесплатно',
      botThinking: '🤖 Компьютер думает…',
      yourTurn: 'Ваш ход',
      turnOf: 'Ход игрока: {name}',
      inJailBadge: 'в тюрьме',
      gojfBadge: '🎟 ×{n}',
      bankruptBadge: 'банкрот',
      price: 'Цена',
      rent: 'Аренда',
      rentFullSet: 'Полный комплект цвета',
      rent1: '1 дом',
      rent2: '2 дома',
      rent3: '3 дома',
      rent4: '4 дома',
      rentHotel: 'Отель',
      rentRR1: '1 железная дорога',
      rentRR2: '2 железные дороги',
      rentRR3: '3 железные дороги',
      rentRR4: '4 железные дороги',
      rentUtil1: 'Одно предприятие: 4× кубики',
      rentUtil2: 'Оба предприятия: 10× кубики',
      houseCost: 'Стоимость дома',
      mortgageValue: 'Залог',
      owner: 'Владелец',
      bank: 'Банк',
      unowned: 'Свободно',
      mortgaged: 'В ЗАЛОГЕ',
      build: '🏠 Построить дом',
      buildHotel: '🏨 Построить отель',
      sellHouse: 'Продать дом',
      mortgage: 'Заложить',
      unmortgage: 'Выкупить из залога',
      houses: 'Дома',
      hotelWord: 'Отель',
      close: 'Закрыть',
      yourPropertyHint: 'Нажимайте на свои свойства в свой ход, чтобы строить, продавать или закладывать.',
      buyFromOwner: 'Купить у {name} — ${price}',
      tradeDone: 'Куплено: {prop} за ${price}.',
      errNotOwner: 'Это не ваша недвижимость.',
      errNotYourTurn: 'Управлять недвижимостью можно только в свой ход.',
      errNeedSet: 'Нужен весь комплект цвета, чтобы строить.',
      errMortgagedGroup: 'Нельзя строить, пока свойство комплекта в залоге.',
      errUneven: 'Стройте поровну: сначала те, что с меньшим числом домов.',
      errMax: 'На этом свойстве уже отель.',
      errNoMoney: 'Не хватает денег.',
      errSellUneven: 'Продавайте поровну: сначала там, где больше домов.',
      errNothingToSell: 'Здесь нечего продавать.',
      errMortgaged: 'Нельзя закладывать недвижимость с постройками в комплекте цвета.',
      errAlreadyMortgaged: 'Уже в залоге.',
      errNotMortgaged: 'Не в залоге.',
      errUnmortgageMoney: 'Не хватает денег на выкуп.',
      errNotProperty: 'Это не недвижимость.',
      errGameOver: 'Игра уже окончена.',
      errOwnProperty: 'Вы уже владеете этой недвижимостью.',
      errUnowned: 'Этот объект никому не принадлежит.',
      errTradeHasHouses: 'У владельца здесь дома — сначала продайте их.',
      errTradeMortgaged: 'Эта недвижимость в залоге и не может продаваться.',
      msgRolled: '{name} выбросил {d1} + {d2} = {sum}',
      msgDoubles: 'Дубль! {name} бросает ещё раз.',
      msgThreeDoubles: 'Три дубля подряд — {name} отправляется в тюрьму!',
      msgPassedGo: '{name} прошёл СТАРТ и получил $200.',
      msgBought: '{name} купил {prop} за ${price}.',
      msgPassedBuy: '{name} отказался от покупки: {prop}.',
      msgCantAfford: 'У {name} не хватает денег на {prop} (${price}).',
      msgOwnProperty: '{name} остановился на своей недвижимости.',
      msgPaidRent: '{name} заплатил {to} ${rent} аренды за {prop}.',
      msgPaidRentBank: '{name} заплатил Банку ${rent} за {prop}.',
      msgRentMortgaged: '{prop} в залоге — аренда не платится.',
      msgGoToJailSquare: '{name} отправлен в тюрьму!',
      msgGoToJailCard: '{name} вытянул карту «Отправляйтесь в тюрьму» и идёт за решётку!',
      msgJailVisit: '{name} просто в гостях.',
      msgTaxIncome: '{name} заплатил подоходный налог ${amount}.',
      msgTaxLuxury: '{name} заплатил налог на роскошь ${amount}.',
      msgFreeParking: '{name} отдыхает на бесплатной парковке.',
      msgDrawnCard: '{name} тянет карту:',
      msgCardPay: '{name} платит ${amount} по карте.',
      msgCardPayTo: '{name} заплатил {to} ${amount} по карте.',
      msgJailPaid: '{name} заплатил $50 и вышел на свободу.',
      msgJailCard: '{name} использовал карту «Бесплатный выход из тюрьмы».',
      msgJailDoubles: '{name} выбросил дубли и выходит из тюрьмы!',
      msgJailFail: '{name} не выбросил дубли ({n}/3) и остаётся в тюрьме.',
      msgJailThirdFail: '{name} не справился в третий раз, заплатил $50 и двинулся дальше.',
      msgBuilt: '{name} построил дом: {prop}.',
      msgHotelBuilt: '{name} построил отель: {prop}!',
      msgHouseSold: '{name} продал дом: {prop} (+${amount}).',
      msgMortgaged: '{name} заложил {prop} за ${amount}.',
      msgUnmortgaged: '{name} выкупил {prop} из залога за ${amount}.',
      msgAutoSellHouse: 'Ради денег {name} продал дом: {prop} (+${amount}).',
      msgAutoMortgage: 'Ради денег {name} заложил {prop} (+${amount}).',
      msgBankrupt: '💥 {name} обанкротился!',
      msgBankruptToBank: 'Вся недвижимость {name} возвращается Банку.',
      msgBankruptToPlayer: '{name} передал всё игроку {to}.',
      msgWin: '🏆 Победитель — {name}!',
      msgTurnStart: '▶ Ход игрока: {name}.',
      msgTrade: '{name} выкупил у {to} {prop} за ${price} (сделка).',
      msgTradeOffer: '{name} предлагает ${price} за вашу недвижимость: {prop}.',
      msgTradeAccepted: '{name} выкупил у {to} {prop} за ${price} (сделка).',
      msgTradeDeclined: '{name} отказался продать {prop}.',
      offerTitle: 'Предложение покупки',
      offerText: '{name} хочет выкупить вашу недвижимость «{prop}» за ${price}.',
      accept: 'Принять',
      decline: 'Отклонить',
      msgTimeUp: 'Игра затянулась — победитель определяется по стоимости активов!',
      chance: 'Шанс',
      chest: 'Общественная казна',
      chanceShort: 'ШАНС',
      chestShort: 'ОБЩ. КАЗНА',
      goText: 'Получите $200, проходя или останавливаясь на СТАРТЕ',
      jailVisiting: 'Просто в гостях',
      goToJailText: 'Идите сразу в тюрьму',
      freeparkingText: 'Здесь ничего не происходит',
      taxIncomeText: 'Заплатите $200',
      taxLuxuryText: 'Заплатите $75',
      money: 'Деньги',
      property: 'Недвижимость',
      boardOf: 'Поле',
      rulesText:
        '<b>Цель:</b> последним остаться в игре, разорив всех соперников.<br>' +
        '<b>Ход:</b> бросьте два кубика и двигайтесь. Дубль — бросок ещё раз; три дубля подряд — тюрьма.<br>' +
        '<b>Покупка:</b> встаньте на свободную недвижимость и купите её у Банка или откажитесь.<br>' +
        '<b>Аренда:</b> чужая недвижимость — платите аренду. Полный комплект цвета удваивает аренду и открывает стройку.<br>' +
        '<b>Стройка:</b> дома строятся и продаются поровну по всему комплекту; 4 дома + стоимость = отель.<br>' +
        '<b>Залог:</b> можно заложить вещь за половину цены; выкуп — с 10% переплатой. Залоговая недвижимость аренды не приносит.<br>' +
        '<b>Тюрьма:</b> заплатите $50, используйте карту «Бесплатный выход» или бросайте дубли (максимум 3 попытки; после третьей — платите $50 и ходите).<br>' +
        '<b>Железные дороги</b> приносят $25/50/100/200 по их количеству. <b>Предприятия</b> — 4× (одно) или 10× (оба) от суммы кубиков.<br>' +
        '<b>Банкрот:</b> не хватает денег — недвижимость продаётся и закладывается автоматически; если всё равно не хватает — вы выбываете.<br>' +
        '<b>Сделки:</b> чтобы игра не буксовала, компьютерные игроки могут выкупать друг у друга недостающие улицы комплекта цвета — а также у вас — за двойную цену.',
      tapHint: 'Нажмите на клетку, чтобы увидеть подробности',
      dice: 'Кубики',
      sum: 'Сумма',
      vs: 'против',
      playAgain: 'Играть снова',
      winnerIs: 'Победитель',
      confirmNewGame: 'Начать новую игру? Текущая партия будет потеряна.'
    }
  };

  var I18N = {
    lang: 'en',
    set: function (l) { this.lang = (l === 'ru') ? 'ru' : 'en'; },
    t: function (key, params) {
      var s = (STRINGS[this.lang] && STRINGS[this.lang][key]) || STRINGS.en[key] || key;
      if (params) {
        s = s.replace(/\{(\w+)\}/g, function (m, p) {
          return (params[p] !== undefined && params[p] !== null) ? String(params[p]) : m;
        });
      }
      return s;
    },
    strings: STRINGS
  };

  root.I18N = I18N;
  if (typeof module !== 'undefined' && module.exports) module.exports = I18N;
})(typeof window !== 'undefined' ? window : globalThis);