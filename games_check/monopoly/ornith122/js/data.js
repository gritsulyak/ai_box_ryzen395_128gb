/* Standard Monopoly board: 40 spaces, classic rents & progression.
   Colour order (increasing value): brown, lightblue, pink, orange, red,
   yellow, green, darkblue.  4 railroads, 2 utilities, 2 taxes, 6 card spaces,
   4 corners. */

const GROUP_ORDER = ["brown","lightblue","pink","orange","red","yellow","green","darkblue"];

const SPACES = [
  {pos:0,  type:"corner", key:"go"},
  {pos:1,  type:"property", name:"Mediterranean Ave", group:"brown",     color:"#7b4a2f", buy:60,  rent:[2,10,30,90,160,320]},
  {pos:2,  type:"card", key:"comm"},
  {pos:3,  type:"property", name:"Baltic Ave",        group:"brown",     color:"#7b4a2f", buy:60,  rent:[4,20,60,180,320,450]},
  {pos:4,  type:"tax", key:"incomeTax", amount:200},
  {pos:5,  type:"railroad", name:"Reading Railroad", buy:200},
  {pos:6,  type:"property", name:"Oriental Ave",      group:"lightblue", color:"#7ec8e3", buy:100, rent:[6,20,60,180,320,450]},
  {pos:7,  type:"card", key:"chance"},
  {pos:8,  type:"property", name:"Vermont Ave",       group:"lightblue", color:"#7ec8e3", buy:100, rent:[6,20,60,180,320,450]},
  {pos:9,  type:"property", name:"Connecticut Ave",   group:"lightblue", color:"#7ec8e3", buy:120, rent:[9,30,90,270,400,700]},
  {pos:10, type:"corner", key:"jail"},
  {pos:11, type:"property", name:"St. Charles Place", group:"pink",      color:"#e56aa0", buy:140, rent:[10,50,160,500,700,900]},
  {pos:12, type:"utility", name:"Electric Company", buy:150},
  {pos:13, type:"property", name:"States Ave",        group:"pink",      color:"#e56aa0", buy:140, rent:[10,50,160,500,700,900]},
  {pos:14, type:"property", name:"Virginia Ave",      group:"pink",      color:"#e56aa0", buy:160, rent:[11,50,160,500,700,900]},
  {pos:15, type:"railroad", name:"Pennsylvania RR", buy:200},
  {pos:16, type:"property", name:"Pacific Ave",       group:"orange",    color:"#f5932c", buy:180, rent:[11,50,160,500,700,900]},
  {pos:17, type:"card", key:"comm"},
  {pos:18, type:"property", name:"North Carolina Ave",group:"orange",    color:"#f5932c", buy:200, rent:[12,50,160,500,700,900]},
  {pos:19, type:"property", name:"Atlantic Ave",      group:"orange",    color:"#f5932c", buy:200, rent:[12,50,160,500,700,900]},
  {pos:20, type:"corner", key:"parking"},
  {pos:21, type:"property", name:"Illinois Ave",      group:"red",       color:"#e2483c", buy:220, rent:[12,60,180,550,750,950]},
  {pos:22, type:"card", key:"chance"},
  {pos:23, type:"property", name:"Atlantic City Ave", group:"red",       color:"#e2483c", buy:240, rent:[12,60,180,550,750,950]},
  {pos:24, type:"railroad", name:"B&O Railroad", buy:200},
  {pos:25, type:"property", name:"Pennsylvania Ave",  group:"red",       color:"#e2483c", buy:260, rent:[13,60,180,550,750,950]},
  {pos:26, type:"property", name:"New York Ave",      group:"yellow",    color:"#f2c94c", buy:200, rent:[14,60,180,550,750,950]},
  {pos:27, type:"property", name:"St. James Place",   group:"yellow",    color:"#f2c94c", buy:180, rent:[14,60,180,550,750,950]},
  {pos:28, type:"tax", key:"luxuryTax", amount:100},
  {pos:29, type:"property", name:"Tennessee Ave",     group:"yellow",    color:"#f2c94c", buy:180, rent:[14,60,180,550,750,950]},
  {pos:30, type:"corner", key:"gotojail"},
  {pos:31, type:"property", name:"Kentucky Ave",      group:"green",     color:"#3aa76d", buy:220, rent:[16,70,200,600,800,1000]},
  {pos:32, type:"property", name:"Indiana Ave",       group:"green",     color:"#3aa76d", buy:220, rent:[16,70,200,600,800,1000]},
  {pos:33, type:"card", key:"comm"},
  {pos:34, type:"card", key:"chance"},
  {pos:35, type:"railroad", name:"Short Line RR", buy:200},
  {pos:36, type:"property", name:"Marvin Gardens",    group:"green",     color:"#3aa76d", buy:240, rent:[16,70,200,600,800,1000]},
  {pos:37, type:"card", key:"comm"},
  {pos:38, type:"property", name:"Park Place",        group:"darkblue",  color:"#2f57a5", buy:350, rent:[35,100,200,400,600,800]},
  {pos:39, type:"property", name:"Boardwalk",         group:"darkblue",  color:"#2f57a5", buy:500, rent:[50,100,200,400,600,800]}
];

