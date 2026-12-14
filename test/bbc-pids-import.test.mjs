import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { extractGuide, matchNumberedEpisode } from '../scripts/import-bbc-pids.mjs';

test('extracts the requested programme entry and next guide page', () => {
  const guide = { '@type': 'TVSeason', identifier: 'b009x51p', episode: [] };
  const html = `<script type="application/ld+json">{"@type":"BreadcrumbList"}</script>
    <script type="application/ld+json">${JSON.stringify(guide)}</script>
    <a href="?page=2" rel="next">Next</a>`;

  assert.deepEqual(extractGuide(html, 'b009x51p'), { guide, nextPage: 2 });
  assert.throws(() => extractGuide(html, 'b006q2x0'), /b006q2x0/);
});

test('the checked-in BBC inventory keeps distinct parts, editions, and clip records', async () => {
  const [catalog, inventory] = await Promise.all(['catalog.json', 'bbc-pids.json'].map(filename =>
    readFile(new URL(`../data/doctor-who/${filename}`, import.meta.url), 'utf8').then(JSON.parse)));
  for (const series of catalog.series) assert.equal(inventory.series[series.key]?.[0]?.kind, 'brand');
  for (const season of catalog.seasons) assert.equal(inventory.seasons[season.key]?.[0]?.kind, 'season');
  for (const episode of catalog.episodes.filter(episode => episode.seasonKey)) {
    assert.equal(inventory.episodes[episode.key]?.[0]?.kind, 'episode', episode.key);
  }

  assert.deepEqual([
    inventory.episodes['doctor-who-1963-tvmaze-67364'][0].pid,
    inventory.episodes['doctor-who-1963-tvmaze-2682678'][0].pid,
    inventory.episodes['doctor-who-1963-shada-2021-part-1'][0].pid,
    inventory.episodes['doctor-who-2024-tvmaze-2688663'][0].pid,
  ], ['b009w0ll', 'm001snnz', 'p0gkm4wh', 'p0gsddbs']);
  assert.equal(inventory.episodes['doctor-who-2005-tvmaze-13997'][0].kind, 'clip');
  assert.equal(inventory.stories['https://www.doctorwho.tv/stories/the-five-doctors'][0].pid, 'p0318pqy');
  assert.equal(inventory.episodes['doctor-who-1963-tvmaze-324313'][0].pid, 'p00t8v7g');

  const evidence = Object.values(inventory).flatMap(section => Object.values(section).flat());
  assert.equal(new Set(evidence.map(row => row.pid)).size, evidence.length);
  for (const { pid, sourceUrl } of evidence) {
    assert.match(pid, /^[a-z0-9]{8}$/);
    assert.equal(sourceUrl, `https://www.bbc.co.uk/programmes/${pid}`);
  }
});

test('matches the original BBC programme when a guide lists an animation on the same date', () => {
  const episode = {
    key: 'doctor-who-1963-tvmaze-67441', number: 1,
    seriesKey: 'doctor-who-1963', title: 'Four Hundred Dawns (Galaxy 4, Part One)',
    storyTitle: 'Galaxy 4', firstAired: '1965-09-11',
  };
  const row = { episodeNumber: 1, datePublished: '1965-09-11' };
  const animated = { ...row, identifier: 'p0ghdp1p', name: 'Galaxy 4: Four Hundred Dawns (Animated)' };
  const original = { ...row, identifier: 'p00v24nw', name: 'Galaxy 4: Four Hundred Dawns' };

  assert.equal(matchNumberedEpisode(episode, [animated, original], []), original);
  assert.equal(matchNumberedEpisode(episode, [animated], []), undefined);
  assert.equal(matchNumberedEpisode(episode, [animated], [{ ...original, episodeNumber: null }]).identifier, original.identifier);
});
