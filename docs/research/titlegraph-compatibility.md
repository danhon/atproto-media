# TitleGraph catalog compatibility

Last checked 2026-12-15 · [Reader](../../src/titlegraph.mjs) · [TitleGraph 0.1.16][npm] · [`d530c4b87dd4425464e19f710444094a31b3982e`][commit]

Keep the pilot’s own publication format and the read-only TitleGraph adapter at 0.1.16. Eight sampled Filmograph episodes now translate successfully. The two earlier examples still fail validation and the catalog DNS authority still returns NXDOMAIN. Preserve existing episode AT URIs and use independent mapping claims for existing references. [Episode identity decision](../adr/0001-episode-records-are-portable-identifiers.md) · [Prior art](prior-art.md)

## Compatibility review on December 15

GitHub `main` and npm `latest` still point to the revision and version above. The four [archived documents](../../test/fixtures/titlegraph/0.1.16/) from the Git commit match the npm tarball as parsed JSON. The package’s [Apache 2.0 license](../../test/fixtures/titlegraph/LICENSE) applies to those files. No changes to record keys, parent links, provider IDs, timestamps, status, field requirements or other fields were found. No reader migration is needed.

The [reader tests](../../test/titlegraph.test.mjs) built independent validators from each set using `@atproto/lex-document`. Both accepted the complete graph with three publisher DIDs. The reader retained the addresses, parent links, offset, status and publisher of each unverified claim. The checks rejected descriptive keys and both sets of missing episode fields below. As a negative control, making `durationSeconds` required in a temporary copy flagged a requirement change and failed the candidate episode check. The pinned graph still passed.

| Public read | Coverage and result |
| --- | --- |
| [Google DNS][dns-google] and [Cloudflare][dns-cloudflare] | Both returned HTTP 200 and DNS status 3 for the authority TXT record. Discovery still stops before a schema DID is available. |
| [Circuit Cinema][circuit-did] and [Bluesky-hosted publisher][fou-did] | Both DID documents still pointed to the sampled PDS hosts. All six direct reads below returned HTTP 200 with the expected URIs and consistent parent links. Circuit Cinema still used descriptive keys and lacked season and episode status. The other episode still lacked `openGraphType` and `schemaUrl`. |
| [Filmograph episode page][filmograph-episodes] and [season page][filmograph-seasons] | The first page of each collection (limit 100) returned eight episodes and one season. A direct read of their shared series succeeded. All ten bodies and TIDs passed validation and the reader translated all eight graphs with their original URIs. Their series differs from the [Breaking Bad sample][filmograph-series], which still validated. Both list responses carried cursors. Coverage is limited to these pages. |

## Original source and network checks on December 4

- GitHub `main` was at `d530c4b87dd4425464e19f710444094a31b3982e`, dated 2026-11-28. The npm 0.1.16 artifact’s catalog `core`, `series`, `season`, and `episode` definitions match that revision as parsed JSON. The project’s website identifies Moonstone as maintainer and describes catalog syndication by PDS operators. Public documentation leaves guidance on seasonless specials, alternative episode orders, and registry acceptance of third-party imports open. [Pinned commit][commit] · [Package manifest][package] · [Registry artifact][npm] · [TitleGraph documentation][upstream-docs]
- All four TV documents resolve through the same authority under the AT Protocol NSID rules. Google Public DNS and Cloudflare both returned DNS status 3 (NXDOMAIN) for the TXT query at `_lexicon.catalog.titlegraph.org` on December 4. With no authority DID, standard resolution cannot reach the four `com.atproto.lexicon.schema` records. GitHub and npm provide a usable explicit schema pin. Lexicon Garden search also returned zero results for the three record NSIDs. [Lexicon publication and resolution][resolution] · [Google DNS answer][dns-google] · [Cloudflare DNS query][dns-cloudflare] · [Lexicon Garden search][garden]
- The independent UFOs index showed 15 episode samples in a request for up to 20. Fourteen were from Circuit Cinema, and one was from a Bluesky-hosted publisher. Fresh PDS `getRecord` requests returned HTTP 200 for both example episodes and their linked parents. In each hierarchy the season and episode agreed on the series address. PDS reads establish that those records are public and retrievable at their source. [UFOs episode samples][ufos] · [Circuit Cinema DID][circuit-did] · [Bluesky-hosted publisher DID][fou-did]