const SP_BY_POS = {};
SPACES.forEach(s => SP_BY_POS[s.pos] = s);

/* Colour groups: each is a full set of property positions. */
const COLOR_GROUPS = {
  brown:     [1,3],
  lightblue: [6,8,9],
  pink:      [11,13,14],
  orange:    [16,18,19],
  red:       [21,23,25],
  yellow:    [26,27,29],
  green:     [31,32,36],
  darkblue:  [38,39]
};

/* reverse lookup: position -> colour group name */
const POS_GROUP = {};
Object.keys(COLOR_GROUPS).forEach(g => COLOR_GROUPS[g].forEach(p => POS_GROUP[p] = g));

const PLAYER_COLORS = ["#2f7d4f", "#c0392b", "#2f6db0", "#d9a520"];

const CORNER_LABELS = {
  go:      {en:"GO",           ru:"Старт"},
  jail:    {en:"Just Visiting", ru:"В гостях"},
  parking: {en:"Free Parking",  ru:"Парковка"},
  gotojail:{en:"Go to Jail",    ru:"В тюрьму"}
};

/* Card effect descriptors. t = effect type, txt = flavour text. */
function makeChanceDeck(){
  return [
    {t:"advance_go",  txt:"Advance to GO. Collect $200."},
    {t:"to_jail",     txt:"Go directly to Jail."},
    {t:"advance_rr",  txt:"Advance to the nearest Railroad."},
    {t:"advance_util",txt:"Advance to the nearest Utility."},
    {t:"dividend",    txt:"Bank pays you a dividend of $50."},
    {t:"get_out",     txt:"Get Out of Jail Free card."},
    {t:"repairs",     txt:"Pay $25 for each house, $100 for each hotel."},
    {t:"back_3",      txt:"Go back 3 spaces."},
    {t:"fine",        txt:"Pay a fine of $15."},
    {t:"collect_all", txt:"Collect $50 from each player."},
    {t:"advance_boardwalk", txt:"Advance to Boardwalk."},
  ];
}
function makeCommDeck(){
  return [
    {t:"advance_go",  txt:"Advance to GO. Collect $200."},
    {t:"dividend",    txt:"Bank pays you a dividend of $100."},
    {t:"get_out",     txt:"Get Out of Jail Free card."},
    {t:"doctor",      txt:"Pay doctor's fee of $50."},
    {t:"to_jail",     txt:"Go directly to Jail."},
    {t:"collect_all", txt:"Collect $50 from each player."},
    {t:"holiday",     txt:"Holiday fund matures. Receive $25."},
    {t:"insurance",   txt:"Life insurance matures. Collect $100."},
    {t:"school",      txt:"Pay school fees of $15."},
    {t:"opera",       txt:"Grand Opera Night. Collect $50 from every player."},
    {t:"contest",     txt:"You won a crossword competition. Collect $100."},
  ];
}
