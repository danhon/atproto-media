import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, webkit, expect } from 'playwright/test';

const directory = process.argv[2];
if (!directory) throw new Error('Pass the static output directory');
const base = 'https://review.example/compare/';
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin + url.pathname === base) return route.fulfill({ path: join(directory, 'index.html') });
      const name = url.pathname.slice('/compare/'.length);
      if (!url.href.startsWith(base) || !/^(assets\/)?[a-z-]+\.(html|css|js|svg)$/.test(name)) {
        errors.push(url.href);
        return route.abort();
      }
      return route.fulfill({ path: join(directory, name) });
    });
    const previous = base + 'app-standard-home.html';
    await page.goto(previous);
    await page.goto(base + '?left=../../untrusted&right=app-iris');
    await expect(page.locator('#left select')).toHaveValue('concept-dialup');
    await expect(page.locator('iframe:visible')).toHaveCount(1);
    await page.locator('#same').check();
    const frame = side => page.frameLocator('#' + side + ' iframe');
    for (const side of ['left', 'right']) {
      await page.locator('#' + side + ' button').click();
      const cover = frame(side).locator('img[src="assets/block.svg"]');
      await expect(cover).toBeVisible();
      await expect.poll(() => cover.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    }
    await page.locator('[data-view=reply]').click();
    await expect(frame('right').locator('.club-thread-post--target')).toBeInViewport();
    await page.reload();
    await expect(frame('right').locator('.club-thread-post--target')).toBeInViewport();
    await page.locator('#left button').click();
    await expect(frame('left').locator('#message-2')).toBeInViewport();
    await page.locator('#right select').selectOption('app-orbit');
    await expect(frame('right').locator('.club-thread-post--target')).toBeInViewport();
    await page.locator('#left select').selectOption('concept-orbit');
    await expect(frame('left').locator('#message-2')).toBeInViewport();
    await page.reload();
    await page.locator('#right button').click();
    await expect(frame('right').locator('.club-thread-post--target')).toBeInViewport();
    // Stress the app layout with longer labels and a right-to-left reply.
    // Only this disposable snapshot changes. The next navigation replaces it.
    const target = frame('right').locator('.club-thread-post--target');
    await target.evaluate(post => {
      document.documentElement.dir = 'rtl';
      document.documentElement.style.fontSize = '150%';
      post.querySelector('summary').textContent = 'الرد على هذه الرسالة في المناقشة';
      post.querySelector('.club-person strong').textContent = 'ニューロマンサー読書会';
    });
    await expect(target.locator('summary')).toBeVisible();
    assert.ok(await target.evaluate(post => {
      const label = post.querySelector('summary');
      return label.scrollWidth <= label.clientWidth && document.documentElement.scrollWidth <= innerWidth;
    }));
    await page.locator('#left button').click();
    await expect(frame('left').locator('#message-2')).toBeInViewport();
    await frame('left').locator('html').evaluate(() => window.scrollTo(0, 0));
    await expect(frame('left').locator('#message-2')).not.toBeInViewport();
    await page.locator('#right button').click();
    await page.locator('[data-view=home]').click();
    await page.locator('[data-view=reply]').click();
    await page.locator('#left button').click();
    await expect(frame('left').locator('#message-2')).toBeInViewport();
    await page.locator('[data-view=thread]').click();
    await expect(frame('left').locator('#thread')).toBeVisible();
    await page.locator('[data-view=home]').click();
    await page.locator('#same').uncheck();
    const options = await page.locator('#left option').evaluateAll(list => list.map(option => option.value));
    for (const value of options) {
      await page.locator('#left select').selectOption(value);
      await expect(frame('left').locator('[data-skin="' + value.split('-')[1] + '"]')).toHaveCount(1);
      await expect.poll(() => frame('left').locator('html').evaluate(root => root.scrollWidth <= root.clientWidth)).toBe(true);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('iframe:visible')).toHaveCount(2);
    await expect(frame('left').locator('[data-club-part=hero]')).toBeVisible();
    await expect(frame('right').locator('[data-club-part=hero]')).toBeVisible();
    await expect(frame('right').locator('html')).toHaveAttribute('data-skin', 'orbit');
    await page.goBack();
    await expect(page).toHaveURL(previous);
    assert.deepEqual(errors, []);
    console.log(engine.name() + ' passed at 390px and 1280px');
  } finally {
    await browser.close();
  }
}
