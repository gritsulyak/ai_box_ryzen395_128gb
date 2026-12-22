'use strict';
/* Поле чудес — data: i18n, themes, cartoon opponents, prizes. */

const I18N = {
  title:      { ru: 'Поле чудес', en: 'Field of Wonders' },
  subtitle:   { ru: 'Field of Wonders', en: 'Поле чудес' },
  rulesBtn:   { ru: 'Правила', en: 'Rules' },
  homeBtn:    { ru: 'Сначала', en: 'Start' },
  hostName:   { ru: 'Ведущий', en: 'The Host' },
  heroTitle:  { ru: 'Добро пожаловать в студию!', en: 'Welcome to the studio!' },
  heroText:   { ru: 'Крутите барабан, называйте буквы и отгадывайте существительное из Большого словаря — в компании мультяшных соперников.',
                en: 'Spin the wheel, call letters and guess a noun from the Big Dictionary — with cartoon opponents.' },
  setupSpeech:{ ru: 'Привет, друзья! В студию! Большой словарь ждёт — и поехали!',
                en: 'Hello, friends! To the studio! The Big Dictionary awaits — let\'s go!' },
  chooseTheme:{ ru: '📚 Большой словарь', en: '📚 Big Dictionary' },
  chooseMode: { ru: '🎲 Режим игры', en: '🎲 Game mode' },
  modeQuick:  { ru: 'Быстрая игра', en: 'Quick game' },
  modeQuickDesc: { ru: '1 тур · вы + 2 соперника', en: '1 round · you + 2 opponents' },
  modeFull:   { ru: 'Полный показ', en: 'Full show' },
  modeFullDesc: { ru: '3 тура + финал + супер-игра', en: '3 rounds + final + super game' },
  yourName:   { ru: '👤 Ваше имя', en: '👤 Your name' },
  opponents:  { ru: '🎭 Соперники', en: '🎭 Opponents' },
  opponentsDesc: { ru: 'Винни-Пыж, Карлсен, Мажа, Леопольт, Незнайко и Чуберашка — каждый со своим характером. Пиксель-герои по мотивам мультфильмов, с изменёнными именами.',
                   en: 'Winnie the Puh, Karlson, Mashia, Leopolt, Nesnaiko and Chuburoshka — each with their own character. Pixel heroes inspired by cartoons, with altered names.' },
  startBtn:   { ru: '▶ В студию!', en: '▶ To the studio!' },
  spin:       { ru: 'Крутить барабан', en: 'Spin the wheel' },
  guessWord:  { ru: 'Назвать слово', en: 'Guess the word' },
  legendSpin: { ru: 'Крутите → называйте букву', en: 'Spin → call a letter' },
  legendHit:  { ru: 'Попадание — ход ваш', en: 'Hit — turn stays with you' },
  legendMiss: { ru: 'Промах — ход переходит', en: 'Miss — turn passes' },
  legendBankrupt: { ru: 'Банкрот — счёт обнулён', en: 'Bankrupt — score wiped out' },
  prizesTitle:{ ru: '🏆 Финал! Призы в студию!', en: '🏆 Final! Prizes to the studio!' },
  superBtn:   { ru: 'Супер-игра!', en: 'Super game!' },
  finishBtn:  { ru: 'Завершить показ', en: 'End the show' },
  superTitle: { ru: '🌟 Супер-игра', en: '🌟 Super Game' },
  superWarn:  { ru: 'Если проиграете — купленные призы уйдут! Победа — главный приз.',
                en: 'Lose, and your bought prizes go away! Win — and the grand prize is yours.' },
  superPicks: { ru: 'Выберите 4 буквы, затем введите слово целиком:',
                en: 'Pick 4 letters, then type the whole word:' },
  checkBtn:   { ru: 'Проверить', en: 'Check' },
  againBtn:   { ru: '🔄 Играть снова', en: '🔄 Play again' },
  you:        { ru: 'Вы', en: 'You' },
  round:      { ru: 'Тур {n}', en: 'Round {n}' },
  finalRound: { ru: 'Финал', en: 'Final' },
  yourTurn:   { ru: '🎯 Ваш ход!', en: '🎯 Your turn!' },
  turnOf:     { ru: '🎯 Ход: {name}', en: '🎯 {name}\'s turn' },
  themeIs:    { ru: 'Тема: {theme}', en: 'Theme: {theme}' },
  hintIs:     { ru: 'Подсказка: {hint}', en: 'Clue: {hint}' },
  pickLetter: { ru: 'Назовите букву!', en: 'Name a letter!' },
  pickPosition: { ru: 'Сектор «+»: укажите позицию буквы (все её места откроются):',
                  en: '“+” sector: pick a position — every occurrence opens:' },
  freeLetter: { ru: 'Сектор «Шанс»: бесплатная буква, без очков!',
                en: '“Chance” sector: a free letter, no points!' },
  letterHit:  { ru: 'Есть такая буква! +{pts} ({name})', en: 'There is such a letter! +{pts} ({name})' },
  letterMiss: { ru: 'Такой буквы нет. Ход переходит. ({name})', en: 'No such letter. Turn passes. ({name})' },
  guessWordTitle: { ru: 'Назвать слово', en: 'Guess the word' },
  guessWordPrompt:{ ru: 'Введите слово целиком. Если ошибётесь — выбываете из этого тура!',
                    en: 'Type the whole word. A mistake and you\'re out of this round!' },
  cancel:     { ru: 'Отмена', en: 'Cancel' },
  confirmGuess: { ru: 'Назвать!', en: 'Say it!' },
  wordGuessed: { ru: '🎉 {name} назвал(а) слово: {word}!', en: '🎉 {name} guessed the word: {word}!' },
  wordWrong:  { ru: '❌ Неверно! {name} выбывает из тура.', en: '❌ Wrong! {name} is out of this round.' },
  roundWinner: { ru: '🏆 Победитель тура: {name}!', en: '🏆 Round winner: {name}!' },
  roundWinnerBonus: { ru: 'Бонус победителя: +1000', en: 'Winner bonus: +1000' },
  lastLetter: { ru: 'Последняя буква открыта — тур окончен!', en: 'Last letter opened — round over!' },
  bankruptMsg:{ ru: '💀 БАНКРОТ! {name} теряет все очки тура.', en: '💀 BANKRUPT! {name} loses all points.' },
  zeroMsg:    { ru: '0 — очки сохранены, но ход переходит. ({name})', en: '0 — points kept, but the turn passes. ({name})' },
  x2Msg:      { ru: '✖️2 — очки {name} удвоены!', en: '✖️2 — {name}\'s points doubled!' },
  prizeMsg:   { ru: '🎁 Сектор «Приз»! Что делать, {name}?', en: '🎁 Prize sector! What now, {name}?' },
  takePrize:  { ru: '🎁 Забрать приз и выйти из тура', en: '🎁 Take the prize and leave the round' },
  takePrizeDesc: { ru: 'Получаете подарок и выбываете из тура.', en: 'You get a gift and leave the round.' },
  continuePrize: { ru: '➕ Продолжить и взять +750', en: '➕ Continue and take +750' },
  continuePrizeDesc: { ru: 'Остаётесь в игре, очки сохраняются.', en: 'Stay in the game, points kept.' },
  botTookPrize: { ru: '🎁 {name} забирает приз и выходит из тура!', en: '🎁 {name} takes the prize and leaves the round!' },
  botKeptPrize: { ru: '{name} отказывается от приза и получает +750.', en: '{name} declines the prize and gets +750.' },
  prizeGift:  { ru: '🎁 {name} ушёл с подарком: {gift}!', en: '🎁 {name} left with a gift: {gift}!' },
  streakBonus:{ ru: '🌟 Три буквы подряд! Выберите сундук — в одном деньги (+500, нельзя потерять), в другом — пусто.',
                en: '🌟 Three letters in a row! Pick a chest — one has money (+500, safe), the other is empty.' },
  streakWin:  { ru: '💰 +500 в копилку! Эти деньги нельзя потерять.', en: '💰 +500 in the safe! These can\'t be lost.' },
  streakLose: { ru: '🕳️ Пустой сундук. Но ход остаётся вашим!', en: '🕳️ Empty chest. But the turn stays with you!' },
  pickChest:  { ru: 'Выбрать сундук', en: 'Pick a chest' },
  wheelSector: { ru: 'Сектор: {sector}', en: 'Sector: {sector}' },
  noMoreActive: { ru: 'Остался один игрок — тур завершён!', en: 'One player left — round over!' },
  notAdvanced: { ru: 'Вы не выиграли ни одного тура и не попадаете в финал.',
                 en: 'You won no rounds and don\'t reach the final.' },
  finalWinnerYou: { ru: 'Вы победили в финале! Призы в студию!', en: 'You won the final! Prizes to the studio!' },
  finalWinnerBot: { ru: '{name} выиграл(а) финал.', en: '{name} won the final.' },
  yourScore:  { ru: 'Ваш счёт: {score} очков', en: 'Your score: {score} points' },
  buyPrize:   { ru: 'Купить', en: 'Buy' },
  bought:     { ru: 'Куплено!', en: 'Bought!' },
  insufficient: { ru: 'Не хватает очков!', en: 'Not enough points!' },
  yourPrizes: { ru: 'Ваши призы: {list}', en: 'Your prizes: {list}' },
  noPrizes:   { ru: 'Пока пусто — купите что-нибудь!', en: 'Nothing yet — buy something!' },
  superSpinTitle: { ru: 'Крутите — выберите главный приз!', en: 'Spin — choose the grand prize!' },
  superSpinBtn: { ru: '🎡 Крутить за приз', en: '🎡 Spin for a prize' },
  superWon:   { ru: '🎉 ПОБЕДА! Главный приз — {prize} — ваш!', en: '🎉 WIN! The grand prize — {prize} — is yours!' },
  superLost:  { ru: '💔 Не угадали. Купленные призы уходят…', en: '💔 Wrong. Your bought prizes are gone…' },
  timeUp:     { ru: '⏱ Время вышло!', en: '⏱ Time\'s up!' },
  picksLeft:  { ru: 'Букв осталось: {n}', en: 'Letters left: {n}' },
  enterWord:  { ru: 'Введите слово целиком:', en: 'Type the whole word:' },
  youWonShow: { ru: '🏆 Вы победитель «Поля чудес»!', en: '🏆 You are the winner of Field of Wonders!' },
  youLostShow:{ ru: 'Показ окончен. Спасибо за игру!', en: 'The show is over. Thanks for playing!' },
  gamesPlayed:{ ru: 'Игр сыграно', en: 'Games played' },
  showsWon:   { ru: 'Показов выиграно', en: 'Shows won' },
  bestScore:  { ru: 'Лучший счёт', en: 'Best score' },
  points:     { ru: 'очков', en: 'pts' },
  themeWords: { ru: 'слов в теме', en: 'words in theme' },
  dictWords:  { ru: 'слов в словаре', en: 'words in dictionary' },
  dictHint:   { ru: 'Слово из словаря на {len} букв. Первая буква уже открыта — ищите дальше!',
                en: 'A word from the dictionary, {len} letters long. The first letter is already open — dig deeper!' },
  hostSpin:   { ru: 'Крутите барабан!', en: 'Spin the wheel!' },
  hostLetter: { ru: 'Назовите букву — и откроем её в слове!', en: 'Name a letter — and we\'ll open it!' },
  hostHit:    { ru: 'Есть такая буква! Продолжайте!', en: 'There is such a letter! Keep going!' },
  hostMiss:   { ru: 'Увы, такой буквы нет… Ход переходит.', en: 'Alas, no such letter… The turn passes.' },
  hostWelcome:{ ru: 'В студию! Новая тройка выходит к барабану!', en: 'To the studio! A new trio comes to the wheel!' },
  hostFinal:  { ru: 'Финал! Победители трёх туров — к барабану!', en: 'The final! Winners of the three rounds — to the wheel!' },
  hostSuper:  { ru: 'Супер-игра! Держитесь — это решающий момент!', en: 'Super game! Hold on — this is the deciding moment!' },
  rulesTitle: { ru: '📖 Правила «Поля чудес»', en: '📖 Field of Wonders rules' },
  rulesBody:  { ru: `<p><b>Цель:</b> первым открыть слово или назвать его целиком.</p>
    <ul>
      <li>🎡 <b>Крутите барабан</b> — сектор показывает очки (100–1000), особые сектора: <b>0</b> (очки сохранены, ход переходит), <b>Банкрот</b> (очки обнулены), <b>Приз</b> (забрать подарок и выйти из тура или +750 и остаться), <b>+</b> (бесплатно открыть букву по позиции), <b>Шанс</b> (бесплатная буква без очков), <b>×2</b> (удвоить очки).</li>
      <li>🔤 На секторе с очками называйте букву. Есть — все её места открываются, очки умножаются на число вхождений, ход остаётся у вас. Нет — ход переходит.</li>
      <li>💡 В любой момент можно <b>назвать слово целиком</b>. Ошибка — выбывание из тура.</li>
      <li>🌟 Три верные буквы подряд — сундук с деньгами (+500, нельзя потерять).</li>
      <li>🏆 Победитель тура получает +1000. В полном показе: 3 тура, финал и супер-игра. В финале победитель покупает призы на очки, а в супер-игре угадывает слово за 4 буквы и 60 секунд — проигрыш отнимает купленные призы.</li>
      <li>🎭 Соперники — персонажи мультфильмов, у каждого свой уровень и характер.</li>
    </ul>`,
    en: `<p><b>Goal:</b> be the first to reveal the word or name it outright.</p>
    <ul>
      <li>🎡 <b>Spin the wheel</b> — the sector shows points (100–1000) or specials: <b>0</b> (points kept, turn passes), <b>Bankrupt</b> (points wiped out), <b>Prize</b> (take a gift and leave the round, or +750 and stay), <b>+</b> (free letter by position), <b>Chance</b> (free letter, no points), <b>×2</b> (double your points).</li>
      <li>🔤 On a points sector, name a letter. Hit — every occurrence opens, points × number of hits, turn stays. Miss — turn passes.</li>
      <li>💡 At any time you may <b>guess the whole word</b>. A mistake eliminates you from the round.</li>
      <li>🌟 Three correct letters in a row — a money chest (+500, safe).</li>
      <li>🏆 Round winner gets +1000. Full show: 3 rounds, final and super game. The final winner buys prizes with points, then the super game: guess a word with 4 letters and 60 seconds — losing takes the bought prizes away.</li>
      <li>🎭 Opponents are cartoon characters, each with their own skill and character.</li>
    </ul>` },
  nextBtn:    { ru: 'Дальше →', en: 'Next →' },
  toResults:  { ru: 'К итогам →', en: 'To results →' },
  toPrizes:   { ru: 'К призам →', en: 'To prizes →' },
  close:      { ru: 'Закрыть', en: 'Close' },
  sectorPoints: { ru: '{n} очков', en: '{n} points' },
  sectorZero: { ru: '0', en: '0' },
  sectorBankrupt: { ru: 'БАНКРОТ', en: 'BANKRUPT' },
  sectorPrize: { ru: 'ПРИЗ', en: 'PRIZE' },
  sectorPlus: { ru: '+', en: '+' },
  sectorChance: { ru: 'ШАНС', en: 'CHANCE' },
  sectorX2: { ru: '×2', en: '×2' },
  giftTV:     { ru: 'телевизор', en: 'a TV' },
  giftFridge: { ru: 'холодильник', en: 'a fridge' },
  giftBanana: { ru: 'банан', en: 'a banana' },
  giftLamp:   { ru: 'лампа', en: 'a lamp' },
  giftBook:   { ru: 'книга', en: 'a book' },
  giftPlant:  { ru: 'комнатное растение', en: 'a houseplant' },
  yourGift:   { ru: '🎁 Ваш подарок: {gift}!', en: '🎁 Your gift: {gift}!' },
  toastHit:   { ru: 'Есть буква!', en: 'Letter found!' },
  toastMiss:  { ru: 'Нет такой буквы', en: 'No such letter' },
};

