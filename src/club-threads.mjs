import { createHash } from 'node:crypto';

const keyPattern = /^[a-f0-9]{32}$/;
export const clubThreadKey = key => keyPattern.test(key ?? '') ? key : undefined;

export function clubPostKey(uri) {
  return createHash('sha256').update(uri).digest('hex').slice(0, 32);
}

export function clubThreadLink(path, { thread, message, sort, page, notice } = {}) {
  const query = new URLSearchParams();
  const selectedThread = clubThreadKey(thread);
  const selectedMessage = selectedThread && clubThreadKey(message);
  if (selectedThread) query.set('thread', selectedThread);
  if (selectedMessage) query.set('message', selectedMessage);
  if (sort === 'oldest') query.set('sort', sort);
  if (page > 1) query.set('page', String(page));
  if (notice) query.set('notice', notice);
  return `${path}${query.size ? '?' + query : ''}${selectedMessage ? '#message-' + selectedMessage : ''}`;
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

export function clubThreadView(posts, { thread, sort, message, page }) {
  const threads = clubThreads(posts, sort);
  if (!thread) return { current: clubThreadPage(threads, page) };
  const selected = threads.find(candidate => candidate.key === thread);
  const replies = selected?.posts.filter(post => post.root) ?? [];
  return { selected, current: clubThreadPage(replies, page, { messageIndex: replies.findIndex(post => clubPostKey(post.uri) === message) }) };
}
