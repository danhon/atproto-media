import { createHash, randomUUID } from 'node:crypto';
import { isStoreBusy } from './store.mjs';

export const waitlistPath = '/host-waitlist';
export const receiptPath = waitlistPath + '/received';
const requests = 'tvclub-host-waitlist';
const lifetime = 90 * 24 * 60 * 60 * 1000;

function address(input) {
  if (!input || input.length > 254 || /[\x00-\x1f\x7f]/.test(input)) return;
  const email = input.trim();
  const [local, domain, extra] = email.split('@');
  if (!local || local.length > 64 || !domain || extra !== undefined) return;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return;
  if (/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/i.test(domain)) return email;
}

function key(email) {
  return createHash('sha256').update(email.toLowerCase()).digest('hex');
}

export function waitlistContact(input) {
  const email = address(input);
  if (!email) throw new Error('Set TV_CLUB_WAITLIST_CONTACT to a public withdrawal email before enabling the host waitlist.');
  return email;
}

export function createHostWaitlist(store) {
  // Count submissions, including repeats, without retaining visitor identifiers.
  let reset = 0;
  let submissions = 0;
  return function submit(form) {
    const now = Date.now();
    if (now >= reset) {
      reset = now + 60_000;
      submissions = 0;
    }
    if (++submissions > 30) return 'busy';
    const email = form?.size === 1 && address(form.get('email'));
    if (!email) return 'invalid';
    // An atomic insert keeps the first request and its expiry on every retry.
    try {
      store.insert(requests, key(email), { email, requestedAt: now, id: randomUUID(), status: 'pending' }, now + lifetime);
    } catch (error) {
      if (isStoreBusy(error)) return 'busy';
      throw error;
    }
    return 'received';
  };
}

export function nextHostRequest(store, skippedIds) {
  return store.oldest(requests, 'pending', skippedIds);
}

export function findHostRequest(store, input) {
  const email = address(input);
  if (!email) return;
  const request = store.get(requests, key(email));
  if (request?.status === 'pending') return request;
}

export function retireHostRequest(store, request) {
  return store.transaction(() => {
    const id = key(request.email);
    const current = store.getWithExpiry(requests, id);
    if (current?.value.id !== request.id || current.value.status !== 'pending') return false;
    // Drop the address. A replay must not put a handled request back in the queue.
    store.set(requests, id, { status: 'handled' }, current.expires);
    return true;
  });
}