const ALPHABETS = {
  ru: 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ',
  en: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
};
const VOWELS = { ru: new Set('АЕЁИОУЫЭЮЯ'), en: new Set('AEIOU') };
const FREQ = {
  ru: { А:8,О:10,Е:9,И:7,Н:6,Т:6,С:5,Р:5,В:4,Л:4,П:3,М:3,Д:3,Ь:2,К:2,Г:2,У:2,З:2,Ф:1,Ы:1,Я:1,Э:1,Ж:1,Ш:1,Ч:1,Ц:1,Щ:0,Ъ:0,Ю:0,Х:1,Й:1 },
  en: { E:12,T:9,A:8,O:8,I:7,N:7,S:6,R:6,H:6,D:4,L:4,C:3,U:3,M:3,W:2,F:2,G:2,Y:2,P:2,B:2,V:1,K:1,J:0,X:0,Q:0,Z:0 },
};

const WHEEL_SECTORS = [
  100, 200, 300, 400, 500, 600, 700, 800, 900, 1000,
  100, 200, 300, 400, 500, 600, 700, 800, 900, 1000,
  '0', 'BANKRUPT', 'PRIZE', 'PLUS', 'CHANCE', 'X2',
];

const THEMES = [
  { id: 'dictionary', icon: '📚', dictionary: true,
    ru: { name: 'Большой словарь', words: [] },
    en: { name: 'Big Dictionary', words: [] } },
];

