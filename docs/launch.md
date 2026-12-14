# Contributing to the Neuromancer web launch

Start with the [next checkpoint](../ROADMAP.md#working-back-from-premiere). Check the [launch tracker](https://github.com/danhon/atproto-media/issues/57) and the linked issue for current work. Agree with your collaborator on one outcome, who will change the code and who will try it independently.

## Pick a task

| Outcome | Start in | Check locally |
| --- | --- | --- |
| [Two hosts](https://github.com/danhon/atproto-media/issues/58) can use the same club name without sharing invitations. | [Publication](../src/club-publication.mjs) and [addresses](../src/club-address.mjs) | [Host tests](../test/club-rehearsal-hosts.test.mjs) and the rehearsal below |
| [An invited reader](https://github.com/danhon/atproto-media/issues/59) returns to the exact reply after sign-in. | [Account return](../src/club-account.mjs), [consent](../src/club-consent.mjs) and [web app](../src/club-pwa.mjs) | [Browser rehearsal](PILOT.md#browser-rehearsal) |
| [Read-only members](https://github.com/danhon/atproto-media/issues/74) can tell whether they can reply before composing. | [Space checks](../src/club-space.mjs) and [discussion forms](../src/club.mjs) | [Member rights](../test/club-space.test.mjs) and [rendered pages](../test/server.test.mjs) |
| [Premiere links](https://github.com/danhon/atproto-media/issues/76) open two distinct public episodes from either club. | [Release events](../src/episode-events.mjs) and [event directory](../src/event-directory.mjs) | [Old and corrected links](../test/neuromancer-share.test.mjs) |

## Which PDS does what?

One [Node server](../src/server.mjs) routes by hostname. A release event links to a shared public episode. A reply link identifies a post in one club. Follow the arrows to see which personal data server (PDS) TV Club contacts. Several accounts can use the same physical server. [Address decision](adr/0004-public-launch-links.md)

```mermaid
flowchart TB
    Publisher[Publisher PDS] -->|Public release event| Calendar[Calendar app]
    Calendar -->|Episode link| Media
    Link[Club or reply link] --> Club
    subgraph Server[One Node server]
        Media[Media Discussions] --> Episode[Shared episode page]
        Club[TV Club] --> Access[Space client]
        Club -->|Sessions and settings| DB[(SQLite)]
    end
    Access -->|Policy, roster and writers| Host[Host PDS]
    Access -->|Delegation and own posts| Member[Member PDS]
    Access -->|Read their posts| Authors[Other authors' PDSes]
```

Roles depend on the club and the request. Kai’s account is the authority for Kai’s Space. In Rowan’s club, Rowan’s PDS enforces membership and Kai’s PDS stores Kai’s replies in a separate repository for that Space. TV Club assembles threads from authors’ repositories on demand. The [local fixture](../scripts/tv-club-browser-fixture.mjs) simulates these roles in memory.

## Rehearse with two clubs

1. After [setup](../README.md#prerequisites), run `npm run dev:club`. Follow the [fictional account walkthrough](../CONTRIBUTING.md#try-a-club-with-fictional-accounts) as Kai and Sam. Keep both sessions open and use the default **Anyone with the link** setting.
2. In a third browser profile, use the same printed `/clubs/start` URL as `rowan.example`. Give Rowan’s club the same name as Kai’s. Check that their permanent URLs differ. Invite only `kai.example`, start an Episode 1 thread and copy its link.
3. Open Rowan’s thread link as Kai and allow access. Post a reply. Kai should see **Manage club** only in Kai’s club.
4. Open the same link as Sam. Choose **Allow club access** and **Approve fixture authorization**. Expect **Invitation required** with neither post visible. This checks the roster after Sam has granted consent.
5. Have Rowan revoke Kai. Reload Rowan’s discussion as Kai without signing out. Expect **Invitation required** with neither post visible. Kai should still be able to manage the original club.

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