| Public hierarchy | Direct reads | Result against the pinned schemas |
| --- | --- | --- |
| Circuit Cinema’s *The Rolling Soldier*, Season 1, Episode 1 | [Series][circuit-series] · [Season][circuit-season] · [Episode][circuit-episode] | All use descriptive rkeys in collections that declare `key: tid`. The episode and season lack required `metadata.productionStatus`. The series body passes after decoding the AT Protocol JSON blob references. All three use the same program-page URL. |
| *Fou: The Series*, Part 1, *The Fouble with Fouibbles* | [Series][fou-series] · [Season][fou-season] · [Episode][fou-episode] | All three use TIDs. The series and season validate. The episode provides both parent references, ordinal 1, and status `development`, and omits required `openGraphType` and `schemaUrl`. |
| Filmograph’s *Breaking Bad* | [Series][filmograph-series] · [Episode collection][filmograph-episodes] | The series has a TID and embedded provider IDs for Wikidata (`Q1079`), IMDb (`tt0903747`), and TMDB (`1396`). This publisher returned no episode records at check time. |

## Fit for the pilot

| Concern | Findings |
| --- | --- |
| Hierarchy | The episode requires integer `episodeNumber`, `seasonRef`, and `seriesRef`. The season requires `seriesRef`, `displayLabel`, and string `displayNumber`. Keep arbitrary labels and numbers such as `Part` or `VI` as supplied. Verify that the episode points at the supplied season and series and that the season points at that same series. Read cross-repository parents by their actual AT URIs. [Series][series] · [Season][season] · [Episode][episode] |
| Special episodes and ordering | TitleGraph requires one season and an integer episode number. The pilot’s existing contract permits both to be absent. An actual specials grouping can be represented when the source supports it. A seasonless episode has no direct representation, and a single ordinal does not encode alternative orderings. Retain the source-provided order and separate identity from display ordinals. [TitleGraph episode][episode] · [Pilot episode schema][pilot-episode] · [Episode identity decision](../adr/0001-episode-records-are-portable-identifiers.md) |
| Status and release dates | Core metadata requires `title` and `productionStatus`. A TitleGraph release timestamp is optional and takes a datetime. Preserve an incoming timestamp with its supplied offset. For date-only fixture data, keep the day in its existing source field and omit the TitleGraph datetime unless a release time and applicable region are known. [Core metadata][core] · [Doctor Who episode][doctor-who] · [Apple TV episode][apple-episode] |
| Provider IDs and attribution | `proprietaryIds` is an array of open `{system, id}` pairs and optional `eidr` is separate. These are catalog-publisher assertions and should remain attributed metadata until accepted through an independent mapping. `canonicalRef`, `sourceRefs`, and `curatedBy` describe catalog enrichment or adoption. Keep the original source URL, publisher DID, and target AT URI in the separately addressable mapping record. Multiple publishers can disagree. Circuit Cinema’s shared program URL demonstrates why an episode’s `metadata.url` alone cannot prove episode-level identity. [Core metadata][core] · [Circuit Cinema episode][circuit-episode] · [Pilot mapping schema][pilot-mapping] |
| Watch links | Keep the pilot’s verified Apple TV episode links as watch destinations. `metadata.url` can hold a primary web destination. `delivery.offer.assetRef` describes a movie or series, even though the validator sees an AT URI. Episode offers need an upstream contract before the pilot can rely on them. [Core metadata][core] · [Delivery offer][offer] · [Apple TV episode][apple-episode] |

## Fixture round trip

