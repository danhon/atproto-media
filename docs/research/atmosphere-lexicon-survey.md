# Which Atmosphere Lexicons should TV Club try next?

18 December 2026 · [Interoperability research index](README.md) · [Roadmap](../../ROADMAP.md#atproto-media-interoperability)

**Compare the video draft with our catalog first.** It addresses the same Shows and Episodes, and its author is still deciding how to represent them. For a feature trial, start with private calendar invitations. The community has already published a Space type for events and RSVPs. Neither experiment needs to delay Neuromancer.

We screened 68 topic titles on the three visible pages of the [Atmosphere Lexicon tag](https://discourse.atmosphere.community/tag/lexicon/29) (30, 30 and 8). We read selected threads and checked the video schemas and calendar declaration. The tag also includes tools and discussions. This survey excludes untagged proposals and does not establish adoption or interoperability between live clients.

## Video metadata

The [December 17 proposal](https://discourse.atmosphere.community/t/proposal-community-lexicon-media-video/1610) describes movies, shows and episodes. Its author labels the names preliminary and reports no committed adopters. Compare the [draft at 9bf6472][video] with our [Episode identity decision](../adr/0001-episode-records-are-portable-identifiers.md) before considering a reader.

**Check the IDs inside the files.** The repository name includes `media.video`. At this revision the shared definitions use `community.lexicon.media.video.defs`, while the Show and Episode records use `community.lexicon.media.show` and `community.lexicon.media.episode`. Validate the collection and record type explicitly. The validator accepted a mismatched `$type` when given the correct schema ID separately.

| Question | Video draft | ATProto Media |
| --- | --- | --- |
| What identifies the parent Show? | A [Show record][show] can stand alone. An [Episode][episode] embeds a Show object. The schema reference describes its shape. | Each [Episode](../../lexicons/episode.json) requires a series AT URI. |
| How are Seasons identified? | An integer on the Episode. There is no separate Season record in this revision. | A [Season](../../lexicons/season.json) has its own address. Episodes can link to it. |
| What if numbering is unknown? | Both numbers are required. Zero is allowed and Season 0 conventionally indicates specials. | Episode and Season numbers are optional. [Provider numbering](provider-numbering.md) can differ. |
| What can be matched? | Optional [external IDs][defs] for TMDB, TVDB and IMDb. An Episode title is optional. | Required Episode title and separate publisher-attributed [mapping claims](../../lexicons/mapping.json). |
| When was it released? | `createdAt` dates the catalog record or snapshot. | A [release event](episode-event-interoperability.md) describes when people can watch. |

### Local validation

We loaded the pinned [definitions][defs] and [Episode schema][episode] into `@atproto/lexicon` 0.7.24. We called `Lexicons.validate` with the Episode NSID and six variations of this fictional example, including the original.

```json
{
  "$type": "community.lexicon.media.episode",
  "show": {"title": "Signal House", "createdAt": "2026-12-18T12:00:00Z"},
  "season": 1,
  "number": 1,
  "createdAt": "2026-12-18T12:00:00Z"
}
```

| Trial | Result |
| --- | --- |
| As shown, without an Episode title | Accepted |
| Replace the Show object with `at://did:web:catalog.example/com.verylittlegravitas.media.series/signal` | Rejected |
| Omit `number` | Rejected |
| Set both numbers to zero | Accepted |
| Add `show.ids.tmdb` with 111, then separately with 222 | Both accepted |

Two same-title Shows can have different IDs and identical coordinates. A reader must verify which Show the publisher means. Never invent an Episode title, substitute zero for missing numbering or turn a record timestamp into an air date.

**Next experiment.** Compare the same fictional double premiere across this draft, [TitleGraph](titlegraph-compatibility.md) and our catalog. Include a special, conflicting numbering, a renamed Show and two Shows with the same title. Verify that correcting a number keeps the original Episode address and both clubs’ Topics intact. Leave ambiguous imports unresolved. Ask the author whether optional Show and Season AT URIs could accompany the embedded metadata.

## Private calendars

The [November 16 announcement](https://discourse.atmosphere.community/t/should-calendar-apps-share-a-space-type/1445/9) reports the shared calendar Space shipped. The [published declaration][calendar] we checked is `community.lexicon.calendar.collection`, a Space with key `any` containing `community.lexicon.calendar.event` and `community.lexicon.calendar.rsvp`.

**Try a private watch party in two clients.** Give two clubs separate screenings of the same public Episode. Invite a fictional guest to just one. Have them respond from another calendar app, change the screening time and verify the response still belongs to that screening. Check an uninvited account and repeat after removal with both an existing and a fresh client. Record any continuing access. The Space declaration alone makes no guarantee about this behavior.

Keep invitations, guest lists, responses and private links out of the public schedule. Moving or cancelling a screening must preserve the [public Episode link](../adr/0004-public-launch-links.md), release event and calendar UID. An RSVP supplies no evidence of viewing or discussion access.

## Other proposals worth following

| Lead and evidence | Recommendation |
| --- | --- |
| [Library Lexicon](https://discourse.atmosphere.community/t/a-shared-library-record-for-games-books-movies-and-more/1617) · December 18 proposal | Try the [read-only Show picker](library-lexicon.md). Offer skipped Episodes as feedback on aggregate progress and ask how private libraries should work. |
| [General ratings](https://discourse.atmosphere.community/t/a-general-purpose-ratings-lexicon/1265/15) · revised draft and [demo announcement](https://discourse.atmosphere.community/t/1265/16) | Before choosing a [rating format](../episode-ratings-and-emoji-reactions.md), test one private whole-star Episode rating across clients. Verify the subject, question, scale and audience. Leave unknown scales and Show ratings unconverted. |
| [Typed links RFC](https://discourse.atmosphere.community/t/1459) and [AT URI deep links](https://discourse.atmosphere.community/t/861) · proposals | Compare a publisher’s link with an alternative viewer’s URL for the same public Episode. Preserve publisher attribution and exclude private Reply addresses. |
| [Mode](https://discourse.atmosphere.community/t/theming-atproto/962/6) and [DesignTXT](https://discourse.atmosphere.community/t/960/5) · authors report publication | Follow the [skin research](tv-club-skinning.md) and try importing a Mode theme first. Compare DesignTXT for token exchange. Keep Standard appearance available to each member. |
| [Governed Crossing](https://discourse.atmosphere.community/t/1287/2) · draft with an example of data movement | Study how intent and completion are recorded. The example cannot establish that access ended or detect a departure and return during an outage. Retain the [Groups and Spaces requirements](../drafts/groups-and-spaces-requirements.md). |
| [Audio metadata](https://discourse.atmosphere.community/t/proposal-community-lexicon-media-audio/1596) · proposal | Revisit recordings and transcripts if companion audio becomes a product goal. |

[video]: https://tangled.org/awildfaerie.com/community.lexicon.media.video/commit/9bf6472fd5ca669860b48508aaefb6134f888db4
[show]: https://tangled.org/awildfaerie.com/community.lexicon.media.video/blob/9bf6472fd5ca669860b48508aaefb6134f888db4/show.json
[episode]: https://tangled.org/awildfaerie.com/community.lexicon.media.video/blob/9bf6472fd5ca669860b48508aaefb6134f888db4/episode.json
[defs]: https://tangled.org/awildfaerie.com/community.lexicon.media.video/blob/9bf6472fd5ca669860b48508aaefb6134f888db4/defs.json
[calendar]: https://eurosky.social/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Amtr7qrqtcyseedx3jyr5o7db&collection=com.atproto.lexicon.schema&rkey=community.lexicon.calendar.collection&cid=bafyreigeoiku7kfx4i5mav42mz2zn5uv7kh6xihhwxiihy3xp3prqdmiom
