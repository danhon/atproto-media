# Episode and TV club URLs

Proposed routes for browsing and sharing. The live pilot continues to use its [current episode links](/episodes/73-yards) and [catalog routes](/catalog).

## Recommendation

Give an episode one readable share URL with a production and an episode slug. Put seasons and franchises in browse routes and breadcrumbs. A share URL can then make sense in Bluesky while an episode remains reachable from multiple seasons, franchise collections, and viewing orders. Allocate the production and share slugs once. Map each pair to a stable AT URI. Display labels and numbers can change independently of those slugs. [Portable episode identifiers](/docs/evolution)

| Purpose | Proposed path |
| --- | --- |
| Browse a franchise | `/franchises/whoniverse` |
| Browse the current Doctor Who production | `/shows/doctor-who-2023` |
| Browse a season | `/shows/doctor-who-2023/seasons/1` |
| Share a numbered episode | `/shows/doctor-who-2023/episodes/73-yards` |
| Share a seasonless Christmas special | `/shows/doctor-who-2023/episodes/joy-to-the-world-2024` |
| Browse a standalone anthology | `/shows/star-trek-short-treks` |
| Inspect the raw catalog record | `/catalog/episode/doctor-who-2024-73-yards` |

Doctor Who can have multiple first seasons because the production scopes the number. A season without a unique display number can use a persisted season slug. Numbered browse shortcuts can resolve to a registered episode share URL. For serial parts, combined regional cuts, and editions, give each separately discussable subject a share URL only when it has its own catalog identity. A franchise or MCU phase can group those subjects through links to the same destinations. [Television fixtures and evolution](/docs/television-evolution)

## Alternatives

- Keep flat `/episodes/{slug}` permalinks and improve show and season navigation. This minimizes migration work and keeps links short. A flat link can still hide the show or expose an importer’s slug.
- Make season and episode numbers part of the canonical path. This makes common listings easy to type. It requires more redirects for alternate or corrected numbering and a separate shape for specials and unnumbered episodes.

The show-qualified path gives a readable share link and carries enough context for a seasonless special. An explicit route registry can reserve collisions and preserve old routes when a catalog changes.

## Published links and previews

Before promoting the proposed paths, test the existing flat and hierarchical links as browser GET and HEAD, resolver input, and Bluesky backlinks. Keep the old paths reserved for their original AT URIs. Use permanent redirects to the chosen share page once a path is promoted and keep existing JSON endpoints and AT URIs usable. Retain legacy URLs as inputs for review intake. Keep one canonical URL and one Open Graph URL on the destination. The initial HTML carries the title, spoiler-free summary, and a public 1200 × 630 image with alt text. [Prior routing options and fixture evidence](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/research/franchise-url-options.md)

## A TV club hostname

Use `tvclub.verylittlegravitas.com` for a durable public TV Club identity once it has a stable home. `tvclub.experiments.verylittlegravitas.com` is useful for testing the club on a separate origin first. Both can keep paths such as `/clubs/neuromancer`. A club can link to shared episode discussion pages on the media host and have its own landing page or invitations. Changing the club's web hostname leaves its host account DID, Space AT URI, and episode records usable. For a move, verify old invitation redirects, sign-in and its new callback URLs, and the club’s share preview.

## Bluesky review intake

When a moderator opens an episode, Media Discussions checks Constellation for posts that link to its canonical page, registered share aliases, or selected trusted provider URLs. It validates each candidate against the current, anonymous Bluesky AppView and the episode resolver, then adds eligible posts as pending. A curator still lists entries. The source is rechecked when a moderator views the pending queue, when they approve a link, and when a guest reads the directory. A removed entry stays removed. Manual submission covers misses or index interruptions. [Constellation](https://constellation.microcosm.blue/) · [Directory visibility decision](https://github.com/danhon/atproto-media/blob/pilot/episode-directory/docs/adr/0002-directory-entries-preserve-source-visibility.md)

Intake checks up to ten URLs per visit, caches index results briefly, and adds at most twelve candidates per refresh within a thirty-entry pending queue. Automatic suggestions expire after fourteen days without a decision. Pending entries have no public links, counts, or previews. [Bluesky site previews](https://bsky.network/docs/tutorials/creating-a-post/)
