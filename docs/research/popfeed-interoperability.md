# Popfeed episode interoperability

Research spike · 2026-12-05

Use Popfeed as a read-only source of public episode reviews and potential watch-history imports. The public records carry enough information to resolve some exact episodes. The pilot’s episode AT URIs and publisher-attributed mappings still supply catalog identity. The fan’s Personal Space supplies private watch history and the proposed private ratings. [Episode identity decision](../adr/0001-episode-records-are-portable-identifiers.md) · [Watch Space schema](../../lexicons/watchspace.json) · [Ratings and reactions draft](../episode-ratings-and-emoji-reactions.md)

## Published schemas

`_lexicon.feed.popfeed.social` returned `did=did:plc:i6k6scfcdaup4e2va33nkprb`. The DID document points to `woodtuft.us-west.host.bsky.network`, which serves these public `com.atproto.lexicon.schema` records under their NSIDs. The schemas and account activity are published in different repositories. [Lexicon resolution](https://atproto.com/specs/lexicon#lexicon-publication-and-resolution) · [DNS answer][dns] · [Authority DID document][authority]

| Account record | Contract |
| --- | --- |
| `social.popfeed.feed.review` | TID-keyed review requiring `identifiers`, `creativeWorkType`, integer `rating` from 0 to 10, and `createdAt`. Text and spoiler flag are optional. TV kinds include `tv_show`, `tv_season`, and `tv_episode`. The `identifiers` object is required, with every individual identifier field optional. [Review schema][review-schema] |
| `social.popfeed.feed.list` and `.listItem` | TID-keyed list with name and creation time, plus separately addressable items. Each item requires `identifiers`, `creativeWorkType`, `addedAt`, and `listUri`. The list can specify an item order. A TV-show item can embed `watchedEpisodes` with integer `seasonNumber` and `episodeNumber` and optional string `tmdbId`. The nested entries have no watch timestamp or address of their own. [List schema][list-schema] · [Item schema][item-schema] |
| `social.popfeed.feed.reaction` | TID-keyed reaction to a `review`, `note`, `list`, `post`, or `comment`. A reaction to an episode review targets that review. The published subject types provide no direct episode reaction. [Reaction schema][reaction-schema] |

## Episode and watch state

Unauthenticated `getRecord` calls returned a review, show list item, and parent list from the same author’s PDS. The author’s signed-out Bluesky profile returned no labels. For *The Hunting Wives* S2E1, the review has `creativeWorkType: "tv_episode"`, `identifiers.tmdbId: "7463736"`, `tmdbTvSeriesId: "244447"`, `seasonNumber: 2`, and `episodeNumber: 1`. The same author’s `tv_show` item identifies show `244447`, contains a `watchedEpisodes` entry with episode ID `7463736` and ordinals `2` and `1`, and points to their *Watched Shows* list. The watched entries have no episode watch datetime. [Author DID document][author] · [Signed-out profile][profile] · [Episode review][review] · [Show list item][item] · [Parent list][list]

All three record keys are TIDs. The review and parent list pass `@atproto/lexicon` 0.7.23 validation. The item passes on a local copy after omitting `position: null` and `description: null`, two optional fields that the published schema treats as non-null when present. The independent Skybridge consumes public Popfeed reviews and list state and currently omits `watchedEpisodes` from federation. [Validator source](https://github.com/bluesky-social/atproto/tree/main/packages/lexicon) · [Source item][item] · [Item schema][item-schema] · [Skybridge adapter](https://github.com/neodb-social/skybridge#popfeed)

## Pilot fit

- Preserve the source record’s AT URI and publisher DID. Resolve a `tv_episode` through a trusted episode-level provider mapping. Scope `tmdbId` by work type. The example uses a show ID on the `tv_show` item and an episode ID on the `tv_episode` review. The TMDB series ID and both ordinals give an episode lookup in TMDB’s ordering. Popfeed’s web client builds `/episode?tvId=…&seasonNumber=…&episodeNumber=…` from the same tuple. Verify `imdbId` at the subject’s level, and resolve the optional `identifiers.atUri` before accepting it. The schema describes that field as an AT URI and declares the generic `uri` format. Poster URLs identify images, and `listUri` identifies the containing list. [Review schema][review-schema] · [Item schema][item-schema] · [TMDB episode lookup](https://developer.themoviedb.org/reference/tv-episode-details) · [TMDB episode page][tmdb] · [Popfeed episode link][share] · [Popfeed web client][web-client] · [Pilot mapping schema](../../lexicons/mapping.json)
- A matched review can be considered for public display under curator and source-visibility rules. Keep the source’s 0–10 value and spoiler flag. A public review, a private one-to-five-star rating, and a public reaction to a catalog episode have different subjects, audiences, or scales. Publishing any translated rating requires an explicit choice and a verified episode crosswalk. [Review schema][review-schema] · [Reaction schema][reaction-schema] · [Source visibility decision](../adr/0002-directory-entries-preserve-source-visibility.md) · [Ratings and reactions draft](../episode-ratings-and-emoji-reactions.md)
- With the owner’s authorization, a public watched entry can supply an exact episode and a watched flag. `addedAt` describes list membership, and review `createdAt` describes the review. The pilot’s private watch record requires `watchedAt`, so leave the entry pending until the owner supplies a date or the import contract can represent an unknown date. [Item schema][item-schema] · [Pilot watch record](../../lexicons/watch.json) · [Spaces data](https://atproto.com/guides/spaces-data)

An adapter trial should cover an exact episode ID, a show ID supplied for an episode, conflicting provider IDs, a watched entry without a timestamp, and the observed null fields. If an adapter supports the null variant, pin the source schema and record the normalization in the import result while keeping the original URI and CID. [Source item][item] · [Evolution and export policy](../../public/docs/evolution.md)

TMDB’s public page confirms the example’s episode tuple. The numeric episode ID came from the Popfeed records. Popfeed AppView indexing of third-party writes, private storage behavior in Popfeed, and a live private import round trip remain unverified. [TMDB episode page][tmdb] · [Episode review][review] · [Show list item][item]

[dns]: https://dns.google/resolve?name=_lexicon.feed.popfeed.social&type=TXT
[authority]: https://plc.directory/did:plc:i6k6scfcdaup4e2va33nkprb
[review-schema]: https://woodtuft.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Ai6k6scfcdaup4e2va33nkprb&collection=com.atproto.lexicon.schema&rkey=social.popfeed.feed.review
[list-schema]: https://woodtuft.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Ai6k6scfcdaup4e2va33nkprb&collection=com.atproto.lexicon.schema&rkey=social.popfeed.feed.list
[item-schema]: https://woodtuft.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Ai6k6scfcdaup4e2va33nkprb&collection=com.atproto.lexicon.schema&rkey=social.popfeed.feed.listItem
[reaction-schema]: https://woodtuft.us-west.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Ai6k6scfcdaup4e2va33nkprb&collection=com.atproto.lexicon.schema&rkey=social.popfeed.feed.reaction
[author]: https://plc.directory/did:plc:mtl57fegtbq4gbdqi6h4guj2
[profile]: https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=did%3Aplc%3Amtl57fegtbq4gbdqi6h4guj2
[review]: https://meadow.us-east.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Amtl57fegtbq4gbdqi6h4guj2&collection=social.popfeed.feed.review&rkey=3n3srh6pvds2z
[item]: https://meadow.us-east.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Amtl57fegtbq4gbdqi6h4guj2&collection=social.popfeed.feed.listItem&rkey=3n3sr5e2iac2k
[list]: https://meadow.us-east.host.bsky.network/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Amtl57fegtbq4gbdqi6h4guj2&collection=social.popfeed.feed.list&rkey=3mqstiobeqd24
[tmdb]: https://www.themoviedb.org/tv/244447-the-hunting-wives/season/2/episode/1
[share]: https://popfeed.social/episode?tvId=244447&seasonNumber=2&episodeNumber=1
[web-client]: https://popfeed.social/_expo/static/js/web/entry-d74604366cc57863a2f7c672e0dbe1b5.js
