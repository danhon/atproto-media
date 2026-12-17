import { randomUUID } from 'node:crypto';
import { readBlueskyProfile } from './bluesky.mjs';
import { normalizeClubImage } from './club-appearance.mjs';

export const clubAvatarLimit = 1024 * 1024;
const profiles = 'club-member-profile';
const keyFor = (space, member) => JSON.stringify([space, member]);

export function createClubProfiles(store, fetchImpl) {
  const cache = new Map();

  async function bluesky(did, fresh = false, signal) {
    const previous = cache.get(did);
    if (!fresh && previous && previous.until > Date.now()) return previous.profile;
    try {
      const profile = await readBlueskyProfile(did, { fetchImpl, signal });
      if (cache.size >= 256) cache.delete(cache.keys().next().value);
      cache.set(did, { profile, until: Date.now() + 60_000 });
      return profile;
    } catch {
      return null;
    }
  }

  function own(space, did) {
    return store.get(profiles, keyFor(space, did));
  }

  function clubView(space, did, publicProfile) {
    return { ...(own(space, did) ?? publicProfile), clubProfile: true };
  }

  async function save(space, did, form, canSave, membershipCurrent) {
    const current = own(space, did);
    const revision = form.get('revision');
    const stale = { code: 409, error: 'Your club profile changed. Reload it and try again.' };
    if (revision !== (current?.revision ?? '')) return stale;
    const displayName = String(form.get('displayName') ?? '').trim();
    const description = String(form.get('description') ?? '').trim();
    const mode = form.get('avatarMode');
    if (!displayName || displayName.length > 96 || description.length > 384) {
      return { code: 400, error: 'Enter a name of up to 96 characters and a bio of up to 384 characters.' };
    }
    if (!['keep', 'bluesky', 'initials', 'upload'].includes(mode)) return { code: 400, error: 'Choose an avatar option.' };
    let avatar;
    if (mode === 'keep') {
      avatar = current ? current.avatar : (await bluesky(did))?.avatar;
    } else if (mode === 'bluesky') {
      avatar = (await bluesky(did, true))?.avatar;
      if (!avatar) return { code: 400, error: 'A public Bluesky avatar is unavailable. Choose another avatar option.' };
    } else if (mode === 'upload') {
      const file = form.get('image');
      if (!(file instanceof File) || file.size === 0 || file.size > clubAvatarLimit) {
        return { code: 400, error: 'Choose an avatar image up to 1 MB.' };
      }
      try {
        const bytes = await normalizeClubImage(file, 160, 160);
        avatar = `data:image/jpeg;base64,${bytes.toString('base64')}`;
      } catch { return { code: 400, error: 'Choose a still JPEG, PNG, or WebP avatar.' }; }
    }
    if (!await canSave()) return { code: 403, error: 'Club access needs to be confirmed before saving.' };
    const saveProfile = () => store.setIfRevision(profiles, keyFor(space, did), current ? revision : undefined, {
      revision: randomUUID(), displayName, description, avatar,
    });
    const saved = membershipCurrent ? store.transaction(() => membershipCurrent() && saveProfile()) : saveProfile();
    return saved ? { code: 200 } : stale;
  }

  async function publicViews(authors) {
    const entries = [...authors];
    const results = new Map();
    const signal = AbortSignal.timeout(2000);
    for (let index = 0; index < entries.length; index += 6) {
      const batch = entries.slice(index, index + 6);
      for (const [did, profile] of await Promise.all(batch.map(async did => [did, await bluesky(did, false, signal)]))) {
        results.set(did, profile);
      }
    }
    return results;
  }

  function remove(space, did) {
    store.delete(profiles, keyFor(space, did));
  }

  return { bluesky, clubView, publicViews, save, remove };
}
