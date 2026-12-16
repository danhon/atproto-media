import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readClubAppearance, saveClubAppearance } from '../src/club-appearance.mjs';
import { createClubProfiles } from '../src/club-profile.mjs';
import { openStore } from '../src/store.mjs';

const club = '/clubs/neuromancer';
const space = 'at:space/did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/com.verylittlegravitas.media.clubspace/neuromancer';
const member = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';

function stores(t) {
  const directory = mkdtempSync(join(tmpdir(), 'club-edits-'));
  const file = join(directory, 'club.sqlite');
  const editor = openStore(file);
  const other = openStore(file);
  t.after(() => {
    editor.close();
    other.close();
    rmSync(directory, { force: true, recursive: true });
  });
  return { editor, other };
}

function writeAfter(store, otherWrite) {
  return {
    ...store,
    set(...args) { otherWrite(); return store.set(...args); },
    setIfRevision(...args) { otherWrite(); return store.setIfRevision(...args); },
  };
}

function form(fields) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

test('the first club appearance save preserves another editor’s simultaneous first save', async t => {
  const { editor, other } = stores(t);
  const namespace = 'club-appearance';
  const winning = { revision: 'winning', title: 'First published title', invitation: 'Join us', coverKind: 'none' };
  const racing = writeAfter(editor, () => other.set(namespace, club, winning));
  const edit = form({ revision: '', title: 'Second published title', invitation: 'Join us', coverMode: 'none' });
  const result = await saveClubAppearance(racing, edit);
  assert.equal(result.code, 409);
  assert.deepEqual(editor.get(namespace, club), winning);
});

test('an appearance without a revision can be edited and gains a revision', async t => {
  const { editor } = stores(t);
  const namespace = 'club-appearance';
  editor.set(namespace, club, { title: 'Earlier club page', invitation: 'Join us', coverKind: 'none' });
  const edit = form({ revision: '', title: 'Revised club page', invitation: 'Join us', coverMode: 'none' });
  assert.equal((await saveClubAppearance(editor, edit)).code, 200);
  const saved = editor.get(namespace, club);
  assert.equal(saved.title, 'Revised club page');
  assert.equal(saved.skin, 'standard');
  assert.ok(saved.revision);
});

test('trusted designs share the page revision and survive edits from an older form', async t => {
  const { editor } = stores(t);
  const input = form({ revision: '', title: 'Friday Night', invitation: 'Welcome', coverMode: 'none' });
  assert.equal(readClubAppearance(editor, club).skin, 'standard');
  for (const invalid of ['constructor', '__proto__', '', 'url(https://example.org)', 'DIALUP']) {
    input.set('skin', invalid);
    assert.equal((await saveClubAppearance(editor, input, club)).code, 400);
  }
  input.set('skin', 'dialup');
  input.append('skin', 'iris');
  assert.equal((await saveClubAppearance(editor, input, club)).code, 400);
  input.set('skin', 'dialup');
  assert.equal((await saveClubAppearance(editor, input, club)).code, 200);
  input.set('skin', 'iris');
  assert.equal((await saveClubAppearance(editor, input, club)).code, 409);
  const current = readClubAppearance(editor, club);
  assert.equal(current.skin, 'dialup');
  input.set('revision', current.revision);
  input.delete('skin');
  input.set('title', 'Saturday Night');
  assert.equal((await saveClubAppearance(editor, input, club)).code, 200);
  assert.equal(readClubAppearance(editor, club).skin, 'dialup');
  editor.set('club-appearance', club, { ...current, skin: 'unavailable' });
  assert.equal(readClubAppearance(editor, club).skin, 'standard');
});

test('cover processing cannot publish an edit after the host session ends', async t => {
  const { editor, other } = stores(t);
  const bytes = readFileSync(new URL('../public/docs/examples/compose.png', import.meta.url));
  const file = new File([bytes], 'cover.png', { type: 'image/png' });
  const inputs = form({ revision: '', title: 'New cover', invitation: 'Join us', coverMode: 'keep', alt: 'A fixture cover' });
  editor.set('test-browser', 'host', { active: true });
  const readImage = file.arrayBuffer.bind(file);
  file.arrayBuffer = async () => {
    const buffer = await readImage();
    other.delete('test-browser', 'host');
    return buffer;
  };
  const upload = { get: name => name === 'image' ? file : inputs.get(name), getAll: name => inputs.getAll(name) };
  const result = await saveClubAppearance(editor, upload, club, () => Boolean(editor.get('test-browser', 'host')));
  assert.equal(result.code, 403);
  assert.equal(editor.get('club-appearance', club), undefined);
});

test('a club profile edit preserves another editor’s simultaneous update', async t => {
  const { editor, other } = stores(t);
  const namespace = 'club-member-profile';
  const key = JSON.stringify([space, member]);
  editor.set(namespace, key, { revision: 'original', displayName: 'Original name', description: '' });
  const winning = { revision: 'winning', displayName: 'First updated name', description: '' };
  const racing = writeAfter(editor, () => other.set(namespace, key, winning));
  const profiles = createClubProfiles(racing);
  const edit = form({ revision: 'original', displayName: 'Second updated name', avatarMode: 'initials' });
  const result = await profiles.save(space, member, edit, async () => true);
  assert.equal(result.code, 409);
  assert.deepEqual(editor.get(namespace, key), winning);
});
