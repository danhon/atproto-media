import { verifyJwt } from '@atproto/xrpc-server';
import { formatDidVerificationMethod } from '@atproto/crypto';
import { getSigningKey } from '@atproto/common-web';
import { isActorDid } from './record-contract.mjs';
import { resolveActorDocument } from './publisher-repo.mjs';

export const replyAccessMethod = 'com.verylittlegravitas.media.getReplyAccess';

class LookupUnavailable extends Error {}
const pending = new Map();
let activeRosterChecks = 0;

async function signingKey(did) {
  if (!isActorDid(did)) throw new Error('Invalid actor');
  if (pending.has(did)) return pending.get(did);
  if (pending.size >= 32) throw new LookupUnavailable();
  const lookup = lookupKey(did).finally(() => pending.delete(did));
  pending.set(did, lookup);
  return lookup;
}

async function lookupKey(did) {
  let doc;
  try { doc = await resolveActorDocument(did); } catch (error) {
    if (error.status === 404 || error.status === 410) throw error;
    throw new LookupUnavailable();
  }
  return actorSigningKey(doc);
}

export function actorSigningKey(doc) {
  const key = getSigningKey(doc);
  if (!key) throw new Error('Missing actor signing key');
  return formatDidVerificationMethod(key);
}

export async function nativeReplyAccess(authorization, space, audience, { resolveKey = signingKey, departure } = {}) {
  const token = /^Bearer +([\w.-]{1,8192})$/i.exec(authorization ?? '')?.[1];
  const unauthorized = { status: 401, body: { error: 'AuthenticationRequired' } };
  if (!token) return unauthorized;
  const unavailable = { status: 503, body: { error: 'AccessUnavailable' } };
  let viewer;
  try {
    const claims = await verifyJwt(token, audience, replyAccessMethod, resolveKey);
    if (!Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp)
      || claims.iat > Date.now() / 1000 + 5 || claims.exp <= claims.iat
      || claims.exp - claims.iat > 120) return unauthorized;
    viewer = claims.iss;
  } catch (error) {
    return error instanceof LookupUnavailable ? unavailable : unauthorized;
  }
  const denied = { status: 403, body: { error: 'ReplyAccessDenied' } };
  if (departure && !departure.accepted(viewer)) return denied;
  if (activeRosterChecks >= 8) return unavailable;
  activeRosterChecks++;
  let state;
  try { state = await space?.replyAccess(viewer); }
  catch { return unavailable; }
  finally { activeRosterChecks--; }
  if (state === 'invitation' || (departure && !departure.accepted(viewer))) return denied;
  if (state === 'ready') return { status: 200, body: { viewer, space: space.uri, canReply: true } };
  return unavailable;
}
