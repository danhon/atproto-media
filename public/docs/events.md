# Episode release events

A calendar event describes one broadcast or streaming release of one episode. The same episode can have separate records for different channels, premieres, repeats, and markets. The episode identity continues to anchor discussions and watch history. [AT Protocol record keys](https://atproto.com/specs/record-key)

## Read and share

- [Episode release calendar](/events) is the signed-out AppView for published records. Filter it by show with [`?show=doctor-who-2023`](/events?show=doctor-who-2023) or [`?show=neuromancer`](/events?show=neuromancer). Each row links to its episode, the original PDS record, and compatible event apps.
- `/clubs/neuromancer` shows an **Event** link for every episode. `/clubs/neuromancer/events.json` provides all ten event entries, and the **ATProto event** link on each episode page returns that entry. `/clubs/neuromancer/releases.ics` keeps the individual dates as calendar entries, including two distinct entries for the January 22 premiere. The entries use date-only iCalendar values and include `X-ATPROTO-URI` when the publisher is configured. [Club schedule](/clubs/neuromancer) · [Apple’s release announcement](https://www.apple.com/tv-pr/news/2026/07/apple-tvs-highly-anticipated-cyberpunk-series-neuromancer-hacks-into-san-diego-comic-con-with-first-ever-teaser/) · [iCalendar dates](https://www.rfc-editor.org/rfc/rfc5545#section-3.3.4)
- `/api/episodes/{slug}` includes an `events` array. *73 Yards* has a scheduled BBC One broadcast and a separate United States Disney+ release. The BBC supplies the broadcast time. The Disney listing supplies a day and market, and episode-specific reporting gives the streaming start. [Episode page](/episodes/73-yards) · [BBC schedule](https://www.bbc.co.uk/schedules/p00fzl6p/2024/05/25) · [Disney+ listing](https://press.disneyplus.com/news/next-on-disney-plus-may-2024) · [Reported Disney+ time](https://www.gamesradar.com/entertainment/sci-fi-shows/doctor-who-season-1-episode-4-73-yards-review-recap/)

Each entry contains `uri`, `episodeUri`, `episodePage`, `kind` (`broadcast` or `availability`), `provider`, `region`, `date`, `sourceUrl`, `startTimeBasis` (`reported`, `inferred`, or `unknown`), and the shared Lexicon `record`. `date` keeps the sourced release day. `uri` identifies the calendar event in the catalog publisher’s repository. `episodeUri` links an existing catalog episode. Its value is `null` for a confirmed *Neuromancer* episode slot pending a verified catalog record. The exact episode page still provides a link target. In a demo without a configured publisher, `uri` is also `null`.

## Run the AppView

The AppView resolves a configured list of up to four event publisher DIDs and reads the public calendar collection directly from each PDS. It lists an event under an episode when the record links to exactly one episode AT URI and the app can verify the episode and its production in the published catalog. For Neuromancer’s pre-catalog slots, it checks known first-party event URIs, the episode slot path, and Apple’s release source. Independent publishers use the catalog episode AT URI. Each event keeps its publisher’s DID and record key. [Running the pilot](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/PILOT.md) · [Reading public AT Protocol records](https://atproto.com/guides/reading-data)

Set `EVENT_PUBLISHER_DIDS` to a comma-separated list or use the default catalog publisher. Successful snapshots are cached for up to 60 seconds. The page identifies partial results and responds with HTTP 503 if every configured event publisher is unavailable. It labels known first-party inferred starts when the published description, source and time agree with the release evidence. An independent event without a supported day or start time appears without a date.

## Independent event apps

Read the event URI from the publisher’s PDS as `community.lexicon.calendar.event`. The record has one TID per release, named `uris` for the episode page, existing episode AT URI when available, and the source announcement. The publisher is the independent catalog. The provider named in the source supplies the release evidence. `rsvpExpected` is `false`. Release records contain no club discussion, invitation, RSVP, or viewing history. [Authority-published calendar schema](https://lexicon.garden/nsid/community.lexicon.calendar.event)

Include the show title, episode title or slot number, and provider in the event name. Other event apps may display the name without consulting the episode catalog.

## Streaming premiere start times

1. Use a reported start for the exact episode, service, and market when available. Preserve the time’s offset and link the timing source when it differs from the release announcement.
2. If a streaming episode premiere has an announced calendar day and its start time is unknown, use midnight on that date in `America/New_York`. Apply the US Eastern offset for that date. Put the resulting instant in `startsAt`, mark `startTimeBasis` as `inferred` in the app’s JSON, and label it as inferred in the shared event description. Apps that show local time may display the previous evening. The date-only club iCalendar keeps the announced day.
3. Keep `startsAt` absent when the date is unknown or a release is outside the inference rule. Use `endsAt` for a reported end. When a provider confirms the time, correct the existing event record at the same address.

This rule describes a premiere for scheduling. The provider determines current access and regional rights. [Lexicon datetime rules](https://atproto.com/specs/lexicon#datetime)

## Check external views

Smoke Signal can show indexed events by publisher DID and record key. The club offers that link on individual episode pages. Undated records can show a detail page but do not appear in its upcoming calendar, and its own iCalendar export requires a start time. atmo.rsvp currently requires a start time for its event view. Use the club’s calendar download for Apple’s day-precision releases. [Smoke Signal detail template](https://tangled.org/smokesignal.events/smokesignal/blob/49366f7b05b90394e2af5fa5199a45a2130c2b05/templates/view_event.html) · [Smoke Signal upcoming query](https://tangled.org/smokesignal.events/smokesignal/blob/49366f7b05b90394e2af5fa5199a45a2130c2b05/src/storage/event.rs#L765-L783) · [atmo.rsvp event reader](https://github.com/flo-bit/atmo-events/blob/7ea828d4046c14f0b0dda524f8c188071f576a28/apps/web/src/lib/contrail.ts#L114-L147)

The BBC One broadcast of *73 Yards* and the *Neuromancer* premiere each have a single record address shared across the apps. [Doctor Who on this AppView](/events?show=doctor-who-2023) · [BBC broadcast on Smoke Signal](https://smokesignal.events/did:plc:3hadxdhrffrhzzbgki2tqty5/3n3v4k34hvn6b) · [BBC broadcast on atmo.rsvp](https://atmo.rsvp/p/did:plc:3hadxdhrffrhzzbgki2tqty5/e/3n3v4k34hvn6b) · [Neuromancer premiere on Smoke Signal](https://smokesignal.events/did:plc:3hadxdhrffrhzzbgki2tqty5/3n3v4k34hvc6b) · [Neuromancer premiere on atmo.rsvp](https://atmo.rsvp/p/did:plc:3hadxdhrffrhzzbgki2tqty5/e/3n3v4k34hvc6b)

The scoped publication manifest is `/api/catalog?scope=episode-events`. Keep the same TID for corrections to the same release. The create-only publisher stops on differing existing values, so corrections to published records require an authorized update at the existing address. Check the PDS rather than inferring publication from the manifest. [Repository writes](https://atproto.com/guides/writing-data)
