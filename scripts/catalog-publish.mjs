import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { Resolver } from 'node:dns/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { publishCatalog } from '../src/catalog-publication.mjs';
import { catalogBackfillScopes } from '../src/media.mjs';
import { mediaNamespace } from '../src/record-contract.mjs';

async function passwordFromFile(path, envFile = false) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || (stat.mode & 0o777) !== 0o600 || stat.uid !== process.getuid() || stat.size > 256) {
      throw new Error('The app password must be in a local regular file you own with mode 600');
    }
    const content = await file.readFile('utf8');
    const password = envFile
      ? /^(?:export[ \t]+)?CATALOG_ACCOUNT_PASSWORD=(["']?)([A-Za-z0-9-]{16,128})\1(?:\r?\n)?$/.exec(content)?.[2]
      : content.trim();
    if (typeof password !== 'string' || !/^[A-Za-z0-9-]{16,128}$/.test(password)) {
      throw new Error('The app password file must contain one app password');
    }
    return password;
  } finally {
    await file.close();
  }
}

async function catalogPassword() {
  const path = join(homedir(), '.config', 'atproto-media', 'catalog-app-password');
  try {
    return await passwordFromFile(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return passwordFromFile(`${path}.env`, true);
  }
}

async function lexiconAuthority() {
  const name = `_lexicon.${mediaNamespace.split('.').reverse().join('.')}`;
  const resolver = new Resolver({ timeout: 4000, tries: 2 });
  resolver.setServers(['9.9.9.9', '1.1.1.1']);
  const answers = await resolver.resolveTxt(name);
  const dids = answers.map(parts => parts.join('')).filter(record => record.startsWith('did='));
  if (dids.length !== 1) throw new Error(`Expected one publisher TXT at ${name}`);
  return dids[0].slice(4);
}

try {
  const args = process.argv.slice(2);
  const availableScopes = catalogBackfillScopes.map(scope => `--${scope}`);
  const scopeFlags = args.filter(arg => availableScopes.includes(arg));
  const maxima = args.filter(arg => /^--max-creates=[1-9]\d*$/.test(arg));
  const apply = args.includes('--apply');
  if (new Set(args).size !== args.length || scopeFlags.length > 1 || maxima.length > 1
    || args.length !== scopeFlags.length + maxima.length + Number(apply)
    || (maxima.length && (!apply || !scopeFlags.length))) {
    throw new Error(`Usage: npm run catalog:publish -- [${availableScopes.join(' | ')}] [--apply [--max-creates=N]]`);
  }
  const scope = scopeFlags[0]?.slice(2);
  const maxCreates = maxima.length ? Number(maxima[0].split('=')[1]) : undefined;
  if (maxCreates !== undefined && !Number.isSafeInteger(maxCreates)) throw new Error('--max-creates must be a positive safe integer');
  const { AT_CATALOG_DID: did, AT_CATALOG_HANDLE: handle, AT_CATALOG_PDS: expectedPds, PUBLIC_URL: publicOrigin } = process.env;
  if (!did || !handle || !expectedPds || !publicOrigin) throw new Error('Set AT_CATALOG_DID, AT_CATALOG_HANDLE, AT_CATALOG_PDS, and PUBLIC_URL');
  const authorityDid = await lexiconAuthority();
  const appPassword = apply ? await catalogPassword() : undefined;
  const result = await publishCatalog({
    did, handle, expectedPds, publicOrigin, eventCatalogOrigin: process.env.EVENT_CATALOG_ORIGIN,
    authorityDid, appPassword, scope, maxCreates,
  });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
