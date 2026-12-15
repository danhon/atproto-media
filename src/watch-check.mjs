import { createHash } from 'node:crypto';
import { isStringFormat, l, XrpcResponseError } from '@atproto/lex';
import { personalspace, SpaceClient, SpaceManager } from '@atproto/lex-space';
import { mediaCollections, parsePublicRecordUri } from './record-contract.mjs';

const watchType = l.record('any', mediaCollections.watch, l.object({
  episode: l.string({ format: 'at-uri' }), watchedAt: l.string({ format: 'datetime' }),
}));
const spaceType = l.space('literal:self', mediaCollections.watchspace, [watchType]);

export async function checkPilotWatch(oauth, ownerDid, episodeUri, { clear = false } = {}) {
  if (!parsePublicRecordUri(episodeUri, mediaCollections.episode)) throw new Error('Expected a canonical episode');
  const session = await oauth.restore(ownerDid);
  if (session.did !== ownerDid) throw new Error('Unexpected account session');
  const agent = { did: session.did, fetchHandler: (url, headers) => session.fetchHandler(url, { ...headers, redirect: 'error' }) };
  const space = SpaceClient.openSpace(spaceType, { authority: ownerDid }, { agent });
  const signal = AbortSignal.timeout(5000);
  const policy = await new SpaceManager(agent, space.uri).getSpace({ signal });
  if (policy.space !== space.uri || !personalspace.policy.$matches(policy.policy)) throw new Error('Personal Space policy could not be confirmed');
  const rkey = createHash('sha256').update(episodeUri, 'utf8').digest('hex');
  try {
    const { body: record } = await space.getRecord(mediaCollections.watch, rkey, { signal });
    if (record.uri !== `${space.uri}/${ownerDid}/${mediaCollections.watch}/${rkey}`
      || record.value?.$type !== mediaCollections.watch || record.value.episode !== episodeUri
      || !isStringFormat(record.value.watchedAt, 'datetime')) throw new Error('Unexpected watch record');
  } catch (error) {
    if (error instanceof XrpcResponseError && [400, 404].includes(error.status) && error.error === 'RecordNotFound') return false;
    throw error;
  }
  if (!clear) return true;
  await space.deleteRecord(mediaCollections.watch, rkey, { signal });
  return false;
}

export function renderWatchCheck({ csrf, signedIn, watched, cleared, accountReady = true }) {
  const status = cleared && watched === false ? 'The second client cleared the mark.'
    : watched === true ? 'This client read the watch mark.'
      : watched === false ? 'This client found no watch mark in your Personal Space.' : 'Watch history is unavailable.';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Private watch check | Media Discussions</title><link rel="stylesheet" href="/docs/style.css"></head>
<body><div class="shell"><header class="intro"><p>Media Discussions · Proof of concept</p><h1>Private watch check</h1><p>Check the private watch mark for <a href="/episodes/73-yards">Doctor Who: 73 Yards</a> using a second authorized client.</p></header>
<main><section>${!accountReady ? '<p role="status">The test account’s PDS has yet to publish its Spaces encryption key. When it appears, sign in again on the episode page to grant watch access.</p>' : signedIn ? `<p role="status">${status}</p>${watched ? `<form method="post" action="/watch-check/clear"><input type="hidden" name="_csrf" value="${csrf}"><button type="submit">Clear the watch mark</button></form>` : ''}` : `<form method="post" action="/watch-check/login"><input type="hidden" name="_csrf" value="${csrf}"><button type="submit">Sign in as the PoC tester</button></form>`}</section></main></div></body></html>`;
}
