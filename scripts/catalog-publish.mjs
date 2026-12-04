import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { Resolver } from 'node:dns/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { publishCatalog } from '../src/catalog-publication.mjs';
import { mediaNamespace } from '../src/record-contract.mjs';

async function passwordFromFile(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || (stat.mode & 0o777) !== 0o600 || stat.uid !== process.getuid() || stat.size > 256) {
      throw new Error('The app password must be in a local regular file you own with mode 600');
    }
    const password = (await file.readFile('utf8')).trim();
    if (!/^[A-Za-z0-9-]{16,128}$/.test(password)) throw new Error('The app password file must contain one app password');
    return password;
  } finally {
    await file.close();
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
  if (args.length && (args.length !== 1 || args[0] !== '--apply')) throw new Error('Usage: npm run catalog:publish -- [--apply]');
  const { AT_CATALOG_DID: did, AT_CATALOG_HANDLE: handle, AT_CATALOG_PDS: expectedPds, PUBLIC_URL: publicOrigin } = process.env;
  if (!did || !handle || !expectedPds || !publicOrigin) throw new Error('Set AT_CATALOG_DID, AT_CATALOG_HANDLE, AT_CATALOG_PDS, and PUBLIC_URL');
  const authorityDid = await lexiconAuthority();
  const appPassword = args[0] === '--apply'
    ? await passwordFromFile(join(homedir(), '.config', 'atproto-media', 'catalog-app-password'))
    : undefined;
  const result = await publishCatalog({ did, handle, expectedPds, publicOrigin, authorityDid, appPassword });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
