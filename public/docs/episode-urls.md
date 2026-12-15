# Episode and TV club URLs

Find TV shows at [/shows](/shows), browse their seasons, and share a single durable episode link. The catalog browser continues to expose the published records. [Catalog](/catalog)

## Browse and share

An episode’s share URL includes its production and an episode slug. Seasons and franchises provide browse routes and breadcrumbs. The same episode link can appear in multiple seasons, franchise collections, and viewing orders. A published share path stays bound to its episode’s AT URI. Display labels and numbers can change independently of those slugs. [Portable episode identifiers](/docs/evolution)

| Purpose | Path |
| --- | --- |
| Browse a franchise | `/franchises/whoniverse` |
| Browse the current Doctor Who production | `/shows/doctor-who-2023` |
| Browse a season | `/shows/doctor-who-2023/seasons/1` |
| Share a numbered episode | `/shows/doctor-who-2023/episodes/73-yards` |
| Share a seasonless Christmas special | `/shows/doctor-who-2023/episodes/joy-to-the-world-2024` |
| Browse a standalone anthology | `/shows/star-trek-short-treks` |
| Inspect the raw catalog record | `/catalog/episode/doctor-who-2024-73-yards` |

Doctor Who can have multiple first seasons because the production scopes the number. A season without a unique display number can use a persisted season slug. Numbered browse shortcuts can resolve to a registered episode share URL. For serial parts, combined regional cuts, and editions, give each separately discussable subject a share URL only when it has its own catalog identity. A franchise or MCU phase can group those subjects through links to the same destinations. [Television fixtures and evolution](/docs/television-evolution)

## Why these paths

- Keep flat `/episodes/{slug}` permalinks and improve show and season navigation. This minimizes migration work and keeps links short. A flat link can still hide the show or expose an importer’s slug.
- Make season and episode numbers part of the canonical path. This makes common listings easy to type. It requires more redirects for alternate or corrected numbering and a separate shape for specials and unnumbered episodes.

The show-qualified path gives a readable share link and carries enough context for a seasonless special. An explicit route registry can reserve collisions and preserve old routes when a catalog changes.

## Published links and previews

