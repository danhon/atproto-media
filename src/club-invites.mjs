import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isStringFormat } from '@atproto/lex';
import { readBlueskyFollowing, readBlueskyInviteSource, readBlueskyProfile } from './bluesky.mjs';
import { isActorDid } from './record-contract.mjs';

export const clubInviteLimit = 500;
export const clubInviteFormBytes = 180_000;
const receiptLifetime = 7 * 24 * 60 * 60 * 1000;
const receiptStore = 'club-invite-operation';
const operationIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export function createClubInvites({ store, fetchImpl, resolveAccount, log }) {
  const secret = randomBytes(32);
  const proofFor = (scope, did) => createHmac('sha256', secret).update(JSON.stringify([scope, did])).digest('hex');

  async function lookupAccount(input) {
    const actor = input.replace(/^@/, '');
    const selectedHandle = isStringFormat(actor, 'handle') ? actor.toLowerCase() : undefined;
    if (!selectedHandle && !isActorDid(actor)) return { status: 'invalid-account' };
    const did = await resolveAccount(selectedHandle ?? actor, AbortSignal.timeout(5500));
    if (!isActorDid(did)) return { status: 'unresolved-account' };
    const profile = await readBlueskyProfile(did, { fetchImpl }).catch(() => null);
    const { displayName, avatar } = profile ?? {};
    const handle = selectedHandle ?? profile?.handle;
    return { status: 'ready', actors: [{ did, displayName, handle, avatar }] };
  }

  function submittedAccounts(dids, proofs) {
    if (!dids.length || dids.length > clubInviteLimit || dids.length !== proofs.length) return null;
    for (const [index, did] of dids.entries()) {
      const proof = proofs[index];
      if (!isActorDid(did) || !/^[a-f0-9]{64}$/.test(proof)) return null;
    }
    return [...new Set(dids)];
  }

  function forClub({ browserId, origin, clubPath, viewer, space, isCurrent, restricted = () => false }) {
    const scope = [browserId, origin, clubPath];

    async function withCurrentBrowser(run) {
      if (!isCurrent()) return { status: 'expired' };
      const result = await run();
      return isCurrent() ? result : { status: 'expired' };
    }

    async function preview({ account, source, following }) {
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
        if (actor.did === space.authority) return { ...actor, status: 'host' };
        if (restricted(actor.did)) return { ...actor, status: 'restricted' };
        const entry = roster.get(actor.did);
        if (entry) return { ...actor, status: entry.read ? 'existing' : 'restricted' };
        return { ...actor, status: 'eligible', proof: proofFor(scope, actor.did) };
      }) };
    }

    function reportConfirmation(result) {
      const outcome = result.replayed ? 'replayed' : result.unconfirmed?.length || result.status === 'uncertain' ? 'unconfirmed'
        : ['ready', 'pending', 'expired'].includes(result.status) ? result.status : 'rejected';
      log?.emit('invite.confirm', { outcome });
      return result;
    }

    async function confirm({ operation, dids, proofs }) {
      const selected = submittedAccounts(dids, proofs);
      if (!selected || !operationIdPattern.test(operation)) return reportConfirmation({ status: 'invalid-selection' });
      const key = JSON.stringify([scope, operation]);
      const selection = JSON.stringify(selected.toSorted());
      const expires = Date.now() + receiptLifetime;
      const reply = store.transaction(() => {
        const previous = store.get(receiptStore, key);
        if (previous) {
          if (previous.selection !== selection) return { status: 'invalid-selection' };
          return previous.result ? { ...previous.result, replayed: true } : { status: 'pending' };
        }
        // Only a new membership write needs proofs signed by this process.
        if (selected.some(restricted)) return { status: 'invalid-selection' };
        if (!dids.every((did, i) => timingSafeEqual(Buffer.from(proofs[i]), Buffer.from(proofFor(scope, did))))) {
          return { status: 'invalid-selection' };
        }
        store.set(receiptStore, key, { selection }, expires);
      });
      if (reply) return reportConfirmation(reply);
      let result;
      try { result = { status: 'ready', ...await space.inviteMembers(viewer, selected, isCurrent) }; }
      catch { result = { status: 'uncertain' }; }
      store.set(receiptStore, key, { selection, result }, expires);
      return reportConfirmation(result);
    }

    return {
      preview: input => withCurrentBrowser(() => preview(input)),
      async confirm(input) {
        if (!isCurrent()) return reportConfirmation({ status: 'expired' });
        const result = await confirm(input);
        return isCurrent() ? result : reportConfirmation({ status: 'expired' });
      },
    };
  }

  return { forClub };
}
