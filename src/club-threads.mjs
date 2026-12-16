import { createHash } from 'node:crypto';

export { clubThreadKey, clubThreadLink } from '../public/club-destination.mjs';

export function clubPostKey(uri) {
  return createHash('sha256').update(uri).digest('hex').slice(0, 32);
}

export function compareClubPosts(left, right) {
  return Date.parse(left.createdAt) - Date.parse(right.createdAt) || left.uri.localeCompare(right.uri);
}

export function clubThreads(posts, sort) {
  const threads = new Map();
  for (const post of posts) {
    if (!post.uri) continue;
    const uri = post.root ?? post.uri;
    if (!threads.has(uri)) threads.set(uri, { key: clubPostKey(uri), posts: [] });
    const thread = threads.get(uri);
    if (!post.root) thread.root = post;
    thread.posts.push(post);
  }
  for (const thread of threads.values()) thread.posts.sort(compareClubPosts);
  const timestamp = sort === 'oldest'
    ? thread => thread.root ?? thread.posts[0]
    : thread => thread.posts.at(-1);
  return [...threads.values()].sort((left, right) => sort === 'oldest'
    ? compareClubPosts(timestamp(left), timestamp(right)) : compareClubPosts(timestamp(right), timestamp(left)));
}

export function clubThreadPage(items, page, { size = 15, messageIndex = -1 } = {}) {
  const requested = /^[1-9]\d{0,5}$/.test(page ?? '') ? Number(page) : 1;
  const last = Math.max(1, Math.ceil(items.length / size));
  const current = messageIndex >= 0 ? Math.floor(messageIndex / size) + 1 : Math.min(last, requested);
  return { items: items.slice((current - 1) * size, current * size), current, last };
}

export function clubThreadView(posts, { thread, sort, message, page }, legacyPosts = []) {
  const threads = clubThreads(posts, sort);
  const authors = new Set();
  if (!thread) {
    const current = clubThreadPage(threads, page);
    current.items = current.items.map(({ key, root, posts }) => {
      if (root) authors.add(root.author);
      return { key, root, replies: posts.length - Number(Boolean(root)), latest: posts.at(-1).createdAt };
    });
    for (const post of legacyPosts) authors.add(post.author);
    return { current, authors, legacyPosts };
  }
  const selected = threads.find(candidate => candidate.key === thread);
  const replies = selected?.posts.filter(post => post.root) ?? [];
  const messageIndex = message ? replies.findIndex(post => clubPostKey(post.uri) === message) : -1;
  const current = clubThreadPage(replies, page, { messageIndex });
  const missingMessage = Boolean(message && messageIndex === -1 && !(selected?.root && message === thread));
  const byUri = new Map(selected?.posts.map(post => [post.uri, post]));
  const parents = new Map();
  if (selected?.root) authors.add(selected.root.author);
  for (const post of current.items) {
    authors.add(post.author);
    const parent = byUri.get(post.parent);
    if (parent) {
      parents.set(post.uri, parent);
      authors.add(parent.author);
    }
  }
  return { selected, current, authors, parents, missingMessage };
}