/* Cartoon opponents — fixed cast, distinct skill / personality.
   Names altered by 1–2 letters vs the original characters (e.g. Винни-Пух →
   Винни-Пыж, Karlsson → Karlson) to avoid copying trademarked names.
   Pixel portraits below are original 12×12 drawings inspired by the
   characters (bear, long-snouted creature, girl with bow, propeller man,
   boy in a cap, orange cat) — not reproductions of the original art. */
const BOTS = [
  { id: 'pooh', emoji: '🐻', color: '#f4a261',
    ru: { name: 'Винни-Пыж', intro: 'Привет! Я Винни! А у нас будет мёду? 🍯', hit: 'Ура! Есть! Как мёду сладко!', miss: 'Ой… мёда не было. Попробую ещё!' },
    en: { name: 'Winnie the Puh', intro: 'Hello! I\'m Puh! Will there be honey? 🍯', hit: 'Hooray! There it is! Sweet as honey!', miss: 'Oh… no honey there. I\'ll try again!' },
    skill: 0.35, vowelBias: true, prizeLust: 0.5, wordGuessAt: 0.75 },
  { id: 'cheburashka', emoji: '🐹', color: '#9b5de5',
    ru: { name: 'Чуберашка', intro: 'Привет! Я Чуберашка! Кто меня обидел? Никто? Отлично!', hit: 'Есть! Я такой умный!', miss: 'Хм… не обижайся, буква не подошла.' },
    en: { name: 'Chuburoshka', intro: 'Hi! I\'m Chuburoshka! Who offended me? Nobody? Great!', hit: 'Found it! I\'m so clever!', miss: 'Hmm… don\'t mind, the letter didn\'t fit.' },
    skill: 0.45, vowelBias: false, prizeLust: 0.4, wordGuessAt: 0.7 },
  { id: 'masha', emoji: '👧', color: '#ef476f',
    ru: { name: 'Мажа', intro: 'Привет! Я Мажа! Миша, смотри, я тоже играть умею!', hit: 'Есть! Видала? Я молодец!', miss: 'Ну, Миша, всё равно я выиграю!' },
    en: { name: 'Mashia', intro: 'Hi! I\'m Mashia! Bear, look — I can play too!', hit: 'Found it! See? I\'m great!', miss: 'Well, Bear, I\'ll win anyway!' },
    skill: 0.55, vowelBias: false, prizeLust: 0.3, wordGuessAt: 0.65 },
  { id: 'karlsson', emoji: '🛫', color: '#06d6a0',
    ru: { name: 'Карлсен', intro: 'Эй! Я Карлсен, который живёт на крыше! Пропеллером махну — и готово!', hit: 'Ха! Конечно, это я нашёл!', miss: 'Фу! Промах. Но крыша ещё выше!' },
    en: { name: 'Karlson', intro: 'Hey! I\'m Karlson, who lives on the roof! One spin of the propeller — done!', hit: 'Ha! Of course I found it!', miss: 'Pfft! A miss. But the roof is still higher!' },
    skill: 0.65, vowelBias: false, prizeLust: 0.25, wordGuessAt: 0.6 },
  { id: 'nesnaika', emoji: '👦', color: '#ffd166',
    ru: { name: 'Незнайко', intro: 'Здравствуйте! Меня зовут Незнайко, а почему — не знаю!', hit: 'Есть! А почему — не знаю!', miss: 'Не нашёл… а почему — не знаю!' },
    en: { name: 'Nesnaiko', intro: 'Hello! My name is Nesnaiko, and I don\'t know why!', hit: 'Found it! And I don\'t know why!', miss: 'Didn\'t find it… and I don\'t know why!' },
    skill: 0.7, vowelBias: true, prizeLust: 0.2, wordGuessAt: 0.55 },
  { id: 'leopold', emoji: '🐱', color: '#118ab2',
    ru: { name: 'Леопольт', intro: 'Здравствуйте! Кот Леопольт. Давайте жить дружно — и выигрывать красиво.', hit: 'Есть. Спокойно и точно.', miss: 'Не вышло. Не расстраиваемся, господа!' },
    en: { name: 'Leopolt', intro: 'Hello! Cat Leopolt. Let\'s live in friendship — and win beautifully.', hit: 'Found it. Calmly and precisely.', miss: 'Didn\'t work out. No worries, gentlemen!' },
    skill: 0.8, vowelBias: false, prizeLust: 0.15, wordGuessAt: 0.5 },
];