Converted the existing fixtures locally to 15 TitleGraph records with test-only TIDs and `released` metadata. The set has two series, two seasons, and eleven episodes. The Bluesky-maintained `@atproto/lexicon` validator accepted all serialized bodies against the pinned documents. The independent `@atproto/syntax` TID check accepted all keys. Reading the JSON back through both AT URI references retained the show title, season label and number, ordinal, and provider identifiers for each episode. Existing dates and Apple TV URLs stayed in the original fixture data. [Pilot fixtures][fixtures] · [Bluesky Lexicon validator][lex-validator] · [Bluesky TID validation][tid-validator]

| Episode | Parent metadata | Embedded IDs used for the check | Source date held outside the translation |
| --- | --- | --- | --- |
| *73 Yards* | The pilot’s 2024 *Doctor Who* catalog, Season 1, episode 4 | `bbc` / `m001zpzs`, `imdb` / `tt28704625` | 2024-05-25. [Doctor Who][doctor-who] · [BBC iPlayer][bbc] · [IMDb][imdb] |
| *Welcome to Widow’s Bay!* | *Widow’s Bay*, Season 1, episode 1 | `apple-tv` / `umc.cmc.66qky4nskhbw2mdz0dt3oc0gu` | 2026-04-29. [Apple TV episode][apple-episode] · [Apple TV series][apple-show] |

This check used public reads and a local serialize/validate/read round trip. The target fixtures have yet to round-trip from a live PDS through Filmograph or another running catalog application, and maintainer guidance on specials, alternate orderings, and third-party catalogs remains unconfirmed. Before adopting TitleGraph for publication, verify DNS-backed schema resolution, test a second catalog client and retain the existing episode addresses and references. [TitleGraph documentation][upstream-docs] · [Episode identity decision](../adr/0001-episode-records-are-portable-identifiers.md)

The standalone reader accepts a map of AT URI to public PDS record value and a selected episode URI. The caller fetches the three values from the publishers’ PDSes. The reader validates the pinned catalog schema and hierarchy, and returns display metadata with each originating URI and DID. Provider IDs, EIDR, and the primary URL remain unverified assertions. Run the deterministic reader checks with `node --test test/titlegraph.test.mjs`. [Reader](../../src/titlegraph.mjs) · [Reader tests](../../test/titlegraph.test.mjs)

## Reviewing a schema change

For every local or upstream catalog change, record the proposed Git commit and npm version. Use the `lexicons/org/titlegraph/catalog` directory from that checkout or unpacked package. Run the comparison against each source separately.

```sh
TITLEGRAPH_CANDIDATE=/path/to/lexicons/org/titlegraph/catalog \
  node --test test/titlegraph.test.mjs
```

The command reads local files only. It fails on any difference in `series`, `season`, `episode` or `core`, reporting the path, category and old and new values. Review unfamiliar changes under `other`. Run the old and proposed fixtures through both profiles, adding cases for new fields. Check the reader and the local catalog tests even if the four documents are unchanged.

