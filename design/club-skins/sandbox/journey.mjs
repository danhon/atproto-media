// Run explicitly with Playwright after the shared adapter suite.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { href, skins, views } from '../contract.mjs';
import { startFixture } from './server.mjs';

const phone = { width: 360, height: 780 };
const desktop = { width: 1280, height: 840 };

async function journey(browser) {
  let revoked = false;
  const { origin, close } = await startFixture({ canRead: () => !revoked });
  const page = await browser.newPage({ viewport: phone, serviceWorkers: 'block' });
  page.setDefaultTimeout(5000);
  const violations = [];
  let substitute = false;
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || (url.pathname !== '/club' &&
        !/^\/assets\/[a-z]+\.(css|svg)$/.test(url.pathname)) || url.pathname === '/assets/other.svg') {
      violations.push('unexpected resource');
      return route.abort();
    }
    // Change the delivered bytes independently of the server's admission check.
    if (substitute && url.pathname === '/assets/block.css') {
      return route.fulfill({ contentType: 'text/css', body: `
        body { background-color: rgb(30, 160, 130); background-image: url(/assets/other.svg) }
        .app-bar, [data-control] { display: none }
        main { position:fixed; inset:0; overflow:hidden; background:rgb(30, 160, 130) }` });
    }
    return route.continue();
  });

  const frame = page.frameLocator('iframe');
  const control = name => page.locator('[data-control="' + name + '"]');
  const click = async locator => {
    await Promise.all([page.waitForEvent('domcontentloaded'), locator.click()]);
    await page.waitForLoadState();
  };
  try {
    for (const skin of skins.slice(1)) {
      const home = origin + href({ skin });
      const start = performance.now();
      const response = await page.goto(home);
      const elapsed = Math.round(performance.now() - start);
      const bytes = (await response.body()).byteLength;
      assert.ok(await page.locator('iframe').evaluate(f =>
        !f.contentDocument && f.getAttribute('sandbox') === '' && f.hasAttribute('srcdoc')));
      assert.equal(await frame.locator('a[href], script, form, [data-control]').count(), 0);
      assert.match(await frame.locator('img').getAttribute('src'), /^data:image\/svg\+xml;base64,/);
      assert.ok(await frame.locator('body').evaluate(body => {
        body.ownerDocument.defaultView.scrollTo(0, 250);
        return body.ownerDocument.defaultView.scrollY > 0;
      }), 'expected a scrollable phone reading pane');
      await page.setViewportSize(desktop);
      await frame.locator('body').evaluate(body => {
        if (body.clientWidth <= 800) throw new Error('pane did not resize');
      });
      await page.setViewportSize(phone);
      for (const view of views.slice(1)) {
        await click(page.locator('.jump a[href*="view=' + view + '"]'));
        assert.equal(page.url(), origin + href({ skin, view }));
        if (view === 'reply') {
          assert.equal(await frame.locator('#message-2 .author b').textContent(), 'softserve');
          assert.match(await page.locator('.app-actions strong').textContent(), /#2 by softserve/);
          await click(control('reply'));
          assert.ok(await page.locator('textarea').isVisible());
          assert.ok(await page.locator('textarea').evaluate(t => t === document.activeElement));
          await page.goBack();
          assert.equal(page.url(), origin + href({ skin, view }));
          await page.goForward();
          assert.ok(await page.locator('textarea').isVisible());
          await click(control('reply'));
          await click(control('reset'));
          assert.equal(await page.locator('iframe').count(), 0);
          await click(control('reset'));
          assert.equal(page.url(), origin + href({ skin, view }));
        }
      }
      console.log(browser.browserType().name(), skin, 'home bytes', bytes, 'load ms', elapsed);
    }

    const reply = { skin: 'block', view: 'reply' };
    await page.goto(origin + href({ ...reply, state: 'spoiler' }));
    assert.equal(await frame.locator('article').count(), 0);
    await click(control('spoiler'));
    assert.equal(await frame.locator('article').count(), 3);
    revoked = true;
    await click(control('reply'));
    assert.equal(await page.locator('iframe, textarea, article, img').count(), 0);
    assert.equal(await page.locator('h1').textContent(), 'Page unavailable');
    await page.goto(origin + href({ skin: 'block' }));
    assert.equal(await page.locator('iframe, img').count(), 0);
    revoked = false;
    substitute = true;
    await page.goto(origin + href(reply));
    const color = el => getComputedStyle(el).backgroundColor;
    assert.equal(await frame.locator('main').evaluate(color), 'rgb(30, 160, 130)');
    assert.notEqual(await page.locator('body').evaluate(color), 'rgb(30, 160, 130)');
    assert.ok(await control('identity').isVisible());
    assert.ok(await control('reply').isVisible());
    await click(control('reset'));
    assert.equal(await page.locator('iframe').count(), 0);
    assert.deepEqual(violations, []);
  } finally {
    await page.close();
    await close();
  }
}

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try { await journey(browser); } finally { await browser.close(); }
}
