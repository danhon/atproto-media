import { fetchMaxSizeProcessor } from '@atproto-labs/fetch-node';

const limitOAuthResponse = fetchMaxSizeProcessor(64 * 1024);

export function boundedOAuthFetch(fetcher) {
  return async (input, init) => limitOAuthResponse(await fetcher(input, init));
}

export function createOAuthClientFetch(fetcher) {
  const protocolFetch = boundedOAuthFetch(fetcher);
  return (input, init) => {
    // Only resource requests carry a DPoP access token. OAuth endpoint POSTs can carry a DPoP proof alone.
    const authorization = new Headers(init?.headers ?? input.headers).get('Authorization');
    const transport = authorization?.startsWith('DPoP ') ? fetcher : protocolFetch;
    // Preserve the handle resolver's dispatcher and the caller's redirect and abort options.
    return transport(input, init);
  };
}
