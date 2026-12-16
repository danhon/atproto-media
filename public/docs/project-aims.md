# Project aims

**ATProto Media** gives developers a common way to identify a television episode, describe its releases and link to it from different apps. Two applications use that infrastructure for different purposes.

| | Media Discussions | TV Club |
| --- | --- | --- |
| Who comes here? | Someone who finished *Doctor Who: 73 Yards* and wants to find conversations they missed. | Friends watching *Neuromancer* at different times who want to catch up together. |
| What do we want to learn? | Can a shared episode reference connect discussions across communities while respecting each source’s visibility? | Can a host bring friends together and keep them coming back each week without spoiling later episodes? |
| What counts as success? | A visitor finds a relevant conversation and follows it to the original source. Independent clients resolve the same episode. | Two hosts can run separate clubs, invite and remove members, and return to the right conversation from a phone. |

## Media Discussions proof of concept

[Explore *73 Yards*](https://media.experiments.verylittlegravitas.com/shows/doctor-who-2023/episodes/73-yards). Compare the BBC and IMDb links using the [resolver example](https://media.experiments.verylittlegravitas.com/docs#try-it). Both identify the same episode. Its BBC broadcast and Disney+ release are distinct events.

Visitors can read the directory and follow links. A curator reviews public discussions. The app rechecks visibility before displaying them. The designated tester can publish real public replies and test private watch marks with a second authorized client. Cross-client portability still needs live verification. [Run the local demo with fictional accounts](https://github.com/danhon/atproto-media#run-locally)

## TV Club alpha

[TV Club](https://tvclub.verylittlegravitas.com/) is an app for invited groups. A host chooses who can participate. Each club has its own Space, topics and discussions. Members can read and reply from the web or the installed web app. They can use their Atmosphere account without ever signing in to Media Discussions.

Club creation is currently in rehearsal. When open, the host waitlist accepts an email address without an account. Hosts can try account creation during an approved rehearsal. An invitation from an existing host goes straight to that club’s joining process. [Club guide](https://media.experiments.verylittlegravitas.com/docs/club) · [Launch milestones](https://github.com/danhon/atproto-media/blob/main/ROADMAP.md#neuromancer-alpha-launch)

## How the pieces fit

```text
Applications       Media Discussions PoC      TV Club alpha
                            │                      │
                            └──────────┬───────────┘
                                       │
ATProto Media            Episode references and links
                         Catalog AppView and resolver
                         Release events and Lexicons
                                       │
AT Protocol          Identity, OAuth, repositories and Spaces
```

The two apps share public references. Each app requests the account permissions it needs directly. A personal data server (PDS) can serve several roles.

| Who controls the data? | Where it lives |
| --- | --- |
| Catalog publisher | Its PDS holds public series, season, episode, mapping and release records. The AppView reads selected publishers and resolves links. |
| Club host | The host’s PDS enforces the Space policy and roster. A club can restrict its schedule too. Before opening, [move uploaded covers](https://github.com/danhon/atproto-media/blob/main/docs/adr/0007-host-uploaded-club-artwork.md) to this PDS or have each host explicitly retire their upload. Public renditions require separate permission. |
| Post author | The author’s PDS stores private club posts in the club’s Space and public reactions in the author’s public repository. |
| Viewer | The viewer’s Personal Space holds private watch marks. Each app needs its own permission. Club membership grants no access to that history. |

A viewer who belongs to two clubs should mark the same episode once. The watch mark refers to the episode’s AT URI. Reading a thread never marks an episode watched. By the January 22, 2027 premiere, TV Club must offer private watch marks and warn before showing a topic when any covered episode is unmarked or its status is unknown. Members can enter without sharing their watch history. [Watch contract](https://media.experiments.verylittlegravitas.com/docs#watch)

## Public origins

One deployment serves both sites. Their sign-in sessions and OAuth permissions are separate.

- **Media host** — [catalog](https://media.experiments.verylittlegravitas.com/catalog), [calendar](https://media.experiments.verylittlegravitas.com/events), public episode pages, developer docs and the discussion PoC. A release link opens its shared episode page signed out.
- **TV Club host** — [account](https://tvclub.verylittlegravitas.com/account), clubs, invitations and discussions. A reply link returns an authorized member to one reply in one club.

The ten *Neuromancer* release pages currently identify announced slots. Before opening club creation, publish and verify one series, Season 1 and ten episodes. Bind each slot and its club topic to the corresponding episode AT URI. Keep existing event identities and web links stable through title and numbering changes. [Addresses and redirects](https://media.experiments.verylittlegravitas.com/docs/episode-urls#public-launch-links)

## What belongs at each layer

A developer should be able to deploy the catalog and resolver, publish records and build an independent client without adopting either app. Start with the [Lexicons](https://media.experiments.verylittlegravitas.com/docs/reference), [publication guide](https://github.com/danhon/atproto-media/blob/main/docs/RELEASING.md) and [conformance checks](https://media.experiments.verylittlegravitas.com/docs/conformance/agents). A reusable [read-only SDK](https://media.experiments.verylittlegravitas.com/docs/sdk/spec-and-roadmap) and optional two-PDS test environment are planned.

Keep interface choices such as spoiler warnings in the app. Add a shared record convention when independent clients need to exchange it. Check both implementations against the same records and preserve existing references. [Evolution and migration](https://media.experiments.verylittlegravitas.com/docs/evolution)

## Choosing curators

The deployment currently uses operator-selected sources. Catalog curators decide what to include and in what order. Resolvers decide which mappings to trust and report ambiguity. Directory curators decide which eligible public conversations to surface.

### A club’s shared choices

A future host could select a viewing order while members use other catalogs for personal browsing. Keep existing threads and watch marks attached to their original episode AT URIs. Preserve both references when different publishers describe the same work.

### Reference curator implementation

Document those choices so another operator can run a curator. Test switching between broadcast order and a sequence with shorts, then changing the directory independently. A saved episode and its existing threads must still open. [Curator proposal](https://github.com/danhon/atproto-media/issues/9)

## Interoperability to demonstrate

- Resolve the same episode from an outside link and an independent client. Withdraw a listed discussion when its source restricts it.
- Follow each premiere event from an independent calendar to the correct episode. Preserve both events even though they share a date.
- Read and clear a private watch mark with a separately authorized client. Verify the viewer retains their history after leaving a club.
- Read a club thread across PDSes and test fresh access after revocation. Record the lifetime of existing credentials separately. [Earlier club rehearsal](https://github.com/danhon/atproto-media/issues/33#issuecomment-7445276888) · [Periodic review](https://media.experiments.verylittlegravitas.com/docs/conformance/periodic-review)
