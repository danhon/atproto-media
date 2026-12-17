# Record contract · Draft 1

This is an experimental profile for disposable test environments. The [Lexicon snapshots](lexicons/) travel with the brief. Do not publish schemas into another party’s namespace. Configure test providers to resolve the supplied versions. If a provider requires different test NSIDs, document a consistent reversible mapping for the evaluator and independent reader. Do not silently substitute a production schema.

Use the [Atmosphere Groups beta at 6bb0f3a](https://tangled.org/atmospheregroups.org/spec/blob/6bb0f3a81381722e627432a0d3473cc12e31f0a1/spec.md), [AT Protocol OAuth](https://atproto.com/specs/oauth), [Lexicon](https://atproto.com/specs/lexicon) and [permissioned data proposal](https://github.com/bluesky-social/proposals/tree/main/0016-permissioned-data). One possible test provider is [group-host 0.15.0](https://github.com/bluesky-social/group-host/tree/538c4f5cf3e0977852679e29f6ca2b3e53e52b13). Its [creation and sign-in rules](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/signing-in.md) include client registration restrictions and an approver extension. Pin the versions you exercise. Describe dependencies on provider-specific behavior and gaps separately from Group-standard behavior.

## Identity and addresses

All short media names below have the prefix `com.verylittlegravitas.media.`. Use account DIDs as principals. Resolve handles before confirmation. Never key a club, person, episode, release or Thread by its display name.

| Record or Space | Owner and address | Contract |
| --- | --- | --- |
| `series`, `season`, `episode` | Catalog publisher’s public repository | [Series](lexicons/series.json), [Season](lexicons/season.json), [Episode](lexicons/episode.json). Each Episode in the fixture references both its series and its season. Verify both paths agree. |
| Release | Public publisher, `community.lexicon.calendar.event` | One event URI per release, one canonical Episode per referenced event. Multiple releases can concern one Episode. Use the fixture’s projection of the selected event. |
| `clubspace` | Group DID, distinct stable key per club | [Candidate extension](lexicons/clubspace.json). One native `org.atgrp.policy` discussion Space. Retains the earlier cover collection declaration for compatibility. Do not write covers here. |
| `clubprofile` | Group repository in that Space, key `self` | [Candidate profile](lexicons/clubprofile.json). Name, welcome, series and season AT URIs, ordered list of distinct Topic keys and optional members’ cover reference containing the full record address and approved record CID. |
| `clubtopic` | Group repository in that Space, one key per Topic | [Candidate Topic](lexicons/clubtopic.json). Every Topic supports Threads. The key is the `topic` value on each Post in it. |
| `clubpost` | Personal author repository in that Space, fresh TID | [Post](lexicons/clubpost.json). A member cannot publish club settings by writing a competing record. |
| `clubart` and `clubcover` | Group repository in a [separate artwork Space](lexicons/clubart.json) with the same key as the discussion Space | [Cover](lexicons/clubcover.json). Only approved members’ art. Separate read permission. A change to image or description creates a fresh UUID both as key and `version`. |
| `clubpubliccover` | Group’s public repository, independent fresh UUID | [Public copy](lexicons/clubpubliccover.json). Only on explicit approval for a link-visible club. Include no private source address or audience list. |
| `watchspace` and `watch` | Viewer DID, [Personal Space](lexicons/watchspace.json) key `self` | [Watch mark](lexicons/watch.json). Key is lowercase hex SHA-256 of the UTF-8 canonical Episode AT URI. Value has `episode` and `watchedAt`. Repeated marking preserves the first timestamp. |

```text
Public record    at://{publisherDID}/{collectionNSID}/{recordKey}
Discussion       at:space/{groupDID}/com.verylittlegravitas.media.clubspace/{clubKey}
Space record     {spaceAddress}/{authorDID}/{collectionNSID}/{recordKey}
Artwork          at:space/{groupDID}/com.verylittlegravitas.media.clubart/{clubKey}
Personal marks   at:space/{viewerDID}/com.verylittlegravitas.media.watchspace/self
```

For example, if the Group is `did:web:lantern.example.test`, the following is a full address for its first Episode Topic. The Group DID occurs twice because the Group governs the Space and wrote this record.

```text
at:space/did:web:lantern.example.test/com.verylittlegravitas.media.clubspace/friday/did:web:lantern.example.test/com.verylittlegravitas.media.clubtopic/episode-1
```

## Assemble an independent reading view

1. Start with the full discussion Space address supplied privately. Establish fresh personal access under its Group’s native policy. Check authority, type and key. Do not assume the Group index is exhaustive. A reader should need neither a TV Club cookie nor a private TV Club endpoint.
2. Read only the Group’s `clubprofile/self` in the discussion Space. Resolve each ordered key against the Group’s `clubtopic` records there. Include Topics with zero Posts. Reject duplicates, wrong owners, out-of-Space references and contradictions. Report missing records as incomplete and do not infer a policy from a title. Keep an unpublished partial schedule inaccessible during setup.
3. The first Topic is spoiler-free Introductions with `allowedEpisodes: []`. It omits episode and release fields. Each following Topic has one distinct `episode`, its selected `release` event AT URI and `releaseDay` in YYYY-MM-DD form. Its `allowedEpisodes` contains the complete ordered prefix through that Episode. No other media are allowed as spoilers. Use a safe heading plus the human-readable `spoilerPolicy`. Machine-readable and human-readable boundaries must agree. Unknown coverage never clears a warning.
4. Verify the Episode belongs to the selected series and season and that the selected event is for that Episode. Preserve keys, URIs and existing conversations through catalog corrections. Use the event’s sourced calendar day. Do not invent a time or merge simultaneous releases. Reconcile discrepancies before republishing. Flag unresolved conflicting inputs.
5. Read discoverable, authorized writers’ `clubpost` records from their PDSes. Validate schema, authorship, Topic and links. Display each address once. Distinguish missing writer data from an empty Topic. A standalone Post has neither `root` nor `parent`. Only it may have a `subject`. A Reply contains both full addresses with the same opening Thread. Reject cycles and known cross-boundary records. Do not suppress an otherwise verified Reply solely because its parent later became inaccessible.
6. If supplied, the `cover.uri` address must match this Group as both authority and author, the paired `clubart` Space and `clubcover` collection. At approval, store the CID of the entire approved cover record as `cover.cid` alongside its URI. Verify current permission, the CID of the retrieved record against that pin, the exact version, media type, size and blob identity before displaying either image or alt text. The blob CID alone cannot authenticate the description. Missing or mismatched art gets a neutral fallback until a newly approved reference is available. A matching CID establishes content equality only. It cannot prove a record was never deleted and recreated. Never request a public copy as a fallback for private material.
7. Independently obtain the viewer’s own optional Personal Space grant for watch state. Never derive another person’s viewing status from the network, responses or private club roles. Local report and hide decisions are not shared records. The second reader may display a Post hidden only in TV Club.

## Candidate representation

The record examples omit transport envelopes. The profile’s Topic list is complete for a fictional one-Episode mini-series. On the ten-Episode fixture it must contain eleven keys.

```json
{
  "$type": "com.verylittlegravitas.media.clubprofile",
  "name": "Night Owls",
  "welcome": "Watch when you like. Discuss the ending in its own Topic.",
  "series": "at://did:web:catalog.example.test/com.verylittlegravitas.media.series/one",
  "season": "at://did:web:catalog.example.test/com.verylittlegravitas.media.season/one-s1",
  "topics": ["introductions", "episode-1"]
}
```

```json
{
  "$type": "com.verylittlegravitas.media.clubtopic",
  "title": "Episode 1",
  "spoilerPolicy": "May discuss Episode 1 only.",
  "episode": "at://did:web:catalog.example.test/com.verylittlegravitas.media.episode/one-s1-slot-1",
  "release": "at://did:web:catalog.example.test/community.lexicon.calendar.event/3n3v4k34hzd6b",
  "releaseDay": "2027-01-22",
  "allowedEpisodes": ["at://did:web:catalog.example.test/com.verylittlegravitas.media.episode/one-s1-slot-1"]
}
```

## What a provider must demonstrate

- The Group can operate a club from a cooperating host with an eligible founder, private setup, real person-bound authorization and in-app role assignment. Document any app registration needed before a Group DID exists. Discover and verify the intended Group before granting access. An app-wide grant to a whole Group cannot by itself establish club-scoped delegation.
- Verify effective rights after combining default, assigned and any imported grants. Native Group roles may be reused across Spaces. Verify club-specific boundaries at setup and mutation. Test reader, personal writer, subject of a report and administrator separately. Handle unverified state by withholding the affected operation.
- Require host support for concurrent writes, ordered departure evidence, a cross-client rejoin block and conditional deletion of a specific record incarnation. Do not implement an unsafe approximation. Demonstrate the safe failure path separately if the host lacks one of these capabilities.
- A second reader must distinguish an unpublished or invalid club from a functioning one without private app state. The Group can restrict setup access and publish the complete profile last. Do not assume atomic publication across repositories. Reconcile partial states and verify audience before disclosing content.
