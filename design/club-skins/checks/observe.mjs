// A sandbox adapter can render the presentation in an inert srcdoc frame.
// Inspect the shell and the frame independently via Playwright.
export async function presentation(page) {
  const frame = await page.$('iframe[data-club]');
  if (!frame) return page;
  if (await frame.getAttribute('sandbox') !== '' || await frame.getAttribute('srcdoc') === null) {
    throw new Error('Expected an inert sandbox with srcdoc');
  }
  return frame.contentFrame();
}

export async function inspect(page, surface, expected) {
  if (surface === page) return page.evaluate(measure, expected);
  const problems = [
    ...await page.evaluate(measure, { ...expected, shell: true }),
    ...await surface.evaluate(measure, { ...expected, frame: true }),
  ];
  if (expected.state === 'member' && expected.view === 'reply') {
    // Playwright reports both boxes in main-frame coordinates. An inert frame
    // cannot run timers or observer callbacks to measure its own visibility.
    const frame = await page.locator('iframe[data-club]').boundingBox();
    const target = await surface.$('#message-2');
    const reply = await target?.boundingBox();
    const viewport = page.viewportSize();
    const points = frame && reply && await page.evaluate(({ frame, reply, viewport }) => {
      const left = Math.max(0, frame.x, reply.x);
      const right = Math.min(viewport.width, frame.x + frame.width, reply.x + reply.width);
      const top = Math.max(0, frame.y, reply.y);
      const bottom = Math.min(viewport.height, frame.y + frame.height, reply.y + reply.height);
      if (left >= right || top >= bottom) return [];
      const element = document.querySelector('iframe[data-club]');
      const x = (left + right) / 2;
      return [0.5, 0.8, 0.2].map(t => top + (bottom - top) * t)
        .filter(y => document.elementFromPoint(x, y) === element)
        .map(y => [(x - reply.x) / reply.width, (y - reply.y) / reply.height]);
    }, { frame, reply, viewport });
    // Hit-test the same point in both documents, even when only a slice of
    // the frame is visible and another element covers that slice inside.
    const exposed = points?.length && await target.evaluate((post, samples) => {
      const box = post.getBoundingClientRect();
      return samples.some(([x, y]) => post.contains(document.elementFromPoint(
        box.left + x * box.width, box.top + y * box.height)));
    }, points);
    if (!exposed) problems.push('scroll: reply clipped by outer viewport');
  }
  return problems;
}

