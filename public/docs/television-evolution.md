# Where television may need new Lexicons

The first pressure will likely come from link resolution and export. A second catalog can agree on the episode and disagree about its number, or two regional listings can describe different cuts. Expect additional records for sourced placement, collections, and related subjects before a replacement for the episode contract. These predictions can be checked as independent catalogs and clients adopt the [published Lexicons](/docs/reference).

A television episode has one required `seriesUri`, one optional `seasonUri`, optional integer ordinals, and an optional day-precision `airDate`. The mapping record carries an episode-specific claim. Each series, season, and episode has a publisher-scoped AT URI. A collection can group subjects independently of their television parentage. An edition or package can warrant its own address when it becomes a subject in its own right. [Evolution and migration policy](/docs/evolution)

## What would trigger a change

| Pressure | Smallest adequate change |
| --- | --- |
| A wrong title, parent, ordinal, date, or provider claim about the same subject | Correct the record at its existing address and keep its established share links. Use an import rule or an application view for one publisher’s labels, grouping, and sorting. |
| A descriptive fact that should travel with an existing record | Add an optional field when old validators accept new writes and the field’s absence preserves earlier behavior. A publisher-supplied original title is a candidate once readers need to distinguish it from `title`. |
| An independently addressable subject, or a relationship with its own source or author | Add a record type under a new NSID and link to the existing subjects. Test an upstream contract first when one fits. Independently authored placement, collection membership, edition relations, and mappings to those subjects are candidates. |
| A reader must understand a changed meaning or shape to read a record correctly | Give the incompatible contract a new NSID. Examples include changing `episodeNumber` to a string, turning `seriesUri` into a list, or redefining `mapping.episodeUri` to allow arbitrary media. Keep the older contracts readable and publish a crosswalk for verified relationships. |

## Numbering and chronology

