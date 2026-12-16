export const clubThreadKey = key => /^[a-f0-9]{32}$/.test(key ?? '') ? key : undefined;

export function clubThreadQuery(params) {
  function key(name) {
    const values = params.getAll(name);
    return values.length === 1 ? clubThreadKey(values[0]) : undefined;
  }
  const thread = key('thread');
  return { thread, message: thread && key('message'), sort: params.get('sort'), page: params.get('page') };
}

// The caller validates the route and access. Keep query order and escaping intact.
// Only the browser sees the original fragment. Server-rendered forms can suggest
// a scroll target until the browser supplies the actual address.
export function clubDestination(url, { suggestAnchor = false } = {}) {
  const path = url.pathname + url.search;
  const { message } = clubThreadQuery(url.searchParams);
  if (!message) return path + url.hash;
  const target = '#message-' + message;
  if (!url.hash && suggestAnchor) return path + target;
  let anchor;
  try { anchor = decodeURIComponent(url.hash); }
  catch { return path + url.hash; }
  const conflict = anchor.startsWith('#message-') && clubThreadKey(anchor.slice('#message-'.length)) && anchor !== target;
  return path + (conflict ? target : url.hash);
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
