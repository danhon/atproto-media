import { createSafeFetch } from '@atproto-labs/fetch-node';

export const allowDiscovery = true;
export const anonymousFetch = createSafeFetch({
  allowIpHost: false, allowPrivateIps: false, allowHttp: false, allowCustomPort: false,
  // The reader's shared signal expires within 30 s. Leave a backstop
  // only for callers invoking the provider directly without a deadline.
  timeout: 31000, responseMaxSize: 512_000,
});