Existing flat and hierarchical episode links redirect permanently to the share page, preserving query strings. The resolver still accepts those links, and existing Bluesky discussions retain their episode attachment. Clients can share the `episode.canonicalUrl` returned by the same episode and resolver API endpoints. The initial HTML carries the canonical URL, title, spoiler-free summary, and a public 1200 × 630 image with alt text. [Prior routing options and fixture evidence](https://github.com/danhon/atproto-media/blob/main/docs/research/franchise-url-options.md)

Show pages use the canonical `/shows/{show}` URL for previews. The initial HTML includes the show title, a spoiler-free description, and the site’s generic artwork with an image description in both Open Graph and X metadata.

## A TV club hostname

The public Club address is `tvclub.verylittlegravitas.com`. Its experiment address redirects to it. The homepage introduces TV Club and links to the Neuromancer club. An invitation opens the specific club or discussion. The host account DID, Space AT URI, and schedule records stay linked to the same club. A legacy Club session can continue on the media host, while sign-in on the Club host uses that origin’s OAuth client. TV episode share pages stay on the media host.

### Public launch links

The first public Neuromancer release is when TV Club commits to durable web addresses. A release event points to the public page for its episode. An invitation points to the host’s particular club. A thread or reply link opens that conversation in that club after sign-in and Space authorization. A club’s permanent link survives a new display name or host handle. The one TV Club Home Screen app opens the site homepage.

The shared Neuromancer show page lists all ten announced episodes. Each opens signed out at `/shows/neuromancer/episodes/episode-1` through `episode-10` on the media host. The numeric slug identifies the original release slot even if Apple later changes a title or display number. The share-path registry binds each reserved URL to one catalog episode key. Once the publisher’s PDS confirms an episode and both parents, its AT URI appears on the page, on each club topic’s **Shared episode page** link as `data-episode-uri`, and in the [club event feed](/docs/events) as `episodeUri`. A reserved page still serves Apple’s release information while verification is pending. [Browse Neuromancer](https://media.experiments.verylittlegravitas.com/shows/neuromancer) · [First premiere episode](https://media.experiments.verylittlegravitas.com/shows/neuromancer/episodes/episode-1) · [Second premiere episode](https://media.experiments.verylittlegravitas.com/shows/neuromancer/episodes/episode-2) · [Share-path registry](https://github.com/danhon/atproto-media/blob/main/data/episode-share-paths.json)

For example, two clubs watching episode 1 share the same release event and public episode page. Each host shares a distinct invitation. Following a reply link from the second club must return the invited member to that reply in the second club.

**Cutover.** Testers can authorize with the launch client. The media host permanently redirects the ten exact episode links stored in the original events to the reserved slots. Use a TV Club invitation or discussion link to share a specific club. The calendar accepts either the original or the corrected shared link for a known release slot.

1. Re-read all ten event records at their original AT URIs and compare the recorded links and CIDs. Follow each **Episode page** link signed out and verify the canonical media URL and episode, including both premiere slots.
2. Open the calendar from each club. Compare all ten JSON destinations and iCalendar event URLs. Check the original iCalendar UID and event AT URI for each episode, including two distinct entries on the premiere day.
3. Confirm all ten events appear in the public calendar. Follow a premiere link from Smoke Signal or atmo.rsvp.
4. If a later release replaces a stored event link, guard each write with the expected record CID. Keep the event AT URI, preserve the other fields, and stop and review a conflict. Verify the published record and update the publication manifest after the correction. [Public calendar](https://media.experiments.verylittlegravitas.com/events?show=neuromancer) · [Event publication procedure](https://github.com/danhon/atproto-media/blob/main/docs/RELEASING.md#episode-release-events)

### Proposed club addresses

Each club on the TV Club site has a permanent `/clubs/{id}` address. Hosts can add a readable alias in **Edit club page → Club links**. For example, the host of one club can add `/@danhon.com/neuromancer`, and another host can use the same `neuromancer` slug under their own handle. Use the permanent address for invitations, canonical links, and links to threads. The display name and the club’s media subjects can change independently of the address.

An alias redirects to a specific club ID. Following an alias to an episode or thread keeps the destination and query string. TV Club verifies the host’s current Atmosphere handle when they add a slug and keeps every saved alias pinned to the original club, including if a handle is later reassigned. If the requested link is reserved for another club, choose a different slug. Discussion access still depends on the viewer’s invitation to the club’s Space.

The original `/clubs/neuromancer` club link opens the original club’s permanent address on TV Club. A signed-in legacy media-host session can continue discussions at the permanent club path on the media host. Only the bare media-host URLs used in the published episode events redirect to the public episode pages. Existing OAuth client metadata and callbacks keep their registered URLs. Calendar event UIDs and the Space address retain their original identities. The host rehearsal keeps its separate permanent address. [Open the Neuromancer club](https://tvclub.verylittlegravitas.com/clubs/c-bc5a907b49514fdaa3a1a2cb6a9f9b9a)

## Bluesky review intake

When a moderator opens an episode, Media Discussions checks Constellation for posts that link to its canonical page, registered share aliases, or selected trusted provider URLs. It validates each candidate against the current, anonymous Bluesky AppView and the episode resolver, then adds eligible posts as pending. A curator still lists entries. The source is rechecked when a moderator views the pending queue, when they approve a link, and when a guest reads the directory. A removed entry stays removed. Manual submission covers misses or index interruptions. [Constellation](https://constellation.microcosm.blue/) · [Directory visibility decision](https://github.com/danhon/atproto-media/blob/main/docs/adr/0002-directory-entries-preserve-source-visibility.md)

Intake checks up to ten URLs per visit, caches index results briefly, and considers up to twelve new candidates per refresh. The queue shows up to thirty verified pending links. Unavailable entries remain pending and free up visible review slots. Choose **Recheck pending links** to refresh the queue. Automatic suggestions expire after fourteen days without a decision. Pending entries have no public links, counts, or previews. [Bluesky site previews](https://bsky.network/docs/tutorials/creating-a-post/)
