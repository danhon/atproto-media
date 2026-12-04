import assert from 'node:assert/strict';
import test from 'node:test';
import { createFranchiseNavigation } from '../src/franchise-navigation.mjs';
import { createPilotMedia, listEpisodes } from '../src/media.mjs';

const origin = 'https://media.example';
const navigation = createFranchiseNavigation(listEpisodes({ publicOrigin: origin }));

test('franchise and series pages link to the available catalog and the original episode pages', () => {
  assert.match(navigation.get('/catalog/franchises').html, /href="\/catalog\/franchise\/whoniverse"/);
  assert.match(navigation.get('/franchises').html, /href="\/catalog\/show\/widows-bay"/);
  assert.match(navigation.get('/franchises/whoniverse').html,
    /href="\/catalog\/show\/doctor-who-2023"/);
  assert.match(navigation.get('/series/doctor-who-2005').html,
    /href="\/catalog\/show\/doctor-who-2005\/season\/1">Series 1</);
  assert.match(navigation.get('/series/doctor-who-2023/seasons/1').html,
    /href="\/episodes\/73-yards">73 Yards\b/);
  assert.match(navigation.get('/franchises/whoniverse/series/doctor-who-2023/seasons/1').html,
    /href="\/episodes\/73-yards">73 Yards\b/);
  assert.equal(navigation.get('/franchises/whoniverse/series/torchwood'), null);
});

test('Star Trek navigation lists each short series, the films and scripted audio', () => {
  const { html } = navigation.get('/franchises/star-trek');
  assert.match(html, /href="\/catalog\/show\/star-trek-short-treks"/);
  assert.match(html, /href="\/catalog\/show\/star-trek-very-short-treks"/);
  assert.match(html, /Star Trek: First Contact/);
  assert.match(html, /Star Trek: Khan/);
  assert.match(html, /href="https:\/\/(?:www\.)?startrek\.com\/[^"]+"/);
  assert.match(navigation.get('/series/star-trek-very-short-treks').html,
    /href="\/episodes\/star-trek-very-short-treks-skin-a-cat">Skin a Cat\b/);
});

test('episode aliases require the matching franchise and catalog parent', () => {
  assert.deepEqual(navigation.get('/catalog/show/widows-bay/season/1/episode/2'),
    { episodePath: '/episodes/widows-bay-s01e02' });
  assert.equal(navigation.get('/catalog/franchise/star-trek/show/widows-bay/season/1/episode/2'), null);
  assert.deepEqual(navigation.get('/series/widows-bay/seasons/1/episodes/2'),
    { episodePath: '/episodes/widows-bay-s01e02' });
  assert.deepEqual(navigation.get('/series/doctor-who-1963/seasons/1/episodes/1'),
    { episodePath: '/episodes/doctor-who-1963-tvmaze-67360' });
  assert.deepEqual(navigation.get('/series/doctor-who-2005/seasons/1/episodes/1'),
    { episodePath: '/episodes/doctor-who-2005-tvmaze-13857' });
  assert.deepEqual(navigation.get('/franchises/whoniverse/series/doctor-who-2023/seasons/1/episodes/73-yards'),
    { episodePath: '/episodes/73-yards' });
  assert.deepEqual(navigation.get('/series/doctor-who-2023/seasons/1/episodes/doctor-who-2024-73-yards'),
    { episodePath: '/episodes/73-yards' });
  assert.deepEqual(navigation.get('/series/doctor-who-2023/specials/doctor-who-2024-tvmaze-2688613'),
    { episodePath: '/episodes/doctor-who-2024-tvmaze-2688613' });
  assert.equal(navigation.get('/series/doctor-who-2005/seasons/1/episodes/73-yards'), null);
  assert.equal(navigation.get('/series/doctor-who-2023/seasons/1/episodes/doctor-who-2024-tvmaze-2688613'), null);
  assert.equal(navigation.get('/series/doctor-who-2023/specials/73-yards'), null);
  assert.equal(navigation.get('/franchises/star-trek/series/doctor-who-2023/seasons/1/episodes/4'), null);
});

test('existing episode aliases survive season moves and reuse of a display number', () => {
  const lodging = createPilotMedia({ episodeId: 'widows-bay-s01e02', publicOrigin: origin });
  const swim = createPilotMedia({ episodeId: 'widows-bay-s01e03', publicOrigin: origin });
  lodging.season = { ...lodging.season, key: 'widows-bay-season-2', number: 2 };
  lodging.episode.episodeNumber = 17;
  swim.episode.episodeNumber = 2;
  const duplicate = createFranchiseNavigation([lodging, swim]);
  assert.deepEqual(duplicate.get('/series/widows-bay/seasons/1/episodes/2'),
    { episodePath: '/episodes/widows-bay-s01e02' });
  assert.equal(duplicate.get('/series/widows-bay/seasons/2/episodes/17'), null);
  assert.deepEqual(duplicate.get('/series/widows-bay/seasons/1/episodes/widows-bay-s01e03'),
    { episodePath: '/episodes/widows-bay-s01e03' });
});