Repeat the authority queries, confirm PDS origins from the DID documents and read the sample records above. Validate the keys and decoded bodies, follow both parent links and compare the resulting URIs and publisher claims. Record coverage and failures here before changing the pin. Archive each supported profile alongside its license. Update the reader, tests, report and [release notes](../../CHANGELOG.md) together. Preserve the prior reader or document a migration for incompatible records. Report partial and unsupported exports with their original source references. [Export and migration policy](../../public/docs/evolution.md) · [Translation maintenance issue](https://github.com/danhon/atproto-media/issues/19)

[commit]: https://github.com/titlegraph/standard/commit/d530c4b87dd4425464e19f710444094a31b3982e
[package]: https://github.com/titlegraph/standard/blob/d530c4b87dd4425464e19f710444094a31b3982e/package.json
[npm]: https://registry.npmjs.org/@titlegraph%2flexicons/0.1.16
[upstream-docs]: https://titlegraph.org/documentation
[resolution]: https://atproto.com/specs/lexicon#lexicon-publication-and-resolution
[dns-google]: https://dns.google/resolve?name=_lexicon.catalog.titlegraph.org&type=TXT
[dns-cloudflare]: https://cloudflare-dns.com/dns-query?name=_lexicon.catalog.titlegraph.org&type=TXT
[garden]: https://lexicon.garden/xrpc/garden.lexicon.search?q=org.titlegraph.catalog.episode
[ufos]: https://ufos-api.microcosm.blue/records?collection=org.titlegraph.catalog.episode&limit=20
[circuit-did]: https://plc.directory/did:plc:gj2tmufdolgdybnr5qoawxqt
[circuit-series]: https://pds.filmograph.io/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Agj2tmufdolgdybnr5qoawxqt&collection=org.titlegraph.catalog.series&rkey=rolling-soldier
[circuit-season]: https://pds.filmograph.io/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Agj2tmufdolgdybnr5qoawxqt&collection=org.titlegraph.catalog.season&rkey=rolling-soldier-s1
[circuit-episode]: https://pds.filmograph.io/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Agj2tmufdolgdybnr5qoawxqt&collection=org.titlegraph.catalog.episode&rkey=rolling-soldier-s1-e1
[fou-did]: https://plc.directory/did:plc:skgq7jdzqtjcp5nxnmd64xh7
[fou-series]: https://mottlegill.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Askgq7jdzqtjcp5nxnmd64xh7&collection=org.titlegraph.catalog.series&rkey=3mhre3ux7tt2x
[fou-season]: https://mottlegill.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Askgq7jdzqtjcp5nxnmd64xh7&collection=org.titlegraph.catalog.season&rkey=3mhrgzcyasv2x
[fou-episode]: https://mottlegill.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Askgq7jdzqtjcp5nxnmd64xh7&collection=org.titlegraph.catalog.episode&rkey=3mhrhrvydgl2k
[filmograph-series]: https://pds.filmograph.io/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3A5fjrdzfgixx64ropkczrp7au&collection=org.titlegraph.catalog.series&rkey=3n2ur3d43vc2d
[filmograph-episodes]: https://pds.filmograph.io/xrpc/com.atproto.repo.listRecords?repo=did%3Aplc%3A5fjrdzfgixx64ropkczrp7au&collection=org.titlegraph.catalog.episode
[filmograph-seasons]: https://pds.filmograph.io/xrpc/com.atproto.repo.listRecords?repo=did%3Aplc%3A5fjrdzfgixx64ropkczrp7au&collection=org.titlegraph.catalog.season
[core]: https://github.com/titlegraph/standard/blob/d530c4b87dd4425464e19f710444094a31b3982e/lexicons/org/titlegraph/catalog/core.json
[series]: https://github.com/titlegraph/standard/blob/d530c4b87dd4425464e19f710444094a31b3982e/lexicons/org/titlegraph/catalog/series.json
[season]: https://github.com/titlegraph/standard/blob/d530c4b87dd4425464e19f710444094a31b3982e/lexicons/org/titlegraph/catalog/season.json
[episode]: https://github.com/titlegraph/standard/blob/d530c4b87dd4425464e19f710444094a31b3982e/lexicons/org/titlegraph/catalog/episode.json
[offer]: https://github.com/titlegraph/standard/blob/d530c4b87dd4425464e19f710444094a31b3982e/lexicons/org/titlegraph/delivery/offer.json
[pilot-episode]: ../../lexicons/episode.json
[pilot-mapping]: ../../lexicons/mapping.json
[fixtures]: ../../src/media.mjs
[lex-validator]: https://github.com/bluesky-social/atproto/tree/main/packages/lexicon
[tid-validator]: https://github.com/bluesky-social/atproto/blob/main/packages/syntax/src/tid.ts
[doctor-who]: https://www.doctorwho.tv/stories/73-yards
[bbc]: https://www.bbc.co.uk/iplayer/episode/m001zpzs/doctor-who-season-1-4-73-yards
[imdb]: https://www.imdb.com/title/tt28704625/
[apple-episode]: https://tv.apple.com/us/episode/welcome-to-widows-bay/umc.cmc.66qky4nskhbw2mdz0dt3oc0gu?showId=umc.cmc.1zzly0vah46bnvnwf0qkrjhh2
[apple-show]: https://tv.apple.com/us/show/widows-bay/umc.cmc.1zzly0vah46bnvnwf0qkrjhh2
