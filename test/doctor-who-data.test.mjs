import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const catalog = () => readFile(new URL('../data/doctor-who/catalog.json', import.meta.url), 'utf8').then(JSON.parse);

test('the Doctor Who inventory retains every dated installment of each numbered run', async () => {
  const { series, seasons, episodes } = await catalog();
  assert.deepEqual(series.map(({ key }) => key), ['doctor-who-1963', 'doctor-who-2005', 'doctor-who-2024']);
  assert.deepEqual(series.map(({ key }) => seasons.filter(season => season.seriesKey === key).length), [26, 13, 2]);
  assert.deepEqual(series.map(({ key }) => episodes.filter(episode => episode.seriesKey === key && episode.kind === 'episode').length), [694, 153, 16]);
  assert.equal(new Set(episodes.map(({ key }) => key)).size, episodes.length);
  for (const { seriesKey, seasonKey, sourceUrl } of episodes) {
    assert.ok(series.some(({ key }) => key === seriesKey));
    if (seasonKey) assert.ok(seasons.some(({ key, seriesKey: parent }) => key === seasonKey && parent === seriesKey));
    assert.equal(new URL(sourceUrl).protocol, 'https:');
  }
});

test('classic serial parts keep distinct identities and share an official story link', async () => {
  const { episodes } = await catalog();
  const parts = episodes.filter(({ storyTitle, seasonKey }) => storyTitle === 'An Unearthly Child' && seasonKey === 'doctor-who-1963-season-1');
  assert.deepEqual(parts.map(({ firstAired, number }) => [firstAired, number]), [
    ['1963-11-23', 1], ['1963-11-30', 2], ['1963-12-07', 3], ['1963-12-14', 4],
  ]);
  assert.equal(new Set(parts.map(({ key }) => key)).size, 4);
  assert.deepEqual([...new Set(parts.map(({ storyUrl }) => storyUrl))], ['https://www.doctorwho.tv/stories/an-unearthly-child']);
});

test('curated first broadcasts survive in the catalog and the BBC claim keeps its target', async () => {
  const { episodes } = await catalog();
  const { overrides } = JSON.parse(await readFile(new URL('../data/doctor-who/supplement.json', import.meta.url)));
  for (const [id, override] of Object.entries(overrides)) {
    if (override.firstAired) {
      assert.equal(episodes.find(row => row.sourceIds.tvmaze === Number(id))?.firstAired, override.firstAired, id);
    }
  }
  const key = 'doctor-who-1963-tvmaze-324291';
  assert.equal(episodes.find(row => row.key === key).firstAired, '1983-01-03');
  const inventory = JSON.parse(await readFile(new URL('../data/doctor-who/bbc-pids.json', import.meta.url)));
  assert.equal(inventory.episodes[key][0].pid, 'p00v9dcz');
});

test('seasonless event releases and the existing 73 Yards identity survive import', async () => {
  const { episodes } = await catalog();
  for (const [title, firstAired] of [
    ['The Five Doctors', '1983-11-25'], ['Doctor Who: The Movie', '1996-05-12'],
    ['The Christmas Invasion', '2005-12-25'], ['The Runaway Bride', '2006-12-25'],
    ['Voyage of the Damned', '2007-12-25'], ['The Next Doctor', '2008-12-25'],
    ['Planet of the Dead', '2009-04-11'], ['The Waters of Mars', '2009-11-15'],
    ['The End of Time - Part One', '2009-12-25'], ['The End of Time - Part Two', '2010-01-01'],
    ['A Christmas Carol', '2010-12-25'], ['The Doctor, the Widow and the Wardrobe', '2011-12-25'],
    ['The Snowmen', '2012-12-25'], ['The Day of the Doctor', '2013-11-23'],
    ['The Time of the Doctor', '2013-12-25'], ['Last Christmas', '2014-12-25'],
    ['The Husbands of River Song', '2015-12-25'], ['The Return of Doctor Mysterio', '2016-12-25'],
    ['Twice Upon a Time', '2017-12-25'], ['Resolution', '2019-01-01'],
    ['Revolution of the Daleks', '2021-01-01'], ['Eve of the Daleks', '2022-01-01'],
    ['Legend of the Sea Devils', '2022-04-17'], ['The Star Beast', '2023-11-25'],
    ['The Power of the Doctor', '2022-10-23'],
    ['Wild Blue Yonder', '2023-12-02'], ['The Giggle', '2023-12-09'],
    ['The Church on Ruby Road', '2023-12-25'], ['Joy to the World', '2024-12-25'],
  ]) {
    const episode = episodes.find(episode => episode.title === title);
    assert.ok(episode, title);
    assert.equal(episode.firstAired, firstAired, title);
    assert.equal(episode.seasonKey, undefined, title);
    assert.equal(episode.number, undefined, title);
    assert.equal(episode.kind, title === 'Doctor Who: The Movie' ? 'movie' : 'special', title);
  }
  const existing = episodes.filter(({ title }) => title === '73 Yards');
  assert.equal(existing.length, 1);
  assert.equal(existing[0].key, 'doctor-who-2024-73-yards');
  assert.equal(existing[0].firstAired, '2024-05-25');
  assert.equal(existing[0].sourceIds.tvmaze, 2810890);
});

test('separately released supplemental parts are represented without numbering the host seasons', async () => {
  const { episodes } = await catalog();
  const shada = episodes.filter(episode => episode.key.startsWith('doctor-who-1963-shada-2021-part-'));
  const infiniteQuest = episodes.filter(episode => episode.storyTitle === 'The Infinite Quest');
  const fatalDeath = episodes.filter(episode => episode.storyTitle === 'The Curse of Fatal Death');
  assert.equal(shada.length, 6);
  assert.ok(shada.every(episode => episode.firstAired === '2021-12-20'));
  assert.equal(infiniteQuest.length, 13);
  assert.equal(fatalDeath.length, 4);
  assert.ok([...shada, ...infiniteQuest, ...fatalDeath].every(episode => episode.seasonKey === undefined && episode.number === undefined));
});
