# Project aims

Help people find conversations about a TV episode and watch a show together. The public catalog gives a show or episode a stable reference people can share wherever they already talk. TV Club gives an invited group a place to start a conversation, watch on their own schedules, and come back to an older episode discussion.

TV Club also gives us a real place to test what an app can build with media records and AT Protocol Spaces. Use what we learn from the club to decide which conventions belong in the interface, which data other apps need to understand, and which access decisions belong to the Space. [Neuromancer TV Club](https://tvclub.verylittlegravitas.com/clubs/neuromancer) · [Roadmap](https://github.com/danhon/atproto-media/blob/main/ROADMAP.md)

## How the pieces fit

```text
PUBLIC MEDIA

Public publisher PDSes
  ├── catalog records ──► Search and resolver ──► Episode pages
  └── release events ───► Calendar apps

Public Bluesky links ── review ──► Episode discussion directory

Catalog episode reference ┄┄┄┄┄┄► Club topic

INVITATION-ONLY TV CLUB

Club authority’s PDS ── grants access ──┐
                                       ▼
Members’ PDSes ◄── read and write ─── TV Club
Store authors’ Space posts               ├──► Website and installable web app
                                         └┄┄► Native iPhone app
```

The dotted lines mark proposed work. The pilot associates club topics with episodes in app configuration. A portable reference would let other clients interpret that association. Calendar apps read the same public release records, and an authorized club client reads each author’s posts from their Space repository. [Public event records](https://media.experiments.verylittlegravitas.com/docs/events#independent-event-apps) · [TV Club candidate contracts](https://media.experiments.verylittlegravitas.com/docs/club#candidate-contracts) · [AT Protocol Space sync](https://atproto.com/guides/space-sync)

The catalog search and resolver play the role of an AppView for television data. The pilot reads selected publishers’ repositories directly. A public Relay could feed a broader catalog index as more publishers participate. Club conversations use the separate Spaces access and sync model. [Bluesky PBC’s architecture diagram](https://bsky.social/about/bluesky-and-the-at-protocol-usable-decentralized-social-media-martin-kleppmann.pdf#page=4) · [The AT Stack](https://atproto.com/guides/the-at-stack) · [The Spaces model](https://atproto.com/guides/spaces)

| Piece | Responsibility |
| --- | --- |
| **Media Lexicons** | `series`, `season`, and `episode` describe catalog records. `mapping` describes a publisher’s claim about an external URL or identifier. An episode’s DID-based AT URI can remain stable when a title, numbering scheme, or browse path changes. |
| **Media catalog and resolver** | Read published records, surface provenance, and help people and apps find the right episode. Browse by franchise, production, and season. Resolve a known episode URL to its AT URI and share page. The resolver reports ambiguity when trusted mappings point to different episodes. |
| **TV Club and its Space** | The `clubspace` and `clubpost` Lexicons describe the club’s Space and posts. The authority grants access. Authors keep posts in their own Space repositories. TV Club presents topics, threads, and spoiler guidance. |
| **Clients** | The website is the pilot. The PWA extends the same web app. A future native iPhone client will have its own repo and use the same club and conversation with the member’s authorization. Shared API contracts belong with the service that implements them. |

[Catalog Lexicon reference](https://media.experiments.verylittlegravitas.com/docs/reference) · [Resolver example](https://media.experiments.verylittlegravitas.com/docs#try-it) · [Episode URLs and browse routes](https://media.experiments.verylittlegravitas.com/docs/episode-urls) · [Spaces visual guide](https://atproto.com/guides/spaces)

## Public origins

One `atproto-media` deployment serves both origins. The reverse proxy sends both hosts to the same application, which selects routes by hostname. Both health endpoints report the deployed revision. [Media Discussions health](https://media.experiments.verylittlegravitas.com/api/healthz) · [TV Club health](https://tvclub.verylittlegravitas.com/api/healthz)

| Origin | Role | Routes |
| --- | --- | --- |
| **Media Discussions** (`media.experiments.verylittlegravitas.com`) | Public reference for what a show or episode is, where it airs, and where people already discuss it. It serves the catalog, resolver, episode share pages, public release calendar, discussion directory, and protocol docs. | `/catalog`, `/shows/{show}/episodes/{episode}`, `/api/resolve`, `/events`, `/docs` |
| **TV Club** (`tvclub.verylittlegravitas.com`) | The web app and Home Screen app for watching with a particular group. It handles account sign-in, club setup, invitations, member access, topics, and threads. The Space authority controls access, and authors’ PDSes hold their posts. | `/account`, `/my-clubs`, `/clubs/start`, `/clubs/{id}`, `/manifest.webmanifest` |

Media Discussions has its own OAuth client for actions such as watch history. TV Club signs in an Atmosphere account on its own origin and requests separate authorization for the selected club’s Space. [Private watch history](https://media.experiments.verylittlegravitas.com/docs#watch) · [TV Club access](https://media.experiments.verylittlegravitas.com/docs/club#joining-and-catching-up)

Share a media episode URL for a public reference or release event. Share a TV Club URL for an invitation, thread, or reply in a particular club. Clubs watching the same episode can share one public episode URL while each keeps its own Space and discussion links. The release calendar on Media Discussions is public. A club’s schedule follows that club’s visibility. [Public release calendar](https://media.experiments.verylittlegravitas.com/events) · [TV Club homepage](https://tvclub.verylittlegravitas.com/) · [Episode and club URL examples](https://media.experiments.verylittlegravitas.com/docs/episode-urls)

TV Club redirects public media routes such as `/catalog`, `/events`, and `/docs` to Media Discussions. Signed-out visitors opening old media-host club links go to the permanent TV Club address. The original bare episode URLs stored in published release records go to their public media episode pages. Existing media-host club OAuth callbacks and signed-in pilot sessions retain their compatibility routes. [Launch link and redirect rules](https://media.experiments.verylittlegravitas.com/docs/episode-urls#public-launch-links)

## Choosing curators

People should be able to choose whose view of a show they use. Catalog curators can build on published media records and offer different coverage, descriptions, groupings, and viewing orders. A viewer could use a studio catalog for release dates and a fan catalog for arranging shorts, specials, and alternate cuts. Curators can offer those views using the same episode AT URIs.

| Choice | What the curator decides |
| --- | --- |
| **Media catalog** | Which shows and episodes to include, which sources to credit, and how to present or group the records. |
| **Resolver** | Which publishers’ mapping claims to trust for an external URL or identifier. When trusted claims point to different episodes, show the choices and where they came from. |
| **Discussion directory** | Which conversations to surface for an episode. Public listings still depend on the source’s signed-out visibility. |

Someone should be able to change any of these choices independently. Keep the original episode AT URI in posts and watch history when someone switches catalogs. If two publishers issue separate records, an attributed crosswalk can describe how they relate. Preserve the original references so readers can choose how to interpret that relationship. [Catalog and mapping evolution](https://media.experiments.verylittlegravitas.com/docs/evolution) · [Source visibility](https://media.experiments.verylittlegravitas.com/docs#discussions)

### A club’s shared choices

Let the host choose the curators the club follows. The catalog and viewing order give members a shared plan. The resolver supplies trusted mappings for links used in the club, and the discussion directory supplies public conversations the club chooses to surface. A member can use different curators for personal browsing and still land in the club’s shared episode topic. Keep each existing topic bound to its chosen episode AT URI when the host changes curators. Use the updated choices when browsing or setting up future topics.

### Reference curator implementation

The pilot uses operator-configured trusted sources. The reference implementation should give other operators a curator they can run, with a documented policy for choosing sources, ordering releases, trusting mapping claims, and reviewing public discussions. Label which curator supplied each view and credit the publishers behind its records and claims. Host and member curator selection are planned. [Portable show curation issue](https://github.com/danhon/atproto-media/issues/9)

Demonstrate two curators arranging the same episodes differently, such as broadcast order and a viewing order that includes shorts. Ask a viewer to save an episode in one view, switch catalogs, and reopen the saved episode at the same AT URI. Then change the resolver or discussion directory separately and confirm that the other preferences and saved references hold. Have a host switch the club catalog after an episode thread has started and verify that members still reach the same thread and episode. [Independent implementation guide](https://media.experiments.verylittlegravitas.com/docs/conformance/agents)

## Interoperability to demonstrate

| Path | What we have and what to check next |
| --- | --- |
| **Outside discussion into the episode directory** | A public Bluesky post can link to the episode page. The directory can put that post in the review queue and show approved sources that still pass signed-out visibility checks. The same episode reference gives another app a way to connect a conversation back to the episode. |
| **Release event out to another app** | The release calendar and compatible event apps can read the same `community.lexicon.calendar.event` record. The event references the episode page and includes an episode AT URI when available. Check that different readers preserve the release identity, source, and timing basis. |
| **A club conversation in a second client** | The web pilot has verified invitation, posting, and revocation with two accounts. The next check is to read a thread and reply through an independently authorized client, then verify that a revoked account loses fresh access. |
| **A catalog record used without a club** | The public catalog and resolver can serve an episode picker or a watch log. Test that a separate app can find a special, choose the right production when titles repeat, and preserve the episode’s identity when it shares the result. |

[Discussion visibility](https://media.experiments.verylittlegravitas.com/docs#discussions) · [Event app examples](https://media.experiments.verylittlegravitas.com/docs/events#check-external-views) · [Recorded club acceptance test](https://github.com/danhon/atproto-media/issues/33#issuecomment-7445276888) · [Independent implementation guide](https://media.experiments.verylittlegravitas.com/docs/conformance/agents)

## What belongs at each layer

- **Keep interface choices in the app.** A spoiler warning, the default sort order, and how the club presents an older thread can evolve with what members need.
- **Put a convention in a Lexicon when independent apps need to exchange it.** Start with the exact question two clients need to answer, such as which episode a club topic refers to. Test both clients against the same records before treating the change as proven. Preserve working record addresses through compatible evolution and rehearse migrations when a new address is needed.
- **Use the Space for access.** Invite people to the conversation and check their current authorization when serving posts. Public schedules and episode directories can circulate independently. A second authorized client can apply its own presentation rules within that access boundary.

[Lexicon evolution and migrations](https://media.experiments.verylittlegravitas.com/docs/evolution) · [Periodic conformance review](https://media.experiments.verylittlegravitas.com/docs/conformance/periodic-review)
