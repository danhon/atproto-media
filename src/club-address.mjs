import { isStringFormat } from '@atproto/lex';

// Assigned once to the original pilot. Its OAuth client and storage keys keep the old path.
export const pilotClubPath = '/clubs/c-bc5a907b49514fdaa3a1a2cb6a9f9b9a';
export const myClubsPath = '/my-clubs';

export function clubSlug(input) {
  const slug = input?.trim().toLowerCase();
  return slug && slug.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : undefined;
}

export function clubAlias(handle, slug) {
  const name = handle?.toLowerCase();
  const normalized = clubSlug(slug);
  if (!name || name === 'handle.invalid' || !isStringFormat(name, 'handle') || !normalized) return undefined;
  return `/@${name}/${normalized}`;
}

export function clubAliasAt(pathname) {
  const match = /^\/@([^/]+)\/([^/]+)(\/.*)?$/.exec(pathname);
  const alias = match && clubAlias(match[1], match[2]);
  return alias ? { alias, suffix: match[3] ?? '' } : undefined;
}
