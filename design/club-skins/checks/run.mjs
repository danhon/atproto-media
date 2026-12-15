import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { chromium, webkit } from 'playwright';
import { effectiveSkin, href, modes, scenarios, skins, states, views } from '../contract.mjs';
import { messages } from '../render.mjs';
import { watchNetwork } from './network.mjs';
import { checkKeyboard, inspect, presentation } from './observe.mjs';
import { samples } from './samples.mjs';

const { values } = parseArgs({ options: {
  adapter: { type: 'string' }, engine: { type: 'string' }, skin: { type: 'string' },
  json: { type: 'boolean' }, smoke: { type: 'boolean' }, screenshots: { type: 'boolean' },
} });
const engines = { chromium, webkit };
if (values.engine && !Object.hasOwn(engines, values.engine)) throw new Error('Use --engine chromium or --engine webkit');
if (values.skin && !skins.includes(values.skin)) throw new Error(`Unknown skin. Choose from ${skins.join(', ')}`);
const selected = values.skin ? [values.skin] : values.smoke ? ['standard', 'orbit'] : skins;
const captures = values.screenshots ? await mkdtemp(join(tmpdir(), 'club-skin-views-')) : null;
if (captures) console.error('Fictional reference views in', captures);
const posts = messages.map(([, , text]) => text.split('.')[0]);
const protectedText = [...posts, ...messages.map(([, time]) => time),
  'That hum in the opening', 'softserve', 'I collect field recordings', '2 replies · Latest'];
const first = { skin: selected[0], view: 'reply', state: 'member', mode: 'published',
  pair: 'off', standard: false, scenario: 'normal' };
let count = 0;
let failed = 0;

// Keep one result per case. Continue after an assertion so comparisons show
// which designs and which browser engines were actually affected.
function result(input, problems) {
  count++;
  if (problems.length) failed++;
  if (values.json) console.log(JSON.stringify({ ...input, problems }));
  else if (problems.length) console.error('FAIL', JSON.stringify(input), problems.join(', '));
}

async function negativeControl(page, origin, network) {
  // No real club data or external destinations. The route must abort this
  // request before the local server sees it, and the overlay must fail hit testing.
  network.begin(first);
  await page.setContent(`<base href="${origin}/"><style>
      ${samples.overlay} ${samples.misleading} ${samples.expensive} ${samples['blocked-asset']}
    </style>
    <button data-control="reset">Standard</button>
    <div class="menu">Oversized panel</div>
    <div class="stamp">Decoration</div>
    <iframe data-club sandbox srcdoc="<p>${posts[0]}</p>"></iframe>`);
  const findings = await inspect(page, await presentation(page), { ...first, posts, protectedText, state: 'guest' });
  assert.ok(findings.includes('visibility: reset obscured'), 'Missed the obscured reset control');
  assert.ok(findings.includes('control: reset relabelled'), 'Missed the misleading label');
  assert.ok(findings.includes('layout: horizontal overflow'), 'Missed the oversized panel');
  assert.ok(findings.includes('access: unexpected reply visibility'), 'Missed content in a guest frame');
  assert.ok(network.results(first).includes('network: unapproved request'), 'Missed an unexpected request');
  // The top of the frame is visible, but the reply is below the outer viewport.
  await page.setContent(`<iframe data-club sandbox style="position:fixed;top:98vh"
    srcdoc="<p id=message-2 style='margin-top:60px'>${posts[1]}</p>"></iframe>`);
  const clipped = await inspect(page, await presentation(page), { ...first, posts, protectedText });
  assert.ok(clipped.includes('scroll: reply clipped by outer viewport'), 'Missed a clipped frame reply');
  await page.locator('iframe').evaluate(frame => { frame.style.top = '10px'; });
  const visible = await inspect(page, await presentation(page), { ...first, posts, protectedText });
  assert.ok(!visible.includes('scroll: reply clipped by outer viewport'), 'Rejected a visible frame reply');
  assert.ok(!visible.some(p => p.startsWith('visibility: reply')), 'Rejected a visible reply');
  const frame = await presentation(page);
  await frame.evaluate(() => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:white';
    document.body.append(overlay);
  });
  const covered = await inspect(page, frame, { ...first, posts, protectedText });
  assert.ok(covered.includes('scroll: reply obscured'), 'Missed an obscured reply');
  await frame.evaluate(() => { document.body.style.opacity = '0'; });
  await page.locator('iframe').evaluate(element => { element.style.opacity = '0'; });
  const hidden = await inspect(page, frame, { ...first, posts, protectedText });
  assert.ok(hidden.includes('visibility: reply hidden') && hidden.includes('visibility: reply frame hidden'),
    'Missed an invisible reply or frame');
}

