import { buildCatalogRecords } from '../src/media.mjs';

const { AT_CATALOG_DID: catalogDid, PUBLIC_URL: publicOrigin } = process.env;
if (!catalogDid || !publicOrigin) {
  console.error('Set AT_CATALOG_DID and PUBLIC_URL to the publisher DID and public HTTPS origin.');
  process.exitCode = 1;
} else {
  const origin = new URL(publicOrigin);
  if (origin.protocol !== 'https:' || origin.href !== `${origin.origin}/`) throw new Error('PUBLIC_URL must be an HTTPS origin');
  console.log(JSON.stringify({ records: buildCatalogRecords({ catalogDid, publicOrigin: origin.origin }) }, null, 2));
}
