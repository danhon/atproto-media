import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { renderEpisodePage } from '../src/view.mjs';

const origin = 'https://episodes.example';
const episode = {
  title: '73 Yards',
  seriesTitle: 'Doctor Who',
  seasonNumber: 1,
  episodeNumber: 4,
  description: 'A visit to Wales takes an unexpected turn.',
  atUri: 'at://did:plc:test/film.example.media.episode/73-yards',
};

test('embeds canonical share metadata and a public PNG in the initial response', async () => {
  const html = renderEpisodePage({ origin, episode });
  assert.match(html, /<link rel="canonical" href="https:\/\/episodes\.example\/episodes\/73-yards">/);
  assert.match(html, /property="og:url" content="https:\/\/episodes\.example\/episodes\/73-yards"/);
  assert.match(html, /property="og:image" content="https:\/\/episodes\.example\/og\/73-yards\.png"/);
  assert.match(html, /property="og:image:alt" content="[^\"]+"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /property="og:image:secure_url" content="https:\/\/episodes\.example\/og\/73-yards\.png"/);
  assert.match(html, /property="og:site_name" content="Media Discussions"/);
  assert.match(html, /name="twitter:image" content="https:\/\/episodes\.example\/og\/73-yards\.png"/);
  const share = new URL(/href="(https:\/\/bsky\.app\/intent\/compose\?[^"]+)">Share on Bluesky/.exec(html)[1]);
  assert.equal(share.searchParams.get('text'), '73 Yards · Doctor Who\n\nhttps://episodes.example/episodes/73-yards');
  const png = await readFile(new URL('../public/og/73-yards.png', import.meta.url));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

test('gives signed-out readers source links and splits conversations by phase', () => {
  const html = renderEpisodePage({ origin, episode, links: [
    { title: 'The FanFare discussion', url: 'https://example.com/reactions', source: 'FanFare', phase: 'post', spoilerPolicy: 'Episode spoilers' },
    { title: 'Live speculation', url: 'https://example.com/theories', source: 'Reddit', phase: 'pre' },
  ] });
  assert.match(html, /id="before"[\s\S]*Live speculation[\s\S]*id="after"[\s\S]*The FanFare discussion/);
  assert.match(html, /href="https:\/\/example\.com\/reactions"/);
  assert.match(html, /Episode spoilers/);
  assert.match(html, /action="\/login"/);
  assert.doesNotMatch(html, /action="\/episode\/(reply|mention|watch)"/);
});

test('escapes user-supplied content and rejects executable link schemes', () => {
  const html = renderEpisodePage({ origin, episode,
    viewer: { handle: '<img src=x>' },
    notice: '<script>notice</script>',
    replies: [{ author: '<b>alice</b>', text: '<svg onload=alert(1)>', createdAt: '2026-12-04T17:30:00Z' }],
    mentions: [{ title: 'Bad link', url: 'javascript:alert(1)' }],
    links: [{ title: 'Bad link', url: 'javascript:alert(1)', phase: 'post' }],
    csrfToken: '&"value',
  });
  assert.doesNotMatch(html, /<svg onload|<script>notice|<img src=x>|href="javascript:/i);
  assert.match(html, /&lt;svg onload=alert\(1\)&gt;/);
  assert.match(html, /&lt;b&gt;alice&lt;\/b&gt;/);
  assert.match(html, /name="_csrf" value="&amp;&quot;value"/);
});

test('shows only enabled write actions and identifies demo sign-in', () => {
  const guest = renderEpisodePage({ origin, episode, demoMode: true });
  assert.match(guest, /Sign in to the demo/);
  const html = renderEpisodePage({ origin, episode, viewer: { handle: 'user.example' }, enableReplies: false,
    enableMentions: false, enableWatch: true, watching: true });
  assert.doesNotMatch(html, /action="\/episode\/(reply|mention)"/);
  assert.match(html, /action="\/episode\/watch"/);
  assert.match(html, /value="false"/);
  assert.match(html, /action="\/logout"/);
});

test('links to the Apple TV episode and carries the selected episode through forms', async () => {
  const html = renderEpisodePage({ origin, episode: {
    slug: 'widows-bay-s01e02', title: 'Lodging', seriesTitle: 'Widow’s Bay', seasonNumber: 1, episodeNumber: 2,
    sources: [{ source: 'apple-tv', url: 'https://tv.apple.com/us/episode/lodging/umc.cmc.4r38lqta57d7elcn17jadr9q2?showId=umc.cmc.1zzly0vah46bnvnwf0qkrjhh2' }],
  }, episodes: [{ slug: 'widows-bay-s01e03', title: 'The Inaugural Swim', seriesTitle: 'Widow’s Bay' },
    { slug: '73-yards', title: '73 Yards', seriesTitle: 'Doctor Who' }], viewer: { handle: 'person.example' } });
  assert.match(html, /property="og:url" content="https:\/\/episodes\.example\/episodes\/widows-bay-s01e02"/);
  assert.match(html, /property="og:image" content="https:\/\/episodes\.example\/og\/episode\.png"/);
  assert.match(html, /href="https:\/\/tv\.apple\.com\/us\/episode\/lodging\/.+?">Watch on Apple TV/);
  assert.match(html, /action="\/episode\/reply"[^>]+><input type="hidden" name="episode" value="widows-bay-s01e02">/);
  assert.match(html, /href="\/episodes\/widows-bay-s01e03">The Inaugural Swim/);
  assert.doesNotMatch(html.slice(html.indexOf('id="other-episodes"')), /href="\/episodes\/73-yards"/);
  const png = await readFile(new URL('../public/og/episode.png', import.meta.url));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

test('links to the first episode in each show from the show switcher', () => {
  const html = renderEpisodePage({ origin, episode, episodes: [
    { slug: '73-yards', title: '73 Yards', seriesTitle: 'Doctor Who' },
    { slug: 'widows-bay-s01e01', title: 'Welcome to Widow’s Bay!', seriesTitle: 'Widow’s Bay' },
    { slug: 'widows-bay-s01e02', title: 'Lodging', seriesTitle: 'Widow’s Bay' },
  ] });
  const navigation = html.match(/<nav[^>]+aria-label="Shows".*?<\/nav>/s)?.[0] || '';
  assert.match(navigation, /href="\/episodes\/73-yards" aria-current="true">Doctor Who/);
  assert.match(navigation, /href="\/episodes\/widows-bay-s01e01">Widow’s Bay/);
  assert.doesNotMatch(navigation, /widows-bay-s01e02/);
});

test('renders authorized review controls and keeps them out of the guest page', () => {
  const entries = {
    reviewQueue: [{ key: 'pending', url: 'https://bsky.app/profile/user.example/post/item', status: 'pending' }],
    moderationEntries: [{ key: 'listed', url: 'https://bsky.app/profile/user.example/post/second', status: 'listed' }],
  };
  assert.doesNotMatch(renderEpisodePage({ origin, episode, ...entries }), /Review directory|\/episode\/moderate/);
  assert.doesNotMatch(renderEpisodePage({ origin, episode, ...entries, viewer: { handle: 'user.example' } }), /Review directory|\/episode\/moderate/);
  const html = renderEpisodePage({ origin, episode, ...entries, viewer: { handle: 'moderator.example' }, canModerate: true, csrfToken: 'review-csrf' });
  assert.match(html, /Review directory/);
  assert.match(html, /action="\/episode\/moderate"[\s\S]*name="_csrf" value="review-csrf"/);
  assert.match(html, /name="key" value="pending"[\s\S]*value="list"[\s\S]*value="remove"/);
  assert.match(html, /name="key" value="listed"[\s\S]*value="remove"/);
  assert.equal(html.match(/name="action" value="list"/g).length, 1);
  assert.doesNotMatch(renderEpisodePage({ origin, episode, viewer: { handle: 'moderator.example' } }), /Review directory/);
});

test('allows moderators to hide a reply with a server key', () => {
  const input = { origin, episode, csrfToken: 'review-csrf', replies: [
    { author: 'person.example', text: 'Moderatable', key: 'key<&' },
    { author: 'person.example', text: 'Unkeyed' },
  ] };
  assert.doesNotMatch(renderEpisodePage({ ...input, canModerate: true }), /name="target" value="reply"/);
  const viewer = { handle: 'moderator.example' };
  assert.doesNotMatch(renderEpisodePage({ ...input, viewer }), /name="target" value="reply"/);
  const html = renderEpisodePage({ ...input, viewer, canModerate: true });
  assert.match(html, /action="\/episode\/moderate"[\s\S]*name="_csrf" value="review-csrf"[\s\S]*name="key" value="key&lt;&amp;"[\s\S]*name="target" value="reply"[\s\S]*name="action" value="remove"/);
  assert.equal(html.match(/name="target" value="reply"/g).length, 1);
});