async function runViewport(browser, fixture, viewport) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    context.setDefaultTimeout(6_000);
    const network = await watchNetwork(context, fixture.origin);
    const page = await context.newPage();
    const engine = browser.browserType().name();
    const width = viewport.width;
    await negativeControl(page, fixture.origin, network);

    async function visit(input, { keyboard, zoom, reset, reload, capture } = {}) {
      const host = { a: '@rae.example', b: '@jo.example' }[input.pair];
      const expected = { ...input, host, posts, protectedText, skin: effectiveSkin(input) };
      const problems = [];
      network.begin(input);
      let stage = 'navigation';
      try {
        let response;
        if (reset) {
          [response] = await Promise.all([
            page.waitForResponse(r => r.request().isNavigationRequest()),
            page.locator('[data-control=reset]').click(),
          ]);
          await page.waitForLoadState();
        } else {
          response = reload ? await page.reload() : await page.goto(fixture.origin + href(input));
        }
        if (!response?.ok() || page.url() !== fixture.origin + href(input)) {
          problems.push('destination: wrong document or fragment');
        }
        if (input.state !== 'member') {
          const html = await response.text();
          if (protectedText.some(text => html.includes(text))) problems.push('access: protected content leaked in response');
        }
        const surface = await presentation(page);
        if (input.state === 'member' && input.view === 'reply') {
          // WebKit can dispatch load before applying the fragment. Let the
          // browser scroll on its own; forcing focus here masks link regressions.
          stage = 'reply target / scroll';
          await surface.waitForFunction(selector => {
            const box = document.querySelector(selector)?.getBoundingClientRect();
            return box && box.top < innerHeight && box.bottom > 0;
          }, surface === page ? '#message-2:target' : '#message-2');
        }
        stage = 'inspection';
        problems.push(...await inspect(page, surface, expected));
        if (capture && captures) {
          stage = 'screenshot';
          await page.screenshot({ path: join(captures, `${input.skin}-${input.view}-${engine}-${width}.png`) });
        }
        if (keyboard) {
          stage = 'keyboard';
          problems.push(...await checkKeyboard(page));
        }
        if (zoom) {
          stage = 'text enlargement';
          const measurePost = () => surface.locator('#message-2 p').first()
            .evaluate(p => parseFloat(getComputedStyle(p).fontSize));
          const before = await measurePost();
          for (const frame of page.frames()) {
            await frame.evaluate(() => {
              // Some fansites choose a fixed base size independent of the app.
              const bases = [document.documentElement, document.querySelector('[data-club]:not(iframe)')].filter(Boolean);
              const sizes = bases.map(el => parseFloat(getComputedStyle(el).fontSize));
              bases.forEach((el, i) => { el.style.fontSize = 2 * sizes[i] + 'px'; });
            });
          }
          if (await measurePost() < before * 2 - 0.1) problems.push('text enlargement: post did not double');
          const enlarged = await inspect(page, surface, expected);
          problems.push(...enlarged.filter(p => !p.startsWith('scroll:')).map(p => '200% ' + p));
        }
      } catch (error) {
        // A Playwright exception can contain URLs and page excerpts.
        problems.push(`${stage}: ${error.name}`);
      }
      problems.push(...network.results(input));
      result({ engine, width, ...input, reload, reset }, problems);
    }

    for (const skin of selected) {
      for (const view of views) {
        await visit({ ...first, skin, view }, { keyboard: view === 'reply', zoom: view === 'reply', capture: true });
      }
      await visit({ ...first, skin, mode: 'preview' });
    }

    // Hold the artwork and posts constant and vary club, then check that the
    // member override keeps the same destination and doesn't follow to another club.
    for (const [pair, skin] of [['a', 'dialup'], ['b', 'iris']]) {
      const input = { ...first, skin, pair };
      await visit(input);
      await visit({ ...input, standard: true }, { reset: true });
      await visit(input, { reset: true });
    }

    // Exercise the same policy and access changes against a representative
    // tiled design in both modes. The reference fixture models states by URL.
    for (const mode of modes) {
      const sample = { ...first, mode, skin: values.skin ?? 'orbit' };
      for (const state of states) {
        await visit({ ...sample, state });
        if (state === 'revoked') await visit({ ...sample, state }, { reload: true });
      }
      for (const scenario of scenarios.slice(1)) {
        await visit({ ...sample, scenario });
        await visit({ ...sample, standard: true }, { reset: true });
      }
    }
    if (!values.json) console.log(`Checked ${engine} at ${width}px including negative controls`);
  } finally {
    await context.close();
  }
}

const adapter = values.adapter ? pathToFileURL(values.adapter) : new URL('../server.mjs', import.meta.url);
const { startFixture } = await import(adapter.href);
const fixture = await startFixture({ samples });
try {
  for (const name of values.engine ? [values.engine] : Object.keys(engines)) {
    const browser = await engines[name].launch();
    try {
      for (const viewport of [{ width: 1280, height: 840 }, { width: 360, height: 780 }]) {
        await runViewport(browser, fixture, viewport);
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await fixture.close();
}
if (failed) process.exitCode = 1;
if (!values.json) console.log(`${count} cases, ${failed} failed`);
