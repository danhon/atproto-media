# ATProto Media reader

Local prerelease `0.1.0-alpha.1` implements the anonymous portion of the [SDK proposal](https://github.com/danhon/atproto-media/blob/main/public/docs/sdk/spec-and-roadmap.md) for Node.js 22.19+ and bundled browser clients. It contains no sign-in, write, watch, Space or publishing operations.

## Try it

From the repository root, install the repository dependencies for the HTTP fixtures and Playwright. Build and pack the SDK separately.

```sh
npm ci
cd sdk
npm ci
npm test
npm run check:package
npm pack
```

Install the resulting local tarball in a separate project. Pass the stable DID URI of a public series, season or episode. In Node you can read that record directly and opt into URL resolution for a bounded set of catalog publishers.

```ts
import { createCatalogReader, createPdsProvider, parseSubjectUri } from 'atproto-media-reader';

const publisher = 'did:web:catalog.example'; // replace with a publisher you trust
const parsed = parseSubjectUri('at://' + publisher + '/com.verylittlegravitas.media.episode/EpA');
const reader = createCatalogReader({
  provider: createPdsProvider({ publishers: [publisher] }),
  mappingPolicy: {
    trust: (did, source) => did === publisher && source.source === 'bbc',
    maxAgeMs: 60_000,
  },
});
if (parsed.status === 'valid') {
  const result = await reader.getSubject(parsed.ref);
  if (result.status === 'found') console.log(result.value.title);
}
const resolution = await reader.resolveUrl('https://www.bbc.co.uk/programmes/m001zpzs');
if (resolution.status === 'matched') console.log(resolution.subject.uri);
```

Use an explicit full-app origin for an AppView. Browsers need CORS for cross-origin reads. The source URL is sent as data only to that AppView. Pass only public URLs. A catalog manifest needs a caller-supplied DID hint. An optional `episodeIds` dictionary maps canonical URIs to route slugs.

```ts
import { createCatalogReader, createAppViewProvider } from 'atproto-media-reader';

const origin = 'https://app.example';
const reader = createCatalogReader({
  provider: createAppViewProvider({ origin, catalogDid: 'did:web:catalog.example' }),
  episodeOrigins: [origin],
});
const result = await reader.resolveUrl(origin + '/episodes/73-yards');
if (result.status === 'candidate') console.log(result.needs);
```

## What the results mean

- Parsing checks the complete DID record address. It preserves key case. Only PLC and domain-only web DIDs are supported. Unsupported collections stop before network access. A found subject includes its CID, observation time in Unix milliseconds, publisher, record and validated parents. Missing parents make the result unavailable. Broken links and inconsistent metadata invalidate a record.
- The AppView can return a candidate for display, including an episode with a null URI. Verify the publisher, record and possible competing claims before choosing it. A conflict without the underlying claims is unavailable. A documented unresolved response applies only to that AppView.
- Without an explicit policy, valid PDS claims remain candidates. Only a match selects a subject. Agreeing publishers retain their individual assertions. Two verified targets are ambiguous. Stale, partial or unverifiable competing evidence blocks a single match. The policy age measures observation time and says nothing about when a publisher last edited a record.
- A direct read trusts the current DID document and its HTTPS PDS and recalculates record CIDs. This does not verify a signed repository proof. Mapping scans check active, stable heads and keep the highest observed revision per publisher for the provider lifetime. Every lookup rescans. In-memory replay checks also cover the 128 most recently used other repositories and up to 256 recent subject addresses at each current head. Eviction ends that history. There is no persisted index, offline cache or durable protection against replay after restart.

## Transport and compatibility

Both adapters issue anonymous HTTPS GET requests with no redirects, no stored credentials, a 512,000-byte response limit and one shared operation deadline (12 seconds by default, configurable up to 30). Pass `{ signal }` to either reader method to cancel. The optional `onResponse` hook receives only status and elapsed milliseconds. Node uses the upstream SSRF-aware transport for every connection. The default browser transport supports a configured AppView only. Supply a custom fetch only for fixtures or a host that enforces equivalent destination, DNS and abort policies.

A lookup scans up to four configured mapping repositories with fifteen pages of 100 records each and one empty continuation probe. At most 400 relevant records and eight distinct eligible targets are evaluated. Exceeding a limit can make a lookup unavailable. A direct reader with no publishers can still fetch subjects. Custom providers are trusted to report verified record envelopes, observation times and coverage honestly, and must honor cancellation.

The local `lexicons.json` records the canonical DAG-CBOR CIDs of the four reviewed schema documents, separate from any on-network schema record CIDs. Generation copies the inputs from the repository and builds `atproto-media-reader/lexicons` offline with the pinned CLI. Review changes and run `node generate.mjs --update` only when intentionally replacing the snapshot. Schema 0.4.1 keeps the client and RPC response types aligned. The JSON vectors in `fixtures/` and the repository’s Python conformance examples exercise the reader without accounts.

The package is private. Public distribution, shared work and edition contracts, OAuth and writes remain subject to the [roadmap’s release gates](https://github.com/danhon/atproto-media/blob/main/public/docs/sdk/spec-and-roadmap.md#staged-roadmap-and-release-gates).

## Prerelease checks

The [#15](https://github.com/danhon/atproto-media/issues/15) review keeps the proposed three operations and generated record validators. Each adapter names its coverage. `getSubject` and `resolveUrl` have separate outcomes so a route slug, demo object or manifest entry cannot silently become a verified record. The local manifest pins the draft documents independently from the AppView. Typed repository methods come from `@atproto/lex-client`, avoiding a second copy of the XRPC schemas.

On 15 December 2026 the local reader passed the eleven AppView episode fixtures, including every configured URL mapping. A separate read-only run resolved the published *73 Yards* BBC programme URL to the expected episode on the publisher’s current PDS and checked the episode, season and series CIDs. The packed SDK passed a clean TypeScript and Node consumer and a bundled Chromium read with a test cookie omitted. These checks do not cover other browser engines, independent schema authority discovery, authorization, migration or writes.
