import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { clubPath } from './episode-events.mjs';
import { isClubSkin } from './club-skins.mjs';

export const coverLimit = 4 * 1024 * 1024;
const namespace = 'club-appearance';
const defaults = {
  revision: '',
  title: 'Neuromancer TV Club',
  invitation: 'Watch on your own time, then come talk about it. We’ll go one episode at a time.',
  coverKind: 'none',
  skin: 'standard',
};

export function readClubAppearance(store, path = clubPath, title = defaults.title) {
  const saved = store.get(namespace, path);
  if (!saved) return { ...defaults, title };
  return isClubSkin(saved.skin) ? saved : { ...saved, skin: defaults.skin };
}

export function readClubTitle(store, path = clubPath, title = defaults.title) {
  return store.getTextField(namespace, path, 'title') ?? title;
}

export function clubCover(appearance, path = clubPath, publicOnly = false) {
  const cover = publicOnly && appearance.coverKind === 'pds' ? appearance.publicCover : appearance.cover;
  if (cover && ['upload', 'pds'].includes(appearance.coverKind)) {
    return { src: `${path}/cover.jpg?v=${cover.version}`, alt: cover.alt };
  }
  return null;
}

export async function readClubAppearanceForm(req, fileLimit = coverLimit) {
  const type = req.headers['content-type'];
  if (!type?.toLowerCase().startsWith('multipart/form-data;')) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > fileLimit + 16_384) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  try {
    return await new Response(Buffer.concat(chunks, size), { headers: { 'Content-Type': type } }).formData();
  } catch {
    return null;
  }
}

function textInput(form, field, limit) {
  const input = form.get(field);
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, limit + 1);
}

export async function normalizeClubImage(file, width, height) {
  const source = Buffer.from(await file.arrayBuffer());
  const jpeg = source[0] === 0xff && source[1] === 0xd8 && source[2] === 0xff;
  const png = source.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  const webp = source.toString('ascii', 0, 4) === 'RIFF' && source.toString('ascii', 8, 12) === 'WEBP';
  if (!jpeg && !png && !webp) throw new Error('Expected JPEG, PNG, or WebP artwork');
  const image = sharp(source, { limitInputPixels: 16_000_000 });
  const metadata = await image.metadata();
  if (!['jpeg', 'png', 'webp'].includes(metadata.format) || (metadata.pages ?? 1) !== 1) {
    throw new Error('Expected single-frame artwork');
  }
  return image.rotate().resize(width, height, { fit: 'cover' }).flatten({ background: '#111d31' })
    .jpeg({ quality: 84 }).toBuffer();
}

export async function saveClubAppearance(store, form, path = clubPath, canWrite, publication) {
  const stored = store.get(namespace, path);
  const current = stored ?? defaults;
  const revision = form.get('revision');
  const stale = { code: 409, error: 'Someone already updated this page. Review the latest version and try again.' };
  // Old forms predate PDS uploads and only offered local storage. A deploy
  // can change that choice without changing this club's appearance revision.
  const storage = form.getAll('coverStorage');
  if (storage.length > 1 || (storage[0] ?? 'local') !== (publication ? 'pds' : 'local')) return stale;
  if (revision !== (current.revision ?? '')) return stale;

  const title = textInput(form, 'title', 80);
  const invitation = textInput(form, 'invitation', 240);
  const alt = textInput(form, 'alt', 160);
  // An edit form opened before the skin picker shipped can still save other fields.
  const choices = form.getAll('skin');
  const skin = choices[0] ?? (isClubSkin(current.skin) ? current.skin : defaults.skin);
  if (choices.length > 1 || !isClubSkin(skin)) return { code: 400, error: 'Choose an available club design.' };
  if (!title || title.length > 80 || !invitation || invitation.length > 240) {
    return { code: 400, error: 'Enter a club name of up to 80 characters and a welcome message of up to 240 characters.' };
  }
  const mode = form.get('coverMode');
  if (!['keep', 'none'].includes(mode)) return { code: 400, error: 'Choose a cover option.' };
  let coverKind = mode === 'keep' ? current.coverKind : mode;
  let cover = mode === 'keep' ? current.cover : undefined;
  let bytes;
  const file = form.get('image');
  if (mode === 'keep' && file instanceof File && file.size > 0) {
    if (file.size > coverLimit) return { code: 400, error: 'Choose a cover image up to 4 MB.' };
    if (!alt || alt.length > 160) return { code: 400, error: 'Describe the cover in up to 160 characters.' };
    try {
      bytes = await normalizeClubImage(file, 1600, 900);
      coverKind = publication ? 'pds' : 'upload';
      if (!publication) cover = { bytes: bytes.toString('base64'), version: randomUUID(), alt };
    } catch {
      return { code: 400, error: 'Choose a readable JPEG, PNG, or WebP image with no animation and up to 16 megapixels.' };
    }
  } else if (cover) {
    if (!alt || alt.length > 160) return { code: 400, error: 'Describe the cover in up to 160 characters.' };
    cover = { ...cover, alt };
  }

  if (publication) {
    if (coverKind === 'upload' && current.cover.alt !== alt) {
      return { code: 400, error: 'Move the saved cover to your PDS before editing its description.' };
    }
    return publication.save(current, { ...current, title, invitation, skin, coverKind, cover }, { bytes, alt });
  }
  if (current.coverKind === 'pds') return { code: 503, error: 'PDS cover editing is temporarily unavailable.' };
  const save = () => {
    if (canWrite && !canWrite()) return { code: 403, error: 'Club sign-in changed. Reopen the club and try again.' };
    const saved = store.setIfRevision(namespace, path, stored ? revision : undefined, {
      title, invitation, skin, revision: randomUUID(), coverKind, cover,
    });
    return saved ? { code: 200 } : stale;
  };
  return canWrite ? store.transaction(save) : save();
}
