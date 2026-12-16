// Compare the two local renderers in one browser. Timings are observations,
// not pass/fail budgets. Measure the same fictional pages, with no user input.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { href, skins } from '../contract.mjs';
import { startFixture as reference } from '../server.mjs';
import { startFixture } from './server.mjs';

async function measure(page, url) {
  await page.goto(url);
  return page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const boxes = [...document.querySelectorAll('[data-club] *')].map(element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x, y + scrollY, width, height].map(Math.round);
    });
    return { boxes, duration: Math.round(performance.now()) };
  });
}

async function handoff(page, origin, skin) {
  const input = { skin, view: 'reply' };
  await page.goto(origin + href({ ...input, state: 'spoiler' }));
  assert.equal(await page.locator('#message-2').count(), 0);
  await page.locator('[data-control="spoiler"]').click();
  await page.waitForURL(origin + href(input));
  assert.match(await page.locator('#message-2:target .author').innerText(), /softserve/);
  await page.locator('[data-control="reply"]').click();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'TEXTAREA');
  assert.equal(await page.locator('.app-actions textarea').isVisible(), true);
  assert.equal(await page.locator('[data-club] textarea').count(), 0);
  assert.equal(page.url(), origin + href(input));
  await page.locator('.menu a').first().click();
  await page.waitForURL(origin + href({ skin }));
  await page.goBack();
  assert.equal(page.url(), origin + href(input));
}

const baseline = await reference();
const parsed = await startFixture();
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  await page.route('**/*', route => [baseline.origin, parsed.origin].includes(new URL(route.request().url()).origin)
    ? route.continue() : route.abort());
  page.setDefaultTimeout(6_000);
  console.log('skin width mismatchedBoxes measuredBoxes baselineMs parsedMs');
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 840 });
    for (const skin of skins.slice(1)) {
      let changed = 0;
      let total = 0;
      const times = [[], []];
      for (const view of ['home', 'reply']) {
        const path = href({ skin, view });
        for (let iteration = 0; iteration < 3; iteration++) {
          const before = await measure(page, baseline.origin + path);
          const after = await measure(page, parsed.origin + path);
          times[0].push(before.duration);
          times[1].push(after.duration);
          if (iteration) continue;
          assert.equal(before.boxes.length, after.boxes.length);
          total += before.boxes.length;
          changed += before.boxes.filter((box, i) =>
            box.some((n, j) => Math.abs(n - after.boxes[i][j]) > 1)).length;
        }
      }
      await handoff(page, parsed.origin, skin);
      console.log(skin, width, changed, total, ...times.map(group => {
        group.sort((a, b) => a - b);
        return Math.round((group[2] + group[3]) / 2);
      }));
    }
  }
} finally {
  await browser?.close();
  await parsed.close();
  await baseline.close();
}
