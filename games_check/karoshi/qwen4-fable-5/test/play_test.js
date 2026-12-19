const { chromium } = require('playwright');
const path = require('path');
const file = 'file://' + path.resolve(__dirname, '../index.html');

// Solution scripts per level. Keys: l/r (hold), j (jump tap), w (wait frames),
// 'shoot' = right+jump tap while holding r.
const SOLVES = [
  { name: '1 First Day', script: [['r', 120]] },
  { name: '2 Overtime', script: [['r', 150]] },
  { name: '3 Laser Lunch', script: [['r', 200]] },
  { name: '4 Moving Day', script: [['r', 200]] },
  { name: '5 Deadline', script: [['r', 200]] },
  { name: '6 Double Booked', script: [['r', 250]] },
  { name: '7 Synergy', script: [['r', 200]] },
  { name: '8 Performance Review', script: [['r', 150]] },
  { name: '9 The Gauntlet', script: [['r', 150]] },
  { name: '10 CEO', script: [['r', 250]] },
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 800, height: 480 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(file);
  await page.waitForTimeout(200);

  const st = () => page.evaluate(() => window.__dbg());
  const load = i => page.evaluate(i => window.__loadLevel(i), i);

  async function run(script) {
    for (const [k, n] of script) {
      if (k === 'r') await page.keyboard.down('ArrowRight');
      if (k === 'l') await page.keyboard.down('ArrowLeft');
      if (k === 'j') { await page.keyboard.press('ArrowUp'); }
      await page.waitForTimeout(n * 16);
      if (k === 'r') await page.keyboard.up('ArrowRight');
      if (k === 'l') await page.keyboard.up('ArrowLeft');
      const s = await st();
      if (s.state !== 'playing') break;
    }
    return (await st()).state;
  }

  let pass = 0;
  for (let i = 0; i < SOLVES.length; i++) {
    await load(i);
    await page.waitForTimeout(150);
    let result = await run(SOLVES[i].script);
    const s1 = await st();
    if (s1.state === 'menu' && result === 'menu') {
      // died and the complete-screen was dismissed; treat as death
      result = 'dead';
    }
    const ok = result === 'dead';
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${SOLVES[i].name} -> ${result}`);
    if (ok) pass++;
  }
  if (errors.length) console.log('PAGE ERRORS:', errors);
  console.log(`${pass}/${SOLVES.length} levels solvable`);
  await browser.close();
  process.exit(pass === SOLVES.length ? 0 : 1);
})();