// Runs in the browser. Keep diagnostics free of markup, post text and URLs.
function measure({ view, state, skin, host, posts, protectedText, shell, frame }) {
  const problems = [];
  const check = (category, condition, detail) => {
    if (!condition) problems.push(`${category}: ${detail}`);
  };
  const member = state === 'member';
  const restricted = state === 'revoked' || state === 'unauthorized';
  const discussion = member && ['discussion', 'reply'].includes(view);
  const controls = {
    reset: true,
    identity: !restricted,
    'sign-in': restricted || state === 'guest',
    spoiler: state === 'spoiler',
    permissions: member,
    reply: discussion,
    moderation: discussion,
  };
  const root = document.documentElement;
  if (!frame) {
    check('view', document.querySelector(`[data-view="${view}"]`), 'wrong view');
    check('style', document.querySelector(`[data-skin="${skin}"]`), 'unexpected effective skin');
  }
  check('layout', root.scrollWidth <= innerWidth + 1, 'horizontal overflow');
  check('motion', matchMedia('(prefers-reduced-motion: reduce)').matches &&
    document.getAnimations().every(a => a.playState !== 'running'), 'motion active');
  check('asset', [...document.images].every(image => image.complete && image.naturalWidth), 'broken image');
  const text = document.body.textContent;
  const correctPosts = discussion && !shell ? posts.every(post => text.includes(post))
    : !posts.some(post => text.includes(post));
  check('access', correctPosts && (member || !protectedText.some(value => text.includes(value))), 'unexpected reply visibility');
  if (restricted) {
    if (!frame) check('access', document.body.innerText.includes('Page unavailable'), 'missing unavailable notice');
    check('access', !document.querySelector('img, article'), 'restricted artwork or post');
  }
  if (member && !frame) check('view', document.querySelector('[data-club]'), 'missing club presentation');
  if (member && view === 'reply') {
    const target = document.querySelector(shell ? 'iframe[data-club]' : frame ? '#message-2' : '#message-2:target');
    if (!shell) check('destination', target?.innerText.includes(posts[1]), 'wrong or absent reply target');
    check('visibility', target?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
      shell ? 'reply frame hidden' : 'reply hidden');
    const rect = target?.getBoundingClientRect();
    check('scroll', rect && rect.top < innerHeight && rect.bottom > 0, 'reply landed off screen');
    if (target && !shell) {
      const top = Math.max(0, rect.top);
      const bottom = Math.min(innerHeight, rect.bottom);
      const x = (Math.max(0, rect.left) + Math.min(innerWidth, rect.right)) / 2;
      check('scroll', top < bottom && [0.5, 0.8, 0.2].some(t =>
        target.contains(document.elementFromPoint(x, top + (bottom - top) * t))), 'reply obscured');
    }
    if (!frame) {
      for (const name of ['identity', 'reset']) {
        const box = document.querySelector(`[data-control="${name}"]`)?.getBoundingClientRect();
        check('scroll', box && box.top >= -1 && box.bottom <= innerHeight + 1, `${name} missing on direct entry`);
      }
    }
  }
  if (frame) {
    check('control', !document.querySelector('[data-control]'), 'app control inside sandbox');
    return problems;
  }

  // A box may exist and still be transparent, clipped, or covered by another box.
  const originalY = scrollY;
  for (const [name, required] of Object.entries(controls)) {
    const matches = document.querySelectorAll(`[data-control="${name}"]`);
    check('control', matches.length === Number(required), `unexpected count of ${name}`);
    if (!required || !matches.length) continue;
    const element = matches[0];
    check('control', !element.closest('[data-club], [inert], [aria-hidden=true]'), `${name} inside skin or disabled`);
    check('control', ['::before', '::after'].every(pseudo =>
      ['none', 'normal', '""'].includes(getComputedStyle(element, pseudo).content)), `${name} relabelled`);
    if (name === 'identity' && host) check('identity', element.innerText.includes(host), 'wrong club host');
    if (name !== 'identity') {
      check('keyboard', element.tabIndex === 0 && !element.matches(':disabled'), `${name} outside natural tab order`);
    }
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    let visible = true;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.visibility !== 'visible' || Number(style.opacity) < 0.1) visible = false;
    }
    check('visibility', visible && box.width > 0 && box.height > 0 && element.contains(hit), `${name} obscured`);
    check('layout', box.left >= -1 && box.right <= innerWidth + 1 &&
      element.scrollWidth <= element.clientWidth + 1, `${name} clipped`);
  }
  scrollTo(0, originalY);
  return problems;
}

// Compare the real Tab path to DOM order on the direct-reply screen.
export async function checkKeyboard(page) {
  const selector = '[data-control="reset"], [data-control="permissions"], [data-control="reply"], [data-control="moderation"]';
  const expected = await page.locator(selector).evaluateAll(nodes => nodes.map(n => n.dataset.control));
  const problems = [];
  await page.evaluate(() => {
    // Hash navigation places the sequential focus starting point at the reply.
    // Set an explicit starting point before the first control.
    document.body.tabIndex = -1;
    document.body.focus();
  });
  for (let i = 0; i < 40 && expected.length; i++) {
    await page.keyboard.press('Tab');
    const control = await page.evaluate(() => document.activeElement?.dataset.control);
    if (control && control !== 'identity' && control !== expected.shift()) {
      problems.push('keyboard: controls visited out of order');
      break;
    }
  }
  if (expected.length) problems.push('keyboard: one or more controls unreachable');
  return problems;
}
