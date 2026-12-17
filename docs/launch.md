# Contributing to the Neuromancer web launch

You’re building **TV Club** for invited friends watching at different times. [ATProto Media](../public/docs/project-aims.md) supplies the shared references. The [73 Yards PoC is frozen](../ROADMAP.md#media-discussions-proof-of-concept) through the web alpha opening. Club members never need a PoC sign-in.

Start with the [next checkpoint](../ROADMAP.md#working-back-from-premiere). Check the [launch tracker](https://github.com/danhon/atproto-media/issues/57) and the linked issue for current work. Agree with your collaborator on one outcome, who will change the code and who will try it independently.

Use the [TV Club identity guide](tv-club-identity.md) for the homepage, shared links and Home Screen. Check the [creation and signup decision](adr/0008-club-visibility-and-signup.md) before changing who can see a club.

## Pick a task

**Working on Group ownership?** Start with the [production experiment assignments](drafts/neuromancer-groups-migration.md#experiment-assignments). Run the isolated fixtures with fictional accounts. Keep shared phone testing, watch progress and the host waitlist moving independently. The [opening decision](LIVE-ACCEPTANCE.md#december-28--release-candidate) stays with the launch team.

**A first contribution.** Open the [comparison gallery](../design/club-skins/README.md) on a phone. Compare Orbital 9 with Night Shift and Glass Garden using the same cover and text. Start from a direct reply, then check the thread and club home. Can you tell which club you are in and find the reply and spoiler warning? Record the view, screen width and first point of confusion in [#118](https://github.com/danhon/atproto-media/issues/118). Use the separate [two-club rehearsal](#rehearse-with-two-clubs) for sign-in and invitations.

Bring the rendered examples to the [December 18 iPhone rehearsal](https://github.com/danhon/atproto-media/issues/59). Start with [the club renderer](../src/club.mjs) and [club styles](../public/club.css). Keep these first examples in the local fixture. Use [stable styling hooks](adr/0006-club-skins-and-content.md) independent of translated labels. Opening requires trusted skins. The [host CSS editor](https://github.com/danhon/atproto-media/issues/112) has a separate review.

**Parallel work.** Test isolation using those stylesheets and fictional data. Compare a [sandboxed document](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox) with a parsed and constrained stylesheet. Check what each permits, including responsive layout and local artwork. Use [browser tests](../scripts/verify-tv-club-browser.mjs) to observe network requests, focus, deep links, private club access and recovery to the standard view. Keep host CSS out of the trusted account page. Record unresolved limits in #100 before choosing an implementation. [Portable skins](../ROADMAP.md#club-themes) are outside the alpha.

| Outcome | Start in | Check locally |
| --- | --- | --- |
| [Two hosts](https://github.com/danhon/atproto-media/issues/58) can use the same club name without sharing invitations. | [Publication](../src/club-publication.mjs) and [addresses](../src/club-address.mjs) | [Host tests](../test/club-rehearsal-hosts.test.mjs) and the rehearsal below |
| [An invited reader](https://github.com/danhon/atproto-media/issues/59) returns to the exact reply after sign-in. | [Account return](../src/club-account.mjs), [consent](../src/club-consent.mjs) and [web app](../src/club-pwa.mjs) | [Browser rehearsal](PILOT.md#browser-rehearsal) |
| [Read-only members](https://github.com/danhon/atproto-media/issues/74) can tell whether they can reply before composing. | [Space checks](../src/club-space.mjs) and [discussion forms](../src/club.mjs) | [Member rights](../test/club-space.test.mjs) and [rendered pages](../test/server.test.mjs) |
| [Premiere links](https://github.com/danhon/atproto-media/issues/76) open two distinct public episodes from either club. | [Release events](../src/episode-events.mjs) and [event directory](../src/event-directory.mjs) | [Old and corrected links](../test/neuromancer-share.test.mjs) |
| A member who skipped Episode 2 is warned on a direct link to Episode 3. | [Topic boundaries](../src/club-topics.mjs) and [private watch records](../src/watch.mjs) | [Premiere acceptance](LIVE-ACCEPTANCE.md#before-the-double-premiere) (integration pending) |

## Which PDS does what?

One [Node server](../src/server.mjs) routes by hostname. A release event links to a shared public episode. A reply link identifies a post in one club. Follow the arrows to see which personal data server (PDS) TV Club contacts. Several accounts can use the same physical server. [Address decision](adr/0004-public-launch-links.md)

```mermaid
flowchart TB
    Publisher[Catalog publisher PDS] -->|Release event| Calendar[Calendar app]
    Calendar -->|Episode link| Episode
    Link[Club or reply link] --> Club
    subgraph Server[One Node server]
        subgraph Shared[ATProto Media]
            Catalog[Catalog AppView and resolver]
            Episode[Public episode page]
        end
        PoC[Media Discussions PoC] -->|Episode URI| Catalog
        Club[TV Club] -->|Verified episode binding| Catalog
        Club --> Access[Space client]
        Club -->|Sessions and settings| DB[(SQLite)]
    end
    Publisher -->|Public records| Catalog
    PoC -->|Tester watch marks| Viewer[Viewer PDS / Personal Space]
    Club -.->|Planned separate consent| Viewer
    Access -->|Policy, roster and writers| Host[Host PDS]
    Club -.->|Alpha plan for host artwork| Host
    Access -->|Delegation and own posts| Member[Member PDS]
    Access -->|Read their posts| Authors[Other authors' PDSes]
```

Roles depend on the club and the request. Kai’s account is the authority for Kai’s Space. In Rowan’s club, Rowan’s PDS enforces membership and Kai’s PDS stores Kai’s replies in a separate repository for that Space. TV Club assembles threads from authors’ repositories on demand. The [local fixture](../scripts/tv-club-browser-fixture.mjs) simulates these roles in memory.

For alpha, Rowan’s PDS will also store artwork Rowan uploads for the club. See the [upload and read sequence](adr/0007-host-uploaded-club-artwork.md#proposed-member-only-upload-and-read) for the proposed member access checks. The [skin gallery](../design/club-skins/README.md) uses bundled files and cannot verify those checks.

## Verify the episode references

The [12 published records](https://github.com/danhon/atproto-media/issues/93) and [original slot bindings](../data/episode-share-paths.json) are the baseline for [the two-club rehearsal](https://github.com/danhon/atproto-media/issues/76). A [scoped dry run](RELEASING.md#neuromancer-launch-catalog) can check for changes without writing. Confirm the [catalog requirements](../ROADMAP.md#what-must-be-ready) against published records independently of the local manifest.

1. Read back the series, Season 1 and ten distinct episodes from the publisher’s PDS. Check the parent URIs. Follow both January 22 events signed out. Each must resolve to its own episode.
2. For each original slot, compare the public page’s episode AT URI and `/api/resolve` result with the topic’s **Shared episode page** link (`data-episode-uri`) and `events.json` entry (`episodeUri`) in two independent clubs. The episode is shared. The Space, roster and replies are separate. An unverified page, missing link, null binding or resolver failure blocks opening.
3. Rehearse a title and display-number correction with fixtures. Compare the episode URI, event AT URI, calendar UID and destinations of old links before and after. A missing or conflicting binding blocks opening.

## Rehearse with two clubs

1. After [setup](../README.md#prerequisites), run `npm run dev:club`. Follow the [fictional account walkthrough](../CONTRIBUTING.md#try-a-club-with-fictional-accounts) as Kai and Sam. Keep both sessions open and choose **Anyone with the link** when prompted.
2. In a third browser profile, use the same printed `/clubs/start` URL as `rowan.example`. Give Rowan’s club the same name as Kai’s. Compare both previews and choose **Anyone with the link** for this exercise. Check that their permanent URLs differ. Invite only `kai.example`, start a thread in **Introductions** and copy its link.
3. Open Rowan’s thread link as Kai and allow access. Post a reply. Have Rowan follow the reply link and answer it. Repeat the exchange in Episode 1 with spoiler-free text. Kai should see **Manage club** only in Kai’s club.
4. Open the same link as Sam. Choose **Allow club access** and **Approve fixture authorization**. Expect **Invitation required** with neither post visible. This checks the roster after Sam has granted consent.
5. Have Rowan revoke Kai. Reload Rowan’s discussion as Kai without signing out. Expect **Invitation required** with neither post visible. Kai should still be able to manage the original club.

## Check the same reply in two designs

On each club’s **Manage club** page, choose **Edit club page**. Publish Orbital 9 in one club and another fansite design in the other, with the same name and welcome message. Follow a direct reply link in each. Check the club name, host and short ID. Switch just one to standard appearance, reload and return to the host’s design. The selected message and URL should stay the same. See [the iPhone rehearsal](tv-club-pwa.md#device-acceptance).

The [v1 styling interface](adr/0006-club-skins-and-content.md) uses `data-club-ui="1"` and `data-skin` on the document root. The [bundled choices](../src/club-skins.mjs) are `standard`, `orbit`, `dialup` and `iris`. The following `data-club-part` values are shared across designs.

| View | Parts |
| --- | --- |
| Club home | `hero`, `resources`, `topics`, `schedule` |
| Topic and thread | `topic`, `thread-list`, `history`, `discussion`, `post` |
| People | `member`, `profile` |

Keep `data-control="identity"` and `data-control="reset"` under app control. The [contract tests](../test/club-trusted-skins.test.mjs) check these hooks and the [browser rehearsal](../scripts/verify-tv-club-browser.mjs) exercises the switch. Internal wrappers may change. Provide a migration or compatibility fix before retiring a hook used by a published design.

## Trace a private thread from read to reply

If Rowan chooses **Invited members only**, a signed-in Kai needs a verified invitation even to see the schedule. Follow Kai opening Rowan’s post for the first time. Rowan is both host and author here. The diagram groups Kai’s OAuth provider with Kai’s PDS and shows the first credential exchange.

```mermaid
sequenceDiagram
    actor Kai
    participant App as TV Club
    participant Host as Rowan's PDS
    participant Member as Kai's PDS
    Kai->>App: Open thread link
    App->>Host: Check policy and roster as host
    break No verified invitation
        App-->>Kai: Page unavailable
    end
    Kai->>Member: Approve access to this Space
    Member-->>App: Club grant via OAuth
    App->>Host: Recheck read access on return
    App->>Member: Request delegation for Kai
    App->>Host: Exchange delegation for Space credential
    App->>Host: List writers and read Rowan's post
    App-->>Kai: Show thread
    Kai->>App: Submit reply
    App->>Host: Recheck read and write permissions
    alt Still allowed
        App->>Host: Validate opening post and parent
        App->>Member: Create reply in Kai's Space repository
    else Read-only or revoked
        App-->>Kai: Refuse the write
    end
```

In [club-space.mjs](../src/club-space.mjs), `checkClubAccess()` uses the host’s grant to check the roster. `open(viewer)` uses the viewer’s grant. The Spaces SDK gets a delegation token from the viewer’s PDS and exchanges it at the authority’s PDS for a credential to read other authors’ posts.

For [#74](https://github.com/danhon/atproto-media/issues/74), run `node --test test/club-space.test.mjs`. Trace `read()` through `server.mjs` to `renderClub()`. Both readers and writers get `state: 'ready'`. Test the forms for both roles and revoke a writer while they compose. Keep the fresh check in `post()`. [Membership guarantees](adr/0003-space-membership-and-invite-writes.md)

## Hand off the result

In the [pull request](../CONTRIBUTING.md#send-a-pull-request), link the issue and give the other contributor a reproducible check. Include the commit, account roles, club visibility, action, expected and observed results, and what still needs a device or real Space. Use fictional labels and omit private links and content.

Keep [physical iPhone checks](tv-club-pwa.md#device-acceptance) and [live Space verification](PILOT.md#check-the-configuration) open until someone runs them. Record first-time host and invitee observations in [#56](https://github.com/danhon/atproto-media/issues/56).
