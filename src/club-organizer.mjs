// Isolated Groups rehearsal. This is a separate grant from the signed-in
// person's account or permission to read Posts. Use the issuer's original
// token response here, before any SDK conversion loses the approving member.
import { createHash, randomUUID } from 'node:crypto';
import { isActorDid, mediaNamespace } from './record-contract.mjs';

const sessions = 'club-organizer-welcome';
const attempts = 'club-organizer-approval';
const collection = mediaNamespace + '.clubprofile';
const type = mediaNamespace + '.clubspace';
const text = value => typeof value === 'string' && value.trim().length > 0;

function requireApproval(ok) {
  if (!ok) throw new Error('Organizer approval unavailable or changed. Reconnect to this club.');
}

// Only an update to the Group's own profile collection in this Space.
// Parameter order may vary, but no wildcard, additional verb or duplicate.
function permitsWelcome(scope, key) {
  if (!text(scope)) return false;
  const parts = scope.split(' ');
  const prefix = 'space:' + type + '?';
  if (parts.length !== 2 || !parts.includes('atproto')) return false;
  const permission = parts.find(part => part.startsWith(prefix));
  if (!permission) return false;
  const params = new URLSearchParams(permission.slice(prefix.length));
  return params.size === 3 && params.get('skey') === key
    && params.get('collection') === collection && params.get('action') === 'update';
}

// Issuer, client and redirect come from the configured client. actor comes
// from the current personal session. The transport owns PKCE and DPoP.
export function createClubOrganizer({ store, issuer, clientId, callback, group, space, scope, revoke }) {
  const key = space.split('/').at(-1);
  requireApproval(typeof revoke === 'function' && isActorDid(group) && text(issuer) && text(clientId) && text(callback)
    && space === `at:space/${group}/${type}/${key}` && /^[a-zA-Z0-9_:-]+$/.test(key)
    && permitsWelcome(scope, key));

  function binding(actor) {
    requireApproval(isActorDid(actor.person) && actor.person !== group
      && text(actor.browser) && actor.current() === true);
    return createHash('sha256').update(JSON.stringify([
      issuer, clientId, callback, group, space, scope, actor.person, actor.browser,
    ])).digest('hex');
  }

  async function saveOrRevoke(actor, id, tokens, proof, claim) {
    requireApproval(tokens?.sub === group && tokens.member === actor.person
      && (tokens.iss === undefined || tokens.iss === issuer)
      && (tokens.client_id === undefined || tokens.client_id === clientId)
      && tokens.token_type === 'DPoP' && text(tokens.access_token) && text(tokens.refresh_token)
      && Number.isSafeInteger(tokens.expires_in) && tokens.expires_in > 0
      && permitsWelcome(tokens.scope, key) && proof && typeof proof === 'object'
      && Object.keys(proof).length > 0);
    const expires = Date.now() + tokens.expires_in * 1000;
    requireApproval(Number.isSafeInteger(expires));
    // A disconnect might have revoked the previous token while the issuer
    // was still processing the exchange or rotation. Retire the late result
    // with its own proof, outside the transaction, without touching a winner.
    try {
      store.transaction(() => {
        requireApproval(binding(actor) === id && claim());
        store.set(sessions, id, { tokens, proof, expires, revision: randomUUID() });
      });
    } catch (error) {
      // A rejected claim and a failed SQLite commit both leave the new
      // grant outside our store. Disconnect cannot find it there later.
      await revoke({ tokens, proof });
      throw error;
    }
  }

  return {
    begin(actor) {
      const state = randomUUID();
      store.transaction(() => store.set(attempts, binding(actor), { state }, Date.now() + 600_000));
      return state;
    },

    async complete(actor, callbackURL, exchange) {
      const url = new URL(callbackURL);
      const params = url.searchParams;
      const code = params.get('code');
      const state = params.get('state');
      requireApproval(url.origin + url.pathname === callback && !url.hash && !url.username && !url.password
        && !params.has('error')
        && text(code) && text(state) && params.get('iss') === issuer
        && ['code', 'iss', 'state'].every(name => params.getAll(name).length === 1));
      // Claim exactly once before the exchange. Another begin or a disconnect
      // during the request must invalidate the response, even after restart.
      const id = store.transaction(() => {
        const id = binding(actor);
        const pending = store.getWithExpiry(attempts, id);
        requireApproval(pending?.value.state === state);
        store.set(attempts, id, { exchanging: state }, pending.expires);
        return id;
      });
      const { tokens, proof } = await exchange(code);
      let displaced;
      await saveOrRevoke(actor, id, tokens, proof, () => {
        if (store.get(attempts, id)?.exchanging !== state) return false;
        // A new consent replaces a distinct authorization. Rotation keeps
        // the existing authorization and must never retire it this way.
        displaced = store.get(sessions, id);
        store.delete(attempts, id);
        return true;
      });
      if (displaced && displaced.tokens.refresh_token !== tokens.refresh_token) await revoke(displaced);
    },

    async renew(actor, refresh) {
      // Claim the rotating token once. On failure require new consent. A
      // competing callback or disconnect always wins over a late response.
      const revision = randomUUID();
      const { id, grant } = store.transaction(() => {
        const id = binding(actor);
        const grant = store.get(sessions, id);
        requireApproval(grant?.tokens && !grant.renewing);
        store.set(sessions, id, { ...grant, revision, renewing: true });
        return { id, grant };
      });
      const renewed = await refresh(grant);
      requireApproval(renewed?.refresh_token !== grant.tokens.refresh_token);
      await saveOrRevoke(actor, id, renewed, grant.proof,
        () => store.get(sessions, id)?.revision === revision);
    },

    async disconnect(actor) {
      const grant = store.transaction(() => {
        const id = binding(actor);
        const grant = store.get(sessions, id);
        store.delete(attempts, id);
        store.delete(sessions, id);
        return grant;
      });
      if (grant) await revoke(grant);
    },

    async editWelcome(actor, write) {
      const id = binding(actor);
      const grant = store.get(sessions, id);
      requireApproval(grant?.tokens && !grant.renewing);
      // This only checks local authority. The writer must call current()
      // before dispatch. Only the provider can enforce role loss atomically
      // with the actual edit. A metadata read cannot substitute for that.
      const current = () => grant.expires > Date.now() && binding(actor) === id
        && store.get(sessions, id)?.revision === grant.revision;
      requireApproval(current());
      return write({ tokens: grant.tokens, proof: grant.proof, group, space, collection, rkey: 'self', current });
    },
  };
}
