import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isStringFormat } from '@atproto/lex';
import { readBlueskyFollowing, readBlueskyInviteSource, readBlueskyProfile } from './bluesky.mjs';
import { isActorDid } from './record-contract.mjs';

export const clubInviteLimit = 500;
export const clubInviteFormBytes = 180_000;
const receiptLifetime = 7 * 24 * 60 * 60 * 1000;
const receiptStore = 'club-invite-operation';
const operationIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export function createClubInvites({ store, fetchImpl, resolveAccount }) {
  const secret = randomBytes(32);
  const proofFor = (scope, did) => createHmac('sha256', secret).update(JSON.stringify([scope, did])).digest('hex');

  async function lookupAccount(input) {
    const identifier = input.replace(/^@/, '').toLowerCase();
    if (!isActorDid(identifier) && !isStringFormat(identifier, 'handle')) return { status: 'invalid-account' };
    const did = await resolveAccount(identifier, AbortSignal.timeout(5500));
    if (!isActorDid(did)) return { status: 'unresolved-account' };
    const profile = await readBlueskyProfile(did, { fetchImpl }).catch(() => null);
    const { displayName, handle, avatar } = profile ?? (isActorDid(identifier) ? {} : { handle: identifier });
    return { status: 'ready', actors: [{ did, displayName, handle, avatar }] };
  }

  function confirmedAccounts(form, scope) {
    const dids = form.getAll('did');
    const proofs = form.getAll('proof');
    if (!dids.length || dids.length > clubInviteLimit || dids.length !== proofs.length) return null;
    for (const [index, did] of dids.entries()) {
      const proof = proofs[index];
      if (!isActorDid(did) || !/^[a-f0-9]{64}$/.test(proof)
        || !timingSafeEqual(Buffer.from(proof), Buffer.from(proofFor(scope, did)))) return null;
    }
    return [...new Set(dids)];
  }

  return {
    async preview({ scope, authority, viewer, space, account, source, following }) {
      const input = (account ?? source)?.trim();
      if ([account, source, following].filter(value => value != null).length !== 1
        || (!following && !input) || (account != null && input.length > 253)) {
        return { status: 'invalid' };
      }
      let candidates;
      try {
        if (following) candidates = await readBlueskyFollowing(viewer, { ...following, fetchImpl });
        else if (account != null) candidates = await lookupAccount(input);
        else candidates = await readBlueskyInviteSource(input, { resolveDid: resolveAccount, fetchImpl });
      } catch {
        return { status: account != null ? 'unresolved-account' : 'unavailable' };
      }
      if (candidates.status !== 'ready') return candidates;
      const roster = await space.inviteRoster(viewer);
      return { ...candidates, actors: candidates.actors.map(actor => {
        if (actor.did === authority) return { ...actor, status: 'host' };
        const entry = roster.get(actor.did);
        if (entry) return { ...actor, status: entry.read ? 'existing' : 'restricted' };
        return { ...actor, status: 'eligible', proof: proofFor(scope, actor.did) };
      }) };
    },

    async confirm(form, scope, write) {
      const dids = confirmedAccounts(form, scope);
      const operation = form.get('operation');
      if (!dids || !operationIdPattern.test(operation)) return { status: 'invalid-selection' };
      const key = JSON.stringify([scope, operation]);
      const selection = JSON.stringify([...dids].sort());
      const expires = Date.now() + receiptLifetime;
      if (!store.insert(receiptStore, key, { selection }, expires)) {
        const previous = store.get(receiptStore, key);
        if (previous?.selection !== selection) return { status: 'invalid-selection' };
        return previous.result ? { ...previous.result, replayed: true } : { status: 'pending' };
      }
      let result;
      try { result = { status: 'ready', ...await write(dids) }; }
      catch { result = { status: 'uncertain' }; }
      store.set(receiptStore, key, { selection, result }, expires);
      return result;
    },
  };
}
