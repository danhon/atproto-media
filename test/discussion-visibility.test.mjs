import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectStaticDiscussion } from '../src/discussion-visibility.mjs';

const fanfare = {
  source: 'FanFare',
  url: 'https://fanfare.metafilter.com/24173/Doctor-Who-73-Yards',
};
const reddit = {
  source: 'Reddit',
  url: 'https://www.reddit.com/r/doctorwho/comments/1czz9u3/',
};

const canonical = `<link rel="canonical" href="${fanfare.url}">`;
const article = `<article class="post post-show">
  <header><h1>Public episode discussion</h1></header>
  <p>The discussion is visible to guests.</p>
  <footer class="post-footer post-show-footer">Posted by a member</footer>
</article>`;
const publicPage = `<html><head><title>Public episode discussion - FanFare</title>${canonical}</head>
  <body><p>Log in to add comments.</p>${article}</body></html>`;

function htmlResponse(markup = publicPage, options = {}) {
  const headers = { 'content-type': 'text/html; charset=UTF-8', ...options.headers };
  return new Response(markup, { ...options, headers });
}

test('FanFare renders only a fresh anonymous response for the specific thread', async () => {
  let calls = 0;
  const fetchPage = async (url, init) => {
    assert.equal(url, fanfare.url);
    assert.equal(init.credentials, 'omit');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(new Headers(init.headers).has('authorization'), false);
    assert.equal(new Headers(init.headers).has('cookie'), false);
    return ++calls === 1 ? htmlResponse() : htmlResponse('Removed', { status: 404 });
  };

  assert.equal(await inspectStaticDiscussion(fanfare, fetchPage), true);
  assert.equal(await inspectStaticDiscussion(fanfare, fetchPage), false);
  assert.equal(calls, 2);
});

test('FanFare denies redirects, authentication, throttling, challenges and unavailable responses', async () => {
  for (const status of [201, 206, 302, 401, 403, 404, 410, 429, 503]) {
    assert.equal(await inspectStaticDiscussion(fanfare, async () => htmlResponse(publicPage, { status })), false, `${status}`);
  }

  for (const headers of [
    { 'content-type': 'application/json' },
    { 'cf-mitigated': 'challenge' },
    { 'www-authenticate': 'Basic' },
    { location: '/login' },
    { age: '300' },
  ]) {
    assert.equal(await inspectStaticDiscussion(fanfare, async () => htmlResponse(publicPage, { headers })), false);
  }

  const redirected = htmlResponse();
  Object.defineProperty(redirected, 'url', { value: 'https://fanfare.metafilter.com/login' });
  assert.equal(await inspectStaticDiscussion(fanfare, async () => redirected), false);
  assert.equal(await inspectStaticDiscussion(fanfare, async () => { throw new Error('offline'); }), false);
});

test('FanFare denies a 200 response with unclear, missing or contradictory thread evidence', async () => {
  const uncertainPages = [
    '<html><head><title>Sign in - FanFare</title></head><body>Log in to view this thread.</body></html>',
    publicPage.replace(article, '<p>This post has been deleted.</p>'),
    publicPage.replace('<p>The discussion is visible to guests.</p>', ''),
    publicPage.replace('The discussion is visible to guests.', 'This thread is private.'),
    publicPage.replace('The discussion is visible to guests.', '<a href="/login">Log in</a> to view this post.'),
    publicPage.replace(article, `<!-- ${article} -->`),
    publicPage.replace(article, `<template>${article}</template>`),
    publicPage.replace(article, `<script type="text/plain">${article}</script>`),
    publicPage.replace(canonical, ''),
    publicPage.replace(canonical, `<!-- ${canonical} -->`),
    publicPage.replace(canonical, canonical.replace('/24173/', '/24174/')),
    publicPage.replace(canonical, `${canonical}${canonical.replace('/24173/', '/24174/')}`),
    publicPage.replace(canonical, `${canonical}<meta http-equiv="refresh" content="0;url=/login">`),
  ];

  for (const markup of uncertainPages) {
    assert.equal(await inspectStaticDiscussion(fanfare, async () => htmlResponse(markup)), false, markup);
  }
});

test('unsupported sources and lookalike FanFare URLs never reach the network', async () => {
  const entries = [
    undefined, reddit, { ...fanfare, source: 'Unrecognized' },
    { ...fanfare, url: 'http://fanfare.metafilter.com/24173/Doctor-Who-73-Yards' },
    { ...fanfare, url: 'https://fanfare.metafilter.com.example/24173/Doctor-Who-73-Yards' },
    { ...fanfare, url: 'https://fanfare.metafilter.com@other.example/24173/Doctor-Who-73-Yards' },
    { ...fanfare, url: 'https://user@fanfare.metafilter.com/24173/Doctor-Who-73-Yards' },
    { ...fanfare, url: 'https://fanfare.metafilter.com:8080/24173/Doctor-Who-73-Yards' },
    { ...fanfare, url: 'https://fanfare.metafilter.com/login' },
    { ...fanfare, url: `${fanfare.url}?preview` },
    { ...fanfare, url: `${fanfare.url}#comment` },
  ];
  let calls = 0;
  for (const entry of entries) {
    assert.equal(await inspectStaticDiscussion(entry, async () => { calls++; return htmlResponse(); }), false);
  }
  assert.equal(calls, 0);
});
