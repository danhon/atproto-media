# Television credits across catalogs

14 December 2026 · Research for a future credit Lexicon

**Keep credits in separate records.** A catalog can add or correct a credit without changing the [episode identity](../adr/0001-episode-records-are-portable-identifiers.md) that a discussion uses. The twelve proposed Neuromancer records stay as they are. The fields below are a proposal.

One credit says that a publisher credits one person, group or organization with one job on a particular series, season or episode. Qualify it by version when the source does. A performer can play several characters in one job.

- [Apple’s Neuromancer announcement](https://www.apple.com/tv-pr/news/2026/07/apple-tvs-highly-anticipated-cyberpunk-series-neuromancer-hacks-into-san-diego-comic-con-with-first-ever-teaser/) supports five claims for JD Dillard. Two belong to the series, as co-creator and executive producer. Three director credits belong to episodes 1, 2 and 3 individually. Leave episodes 4–10 open. The announcement gives no billing positions.
- [73 Yards](https://www.doctorwho.tv/stories/73-yards) credits Russell T Davies as both writer and executive producer. It also names Vicki Delow as producer and Dylan Holmes Williams as director. Deduplicating by name and episode would lose a job.

## Where each fact belongs

Arrows point to the referenced record. Dashed arrows are optional. Credit and Person are proposals. Each credit chooses exactly one subject.

```mermaid
flowchart BT
  E[Episode] -->|seriesUri| S[Show · series]
  E -. seasonUri .-> T[Season]
  T -->|seriesUri| S
  C["Credit · one attribution<br/>role · creditedAs · evidence"] -->|subjectUri| D{One of}
  D --> E
  D --> T
  D --> S
  C -. contributorUri .-> P["Person · shared identity<br/>display name · identifiers"]
  classDef proposed stroke-dasharray:5 4
  class C,P proposed
```

An [episode](../../lexicons/episode.json) can point to a show even when the publisher has no season record. If both paths exist, [they must agree](../../src/catalog-contract.mjs). To list the episodes of a show, index episodes by `seriesUri`. To list credits for one episode, index credit records by `subjectUri`. A client can separately show series and season credits under their own headings. Neither lookup requires editing the parent.

| Unit | What belongs here | Example change |
| --- | --- | --- |
| **Person** | A catalog’s reusable identification of a human, with a display name and supported identifiers. Give organizations and groups their own identities if needed. | Correct the identity link on a credit without rewriting the name printed on screen. Two people with the same name stay separate. |
| **Job** | An open vocabulary of functions such as director or executive producer. Store the function on the credit. A role can later link to a shared definition if independent clients need translations or crosswalks. | Preserve “Directed by” as supplied while indexing it under director. Keep “Story by” and “Teleplay by” distinct even if both appear under writing in a client. |
| **Credit** | One publisher’s sourced attribution of one function to one credited party on one subject, qualified by the version it covers. Keep the exact credit line, credited name and source here. | A person who directs three episodes and writes one of them gets four credits. All four can reference the same person. |
| **Portrayal** | The character or characters a performer plays in that performance. | A performer playing twins can have two character names on one credit. A different performer in a dubbed version gets a separate credit with the audio language. |
| **Billing** | How credits appear together in a particular list, language or market. | Preserve shared lines and order. A translated label or different billing position alone adds no job. If independent ordered lists need their own provenance, model each list separately with references to its credits. |

**A credit can stand alone.** Start with the credited name even if the identity is unknown. Add an optional `contributorUri` only after disambiguation. If the source names a writing team as a unit, credit that team. If it explicitly names two writers together, give each an attribution and preserve the shared line and order. Never infer a team member’s participation from membership alone.

**Count claims separately from work.** Two catalogs may independently report the same director. Keep both records attributable and group them for display only with adequate identity and scope evidence. One publisher can add corroborating evidence to an existing claim. A credit records what the source says, which may differ from who actually did the work. Treat announced credits as provisional when displaying them alongside final screen credits.

**Do not use the fields as a unique key.** One actor can receive separately billed performances in the same episode. A person may also be identified after publication. Keep distinct source entries distinguishable and use an opaque key for corrections. Replacing one contributor with an unrelated one calls for retracting the mistaken attribution and issuing a new claim.

## How existing vocabularies represent a credit

The [W3C pattern for qualified relations](https://www.w3.org/TR/swbp-n-aryRelations/) gives the relationship its own resource. This gives us a place to put the character, credited name, order and evidence without making any of them permanent attributes of the person.

| Vocabulary | How to map a credit |
| --- | --- |
| [EBUCorePlus, Tech 3397 v2](https://tech.ebu.ch/files/live/sites/tech/files/shared/tech/tech3397.pdf#page=13) | The closest broadcast RDF model. An Involvement connects content to an agent and can describe the role with a SKOS concept. Keep the original job label alongside a normalized role. |
| [BBC Programmes ontology 1.1](https://iptc.org/thirdparty/bbc-ontologies/po.html) | The historical vocabulary has direct links such as `po:director`, `po:producer` and `po:executive_producer`. Export distinct jobs. A direct link alone loses ordering and evidence. |
| [Schema.org TVEpisode](https://schema.org/TVEpisode) and [PerformanceRole](https://schema.org/PerformanceRole) | For JSON-LD, link an episode through `actor` to a PerformanceRole, then through `actor` to a Person. Put `characterName` on the role. Use [TVSeason](https://schema.org/TVSeason) for a seasonal credit. |
| [Wikidata cast member](https://www.wikidata.org/wiki/Property:P161) | Qualify the statement with a character entity (P453) or a character name (P4633). Preserve [voice actor](https://www.wikidata.org/wiki/Property:P725) as a distinct job. A matching name alone cannot identify a person. |
| [PBCore contributor](https://pbcore.org/elements/pbcorecontributor) | This XML model lets one contributor have several [roles and portrayals](https://pbcore.org/elements/contributorrole). Split jobs on import, preserving their shared attribution. |

## What television partners deliver

A producer can supply a series regular once, list a guest for one episode and credit a different performer for a particular dub. Keep each credit attached to the item and language version the source identifies. A series credit alone cannot establish an episode appearance.

| Delivery specification | Series | Season | Episode |
| --- | --- | --- | --- |
| [Apple UMC Catalog 3.6.9](https://help.apple.com/itc/tvpumcspecifications/en.lproj/static.html), item schema | Regular cast and crew | Seasonal cast and crew | Episode-specific cast and crew |
| Apple TV Channels and Apple Video Partner Program, same document, Partner Requirements Addendum | `credit` required | `credit` required | `credit` required |
| [Prime Video MovieLabs MEC 2.9](https://videocentral.amazon.com/support/title-metadata-movielabs-mec-xml), field tables | Omit `People`. Amazon discards it. | `People`, `Name/DisplayName`, `Job` and `JobFunction` required | `People` and `Name/DisplayName` required. Amazon classifies both job fields as enhanced. |

**Apple.** The base schema makes `credit` optional and repeatable. Each entry needs a `role` and a `name`. Apple recommends including a director or leading actor. Roles distinguish `guest`, `guest_star`, `voice` and `self`. Optional `order` captures billing sequence, with feed order as fallback. Each optional `character` needs a `characterName`. Both person and character names can repeat by locale. Separately, [Transactional TV 5.3.10](https://help.apple.com/itc/tvspec/en.lproj/static.html) allows an episode music cue sheet. Each supplied cue requires artist information and a songwriter or composer credit.

**Prime Video.** Amazon’s [metadata overview](https://videocentral.amazon.com/support/title-metadata/title-metadata-overview) labels episode People enhanced, while the XML table requires them. The general TV rules call for at least one job function, accept Director, Producer, Actor, Writer and Creator, and cap each title at 100 entries. Confirm the delivery profile before export. Send the full cast and crew list on updates.

**Netflix dubbing.** The [Dub Talent List](https://partnerhelp.netflixstudios.com/hc/en-us/articles/360036941673-Dub-Talent-List-User-Guide) groups studio information by season and crew, primary cast and additional cast by episode. Submission requires a studio name and at least one localized Cast entry. Additional Cast takes names only. Characters can retain English names when subtitles and dubbing do. Entry order determines playback credits.

**BBC listings.** The [BBC editorial metadata guide v4, §§1.1 and 2.14](https://downloads.bbc.co.uk/radio/supportsite/BBC_Programme_Metadata_Guide.pdf) requires a billing form per programme. It separates cast, production and technical credits from the synopsis. It gives no minimum number of named contributors.

**MovieLabs.** [Common Metadata 2.26, §4.1.4](https://docs.movielabs.com/mddocs/Common_Metadata_v2.26.pdf#page=86) groups several jobs under one person. It separates job function from localized display text, supports several characters and distinguishes top billing from numerical order. Billing positions can have gaps and vary by region. Keep those distinctions even when a recipient accepts fewer fields.

## Existing AT Protocol records

[TitleGraph’s creditItem](https://github.com/titlegraph/standard/blob/d530c4b87dd4425464e19f710444094a31b3982e/lexicons/org/titlegraph/catalog/core.json) embeds credits in `metadata.credits`. Import each item at its original level. Map the required name to `creditedAs`, retain the supplied role and turn a single character into a one-item list. Keep optional order, DID and identifiers with their source system. A contributor needs no AT Protocol account. The record publisher’s DID identifies who made the claim.

In a local fixture with credits on all three levels, [our reader](../../src/titlegraph.mjs) rejected missing roles but returned the same description with or without valid credits. Extract them before that projection. When exporting back, report any additional characters, locales or other qualifiers that cannot round-trip.

## Proposed record

This fictional example uses a stable [AT URI](https://atproto.com/specs/at-uri-scheme) for the subject. The credit gets its own opaque record key so correcting a spelling or billing order preserves the credit’s address.

```json
{
  "$type": "com.verylittlegravitas.media.credit",
  "subjectUri": "at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/com.verylittlegravitas.media.episode/example-1",
  "creditedAs": "Kit Example",
  "role": "actor",
  "roleLabel": "Guest star",
  "characters": [{"name": "The Guide"}, {"name": "The Caller"}],
  "billing": {"order": 3, "basis": "on-screen", "territory": "GB"},
  "sourceUrl": "https://example.org/episode-1/credits"
}
```

Require a subject, credited name, job and source. Allow unfamiliar jobs. Preserve the source wording and distinguish the language of a display name from the audio language of a dub. Omit unknown order. Record feed sequence separately from explicit billing. Publish only public evidence and keep spoiler-sensitive credits out of previews.

Before proposing a [Lexicon release](../../public/docs/evolution.md), test multiple jobs, multiple characters, a dubbed performance, a seasonal credit, an unknown job and a correction with two independent readers. Verify that topic references still resolve unchanged. Make each partner export report unsupported jobs and missing required fields before delivery. Never silently convert an executive producer into a producer or fill gaps from a parent record.