The Doctor Who guide calls *73 Yards* Season 1, Episode 4. Co-producer Bad Wolf labels the production *Doctor Who 14*. The pilot scopes reused Season 1 labels to their respective runs. *The Star Beast* already fits as a seasonless episode and appears in the 60th-anniversary group. A website can project these labels and groups today. Expect portable placement records once independent clients need to reconstruct two documented orders from public records, such as broadcast order and a curated viewing order. Each placement needs its convention, scope, source, and position. Keep the episode’s address and established share URLs through corrections. [Official episode guide](https://www.doctorwho.tv/stories/73-yards) · [Bad Wolf production](https://bad-wolf.com/productions/doctor-who-14/) · [Anniversary specials](https://www.doctorwho.tv/news-and-features/revealed-the-episode-titles-for-the-60th-anniversary-specials)

## Regional splits and omnibus cuts

Paramount+ lists *Encounter at Farpoint* as one combined episode on its U.S. site and as two episodes in Canada. The catalog already has addresses for the parts. If the task is to display the local order, project it from scoped source evidence. If a user can share, discuss, or export the combined presentation independently, give it an address and record which parts it includes. An exact lookup of the U.S. URL must resolve to the combined presentation or report that the catalog lacks that target. Test that it never silently resolves to Part 1 and that old links to both parts still work. [U.S. listing](https://www.paramountplus.com/shows/video/U3K8gtRktnFknQKIoz_M7z5_zV93Wb7w/) · [Canada listing](https://www.intl.paramountplus.com/ca/shows/star_trek_the_next_generation/episodes/1/)

## Stories, editions, and remakes

The Doctor Who guide lists four separately broadcast parts under *An Unearthly Child*. Its story page shares a title with Part 1. *Shada*’s original production went unbroadcast. BBC Studios later offered a feature-length reconstruction and a six-part version. SYFY likewise released *Blood & Chrome* in ten web installments and as a recut television movie. Keep evidence in the catalog fixtures while readers only need links to the existing installments. An independent reader that must import a story-level discussion, or a viewer who needs to distinguish which cut they watched, supplies a reason for explicit story, part, and edition relationships. Keep the production slot distinct from any verified release date. [An Unearthly Child](https://www.doctorwho.tv/stories/an-unearthly-child) · [Original Shada listing](https://www.doctorwho.tv/stories/shada) · [BBC Studios editions](https://www.doctorwho.tv/news-and-features/season-17-announced-as-the-next-instalment-in-the-collection-blu-ray-range) · [SYFY release history](https://www.syfy.com/syfy-wire/remembering-blood-chrome-the-battlestar-galactica-prequel)

## Disagreement about provider identity

YTV’s original *Moonlight Sonata Murder Case* is #11. Crunchyroll’s two-part presentation starts at E11, and the 2021 remake starts at E1000. One title or numeral can refer to distinct subjects. Keep the exact source URLs and reconcile target granularity before publishing an episode mapping. When an independent resolver needs to read claims about the whole story, an edition, or a series, add a mapping contract with an explicit target kind. Return unresolved or ambiguous matches with their evidence when trusted claims conflict. A correction to one catalog’s claim leaves other publishers’ claims and existing discussion targets intact. [YTV original](https://www.ytv.co.jp/conan/archive/k19960408.html) · [Crunchyroll original presentation](https://www.crunchyroll.com/watch/GVWU0P54M/the-moonlight-sonata-murder-case-part-1) · [Crunchyroll remake](https://www.crunchyroll.com/watch/GZ7UV74V8/the-moonlight-sonata-murder-part-one)

## Collections, crossovers, and related media

*Children of Mars* belongs to *Short Treks* and appears as a bonus on the *Picard* Season 1 Blu-ray. *The Good, the Bart, and the Loki* can appear in both Simpsons and Marvel collections. Hasbro describes *Dino Fury* as the 28th Power Rangers season and credits *Ryusoulger* as its source. The original and reimagined *Battlestar Galactica* can share a franchise with distinct production identities. The *73 Yards* novelisation is a related work with its own formats. Start with navigation and source evidence. Add attributable collection, package, and adaptation relationships when other publishers need to author or exchange these links. Require evidence and an independent use case for genuine multiple primary series memberships before considering a replacement episode contract. Verify that collection membership, adaptation, and continuity each retain their own meaning when exported. [Star Trek package](https://www.startrek.com/news/star-trek-picards-debut-season-hits-bluray) · [Disney+ crossover](https://press.disneyplus.com/news/loki-simpsons-short-premieres-july-7) · [Hasbro adaptation](https://newsroom.hasbro.com/news-releases/news-release-details/power-rangers-dino-fury-premieres-feb-20th-nickelodeon) · [Paramount+ franchise guide](https://www.paramountplus.com/sneak-peak/how-to-watch-battlestar-galactica-on-paramount-plus/) · [Doctor Who novelisation](https://www.doctorwho.tv/news-and-features/read-an-exclusive-extract-from-the-73-yards-novelisation)

## Worked franchise fixtures

These examples exercise the draft `com.verylittlegravitas.media.collection` and `collectionMember` Lexicons against the television backfill. A curator publishes a collection and one membership record per occurrence. The membership points to the existing media AT URI and may assign it a display `position`. The repeated letters in the example DIDs are placeholders for the two curators (`a` and `c`) and the catalog (`b`). Use the publishing accounts’ actual DIDs when building records. [Candidate contract and tests](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/research/franchise-collections.md)

### Battlestar Galactica

Put the 1978 show and a reimagined collection under the franchise. In the reimagined collection, include the 2003 miniseries, the 2004 series, and a viewing order for the ten *Blood & Chrome* web installments. Each production keeps its own Season 1 where present. The web parts keep their prequel `seriesUri` and have no `seasonUri` in this catalog. A reference to the standalone TV recut returns `unsupported` in the candidate reader. An addressable film or edition and a typed relationship to the web parts would let a reader show both releases accurately. [Release research](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/research/fixture-battlestar-galactica.md)

```json
{
  "$type": "com.verylittlegravitas.media.collectionMember",
  "collectionUri": "at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/com.verylittlegravitas.media.collection/battlestar-reimagined",
  "memberUri": "at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/com.verylittlegravitas.media.series/battlestar-galactica-2003-miniseries",
  "position": 0
}
```

### Detective Conan / Case Closed

Group the 1996 *Moonlight Sonata Murder Case* with a nested collection for the two 2021 remake episodes. Expanding the story yields three distinct addresses in order, with original episode numbers 11, 1000, and 1001. All three point to the same series and have no assigned season. The nested collection preserves the two-part grouping. A reader would still need a typed remake relationship to explain the link between versions. In a separate example, YTV’s `#R172` is a remaster of episode 829. Keep both YTV archive links as evidence until a contract can express that edition and later airing. [YTV and regional numbering research](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/research/fixture-conan-and-simpsons.md)

```json
{
  "$type": "com.verylittlegravitas.media.collectionMember",
  "collectionUri": "at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/com.verylittlegravitas.media.collection/moonlight-sonata-2021",
  "memberUri": "at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/com.verylittlegravitas.media.episode/detective-conan-ytv-k20210306",
  "position": 0
}
```

### Power Rangers and Super Sentai

Keep *Dino Fury* in Power Rangers and *Kishiryu Sentai Ryusoulger* in Super Sentai. Put both local Season 1 records in a comparison watch list. Hasbro’s franchise-wide Season 28 is a scoped source label. A collection position controls only the order of this watch list. A typed adaptation claim would let other readers discover the relationship and its source. Likewise, put *Once & Always* in an anniversary collection while keeping the special’s original *Mighty Morphin Power Rangers* series reference and absent episode and season numbers. [Adaptation and reunion research](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/research/fixture-power-rangers.md)

```json
{
  "$type": "com.verylittlegravitas.media.collectionMember",
  "collectionUri": "at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/com.verylittlegravitas.media.collection/dino-fury-source-viewing",
  "memberUri": "at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/com.verylittlegravitas.media.season/power-rangers-dino-fury-season-1",
  "position": 0
}
```

### The Simpsons

Put *Treehouse of Horror XXXV* and *Simpsons Wicked This Way Comes* in the same horror anthology. They remain Season 36 episodes 5 and 7. A separate curator can add *The Good, the Bart, and the Loki* to Marvel crossovers while a Simpsons curator lists it under shorts. Both membership records use the same seasonless episode AT URI. Removing the Simpsons occurrence still leaves the Marvel link. Individual sketches within an anthology would need their own address and a part relationship to support sketch-level discussion. [Anthology and crossover research](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/research/fixture-conan-and-simpsons.md)

```json
{
  "$type": "com.verylittlegravitas.media.collectionMember",
  "collectionUri": "at://did:plc:cccccccccccccccccccccccc/com.verylittlegravitas.media.collection/marvel-crossovers",
  "memberUri": "at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/com.verylittlegravitas.media.episode/the-simpsons-disney-plus-3ffb8049-a23a-4251-b0f6-8a70386919e2",
  "position": 0
}
```

## Release precision and independent calendars

*73 Yards* has a timed BBC One broadcast and a separate Disney+ U.S. release. Apple announced calendar days for *Neuromancer*. Some independent calendar apps require `startsAt`, so the pilot labels midnight Eastern as an inferred start for those streaming premieres and keeps the announced day in its date-only feed. This is an early candidate for a shared release-event extension or companion record if independent readers need to filter inferred and reported times by provider and market without parsing prose. Keep the episode and event addresses, market, source, and supplied precision. Test that reported times, inferred times, and unknown dates stay distinct in export. [Published event behavior](/docs/events) · [Disney+ release listing](https://press.disneyplus.com/news/next-on-disney-plus-may-2024)

SNL’s 1975 premiere and its 2025 rebroadcast share an installment with separate airings. Broadcasters can also publish several installments on the same day, or list a shortened version under an existing installment. Separate the episode identity, edition, and broadcast event when resolving these links. [Worked research on live programmes, repeats, and cuts](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/research/episode-disambiguation.md)

## What to check on the next integrations

Track the first independent resolver and exporter against the cases above. The forecast holds if their first blocked operations involve reconstructing scoped placements, resolving a link to an aggregate, or reading a day-only release. If fixture data and projections satisfy those operations, defer the relevant contract. If an independently needed subject has no accurate address, start with an additive record. If interoperability requires changing the meaning of a required field, run both contract generations before enabling new writes.

For each attempted export, can both readers resolve the original AT URI and share URL? Can the new reader distinguish exact identity from part, edition, and adaptation relations? Can the importer preserve the publisher, edge author, source URL, and date precision? Report unsupported subjects and omitted relationships explicitly. Use identity crosswalks only where both addresses represent the same subject. Existing discussions and privately held watch history keep their subject references. [Export and migration checks](/docs/evolution) · [Television fixtures](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/research/television-edge-case-fixtures.md)
