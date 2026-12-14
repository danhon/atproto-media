# Candidate franchise collections and membership

A franchise has its own public AT URI. Publish it as a curated collection alongside other kinds of groupings, such as a programme, a story, a set of specials, a saga, a phase, or a viewing order. Each member is an independently addressable record linked by an occurrence record. The same show, season, or episode can appear in several collections. The television records keep their own series and season links. [Earlier design](franchise-url-options.md) · [Adversarial review](../reviews/franchise-lexicon-adversarial.md) · [Evolution policy](../../public/docs/evolution.md)

The candidates are available in source for evaluation. The pilot's published television schemas and its existing franchise navigation still serve their original records and routes. [Collection Lexicon](../../lexicons/collection.json) · [Membership Lexicon](../../lexicons/collection-member.json) · [Episode identity decision](../adr/0001-episode-records-are-portable-identifiers.md)

## What each record says

| Record | Fields | Publisher and identity |
| --- | --- | --- |
| `com.verylittlegravitas.media.collection` | Required `title` and `kind`. Optional `description` and `sourceUrl`. | The collection's repository DID identifies its curator. A different curator can publish a collection with the same title under its own URI. |
| `com.verylittlegravitas.media.collectionMember` | Required `collectionUri` and `memberUri`. Optional `position` and `sourceUrl`. | One occurrence in the named collection. The collection owner publishes this record. The member can come from another repository. |

Use full DID-based public record AT URIs with an NSID and record key. The candidate reader uses the catalog's existing support for `did:plc` and host-form `did:web`. Treat record keys as opaque and case-sensitive. Choose a stable key for each collection and occurrence, and reuse it for edits to the title, evidence, or position. Allocate another occurrence key to repeat a subject intentionally. Retire an occurrence and allocate a new key when changing its endpoints. Discourage using a mutable title, parent, or list position as identity. [AT URI scheme](https://atproto.com/specs/at-uri-scheme) · [Record keys](https://atproto.com/specs/record-key)

Derive the author from the verified repository behind the record address. Only a member record in its collection's repository can change that collection's membership. A citation is optional public evidence for either the collection's scope or the placement of a particular member. A curator's decision can stand on its own, and citation of a provider does not give the record that provider's authority. Use public HTTPS citations without credentials or protected context. Writers can add a description of their inclusion criteria. Readers can recognize wider community conventions for `kind` as they emerge and show unfamiliar kinds as generic collections. [AT Protocol repositories](https://atproto.com/specs/repository) · [Lexicon compatibility](https://atproto.com/specs/lexicon#lexicon-evolution)

## Reading and expansion

A ready target has a verified record at the requested address with a matching, valid type. The candidate recognizes the existing series, season, and episode contracts and the new collection contract. An eligible address whose record is missing or fails validation is **unresolved**. An unfamiliar subject type in the media namespace is **unsupported** until its contract is adopted. Handles, Space records, public posts, and known media record types that describe mappings or user activity are ineligible. The public graph carries media membership and public citations. Source visibility still applies each time a view displays a discussion or preview. [Source visibility decision](../adr/0002-directory-entries-preserve-source-visibility.md)

List direct membership in ascending `position`. Use the full occurrence URI in ASCII order to break ties and to order unpositioned entries after positioned entries. A position has meaning within its collection. A season can have different positions in a phase and a viewing order.

A reader may also expand nested collections in depth-first order. Identify an expanded occurrence by its path of edge URIs. This preserves both deliberately repeated entries and distinct paths to the same subject. A discovery view that counts unique subjects can deduplicate those results by full subject URI. For traversal, detect cycles on the current path and stop at that edge. Keep other branches available and report a cycle, unresolved or unsupported target, or a traversal limit. The local reader limits expansion to eight collection descents and 1,000 examined edges per request. [Candidate reader](../../src/collection-contract.mjs)

## Source revisions and removal

