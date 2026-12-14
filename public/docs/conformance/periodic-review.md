# Periodic AT Protocol conformance review

The release maintainer owns this review. Run it monthly while the TV Club uses the Spaces beta and quarterly after Spaces exits beta. Review before any release that changes a Lexicon, record address, OAuth grant, privacy boundary, or interoperability contract. Rerun affected checks after a DNS, DID, PDS, or SDK change, when upstream guidance changes, when an independent implementation starts using a contract, or when a regression is reported. After deployment or schema publication, repeat the affected public checks against the released version. The TV Club host runs membership tests, and the catalog publisher verifies DNS and PDS records.

Start with the last review, release commit and deployed version, lockfile, old and proposed schemas, representative records, stable episode and club links, and known independent clients. Use the protocol specs for requirements and the style guide for design advice. Spaces launched in public beta on December 1, 2026. The Spaces spec page still points to proposal 0016 for details. Record the specs and proposal revision reviewed and the behavior observed on each PDS. [Lexicon spec](https://atproto.com/specs/lexicon) · [Lexicon style guide](https://atproto.com/guides/lexicon-style-guide) · [OAuth spec](https://atproto.com/specs/oauth) · [Spaces spec](https://atproto.com/specs/space) · [Beta announcement](https://atproto.com/blog/the-spaces-public-beta-is-now-live) · [Proposal 0016](https://github.com/bluesky-social/proposals/blob/main/0016-permissioned-data/README.md)

## Review contracts and addresses

1. Inventory each NSID in `lexicons/`, its HTTP URL, DNS publication status, existing records, and known consumers. Include `clubspace` and `clubpost` from `/docs/club/` as well as the schemas indexed at `/docs/lexicons`. Check namespace ownership and resolve external references. Check required fields, formats, bounds, unions, and key rules. Review public adoption even where a schema is still labeled candidate. [Reference](/docs/reference) · [Club contracts](/docs/club#candidate-contracts) · [NSID spec](https://atproto.com/specs/nsid) · [Lexicon evolution](https://atproto.com/specs/lexicon#lexicon-evolution)
2. Validate old values with the new schema and new values with the old schema. Check that older readers preserve unknown optional fields through round trips. Use a new NSID for incompatible changes to shape, constraints, key semantics, or meaning. Keep durable NSIDs through app prereleases and pin published revisions by CID when needed. [Lexicon evolution](https://atproto.com/specs/lexicon#lexicon-evolution) · [Namespace lifecycle](https://github.com/danhon/atproto-media/blob/main/docs/research/lexicon-namespace-lifecycle.md)
3. Keep DID-based episode AT URIs and existing share paths through metadata corrections. Verify exact mappings, conflicting claims, seasonless episodes, and distinct publishers with the same key. Preserve watch keys derived from the exact episode AT URI, event TIDs for the same release, and full Space record URIs for club threads and replies. Check legacy flat posts and same-topic `root` and `parent` references. A changed collection or key creates a new address. Rehearse both readers, a guarded dry run, attributed crosswalks where appropriate, coexistence of both addresses, and a no-op rerun. [Record key spec](https://atproto.com/specs/record-key) · [AT URI spec](https://atproto.com/specs/at-uri-scheme) · [Migration and exports](/docs/evolution#forward-migration-procedure)

## Run the fixtures

From the repository root, use Node.js 22.13 or later and Python 3.8 or later. Install the lockfile dependencies with `npm ci` if needed, then run the suite. On ubuntuplex run the suite with `~/dev/reverse-proxy/scripts/box-gate -- nice -n 19 npm test`.

```sh
npm test
```

`test/conformance.test.mjs` runs the public Python checker against docs, demo, and synthetic-catalog fixtures. The suite also exercises OAuth scopes, membership, private watch, events, visibility, and publication. For an independent implementation, run all three profiles and the ambiguity fixture. Run relevant upstream vectors for protocol primitives. Exchange a representative export across both reader generations and check identity, provenance, and date precision. Log the client and schema or adapter revisions, unsupported cases, and any losses. [Independent runner and commands](/docs/conformance/agents#4-verify-and-report-the-evidence) · [Suite coverage](/docs/conformance/research) · [Upstream test vectors](https://github.com/bluesky-social/atproto-interop-tests)

## Verify public deployment and publication

From the matching release checkout, set `REVIEW_ORIGIN` to the deployment origin and load the expected version.

```sh
review_version=$(node -p 'require("./package.json").version')
```

On the full HTTPS pilot, run the anonymous checks and record the release version and revision.

```sh
python3 public/docs/conformance/run.py --base-url "$REVIEW_ORIGIN" \
  --profile app --catalog live --oauth --expect-version "$review_version" --json
node scripts/check-live-episode.mjs "$REVIEW_ORIGIN"
dig +noall +answer TXT _lexicon.media.verylittlegravitas.com
```

On a docs-only deployment run `python3 public/docs/conformance/run.py --base-url "$REVIEW_ORIGIN" --profile docs --expect-version "$review_version" --json`.

- Check that `/docs`, `/docs/lexicons`, and `/api/healthz` report the expected release version. Fetch every schema link and the two Club schema URLs. Compare parsed schemas with the release checkout and verify `id` and `lexicon: 1`.
- Compare the DNS answer with the expected publisher DID in the release guide. Resolve that DID to its current `#atproto_pds` and read each expected `com.atproto.lexicon.schema` record there with the NSID as `rkey`. Start with `series`, `season`, `episode`, and `mapping`. Record the DNS answer, PDS, record URI and CID. Verify the record `$type`, then compare the value without `$type` to the shipped HTTP schema. Repeat NSID resolution with an independent client such as `goat lex resolve com.verylittlegravitas.media.episode`. Treat an unexpected missing record or mismatch as drift. Track HTTP-only candidates in the inventory. [Release guide](https://github.com/danhon/atproto-media/blob/main/docs/RELEASING.md) · [Publication spec](https://atproto.com/specs/lexicon#lexicon-publication-and-resolution) · [Public `getRecord` contract](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/getRecord.json) · [Goat](https://github.com/bluesky-social/goat)
- Check a timed broadcast and a day-precision *Neuromancer* premiere at the owning PDS, the AppView, and the linked independent event apps. For each `community.lexicon.calendar.event` record, match the publisher DID, TID, episode link, provider, market, and start-time basis. Check that `/clubs/neuromancer/releases.ics` uses date-only values and includes two separate January 22, 2027 entries. For a missing external view, check the PDS and the reader’s supported fields and indexing status. [Event contract and examples](/docs/events) · [Apple’s release announcement](https://www.apple.com/tv-pr/news/2026/07/apple-tvs-highly-anticipated-cyberpunk-series-neuromancer-hacks-into-san-diego-comic-con-with-first-ever-teaser/) · [iCalendar date format](https://www.rfc-editor.org/rfc/rfc5545.html#section-3.3.4)

## Run authorized live acceptance

Use designated test identities, approved test posts, and a test Space where possible. Record the PDS and observed outcome per client and account. Keep checks pending when a host, permission, second client, or test account is unavailable. [Pilot live acceptance](https://github.com/danhon/atproto-media/blob/main/docs/LIVE-ACCEPTANCE.md) · [Club host setup](/docs/club#host-setup)

- **OAuth and identity.** Check exact HTTPS client IDs and callbacks, public-only JWKS, and requested and granted scopes on the pilot, watch-check, and active club clients. Check legacy client reachability when changing the club origin. Verify bidirectional handle and DID resolution, current PDS and issuer binding, and the token subject against the resolved DID. Exercise sign-in, refresh, and expired or revoked grants. Confirm the SDK path uses PKCE, PAR, and nonce-bound DPoP. Verify that the member can read and create only within the intended grant, and that only the authority receives club management permissions. [OAuth spec](https://atproto.com/specs/oauth) · [Identity guide](https://atproto.com/guides/identity) · [Space permissions](https://atproto.com/guides/permission-requests#space-permissions)
- **Club privacy and revocation.** With the host and a controlled second account, verify the invite-only policy, invite the account, and read its test thread and reply from the author’s Space repo through a separately authorized client. Revoke membership and check the next app request and a fresh session, including direct thread and profile URLs, after warming the member views. Check that reads and writes are denied and the public schedule remains readable. Record observed credential expiry or revocation behavior separately. Verify that guests and uninvited accounts cannot obtain messages, private profile overrides, member lists, or derived counts from HTML, APIs, previews, calendar exports, caches, or logs. [Spaces guide](https://atproto.com/guides/spaces) · [Spaces moderation](https://atproto.com/guides/moderating-spaces) · [Draft credential revocation](https://github.com/bluesky-social/proposals/blob/main/0016-permissioned-data/README.md#credential-expiration-and-revocation)
- **Watch and discussion portability.** Mark, read, and clear one private watch record through two authorizations to the same Personal Space. On a separately approved host-migration test, use a disposable account and confirm that the tooling transfers its Space data. Reauthorize on the new PDS and verify the DID, episode URI, same watch record, and subsequent update. Verify a public reaction at its author’s PDS and test that a listed source disappears when withdrawn or restricted. Check each claimed host independently and confirm restricted sources stay out of guest results and previews. [Spaces data](https://atproto.com/guides/spaces-data) · [Account migration](https://atproto.com/guides/account-migration) · [Pilot live acceptance](https://github.com/danhon/atproto-media/blob/main/docs/LIVE-ACCEPTANCE.md)

## Record and resolve findings

Add a dated review to the pilot tracking issue. Record the reviewer, UTC time, trigger, commit, deployed version and origin, dependency and upstream revisions, and commands or client versions used. Record `pass`, `fail`, or `pending` for each check with expected and observed results and public evidence. Keep private Space content, test identity details, callback URLs, and credentials out of public reports. [Pilot tracking issue](https://github.com/danhon/atproto-media/issues/2)

Link each failure or pending check to an issue with an owner, next action, and retest criteria. The release maintainer owns app and contract fixes, the catalog publisher owns DNS and schema publication, and the host owns membership and policy repairs. For discrepancies, check the release revision, resolvers, owning PDS, and independent reader before assigning the cause. Hold the affected release for privacy or authorization regressions, broken published addresses or schemas, or missing required evidence. Close findings after the failed check passes again at the relevant target.
