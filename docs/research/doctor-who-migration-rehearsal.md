# Doctor Who breaking migration rehearsal

On 2026-12-05 UTC, a credential-free run read the published Doctor Who production covering the 2023-onward run and its seasonless Christmas special, *Joy to the World*. It created two draft records in a temporary local copy. The next plan found both targets present and had zero changes. The production and special kept their original AT URIs and web paths.

## Published inputs and draft contract

The source account is `media.verylittlegravitas.com` (`did:plc:3hadxdhrffrhzzbgki2tqty5`). Its DID document resolved to `https://cordyceps.us-west.host.bsky.network`. Before and after the local run, the PDS reported revision `3n3v4w5gvlc26`, commit `bafyreiheexi264subh6r5ldgvxgygu2q4wfhyznepvgr552mdropqpx4yu`, and the script recomputed the content CID of each record it read. The two source Lexicon records also matched the checked-in Lexicon documents after removing the schema-record `$type`. [DID document](https://plc.directory/did:plc:3hadxdhrffrhzzbgki2tqty5) · [PDS head](https://cordyceps.us-west.host.bsky.network/xrpc/com.atproto.sync.getLatestCommit?did=did%3Aplc%3A3hadxdhrffrhzzbgki2tqty5)

| Published Lexicon NSID | Published schema record CID |
| --- | --- |
| [`com.verylittlegravitas.media.series`](https://cordyceps.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3A3hadxdhrffrhzzbgki2tqty5&collection=com.atproto.lexicon.schema&rkey=com.verylittlegravitas.media.series) | `bafyreicvwtwu2n3uebkljlxc6x3psksh4frv2ih37ttzkx766kic7bjb24` |
| [`com.verylittlegravitas.media.episode`](https://cordyceps.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3A3hadxdhrffrhzzbgki2tqty5&collection=com.atproto.lexicon.schema&rkey=com.verylittlegravitas.media.episode) | `bafyreihfyr4vi4p4auin6zphvr52ts6bc5wzh2hlkgfop6papw6fsybvhy` |

The hypothetical `com.verylittlegravitas.media.rehearsal.subject` contract requires `kind`, `label`, a `legacy` reference, and evidence links. Its offline schema document has DAG-CBOR CID `bafyreig7g4xeodefyy5pdvzgedeaxbeot6arq2oiwv6oe52zkurd4dnq5y`. Requiring the new fields and replacing `title` and `seriesUri` with `label` and a reference to a draft `production` would break old readers and validators under the old NSIDs. The rehearsal verifies that both original values fail the draft validator and that both draft values fail validation at their old addresses. The draft recognizes these two subject kinds. The public PDS returned `RecordNotFound` for its schema record and both proposed target addresses before and after the run. [Migration policy](../../public/docs/evolution.md) · [AT Protocol Lexicon evolution](https://atproto.com/specs/lexicon#lexicon-evolution)

## First plan and exact crosswalks

The dry run proposed two creates with zero conflicts and no field loss for these two source values. Each draft record embeds a `same-subject` crosswalk with the old address and expected content CID. The fixture places the new records under the old publisher’s DID to model the publisher attesting its own crosswalk. The legacy show keeps its original name and description. The draft special preserves the description and date `2024-12-25`, and its new `production` field points to the draft production. The old special has no season URI or ordinal fields. The draft leaves those absent. Descriptive evidence remains attributed to the providers that supplied it. [TVmaze special and embedded show](https://api.tvmaze.com/episodes/2956383?embed=show) · [Bad Wolf production history](https://bad-wolf.com/productions/doctor-who-14/) · [Doctor Who official special listing](https://www.doctorwho.tv/stories/joy-to-the-world) · [BBC episode PID `m0026d24`](https://www.bbc.co.uk/programmes/m0026d24)

| Create | Published source and expected CID | Draft target and computed CID |
| --- | --- | --- |
| Doctor Who, 2023-onward production | `at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.verylittlegravitas.media.series/doctor-who-2024`<br>`bafyreidhukulln52m2xid6nmrnreo3va5qahb3aeckxdfy6xehwmr3csi4` [PDS read](https://cordyceps.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3A3hadxdhrffrhzzbgki2tqty5&collection=com.verylittlegravitas.media.series&rkey=doctor-who-2024) | `at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.verylittlegravitas.media.rehearsal.subject/doctor-who-2024`<br>`bafyreiakbz7cdhw4x3zl5ztidiwf56fe6vovy54osacaxkgjfxvlhieim4` |
| *Joy to the World*, special | `at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.verylittlegravitas.media.episode/doctor-who-2024-tvmaze-2956383`<br>`bafyreie5uudz3xqgmunkoqbhsjapicpynteqzmm2a4fpged7f7nmhtwfvq` [PDS read](https://cordyceps.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3A3hadxdhrffrhzzbgki2tqty5&collection=com.verylittlegravitas.media.episode&rkey=doctor-who-2024-tvmaze-2956383) | `at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.verylittlegravitas.media.rehearsal.subject/doctor-who-2024-tvmaze-2956383`<br>`bafyreibfzsnhpbt7f5bg4ni5pontlvxs7bwjuepf4v4j4grkiumbvlvrne` |

The TVmaze episode identifies show `72724` as its parent and calls this a significant special. TVmaze assigns it a descriptive season label. The original AT Protocol episode and its pilot API projection have no primary season. Its verified BBC mapping record, `at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.verylittlegravitas.media.mapping/bbc-ec44e81ffcdfce5b23ce71d6`, retains CID `bafyreiamadt7ng2vph4caufods5njv7yerageuz4snxyke6zvw26z5dx2u` and points to the original episode. [TVmaze API](https://api.tvmaze.com/episodes/2956383?embed=show) · [Episode API](https://media.experiments.verylittlegravitas.com/api/episodes/doctor-who-2024-tvmaze-2956383) · [PDS mapping read](https://cordyceps.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3A3hadxdhrffrhzzbgki2tqty5&collection=com.verylittlegravitas.media.mapping&rkey=bbc-ec44e81ffcdfce5b23ce71d6)

## Apply, rerun, and conflict checks

| Check | Result |
| --- | --- |
| Apply in a temporary fixture | 2 creates committed by a local file replacement. Both draft records were read back and their contents, CIDs, crosswalks, and parent link checked. The 5 copied public records retained their contents and CIDs. |
| Repeat the same plan against the written fixture | 0 creates, 0 conflicts, 2 already present. Applying that plan returned 0 and left the same file contents. |
| Source edited after planning | The special’s expected CID differed from the locally edited source. `stale-source` stopped the whole batch and committed 0 records. |
| Proposed target occupied after planning | A different valid draft value occupied the special’s proposed address. `target-conflict` stopped the whole batch and committed 0 records. |
| Repeat the live reads | 0 source, schema, or mapping changes, 0 observed route changes, and both draft addresses still absent. |

## Legacy resolution

The live pilot and the real local AppView backed by the fixture returned the following statuses before and after the local write. The catalog detail pages showed the original AT URIs. The special’s share page kept its original canonical URL. The API and successful resolver responses returned the original episode AT URI and its production URI.

| Request | Status |
| --- | --- |
| [Production catalog page](https://media.experiments.verylittlegravitas.com/catalog/show/doctor-who-2024) | 200 |
| [Special catalog page](https://media.experiments.verylittlegravitas.com/catalog/episode/doctor-who-2024-tvmaze-2956383) | 200 |
| [Original special share page](https://media.experiments.verylittlegravitas.com/episodes/doctor-who-2024-tvmaze-2956383) and [episode API](https://media.experiments.verylittlegravitas.com/api/episodes/doctor-who-2024-tvmaze-2956383) | 200 each |
| Resolver with the [original share URL](https://media.experiments.verylittlegravitas.com/api/resolve?url=https%3A%2F%2Fmedia.experiments.verylittlegravitas.com%2Fepisodes%2Fdoctor-who-2024-tvmaze-2956383), [BBC programme URL](https://media.experiments.verylittlegravitas.com/api/resolve?url=https%3A%2F%2Fwww.bbc.co.uk%2Fprogrammes%2Fm0026d24), or [BBC iPlayer URL](https://media.experiments.verylittlegravitas.com/api/resolve?url=https%3A%2F%2Fwww.bbc.co.uk%2Fiplayer%2Fepisode%2Fm0026d24) | 200 each |
| Resolver with the [Doctor Who official story URL](https://media.experiments.verylittlegravitas.com/api/resolve?url=https%3A%2F%2Fwww.doctorwho.tv%2Fstories%2Fjoy-to-the-world) or the [TVmaze episode URL](https://media.experiments.verylittlegravitas.com/api/resolve?url=https%3A%2F%2Fwww.tvmaze.com%2Fepisodes%2F2956383%2Fdoctor-who-s01-special-joy-to-the-world) | 404 `unresolved` each. These links are episode provenance. |

A synthetic Bluesky post carried a rich-text facet with the exact live share URL. The production post inspector verified and displayed the locally listed post on the original special page before and after the fixture write. The credential-free Bluesky search returned HTTP 403, and Constellation reported an empty backlink index for the exact URL. Live post attachment remains unverified. [Public Bluesky search request](https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=url%3Ahttps%3A%2F%2Fmedia.experiments.verylittlegravitas.com%2Fepisodes%2Fdoctor-who-2024-tvmaze-2956383&limit=10) · [Constellation backlink count](https://constellation.microcosm.blue/links/all/count?target=https%3A%2F%2Fmedia.experiments.verylittlegravitas.com%2Fepisodes%2Fdoctor-who-2024-tvmaze-2956383)

## Reproduce

From a checkout with `npm ci` completed, run the following with Node.js 22.13+ and access to the public PLC directory, publisher PDS, TVmaze API, and pilot.

```sh
node scripts/rehearse-doctor-who-migration.mjs
```

[`scripts/rehearse-doctor-who-migration.mjs`](../../scripts/rehearse-doctor-who-migration.mjs) prints the live baseline, both plans, the checked route statuses, and the conflict results as JSON lines. It pins the source CIDs it reads on that run. All external requests are credential-free GETs. The writable fixture lives in a temporary directory and the app listener binds to loopback. The script removes the directory when done. The rehearsal exercised the old AppView, the local draft validator and readback, and the two conflict cases. Real PDS transaction behavior, draft DNS discovery, and additional records or media types remain outside the rehearsal.
