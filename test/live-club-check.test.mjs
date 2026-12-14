import assert from 'node:assert/strict';
import test from 'node:test';
import { checkClub } from '../scripts/check-live-episode.mjs';
import { pilotClubPath } from '../src/club-address.mjs';

test('the signed-out check distinguishes pending setup, its published club and a wrong-club redirect', async t => {
  const origin = 'https://club.example';
  const media = 'https://media.example';
  const root = '/clubs/c-' + 'a'.repeat(32);
  let resume;
  let startAttrs = '';
  let heading = 'Start a Neuromancer club';
  let setupDest = root + '/setup';
  let accountReturn = '/clubs/start';
  let accountInput = '<input name="handle" required>';
  let loginForm = `<form method="post" action="${root}/login"><input type="hidden" name="_csrf" value="${'1'.repeat(64)}"><button>Sign in</button></form>`;
  const visited = [];
  const redirect = (location, status = 303) => new Response(null, { status, headers: { location } });
  const html = markup => new Response(markup, { headers: { 'content-type': 'text/html' } });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.method ?? 'GET', 'GET');
    const target = new URL(url);
    if (target.origin === media && target.pathname === '/clubs/neuromancer') return redirect(origin + pilotClubPath);
    assert.equal(target.origin, origin);
    visited.push(target.pathname);
    switch (target.pathname) {
      case '/clubs/neuromancer': return redirect(pilotClubPath);
      case '/clubs/start': return redirect(setupDest);
      case '/account':
        assert.equal(target.searchParams.get('next'), '/clubs/start');
        return html(`<form method="post" action="/account/login"><input name="next" value="${accountReturn}" type="hidden"><input name="_csrf" value="${'1'.repeat(64)}" type="hidden">${accountInput}<button>Sign in</button></form>`);
      case root + '/setup': return resume ? redirect(resume, 302) : html(`<h1>${heading}</h1>${loginForm}`);
      case pilotClubPath: return html(`<a href="${pilotClubPath}/events.json">Events</a><a ${startAttrs} href="${origin}/clubs/start">Start</a>`);
      case root: return html(`<a href="${target.pathname}/events.json">Events</a>`);
      default: throw new Error('Unexpected path');
    }
  });

  await checkClub(media, origin, root);
  assert.equal(visited.at(-1), root + '/setup');
  startAttrs = 'hidden';
  await assert.rejects(checkClub(media, origin, root), /entry link/);
  startAttrs = 'download';
  await assert.rejects(checkClub(media, origin, root), /entry link/);
  startAttrs = '';
  await assert.rejects(checkClub(media, origin, root, 'published'), /Previously published/);
  const fullForm = loginForm;
  loginForm = fullForm.replace('method="post"', 'method="get"').replace('<button', '<button formmethod="post"');
  await checkClub(media, origin, root, 'pending');

  loginForm = fullForm.replace('<input', '<fieldset disabled><input').replace('<button', '</fieldset><button');
  await assert.rejects(checkClub(media, origin, root), /sign-in controls/);
  loginForm = fullForm.replace('<button', '<button formenctype="multipart/form-data"');
  await assert.rejects(checkClub(media, origin, root), /sign-in controls/);
  loginForm = fullForm.replace('<button', '<button form="elsewhere"');
  await assert.rejects(checkClub(media, origin, root), /sign-in controls/);
  loginForm = `<form method="post" action="${root}/login"></form>`;
  await assert.rejects(checkClub(media, origin, root), /lacks its sign-in controls/);
  loginForm = fullForm;
  heading = 'Episode 1';
  await assert.rejects(checkClub(media, origin, root), /creation screen/);
  heading = 'Start a Neuromancer club';
  loginForm = `<!-- ${loginForm} --><div data-action="${root}/login"></div><form action="${root}/login"></form>`;
  await assert.rejects(checkClub(media, origin, root), /lacks its (club sign-in form|sign-in controls)/);
  setupDest = '/clubs/c-' + 'b'.repeat(32) + '/setup';
  await assert.rejects(checkClub(media, origin, root), /designated rehearsal setup/);
  setupDest = root + '/setup';
  resume = root;
  await checkClub(media, origin, root, 'published');
  assert.equal(visited.at(-1), root);
  resume = pilotClubPath;
  await assert.rejects(checkClub(media, origin, root), /opened a different club/);
  assert.equal(visited.at(-1), root + '/setup');

  resume = undefined;
  loginForm = fullForm;
  await assert.rejects(checkClub(media, origin, root, 'pending', 'account'), /account choice/);
  setupDest = '/account?next=%2Fclubs%2Fstart';
  assert.match(await checkClub(media, origin, root, 'pending', 'account'), /Account choice/);
  for (accountInput of ['', '<input type="hidden" name="handle">', '<input name="handle" readonly>',
    '<fieldset disabled><input name="handle"></fieldset>', '<input name="handle" form="elsewhere">']) {
    await assert.rejects(checkClub(media, origin, root, 'pending', 'account'), /editable Atmosphere account field/);
  }
  accountInput = '<input name="handle" required>';
  accountReturn = root;
  await assert.rejects(checkClub(media, origin, root, 'pending', 'account'), /lost its club creation return link/);
});
