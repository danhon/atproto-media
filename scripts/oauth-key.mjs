import { randomUUID } from 'node:crypto';
import { JoseKey } from '@atproto/oauth-client-node';

const key = await JoseKey.generate(['ES256'], randomUUID());
console.log(JSON.stringify(key.privateJwk));