/* 12×12 pixel portraits: '.' = transparent, other chars = palette keys. */
const SPRITES = {
  pooh: { palette: { K: '#3b2a1a', B: '#c98a4b', W: '#f5e0b8', N: '#3b2a1a', E: '#1a1a1a', R: '#e63946' },
    rows: ['..KK....KK..', '.KBBK..KBBK.', '.KBBBBBBBBK.', 'KBBBBBBBBBBK', 'KBBEEBBEEBBK', 'KBBBBBBBBBBK', '.KBBWWWWBBK.', '.KBBWNNWBBK.', '..KWWWWWWK..', '...KRRRRK...', '..KRRRRRRK..', '..KKKKKKKK..'] },
  cheburashka: { palette: { D: '#4a3520', T: '#d9b380', K: '#1a1a1a', S: '#f3e6c8', E: '#1a1a1a' },
    rows: ['.DD......DD.', '.DTDD..DDTD.', '.DTTD..DTTD.', '.KTTTTTTTTK.', 'KTTTEETTTTK.', 'KTTTTTTTTTTK', '.KTTSSSSTTK.', '.KTTSKSSKTTK', '..KSSSSSSSK.', '...KSSSSK...', '..KTTTTK....', '..KKKKKKKK..'] },
  masha: { palette: { R: '#ef476f', H: '#f2c14e', F: '#f7c8a0', E: '#1a1a1a', P: '#f49c9c', K: '#333333' },
    rows: ['....RRRR....', '...RR..RR...', '.HHHHHHHHHH.', 'HHFFFFFFFFHH', 'HHFEFFFFEFHH', 'HHFFPFFFFPFH', 'HHFFFFFFFFHH', '.KFFFFFFFFK.', '..KRRRRRRK..', '.KRRRRRRRRK.', '.KRRRRRRRRK.', '..KKKKKKKK..'] },
  karlsson: { palette: { P: '#ff8c42', C: '#222222', F: '#f7c8a0', M: '#6b4423', E: '#1a1a1a', K: '#333333', S: '#457b9d' },
    rows: ['..PPPPPPPP..', '.CCCCCCCCCC.', 'CCCCCCCCCCCC', 'KFFFFFFFFFFK', 'KFEFFFEFFFK.', 'KFFFFFFFFFFK', 'KFMMMMMMMMFK', '.KFFFFFFFFFF', '..KSSSSSSK..', '.KSSSSSSSSK.', '.KSSSSSSSSK.', '..KKKKKKKK..'] },
  nesnaika: { palette: { R: '#e63946', F: '#f7c8a0', E: '#1a1a1a', D: '#c96f2e', K: '#333333', S: '#ffd166' },
    rows: ['..RRRRRRRR..', '.RRRRRRRRRR.', 'RRRRRRRRRRRR', 'KFFFFFFFFFFK', 'KFEFFFEFFFK.', 'KFDFDFDFDFK.', 'KFFFFFFFFFFK', '.KFFFFFFFFK.', '..KSSSSSSK..', '.KSSSSSSSSK.', '.KSSSSSSSSK.', '..KKKKKKKK..'] },
  leopold: { palette: { O: '#f4a261', E: '#1a1a1a', W: '#fff8e7', N: '#1a1a1a', G: '#2a9d8f', K: '#333333' },
    rows: ['OO........OO', 'OOO......OOO', '.OOOOOOOOOO.', 'KOOOOOOOOOOK', 'KOEEOOOEEOOK', 'KOOOOOOOOOOK', '.KOOOWWWOOOK', '.KOOOWNNWOOO', '..KWWWWWWK..', '...KGGGGK...', '..KGGGGGGK..', '..KKKKKKKK..'] },
};

