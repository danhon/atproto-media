import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TYPE } from '@formatjs/icu-messageformat-parser';
import { IntlMessageFormat } from 'intl-messageformat';

export const englishCopyFile = new URL('../copy/en/messages.json', import.meta.url);

export class CopyCatalogError extends Error {}

const interaction = 'club.invites.interaction.';
const countMessages = ['selectionLimit', 'followingCount', 'skippedSourceAccounts', 'accessGrantedCount', 'existingAccessCount',
  'restrictedAccessCount', 'unconfirmedAccessCount'];
const accountMessages = ['removeAccount', 'accountRemoved', 'accountAdded', 'accountAlreadySelected', 'accountAlreadyHasAccess', 'accountReadingDisabled'];
const plainMessages = [
  'alreadyHasAccess', 'readingDisabled', 'host', 'checkAccess', 'remove', 'unconfirmedAccount', 'checkingAccount', 'grantingAccess',
  'hostAlreadyHasAccess', 'signInExpired', 'accessUnavailable', 'completeAccountRequired', 'accountCheckFailed', 'loadingFollowing',
  'followingMoreMatches', 'followingNoMatches', 'noPublicFollows', 'followingUnavailable', 'blueskyList', 'blueskyStarterPack',
  'partialSource', 'emptySource', 'loadingSource', 'previewReady', 'sourceLinkRequired', 'sourceUnavailable', 'sourceLoadFailed',
  'grantingSelection', 'selectionExpired', 'invitePending', 'originalInviteUnconfirmed', 'inviteAlreadyProcessed', 'confirmationFailed',
];
const noArguments = new Map();
const browserMessageArguments = new Map([
  ['club.invites.confirm', new Map([['count', 'number']])],
  ...countMessages.map(key => [interaction + key, new Map([['count', 'number']])]),
  ...accountMessages.map(key => [interaction + key, new Map([['account', 'string']])]),
  ...plainMessages.map(key => [interaction + key, noArguments]),
]);
export const inviteBrowserMessageIds = [...browserMessageArguments.keys()];
const argumentTypes = new Map([[TYPE.argument, 'string'], [TYPE.number, 'number'], [TYPE.plural, 'number']]);

function validateArguments(id, ast, { locale, pluralCategories }) {
  const expected = browserMessageArguments.get(id) ?? noArguments;
  const seen = new Set();
  function visit(elements) {
    let hasText = false;
    for (const element of elements) {
      if (element.type === TYPE.literal) {
        hasText ||= Boolean(element.value.trim());
        continue;
      }
      if (element.type === TYPE.pound) {
        hasText = true;
        continue;
      }
      const type = argumentTypes.get(element.type);
      if (!type) throw new Error(`unsupported ICU element for ${element.value}`);
      if (expected.get(element.value) !== type) throw new Error(`unexpected ${type} argument ${element.value}`);
      if (element.type === TYPE.number && element.style != null) throw new Error(`use an unstyled number for ${element.value}`);
      seen.add(element.value);
      if (element.type !== TYPE.plural) {
        hasText = true;
        continue;
      }
      if (element.pluralType !== 'cardinal' || element.offset !== 0) {
        throw new Error(`use a cardinal plural without an offset for ${element.value}`);
      }
      const branches = Object.entries(element.options).map(([selector, option]) => {
        if (selector !== '=0' && !pluralCategories.includes(selector)) throw new Error(`unsupported plural selector ${selector} for ${locale}`);
        return visit(option.value);
      });
      hasText ||= branches.every(Boolean);
    }
    return hasText;
  }
  if (!visit(ast)) throw new Error('message can render as blank');
  for (const name of expected.keys()) {
    if (!seen.has(name)) throw new Error(`missing argument ${name}`);
  }
  if (id === 'club.invites.confirm' && !ast.some(element => element.type === TYPE.plural && Object.hasOwn(element.options, '=0'))) {
    throw new Error('count needs an exact zero branch');
  }
}

export function parseCopyCatalog(source, filename) {
  let entries;
  try { entries = JSON.parse(source); }
  catch (error) { throw new CopyCatalogError(`${filename}: ${error.message}`); }
  if (!entries || Array.isArray(entries) || typeof entries !== 'object') {
    throw new CopyCatalogError(`${filename}: expected a flat object of message strings`);
  }
  // JSON.parse collapses duplicate properties. Scan complete string tokens to see every key.
  const keys = new Set();
  for (const [, token, colon] of source.matchAll(/("(?:[^"\\]|\\.)*")\s*(:)?/g)) {
    if (!colon) continue;
    const id = JSON.parse(token);
    if (keys.has(id)) throw new CopyCatalogError(`${filename}: duplicate message ${id}`);
    keys.add(id);
  }
  return entries;
}

export function createCopy(catalogs, locale = 'en') {
  const messages = new Map();
  for (const language of new Set(['en', locale])) {
    const catalog = catalogs[language];
    if (!catalog) continue;
    const pluralRules = new Intl.PluralRules(language).resolvedOptions();
    for (const [id, pattern] of Object.entries(catalog.entries)) {
      if (!/^[a-z][\w-]*(\.[a-z][\w-]*)+$/.test(id) || typeof pattern !== 'string') {
        throw new CopyCatalogError(`${catalog.filename}: invalid message ${id}`);
      }
      try {
        const formatter = new IntlMessageFormat(pattern, language);
        validateArguments(id, formatter.getAst(), pluralRules);
        messages.set(id, { locale: language, pattern, filename: catalog.filename, formatter });
      } catch (error) {
        throw new CopyCatalogError(`${catalog.filename}: ${id}: ${error.message}`);
      }
    }
  }
  const { entries, filename } = catalogs.en;
  for (const id of inviteBrowserMessageIds) {
    if (!Object.hasOwn(entries, id)) throw new CopyCatalogError(`${filename}: missing message ${id}`);
  }
  function message(id) {
    const entry = messages.get(id);
    if (!entry) throw new CopyCatalogError(`${filename}: missing message ${id}`);
    return entry;
  }
  return {
    format(id, values) {
      const entry = message(id);
      try { return entry.formatter.format(values); }
      catch (error) { throw new CopyCatalogError(`${entry.filename}: ${id}: ${error.message}`); }
    },
    forBrowser(ids) {
      return Object.fromEntries(ids.map(id => {
        const { locale, pattern } = message(id);
        return [id, { locale, pattern }];
      }));
    },
  };
}

export function createCopyReader({ file = englishCopyFile, reload = false } = {}) {
  const filename = fileURLToPath(file);
  let previous;
  let copy;
  function read() {
    let source;
    try { source = readFileSync(file, 'utf8'); }
    catch { throw new CopyCatalogError(`${filename}: could not read the copy catalog`); }
    if (source !== previous) {
      copy = createCopy({ en: { filename, entries: parseCopyCatalog(source, filename) } });
      previous = source;
    }
    return copy;
  }
  return { current: reload ? read : () => copy ?? read(), diagnostics: reload };
}

export const englishCopy = createCopyReader();
