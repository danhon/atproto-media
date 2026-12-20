import { createHash, randomUUID } from 'node:crypto';
import { checkClubSpoilers, neuromancerSpoilerRules } from './club-spoilers.mjs';
import { clubEpisodeTopics } from './club-topics.mjs';
import { escapeHtml as escape } from './share-metadata.mjs';
import { personalWatch } from './watch.mjs';

// An explicit entry carries across links within this Topic for up to 30 minutes.
// Direct links, outside referrals and missing referrers start a new visit. Never
// put a choice or a watch mark into a shareable URL.
function sameTopic(referrer, origin, pathname) {
  try {
    const from = new URL(referrer);
    return from.origin === origin && from.pathname === pathname;
  } catch { return false; }
}

function warningText(result, rules) {
  const skipped = rules.allowedEpisodes.flatMap((uri, index) =>
    result.unwatched.includes(uri) ? [clubEpisodeTopics[index].label] : []);
  return [
    skipped.length ? 'You haven’t marked ' + new Intl.ListFormat('en').format(skipped) + ' watched.' : '',
    result.unknown.length || result.unresolved ? 'We couldn’t verify all your viewing progress.' : '',
  ].join(' ');
}

const intentBucket = 'club-watch-intent';

// Consume immediately after CSRF and session checks. Even a rejected request
// must require fresh intent if membership or progress subsequently changes.
export function consumeWatchIntent(store, form) {
  const id = form.get('intent');
  if (!id) return;
  return store.transaction(() => {
    const saved = store.get(intentBucket, id);
    if (saved) store.delete(intentBucket, id);
    return saved;
  });
}

// A fresh, single-use form is required after a timeout. The provider must
// check the original write version in the clear transaction, even when an
// identical mark has been recreated. Ordinary Space delete cannot do that.
async function watchForm({ store, watchClient, visit, review, viewer, uri, marked, form, choice, intent, controls, isCurrent }) {
  const action = marked ? 'clear' : 'mark';
  const binding = createHash('sha256').update(visit + review + action).digest('hex');
  const target = { viewer, episode: uri };
  if (form && choice !== 'enter') {
    if (!watchClient || !uri || choice !== action || intent?.binding !== binding) {
      return { state: 'changed' };
    }
    try {
      if (marked) {
        // A clear can make a Topic unsafe even when its response is lost.
        // Invalidate now so a late reply cannot erase a newer choice.
        store.delete('club-spoiler-visit', visit);
        const outcome = await watchClient.clearMarkIfVersion(target, intent.version);
        if (outcome === 'changed') return { state: 'changed' };
        if (outcome !== 'cleared') return { state: 'unconfirmed' };
      } else {
        await personalWatch.set({ did: viewer }, { episode: { uri } }, true, watchClient, writing => {
          if (writing && !isCurrent()) throw new Error('Account changed');
        });
      }
    } catch { return { state: 'unconfirmed' }; }
    return { state: 'saved' };
  }
  if (!watchClient || !uri) return {};
  let version;
  if (marked) {
    if (!watchClient.clearMarkIfVersion) return {};
    try { version = await watchClient.markVersion(target); }
    catch { return { unverified: true }; }
    if (typeof version !== 'string' || !version || !isCurrent()) return { unverified: true };
  }
  const nonce = randomUUID();
  store.set(intentBucket, nonce, { binding, version }, Date.now() + 10 * 60_000);
  return { watchControl: controls(action, marked ? 'Clear private watch mark' : 'Mark watched privately', nonce) };
}

// The optional adapter must supply a separately authorized Personal Space
// client for this account session. No fallback to club, host or media grants.
export async function clubEpisodeProgress({ store, viewer, accountId, clientFor, canRead, isCurrent,
  topic, verified, origin, referrer, destination, form, intent, csrf, root }) {
  const blocked = { state: 'blocked' };
  if (!await canRead()) return blocked;
  let watchClient;
  try { if (accountId) watchClient = await clientFor(viewer, accountId); }
  catch { /* A provider outage leaves reading available behind a warning. */ }
  const rules = neuromancerSpoilerRules(topic.key, verified);
  const result = await checkClubSpoilers({ viewer, canRead, watchClient, rules });
  if (result.state === 'blocked' || !isCurrent()) return blocked;

  const review = createHash('sha256').update(JSON.stringify([viewer, topic.path, rules])).digest('hex');
  const visit = createHash('sha256').update(JSON.stringify([accountId, viewer, topic.path])).digest('hex');
  const choice = form?.get('review') === review ? form.get('choice') : undefined;
  const uri = topic.episodeUri;
  const marked = uri && !result.unwatched?.includes(uri) && !result.unknown?.includes(uri);
  const controls = (value, label, nonce) => `<form class="club-form" method="post" action="${escape(destination)}">
    <input type="hidden" name="_csrf" value="${escape(csrf)}"><input type="hidden" name="review" value="${review}">
    <input type="hidden" name="${value === 'enter' ? 'warning' : 'intent'}" value="${nonce}">
    <button class="ui-button" name="choice" value="${value}">${label}</button></form>`;
  const change = await watchForm({ store, watchClient, visit, review, viewer, uri, marked, form, choice, intent, controls, isCurrent });
  if (change.state) return change;
  if (marked && !await canRead()) return blocked;
  // The later version read can observe a concurrent clear. An earlier
  // positive mark must not override that newer evidence.
  const decision = change.unverified
    ? { ...result, state: 'warn', unknown: [...(result.unknown ?? []), uri], unwatched: result.unwatched ?? [] }
    : result;
  const watchControl = change.watchControl ?? '';

  // One warning or active choice per browser, club and Topic. Compare and
  // replace the warning atomically so a repeated POST cannot extend a visit.
  const warning = store.transaction(() => {
    const bucket = 'club-spoiler-visit';
    const current = store.get(bucket, visit);
    const matches = current?.review === review;
    if (choice === 'enter') {
      if (!matches || !current.warning || current.warning !== form.get('warning')) return null;
      store.set(bucket, visit, { review, entered: true }, Date.now() + 30 * 60_000);
      return;
    }
    if (matches && current.entered && !form && sameTopic(referrer, origin, topic.path)) return;
    if (decision.state === 'open') {
      store.delete(bucket, visit);
      return;
    }
    const nonce = randomUUID();
    store.set(bucket, visit, { review, warning: nonce }, Date.now() + 10 * 60_000);
    return nonce;
  });
  if (warning === null) return { state: 'changed' };
  if (!warning) {
    return { state: 'open', watchControl };
  }
  // Return a page with no discussion, avatars, artwork, metadata or dynamic
  // episode title in its source. Entering never writes viewing history.
  const label = clubEpisodeTopics.find(item => item.key === topic.key).label;
  return { state: 'warn', html: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Spoiler warning · TV Club</title><link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/club.css"></head>
<body><main class="shell"><h1>${escape(label)}</h1>
<p>This discussion contains spoilers through ${escape(label)}. ${escape(warningText(decision, rules))}</p>
<p>You can enter without changing your private watch history.</p>
${controls('enter', 'Enter discussion', warning)}<a href="${escape(root)}">Go back</a>${watchControl}
</main></body></html>` };
}