const ROUND_ROSTERS = [
  ['pooh', 'cheburashka'],
  ['masha', 'karlsson'],
  ['nesnaika', 'leopold'],
];

const PRIZES = [
  { icon: '📺', cost: 1500, ru: 'Телевизор', en: 'TV' },
  { icon: '❄️', cost: 3000, ru: 'Холодильник', en: 'Fridge' },
  { icon: '🚲', cost: 5000, ru: 'Велосипед', en: 'Bicycle' },
  { icon: '🛴', cost: 8000, ru: 'Самокат', en: 'Scooter' },
  { icon: '🚗', cost: 12000, ru: 'Машина', en: 'Car' },
  { icon: '🏠', cost: 20000, ru: 'Дом', en: 'House' },
  { icon: '💰', cost: 30000, ru: '30 000 очков', en: '30,000 points' },
];

const SUPER_PRIZES = [
  { icon: '🚗', ru: 'МАШИНА', en: 'CAR' },
  { icon: '🏠', ru: 'КВАРТИРА', en: 'FLAT' },
  { icon: '💎', ru: 'БРИЛЛИАНТ', en: 'DIAMOND' },
  { icon: '🏝️', ru: 'ПУТЕШЕСТВИЕ', en: 'TRIP' },
  { icon: '🎁', ru: 'СЕРТИФИКАТ', en: 'GIFT CARD' },
  { icon: '📺', ru: 'ТЕЛЕВИЗОР', en: 'TV' },
];

const GIFTS = ['giftTV', 'giftFridge', 'giftBanana', 'giftLamp', 'giftBook', 'giftPlant'];
