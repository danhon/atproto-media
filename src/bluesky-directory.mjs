import { inspectBlueskyPost } from './bluesky.mjs';

const reviewLimit = 30;
const candidateLimit = 12;
const automaticReviewLifetime = 14 * 24 * 60 * 60 * 1000;

function mentionsFor(episodeId) {
  return `mentions:${episodeId}`;
}

function publicEntry(post) {
  const { uri, url, author, createdAt, rootUri, rootUrl } = post;
  const isReply = post.isReply === true;
  return {
    source: 'Bluesky', title: isReply ? 'Bluesky reply' : 'Bluesky discussion', phase: 'unclassified', spoilers: 'Spoilers possible',
    uri, url, author, createdAt, isReply, ...(isReply && rootUri ? { rootUri, rootUrl } : {}),
  };
}

export function createBlueskyDirectory({ store, origin, log, discovery, episodeSharePaths, mentionDiscovery,
  fetchImpl = fetch, inspector = inspectBlueskyPost }) {
  async function eligiblePost(media, url) {
    const { status, post } = await inspector(url, { media, fetchImpl });
    return status === 'eligible' ? post : null;
  }

  async function eligibleEntry(media, { url, key }) {
    const post = await eligiblePost(media, url);
    return post?.uri === key ? post : null;
  }

  async function inspectEntries(media, entries) {
    const results = await Promise.allSettled(entries.map(async entry => {
      const post = await eligibleEntry(media, entry);
      return post && { entry, post };
    }));
    return results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
  }

  async function reviewQueue(media, bucket) {
    const pending = store.list(bucket, 2 * reviewLimit, 'pending');
    const verified = await inspectEntries(media, pending);
    const unavailable = pending.length - verified.length;
    const existing = verified.map(({ entry }) => entry).filter(entry => store.get(bucket, entry.key)?.status === 'pending');
    if (!mentionDiscovery || existing.length >= reviewLimit) return { entries: existing.slice(0, reviewLimit), unavailable };

    const targets = [
      ...episodeSharePaths(media.episode).map(path => new URL(path, origin).href),
      ...media.mappings.filter(({ url }) => media.resolveLink(url)).map(({ url }) => url),
    ];
    const candidates = await mentionDiscovery(targets).catch(() => {
      log?.emit('directory.review', { operation: 'discover', outcome: 'unavailable' });
      return [];
    });
    const unreviewed = candidates.filter(({ uri }) => !store.get(bucket, uri)).slice(0, candidateLimit)
      .map(({ uri, url }) => ({ key: uri, url }));
    const fresh = await inspectEntries(media, unreviewed);
    const slots = reviewLimit - existing.length;
    const added = fresh.slice(0, slots).map(({ post }) => ({ key: post.uri, url: post.url, status: 'pending' }))
      .filter(entry => store.insert(bucket, entry.key, entry, Date.now() + automaticReviewLifetime));
    if (added.length) log?.emit('directory.review', { operation: 'discover', outcome: 'saved' });
    return { entries: [...added, ...existing], unavailable };
  }

  return {
    async prepareListing(media) {
      const bucket = mentionsFor(media.episode.id);
      const entries = media.episodeAvailable ? store.list(bucket, reviewLimit, 'listed') : [];
      const verified = await inspectEntries(media, entries);

      return {
        current({ checked = 0, shown = 0 } = {}) {
          // Recheck status when the response is ready, after the other lookups finish.
          const visible = verified.filter(({ entry }) => store.get(bucket, entry.key)?.status === 'listed')
            .map(({ post }) => publicEntry(post));
          if (checked || entries.length || !media.episodeAvailable) {
            const outcome = !media.episodeAvailable || shown < checked || visible.length < entries.length ? 'withheld' : 'ready';
            log?.emit('directory.review', { operation: 'visibility', outcome });
          }
          return visible;
        },
      };
    },

    async prepareReview(media) {
      const bucket = mentionsFor(media.episode.id);
      const queue = media.episodeAvailable ? await reviewQueue(media, bucket) : null;
      return {
        current() {
          return {
            entries: queue?.entries.filter(entry => store.get(bucket, entry.key)?.status === 'pending') ?? [],
            unavailable: queue?.unavailable ?? 0,
            automatic: Boolean(mentionDiscovery),
            listed: store.list(bucket, reviewLimit, 'listed'),
          };
        },
      };
    },

    async submit(base, url) {
      function finish(notice, outcome) {
        log?.emit('directory.review', { operation: 'submit', outcome });
        return notice;
      }
      if (!url || url.length > 2048) return finish('invalid-mention', 'rejected');
      const media = await discovery.forEpisode(base);
      if (!media.episodeAvailable) return finish('episode-unavailable', 'unavailable');
      const post = await eligiblePost(media, url);
      if (!post) return finish('invalid-mention', 'rejected');
      const bucket = mentionsFor(media.episode.id);
      const inserted = store.insert(bucket, post.uri, { key: post.uri, url: post.url, status: 'pending' });
      return finish('mention-added', inserted ? 'saved' : 'known');
    },

    async moderate(base, key, action) {
      const bucket = mentionsFor(base.episode.id);
      const entry = key && store.get(bucket, key);
      if (!entry || !['list', 'remove'].includes(action)) return 'unknown-decision';
      if (action === 'list') {
        const media = await discovery.forEpisode(base);
        if (!media.episodeAvailable) return 'episode-unavailable';
        if (!await eligibleEntry(media, entry)) return 'invalid-mention';
      }
      const updated = { ...entry, status: action === 'list' ? 'listed' : 'removed' };
      return store.setIfStatus(bucket, key, entry.status, updated) ? 'moderated' : 'moderation-changed';
    },
  };
}
