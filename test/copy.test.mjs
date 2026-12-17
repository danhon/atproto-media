import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { IntlMessageFormat } from 'intl-messageformat';
import { createCopy, englishCopy, englishCopyFile, inviteBrowserMessageIds, parseCopyCatalog } from '../src/copy.mjs';

test('the invitation and access message IDs all resolve to valid English ICU patterns', () => {
  const catalog = parseCopyCatalog(readFileSync(englishCopyFile, 'utf8'), 'copy/en/messages.json');
  const src = new URL('../src/', import.meta.url);
  const server = readdirSync(src).filter(file => file.endsWith('.mjs')).flatMap(file => {
    const source = readFileSync(new URL(file, src), 'utf8');
    return [...source.matchAll(/'(club\.(?:access|invites)\.[\w.]*\w)'/g)].map(([, id]) => id);
  });
  const browserSource = readFileSync(new URL('../public/club-invites.mjs', import.meta.url), 'utf8');
  const browser = [...browserSource.matchAll(/\btext\('([a-zA-Z]+)'/g)].map(([, key]) => `club.invites.interaction.${key}`);
  assert.deepEqual(new Set(inviteBrowserMessageIds), new Set(['club.invites.confirm', ...browser]));
  assert.deepEqual(new Set(Object.keys(catalog)), new Set([...server, ...inviteBrowserMessageIds]));
  for (const [count, label] of [[0, 'Invite people'], [1, 'Invite 1 person'], [21, 'Invite 21 people']]) {
    assert.equal(englishCopy.current().format('club.invites.confirm', { count }), label);
  }
});

test('duplicate keys and malformed ICU include the catalog file and message ID', () => {
  assert.throws(() => parseCopyCatalog('{"club.invites.confirm":"first: value","club.invites.confi\\u0072m":"second"}', 'messages.json'),
    /messages\.json: duplicate message club\.invites\.confirm/);
  assert.throws(() => createCopy({ en: { filename: 'messages.json', entries: { 'club.invites.confirm': '{count, plural, one {one}}' } } }),
    /messages\.json: club\.invites\.confirm/);
});

test('the copy catalog validates argument names, types, and the confirmation zero branch', () => {
  const withMessage = (id, pattern) => createCopy({ en: { filename: 'messages.json', entries: { [id]: pattern } } });
  const id = 'club.invites.interaction.removeAccount';
  assert.throws(() => withMessage(id, 'Remove {name}'), /unexpected string argument name/);
  assert.throws(() => withMessage(id, 'Remove {account, number}'), /unexpected number argument account/);
  assert.throws(() => withMessage(id, 'Remove'), /missing argument account/);
  assert.throws(() => withMessage('club.invites.interaction.accessGrantedCount', 'Granted to {count, number, ::currency}.'),
    /use an unstyled number for count/);
  assert.throws(() => withMessage('club.invites.confirm', '{count, plural, one {Invite # person} other {Invite # people}}'),
    /count needs an exact zero branch/);
  assert.throws(() => withMessage('club.invites.confirm', '{count, plural, offset:1 =0 {Invite people} other {Invite # people}}'),
    /use a cardinal plural without an offset for count/);
  assert.throws(() => withMessage('club.invites.confirm', '{count, plural, =0 {Invite people} onn {Invite # person} other {Invite # people}}'),
    /unsupported plural selector onn for en/);
  assert.throws(() => withMessage('club.invites.revokeAccess', '  '), /message can render as blank/);
  assert.throws(() => withMessage('club.invites.confirm', '{count, plural, =0 {} one {Invite # person} other {Invite # people}}'),
    /message can render as blank/);
});

test('English fallback keeps English plural rules in HTML and the browser payload', () => {
  const en = { filename: 'en/messages.json', entries: parseCopyCatalog(readFileSync(englishCopyFile, 'utf8'), 'en/messages.json') };
  const ru = { filename: 'ru/messages.json', entries: { 'club.invites.heading': 'Пригласить участников' } };
  const copy = createCopy({ en, ru }, 'ru');
  const id = 'club.invites.confirm';
  assert.equal(copy.format('club.invites.heading'), 'Пригласить участников');
  assert.equal(copy.format(id, { count: 21 }), 'Invite 21 people');
  const { locale, pattern } = copy.forBrowser([id])[id];
  assert.equal(locale, 'en');
  assert.equal(new IntlMessageFormat(pattern, locale).format({ count: 21 }), 'Invite 21 people');
});
