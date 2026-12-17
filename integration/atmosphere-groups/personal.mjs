import { createHash, randomUUID } from 'node:crypto';
import { JoseKey, OAuthSession } from '@atproto/oauth-client-node';
import club from '../../lexicons/clubspace.json' with { type: 'json' };
import posts from '../../lexicons/clubpost.json' with { type: 'json' };

const digest = value => createHash('sha256').update(value).digest('base64url');

// Same local token issuer as integration/two-pds. No interactive consent.
export async function personal({ pds, did }, group, skey) {
  const provider = pds.ctx.oauthProvider;
  const scope = 'atproto space:' + club.id + '?skey=' + skey + '&collection=' + posts.id
    + '&action=read&action=create&authority=' + encodeURIComponent(group);
  const redirect_uri = 'http://127.0.0.1/guest';
  const client_id = 'http://localhost?' + new URLSearchParams({ redirect_uri, scope });
  const client = await provider.clientManager.getClient(client_id);
  const { account } = await provider.accountManager.getAccount(did);
  const dpopKey = await JoseKey.generate();
  const grant = await provider.tokenManager.createToken(client, { method: 'none' }, {}, account, null,
    { client_id, redirect_uri, scope, response_type: 'code', dpop_jkt: await dpopKey.deriveJwkThumbprint() }, randomUUID());
  return new OAuthSession({
    dpopKey, dpopNonces: new Map(), serverMetadata: provider.metadata, runtime: { sha256: digest },
  }, did, {
    getSession: async () => ({ tokenSet: { ...grant, aud: pds.url } }),
    async delStored() {},
  });
}
