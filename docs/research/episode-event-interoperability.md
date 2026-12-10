# Calendar events for individual TV episodes

Research spike · 2026-12-04

Use `community.lexicon.calendar.event` for individual episode broadcasts and announced releases. Include `startsAt` for a verified start instant. For a day-precision release, include the announced date in the event description, omit `startsAt`, and retain the machine-readable day in the episode schedule JSON and iCalendar. Link the public episode page and include the catalog episode AT URI when available. An episode can have several occurrences across channels, regions, and platforms. [Episode identity decision](../adr/0001-episode-records-are-portable-identifiers.md) · [Current event schema][event] · [Neuromancer schedule][apple-press]

## Published calendar contract

On December 4, the TXT record at `_lexicon.calendar.lexicon.community` returned `did:plc:mtr7qrqtcyseedx3jyr5o7db` (`@lexicons.lexicon.community`). Its DID document named `https://eurosky.social` as its PDS. A direct `com.atproto.repo.getRecord` fetch returned the schema at `at://did:plc:mtr7qrqtcyseedx3jyr5o7db/com.atproto.lexicon.schema/community.lexicon.calendar.event`, with record CID `bafyreigqh6tvhgfifv647ns2jck3gwe6hvmqsehbow7zuhoviwle2esysm`. Lexicon Community develops the source on Tangled. [DNS answer][dns] · [DID document][did] · [Published record][event] · [Canonical source][source] · [Authority’s resolution guide][resolution]