test('season browse paths can use record keys when season numbers are repeated or absent', () => {
  const lodging = createPilotMedia({ episodeId: 'widows-bay-s01e02', publicOrigin: origin });
  const swim = createPilotMedia({ episodeId: 'widows-bay-s01e03', publicOrigin: origin });
  const first = createPilotMedia({ episodeId: 'widows-bay-s01e01', publicOrigin: origin });
  swim.season.key = 'widows-bay:season-a';
  first.season.key = 'widows-bay:season-b';
  delete first.season.number;
  const browse = createFranchiseNavigation([lodging, swim, first]);
  const show = '/catalog/show/widows-bay';
  assert.equal(browse.get(`${show}/season/1`), null);
  for (const { episode, season } of [lodging, swim, first]) {
    const path = `${show}/season/key/${season.key}`;
    assert.ok(browse.get(show).html.includes(`href="${path}"`));
    assert.ok(browse.get(path).html.includes(`href="${episode.path}"`));
  }
});

test('a foreign publisher or replacement record cannot inherit a retired local permalink', () => {
  const catalogDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const foreign = createPilotMedia({ episodeId: 'widows-bay-s01e02', publicOrigin: origin, catalogDid: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb' });
  const replacement = createPilotMedia({ episodeId: 'widows-bay-s01e03', publicOrigin: origin, catalogDid });
  replacement.episode.path = foreign.episode.path;
  assert.throws(() => createFranchiseNavigation([replacement], { catalogDid }), /Cannot reuse published episode path/);
  const browse = createFranchiseNavigation([foreign], { catalogDid });
  assert.deepEqual(browse.get(foreign.episode.path), { retiredEpisode: true });
  assert.equal(browse.resolveFirstParty(origin + foreign.episode.path, origin), null);
  assert.equal(browse.get('/series/widows-bay/seasons/1/episodes/2'), null);
});

test('an installment with no ordinal resolves through its stable key', () => {
  const media = createPilotMedia({ episodeId: 'widows-bay-s01e02', publicOrigin: origin });
  delete media.episode.episodeNumber;
  const unnumbered = createFranchiseNavigation([media]);
  assert.equal(unnumbered.get('/series/widows-bay/seasons/1/episodes/undefined'), null);
  assert.deepEqual(unnumbered.get('/series/widows-bay/seasons/1/episodes/widows-bay-s01e02'),
    { episodePath: '/episodes/widows-bay-s01e02' });
});

test('URL resolution converts only supported aliases on the configured origin', () => {
  const alias = '/series/widows-bay/seasons/1/episodes/2';
  assert.equal(navigation.resolveFirstParty(`${origin}${alias}?utm_source=example#about`, origin)?.path,
    '/episodes/widows-bay-s01e02');
  assert.equal(navigation.resolveFirstParty(`${origin}/episodes/widows-bay-s01e02`, origin)?.path,
    '/episodes/widows-bay-s01e02');
  for (const input of [
    `https://archive.example${alias}`,
    `https://media.example:444${alias}`,
    `https://user:pass@media.example${alias}`,
    `${origin}${alias}/related`,
    `${origin}/browse/..${alias}`,
    `${origin}\\.${alias}`,
    alias,
  ]) assert.equal(navigation.resolveFirstParty(input, origin), null);
});

test('episode breadcrumbs retain franchise and season context', () => {
  assert.deepEqual(navigation.episodeLinks('73-yards'), [
    { label: 'Whoniverse', url: '/catalog/franchise/whoniverse' },
    { label: 'Doctor Who (2023–)', url: '/catalog/show/doctor-who-2023' },
    { label: 'Season 1', url: '/catalog/show/doctor-who-2023/season/1' },
  ]);
  assert.deepEqual(navigation.episodeLinks('doctor-who-2024-tvmaze-2688613'), [
    { label: 'Whoniverse', url: '/catalog/franchise/whoniverse' },
    { label: 'Doctor Who (2023–)', url: '/catalog/show/doctor-who-2023' },
  ]);
  assert.deepEqual(navigation.episodeLinks('missing'), []);
});

test('browse pages escape text from the catalog', () => {
  const media = createPilotMedia({ episodeId: 'widows-bay-s01e02', publicOrigin: origin });
  media.episode.title = '<img src=x onerror=alert(1)>';
  const { html } = createFranchiseNavigation([media]).get('/series/widows-bay/seasons/1');
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});