Use an authenticated snapshot of each source repository at a verified revision and retain record CIDs where they are needed for guarded writes. Apply a repository's creates, updates, and deletes together before exposing its next indexed revision. On event streams, deduplicate identical revisions, reject stale replays, and backfill a verified complete snapshot after gaps or invalid commits. Mark the projection incomplete when a repository cannot be verified. Preserve addresses across PDS migration and continue to check revisions against the same DID. Repository revisions are local clocks, so a nested view that joins publishers can reflect different points in time. [AT Protocol sync revisions](https://atproto.com/specs/sync#repository-revisions)

- Removing an occurrence removes only that placement. Independent occurrences of the same target remain available.
- Removing a collection suppresses its direct page and leaves any incoming placements unresolved. Readers suppress its outgoing occurrences even if those records still exist.
- Removing or deactivating a subject or its publishing repository removes the resolved subject from the current graph. Existing incoming references can be reported as unavailable without substituting another subject, its title, or cached private context.
- Keep established episode links, mappings, and discussion references attached to their original AT URI. New collection URLs belong to the collection and use their own local route bindings.

The candidate reader projects the records it is given. It assumes the caller supplies a complete verified snapshot for each available source. It has no network sync or revision store. The publication review still needs an end-to-end check for deletion, migration, gaps, and stale replay through an indexer. [Episode alias rules](../../public/docs/episode-urls.md)

## Worked cases

| Case | Example placement |
| --- | --- |
| **Doctor Who** | Whoniverse contains a Doctor Who programme collection. The programme groups the distinct production runs and a separate 60th-anniversary collection. The specials keep their existing episode URIs and remain seasonless. [Official specials announcement](https://www.doctorwho.tv/news-and-features/revealed-the-episode-titles-for-the-60th-anniversary-specials) |
| **Star Trek** | The franchise groups both short-series records and can feature *Children of Mars*. A different curator can include that same episode in a *Picard* companion watch list. Its primary series remains *Short Treks*. A future package record and typed bonus link can express its inclusion on the *Picard* Blu-ray. [Series and films](https://www.startrek.com/series-and-movies) · [Blu-ray announcement](https://www.startrek.com/news/star-trek-picards-debut-season-hits-bluray) |
| **Marvel Cinematic Universe** | A saga collection groups Phase Four and Phase Five. Their *Loki* placements refer to the relevant season URIs, while a franchise can contain the series directly. A viewing order can repeat one season using two occurrence records. Marvel television subjects in the local fixture are synthetic. [Phase Four announcement](https://press.disneyplus.com/news/marvel-studios-phase-four-san-diego-comic-con) · [Phase Five and saga announcement](https://thewaltdisneycompany.com/news/marvel-studios-debuts-trailers-for-black-panther-wakanda-forever-and-she-hulk-attorney-at-law-alongside-major-announcements-at-san-diego-comic-con-2022/) |

The [fixture](../../test/fixtures/franchise-collections.json) uses synthetic curator and catalog DIDs. The [conformance test](../../test/collection-contract.test.mjs) loads existing Doctor Who and Star Trek television manifests under those fixture DIDs and verifies the original subject links. It also checks owner-only membership, typed endpoints, missing and unsupported targets, ordering, distinct occurrence paths, cycles, bounded expansion, and record removal between snapshots.

## Extensions to test before publication

The candidate can describe classic story groups and seasonless specials through the same occurrence contract. Keep those groups free to use their own sourced ordering while television season and episode numbers retain their existing meaning.

Add a typed work or edition target when a catalog can show its independent identity, such as *First Contact*, one of the cuts of *The Motion Picture*, or a combined presentation of *Encounter at Farpoint*. Add explicit package or part relationships when an importer needs that meaning, with validated endpoint kinds and sourced claims. A generic membership has only grouping semantics. Aggregate provider URLs will need a subject-mapping contract at the right target level. Existing episode mapping claims continue to refer to individual episodes. [Star Trek scope](star-trek-screen-scope.md) · [Television evolution](../../public/docs/television-evolution.md)

Review owner-only publishing, the allowed subject types, and occurrence ordering before freezing the schemas. Test with a second independent publisher and client, including same-rkey references in different repositories. Verify both old and new readers, preserve the established URL bindings, and enable publication after the sync and source-visibility checks pass. Delegation can be introduced when a demonstrated need warrants an explicit owner-granted authority contract.