| Field or behavior | Published contract |
|---|---|
| Record type and key | `$type` is `community.lexicon.calendar.event`. The collection uses a `tid` record key. Generate a TID for each occurrence and reuse its key when republishing corrections to that occurrence. [Published record][event] · [Record keys](https://atproto.com/specs/record-key) |
| Required fields | `name` is a string and `createdAt` is the record creator’s declared datetime. [Published record][event] |
| Time | `startsAt` and `endsAt` are each optional datetimes. A supplied value requires a date, time through seconds, and a UTC designator or numeric offset. The schema has no named time zone, date-only, or all-day field. [Published record][event] · [Datetime format][datetime] |
| Links | `uris` contains objects with a required `uri` in generic URI format and optional display `name`. Both an HTTPS evidence URL and a DID-based episode AT URI fit. These are generic links, so the schema supplies no link role, typed episode subject, provenance field, or CID-backed episode reference. [Published record][event] · [URI format][uri-format] |
| Online location and mode | `locations` is an open union array with a URI variant tagged `$type: "community.lexicon.calendar.event#uri"` and four physical location variants. Use that URI variant for a verified online place to watch a specific live airing. `mode` describes attendance. Its known values are `#virtual`, `#inperson` (default), and `#hybrid`, each prefixed by the full event NSID. Linear broadcast has no named mode. For a linear-only listing, leave `mode` absent and make the channel explicit in the name. An independent client may still apply the in-person default. [Published record][event] · [Union encoding][lexicon] |
| Status | The fully qualified known values end in `#scheduled` (default), `#planned`, `#postponed`, `#rescheduled`, and `#cancelled`. Status and mode use extensible `knownValues`. The event schema has no completion or streaming-availability status. [Published record][event] · [Lexicon string types][lexicon] |
| Other optional fields | `description`, `media` (up to 16 image entries), and `rsvpExpected` (boolean). The separate `community.lexicon.calendar.rsvp` record uses a TID and requires `status` and `subject`, a `com.atproto.repo.strongRef` with the event URI and CID. A broadcast listing can set `rsvpExpected` to `false` without generating any RSVP records. [Published event record][event] · [Published RSVP record][rsvp] |

## Episode evidence

**Doctor Who, Season 1, Episode 4, “73 Yards.”** BBC One London’s schedule lists a start of `2024-05-25T18:50:00+01:00`, 18:50 BST or 17:50 UTC. Its Programme API reports the same `first_broadcast_date` and identifies `m001zpzs` as the `episode`, `m001z8c2` as the `series` for Season 1, and `p0gglvqn` as the `brand`. The episode’s original playable version has its own PID, `m001zpzr`. The BBC One schedule lists the next programme at 19:35 BST, which establishes the next scheduled slot. The sample omits `endsAt` because the BBC Programme record gives version runtime separately and provides no broadcast end timestamp. BBC Three and BBC Two repeats on the Programme page are other occurrences of `m001zpzs`. [BBC One London schedule][bbc-schedule] · [BBC Programme broadcasts][bbc-programme] · [BBC Programme JSON][bbc-json]

Illustrative event body with a placeholder catalog DID and an example record creation time. The second and third links provide programme and schedule evidence.

```json
{
  "$type": "community.lexicon.calendar.event",
  "name": "Doctor Who: 73 Yards on BBC One London",
  "createdAt": "2026-12-04T12:00:00Z",
  "startsAt": "2024-05-25T18:50:00+01:00",
  "rsvpExpected": false,
  "uris": [
    {
      "name": "Catalog episode",
      "uri": "at://did:example:catalog/com.verylittlegravitas.media.episode/doctor-who-2024-73-yards"
    },
    {
      "name": "BBC Programme",
      "uri": "https://www.bbc.co.uk/programmes/m001zpzs"
    },
    {
      "name": "BBC One London schedule",
      "uri": "https://www.bbc.co.uk/schedules/p00fzl6p/2024/05/25"
    }
  ]
}
```

Disney+ lists “73 Yards” in its U.S. streaming schedule on May 24, 2024. That episode listing supplies day precision. It supports a separate release event on the same episode page alongside the BBC One airing. [Disney+ U.S. May 2024 schedule][disney-schedule]

**Neuromancer.** Apple announces ten episodes globally on Apple TV, two on January 22, 2027, then one each Friday through March 19. The announcement, press catalog, and Apple TV show page give calendar dates without a clock time or time zone. Each episode page can show its own release event with a description giving the date and stating that the release time is unspecified. A date string in `startsAt` fails validation, so leave that field absent and retain machine-readable dates in the public schedule JSON and its iCalendar `DATE` values. Use the episode’s public landing page as the browser link and treat Apple’s show-level URL as the current watch destination. Add `startsAt` to the same release record if Apple supplies an episode-level start instant. [Apple’s announcement][apple-press] · [Apple press catalog][apple-catalog] · [Apple TV show page][apple-watch] · [Existing club schedule](../../public/docs/club.md) · [iCalendar dates](https://www.rfc-editor.org/rfc/rfc5545#section-3.3.4)

A timed release with `startsAt` and no `endsAt` is schema-valid and marks a release instant with an unspecified end. The event record cannot distinguish an unknown end from open-ended streaming rights. Keep ongoing availability, region, service, and watch URLs in provider evidence. Use a separate event for each timed occurrence worth surfacing. [Published record][event] · [Episode identity decision](../adr/0001-episode-records-are-portable-identifiers.md)

## Event app behavior

| App | Public event page | Treatment of a release with no clock time |
|---|---|---|
| Smoke Signal | `https://smokesignal.events/<publisher-did>/<event-rkey>` for an indexed event. The route reconstructs the `community.lexicon.calendar.event` AT URI and reads the app’s index. Named `uris` become links on the event page. Smoke Signal is read-only. [Router][smoke-router] · [Record lookup][smoke-route] · [Link template][smoke-template] | A detail page can render with “No start time set.” The upcoming view requires a future start or end, and a missing start disables iCalendar export. [Detail template][smoke-template] · [Upcoming query][smoke-upcoming] · [iCalendar handler][smoke-ics] |
| atmo.rsvp | `https://atmo.rsvp/p/<publisher-did>/e/<event-rkey>`. The app supports the community event and RSVP records and has date-based feeds. [App README][atmo-readme] · [Canonical URL helper][atmo-flatten] · [Public feed query][atmo-feed] | Its reader discards a record without `startsAt`, and the public detail route returns 404. [Record reader][atmo-flatten] · [Public page loader][atmo-detail] |

The Lexicon Community’s January 2027 meeting already resolves in both apps under the same publisher DID and event TID. Both live pages returned HTTP 200. This confirms both route conventions for an indexed, timed event. A derivable URL gives the expected address and app indexing still needs to be checked for the published episode record. Put a named public HTTPS episode page link in `uris` alongside the AT URI so a browser can open the episode from an app’s link list. For date-only releases, use the episode pages and public date exports for calendar discovery because the two apps have the limitations above. [Same event in Smoke Signal][smoke-live] · [Same event in atmo.rsvp][atmo-live]

## Publication and episode lookup

- The record’s repository DID identifies the ATProto publisher. BBC and Apple supply the schedule evidence. An independent catalog can publish an attributed schedule claim under its own DID, linking the provider evidence. A signature authenticates the repository’s publication. First-party attribution requires independent verification of the publisher’s identity and its relationship to the provider. [Repository signing](https://atproto.com/specs/repository#repository-commit) · [Lexicon Community’s publication guide][resolution]
- Use the full event AT URI to identify the occurrence assertion from its publisher. On imports, retain the provider and service, source evidence, and assigned TID so a retry or correction updates the existing claim. A consumer that loads events from selected publishing DIDs can index verified catalog episode links by exact DID-based AT URI. The community `searchEvents` query supports text, repository, and location filters. It supplies no episode filter. [AT URI specification](https://atproto.com/specs/at-uri-scheme) · [Published event record][event] · [Published event search](https://lexicon.garden/nsid/community.lexicon.calendar.searchEvents)
- The standard URI field is sufficient for a first pilot using a documented episode-link convention. If independent consumers need a typed lookup, an optional companion record could carry the episode URI, event URI, and source attribution. Calendar entries carry only public episode and broadcast evidence. The episode’s discussion directory continues to enforce each source’s visibility. [Record keys and sidecars](https://atproto.com/specs/record-key) · [Visibility decision](../adr/0002-directory-entries-preserve-source-visibility.md)

The Bluesky Lexicon validator accepted the sample against the directly fetched schema, including the generic `at://` link and the omitted `endsAt`. It also accepted omission of `startsAt` and rejected a date-only string and `null`. The calendar app check used an existing public event. The episode example was validated locally. [Published event record][event] · [Bluesky Lexicon validator](https://github.com/bluesky-social/atproto/tree/main/packages/lexicon)

[event]: https://eurosky.social/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Amtr7qrqtcyseedx3jyr5o7db&collection=com.atproto.lexicon.schema&rkey=community.lexicon.calendar.event
[rsvp]: https://eurosky.social/xrpc/com.atproto.repo.getRecord?repo=did%3Aplc%3Amtr7qrqtcyseedx3jyr5o7db&collection=com.atproto.lexicon.schema&rkey=community.lexicon.calendar.rsvp
[dns]: https://dns.google/resolve?name=_lexicon.calendar.lexicon.community&type=TXT
[did]: https://plc.directory/did:plc:mtr7qrqtcyseedx3jyr5o7db
[source]: https://tangled.org/lexicon.community/lexicons/blob/31bae0e0da02f5cbf8bb65704761b7f80e1593b5/community/lexicon/calendar/event.json
[resolution]: https://blog.lexicon.community/a/3mrnjw6qzzq23-publishing-and-resolution
[lexicon]: https://atproto.com/specs/lexicon
[datetime]: https://atproto.com/specs/lexicon#datetime
[uri-format]: https://atproto.com/specs/lexicon#uri
[bbc-schedule]: https://www.bbc.co.uk/schedules/p00fzl6p/2024/05/25
[bbc-programme]: https://www.bbc.co.uk/programmes/m001zpzs#broadcasts
[bbc-json]: https://www.bbc.co.uk/programmes/m001zpzs.json
[disney-schedule]: https://press.disneyplus.com/news/next-on-disney-plus-may-2024
[apple-press]: https://www.apple.com/tv-pr/news/2026/07/apple-tvs-highly-anticipated-cyberpunk-series-neuromancer-hacks-into-san-diego-comic-con-with-first-ever-teaser/
[apple-catalog]: https://www.apple.com/tv-pr/originals/neuromancer/
[apple-watch]: https://tv.apple.com/us/show/neuromancer/umc.cmc.ym2z4w07kwsi1wywwxtyckr
[smoke-router]: https://tangled.org/smokesignal.events/smokesignal/blob/49366f7b05b90394e2af5fa5199a45a2130c2b05/src/http/server.rs#L171-L196
[smoke-route]: https://tangled.org/smokesignal.events/smokesignal/blob/49366f7b05b90394e2af5fa5199a45a2130c2b05/src/http/handle_view_event.rs#L110-L145
[smoke-template]: https://tangled.org/smokesignal.events/smokesignal/blob/49366f7b05b90394e2af5fa5199a45a2130c2b05/templates/view_event.html
[smoke-upcoming]: https://tangled.org/smokesignal.events/smokesignal/blob/49366f7b05b90394e2af5fa5199a45a2130c2b05/src/storage/event.rs#L765-L783
[smoke-ics]: https://tangled.org/smokesignal.events/smokesignal/blob/49366f7b05b90394e2af5fa5199a45a2130c2b05/src/http/handle_export_ics.rs#L45-L55
[smoke-live]: https://smokesignal.events/did:plc:2uwoih2htodskvgocarwv5eq/3n3ufvfhzbxt3
[atmo-readme]: https://github.com/flo-bit/atmo-events/blob/7ea828d4046c14f0b0dda524f8c188071f576a28/README.md
[atmo-flatten]: https://github.com/flo-bit/atmo-events/blob/7ea828d4046c14f0b0dda524f8c188071f576a28/apps/web/src/lib/contrail.ts#L114-L147
[atmo-feed]: https://github.com/flo-bit/atmo-events/blob/7ea828d4046c14f0b0dda524f8c188071f576a28/apps/web/src/lib/contrail/queries.ts#L71-L82
[atmo-detail]: https://github.com/flo-bit/atmo-events/blob/7ea828d4046c14f0b0dda524f8c188071f576a28/apps/web/src/routes/%28app%29/p/%5Bactor%5D/e/%5Brkey%5D/%2Bpage.server.ts#L46-L69
[atmo-live]: https://atmo.rsvp/p/did:plc:2uwoih2htodskvgocarwv5eq/e/3n3ufvfhzbxt3
