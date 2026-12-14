# Contributing to AT Protocol Media

Follow the [local setup](README.md#run-locally) first. To understand the product, read the [club guide](public/docs/club.md) for what members can do today. The [discussion design](docs/tv-club-threaded-discussions.md#pilot-compatibility) goes further. For example, only episode topics support replies in the pilot.

## Make a local change

With `npm run dev` running, change a line of homepage copy in [src/club-home.mjs](src/club-home.mjs). Wait for the URLs to print again, then reload [TV Club](http://localhost:3000/). The change should appear there and leave the [media homepage](http://127.0.0.1:3000/) alone. Undo the practice edit before you commit.

One Node.js process serves both sites. Start in [src/server.mjs](src/server.mjs) to trace a request from its hostname and path through the access checks to the page renderer. Use the [glossary](GLOSSARY.md) for terms and the [decision records](docs/adr/) for the rules behind them.

| If you're changing | Start here | Related checks |
| --- | --- | --- |
| Club pages, topics or threads | [Page rendering](src/club.mjs), [topics](src/club-topics.mjs), [thread structure](src/club-threads.mjs), [styles](public/club.css) | [Route tests](test/server.test.mjs) and the [browser rehearsal](docs/PILOT.md#browser-rehearsal) |
| Hosting, membership or invitations | [Write guarantees](docs/adr/0003-space-membership-and-invite-writes.md), [publication](src/club-publication.mjs), [Space access](src/club-space.mjs), [invitations](src/club-invites.mjs) | [Hosts](test/club-rehearsal-hosts.test.mjs), [Space](test/club-space.test.mjs), [invitations](test/club-invites.test.mjs) |
| Episode pages and links | [Catalog inputs](data/), [media records](src/media.mjs), [episode discovery](src/episode-discovery.mjs), [page rendering](src/view.mjs) | [Media](test/media.test.mjs), [views](test/view.test.mjs), [permanent links](docs/PILOT.md#maintaining-episode-links) |
| Public guides or schemas | [Guide sources](public/docs/), [page registry](src/docs-pages.mjs), [Lexicons](lexicons/) | [Conformance](test/conformance.test.mjs) and [schema review](#schemas-for-review) |

**Refreshing changes.** Node restarts when you save an imported server module. Refresh the browser for CSS and client scripts. Restart after changing data files read at startup. For a Markdown guide such as [club.md](public/docs/club.md), run `npm run docs:build` in another terminal, then refresh [the rendered guide](http://127.0.0.1:3000/docs/club). The build replaces files in `public/docs/.generated/`.

**Local data.** Open [*73 Yards*](http://127.0.0.1:3000/episodes/73-yards) as `pilot-one.example`, choose **Mark watched privately**, then sign out and enter as `pilot-two.example`. The second viewer should still see **Mark watched privately**. Demo handles need no password. Use fictional data and pick fresh handles to repeat the check. SQLite creates `.data/demo.sqlite` and keeps it across restarts and port changes. Public discussion links can disappear when the app cannot verify them online.

**Startup problems.** If port 3000 is busy, stop with Ctrl+C and run `npm run dev -- 3100`. Use the two new URLs it prints. A Node 22 SQLite experimental warning is normal. Check [health](http://127.0.0.1:3000/api/healthz) for `"status":"ok"` on the default port. The dev command supplies its own demo settings. Use [the pilot guide](docs/PILOT.md#local-review) for other modes.

## Try a club with fictional accounts

Run `npm run dev:club` after `npm ci`. This starts the [browser test fixture](scripts/tv-club-browser-fixture.mjs) on its own loopback port. It simulates sign-in and Spaces. Use only the fictional handles below. Links to the separate media site use a placeholder domain in this rehearsal.

1. Open the printed `/clubs/start` URL. Enter `kai.example`, choose **Sign in**, then **Approve fixture authorization**. Choose **Allow Space setup**, approve again, name the club and select **Create club**.
2. Open **Manage club** → **Invite or revoke one account**. Enter `sam.example` and choose **Invite member**.
3. Return to the club, open **Episode 1** and choose **Start a thread**. Write a message and choose **Post thread**. Copy the thread URL.
4. Open it in a private window. The message should be hidden. Sign in as `sam.example` and approve the request. Reply to the message and refresh Kai's window to see the reply.

Ctrl+C discards the rehearsal. Restart the command after a server edit and open the new URL. The [live checklist](docs/LIVE-ACCEPTANCE.md) covers real providers and account permissions.

## Test a change

Run commands from the repository root. For a quick check, run one relevant file, for example `node --test test/view.test.mjs`. Build the guides first if you run route tests directly. For the full local checks, use Python 3 on macOS or Linux as well as Node.

```sh
npm test
python3 -IB scripts/mac-security-passive-test.py
python3 -IB scripts/security/passive-resources-test.py
```

`npm test` checks browser syntax, builds the guides and runs the Node suite. Without `python3` it skips the conformance runner tests. The two separate Python commands exercise the security tooling. For club UI or sign-in changes, also run the [Chromium checks](docs/PILOT.md#browser-rehearsal). Each suite starts its own fixtures. [CI workflow](.github/workflows/ci.yml)

## Send a pull request

Work on a branch from `main`. Describe what changed, how to reproduce the result, which checks passed and anything still unverified. Use synthetic examples and keep keys, private links and session data out of commits and reports.

Target `main` for pull requests, including Lexicon changes. Small editorial fixes can go straight to a pull request. For substantive work, start with a [GitHub issue](https://github.com/danhon/atproto-media/issues) and link it from the pull request. Add evidence to an existing issue when it covers the same question. Use inline comments for specific edits in an open pull request.

Use the [Lexicon feedback thread](https://github.com/danhon/atproto-media/issues/24) for general schema feedback and issues for specific design questions or implementation reports. Maintainers record decisions and rationale in the issue. [Project issue conventions](docs/agents/issue-tracker.md) · [IETF GitHub guidance](https://www.rfc-editor.org/rfc/rfc8874.html#section-4)

## Schemas for review

Review [the current JSON](lexicons/) and cite the commit or a [tagged snapshot](https://github.com/danhon/atproto-media/tree/v0.1.0-alpha.48/lexicons). Read the `id` in each file for its full namespaced identifier (NSID). The [public reference](public/docs/index.html) describes the application contract and the [agent guide](public/docs/agents.md) explains how clients use it.

| Status | Lexicons |
| --- | --- |
| Published catalog | [series](lexicons/series.json), [season](lexicons/season.json), [episode](lexicons/episode.json), [mapping](lexicons/mapping.json) |
| Reaction and watch candidates | [reply](lexicons/reply.json), [watch](lexicons/watch.json), [watchspace](lexicons/watchspace.json) |
| [TV Club candidates](public/docs/club.md#candidate-contracts) | [clubspace](lexicons/clubspace.json), [clubpost](lexicons/clubpost.json), [getReplyAccess](lexicons/getReplyAccess.json) |
| [Collection candidates for evaluation in source](docs/research/franchise-collections.md) | [collection](lexicons/collection.json), [collectionMember](lexicons/collection-member.json) |

The local `/docs/lexicons` index serves the first two rows. TV Club serves its definitions under `/docs/club/` on the media site. [Draft proposals](docs/drafts/tv-club/) explore future changes.

Resolve published NSIDs via the TXT record at `_lexicon.media.verylittlegravitas.com` and the catalog publisher’s DID, `did:plc:3hadxdhrffrhzzbgki2tqty5`. Its schema records use `at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.atproto.lexicon.schema/<NSID>`, such as `at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.atproto.lexicon.schema/com.verylittlegravitas.media.episode`. An independent client can retrieve and inspect that schema with `goat lex pull com.verylittlegravitas.media.episode` from a scratch directory. The public source snapshot gives reviewers a fixed revision. DNS and the publisher’s repository determine the on-network schema. [Publishing Lexicons](https://atproto.com/guides/publishing-lexicons)

## What to put in a review

- Name the NSID, field or rule, and the tag, commit, or pull request you reviewed. For an on-network discrepancy, include the public schema AT URI and its CID if known.
- Describe what you’re building, what you expected, and what blocks it. Include a minimal public or synthetic JSON example and the expected result where it helps. Use synthetic data for private watch examples. Keep credentials, OAuth material, and private session or account data out of public issues.
- For a proposed change, describe its effect on current records and independent readers and writers. Link relevant existing schemas or alternatives, and explain where their semantics fit your use case. Adjacent work includes [TitleGraph](https://github.com/titlegraph/standard) and [Lexicon Community’s media schemas](https://lexicon.community/lexicons/#community-lexicon-media).
- For an implementation report, name the client or SDK and revision, the roles it exercised, and whether it used fixtures or live AT Protocol data. A public catalog test can resolve the schema and read an episode plus its parent records using a second client. A write test can use one client to publish a synthetic record and another to read it. Record where their validation, identity, or visibility expectations differ. [Independent implementation guide](public/docs/conformance/agents.md) · [W3C guidance on implementation experience](https://www.w3.org/policies/process/#implementation-experience)

## Changes to a Lexicon

Preserve the meaning of each published NSID and validate both directions. Existing data must still validate against the revised definition, and new data must remain usable by existing readers. Add compatible fields as optional. A change to a published field’s type, requirements, or constraints needs a new NSID. Describe how existing records and AT URI references remain usable during any transition. Git release versions describe the software and its source snapshots. The JSON `lexicon: 1` denotes the Lexicon language version. [AT Protocol Lexicon evolution](https://atproto.com/specs/lexicon#lexicon-evolution) · [Lexicon Style Guide](https://atproto.com/guides/lexicon-style-guide)

For a contract change, update the relevant JSON under `lexicons/`, its public reference and examples, and the checks for existing and proposed records. Run `npm ci` and `npm test`, and include results or any live checks still pending in the pull request. Keep the change linked to its issue and record it in the next release notes. [Release guide](docs/RELEASING.md)
