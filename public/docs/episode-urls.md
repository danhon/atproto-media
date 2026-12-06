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

Existing flat and hierarchical episode links redirect permanently to the share page, preserving query strings. The resolver still accepts those links, and existing Bluesky discussions retain their episode attachment. Clients can share the `episode.canonicalUrl` returned by the same episode and resolver API endpoints. The initial HTML carries the canonical URL, title, spoiler-free summary, and a public 1200 × 630 image with alt text. [Prior routing options and fixture evidence](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/research/franchise-url-options.md)

Show pages use the canonical `/shows/{show}` URL for previews. The initial HTML includes the show title, a spoiler-free description, and the site’s generic artwork with an image description in both Open Graph and X metadata.

## A TV club hostname

The public Club address is `tvclub.verylittlegravitas.com`. Its experiment address redirects to it. The host account DID, Space AT URI, and schedule records stay linked to the same club. An invited member can follow an old invitation to the new host and sign in there. A legacy Club session can continue on the media host, while sign-in on the Club host uses that origin’s OAuth client. TV episode share pages stay on the media host.

### Proposed club addresses

Give each club a permanent `/clubs/{id}` address and give hosts a readable alias such as `/@danhon.com/neuromancer`. Use the permanent address for invitations, canonical links, and links to threads. A host can choose a slug for each club, for example `/@danhon.com/neuromancer-rewatch`. Another host can use `neuromancer` in their own namespace. The display name and the club’s media subjects can change independently of either address.

Assign a new identifier per club and keep it when a host changes handles or hands off the club. Resolve every alias to a specific club ID. Keep old aliases pinned to the same club, including if a handle is later reassigned. If a requested alias is reserved, ask the host for a different slug. Apply the same visibility rules to both addresses and keep private club information out of public host pages and directories.

Keep `/clubs/neuromancer` working as a legacy address for the existing pilot. Before redirecting it to a permanent ID, verify old invitations and deep links, OAuth return paths, and calendar identities. The current host rehearsal already uses a separate ID-based address for its test club.

## Bluesky review intake

When a moderator opens an episode, Media Discussions checks Constellation for posts that link to its canonical page, registered share aliases, or selected trusted provider URLs. It validates each candidate against the current, anonymous Bluesky AppView and the episode resolver, then adds eligible posts as pending. A curator still lists entries. The source is rechecked when a moderator views the pending queue, when they approve a link, and when a guest reads the directory. A removed entry stays removed. Manual submission covers misses or index interruptions. [Constellation](https://constellation.microcosm.blue/) · [Directory visibility decision](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/adr/0002-directory-entries-preserve-source-visibility.md)

Intake checks up to ten URLs per visit, caches index results briefly, and considers up to twelve new candidates per refresh. The queue shows up to thirty verified pending links. Unavailable entries remain pending and free up visible review slots. Choose **Recheck pending links** to refresh the queue. Automatic suggestions expire after fourteen days without a decision. Pending entries have no public links, counts, or previews. [Bluesky site previews](https://bsky.network/docs/tutorials/creating-a-post/)
