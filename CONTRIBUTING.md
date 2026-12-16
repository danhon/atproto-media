# Contributing to ATProto Media

[Run both sites](README.md#prerequisites) · [Launch tasks and architecture](docs/launch.md) · [Club overview](docs/tv-club-overview.md) · [Glossary](GLOSSARY.md) · [Decisions](docs/adr/)

## Make a local change

Try editing the homepage copy in [src/club-home.mjs](src/club-home.mjs). When `npm run dev` prints the URLs again, refresh [TV Club](http://localhost:3000/). Only the club homepage should change. Undo the practice edit.

Browse the [UI patterns](http://127.0.0.1:3000/docs/patterns). Trace requests from [src/server.mjs](src/server.mjs) to the renderer. Node restarts on changes to imported server modules. Refresh for CSS or browser scripts, restart for data files, and run `npm run docs:build` after editing [Markdown guides](public/docs/). Check the [rendered guide](http://127.0.0.1:3000/docs/club) before committing the source.

| If you're changing | Start here | Related checks |
| --- | --- | --- |
| Club pages, topics or threads | [Page rendering](src/club.mjs), [topics](src/club-topics.mjs), [thread structure](src/club-threads.mjs), [styles](public/club.css) | [Route tests](test/server.test.mjs) and the [browser rehearsal](docs/PILOT.md#browser-rehearsal) |
| Hosting, membership or invitations | [Write guarantees](docs/adr/0003-space-membership-and-invite-writes.md), [publication](src/club-publication.mjs), [Space access](src/club-space.mjs), [invitations](src/club-invites.mjs) | [Hosts](test/club-rehearsal-hosts.test.mjs), [Space](test/club-space.test.mjs), [invitations](test/club-invites.test.mjs) |
| Episode pages and links | [Catalog inputs](data/), [media records](src/media.mjs), [episode discovery](src/episode-discovery.mjs), [page rendering](src/view.mjs) | [Media](test/media.test.mjs), [views](test/view.test.mjs), [permanent links](docs/PILOT.md#maintaining-episode-links) |
| Public guides or schemas | [Guide sources](public/docs/), [page registry](src/docs-pages.mjs), [Lexicons](lexicons/) | [Conformance](test/conformance.test.mjs) and [schema review](#schemas-for-review) |

## Try a club with fictional accounts

Run `npm run dev:club` on its own. The [fixture](scripts/tv-club-browser-fixture.mjs) simulates OAuth and Spaces in memory. Use fictional accounts only. Links to the separate media site use a placeholder domain.

1. Open the printed `/clubs/start` URL. Enter `kai.example`, choose **Sign in**, then **Approve fixture authorization**. Choose **Allow Space setup**, approve again, name the club, choose **Anyone with the link**, check both previews and select **Create club**.
2. Open **Manage club** → **Invite or revoke one account**. Enter `sam.example` and choose **Invite member**.
3. Return to the club, open **Introductions** and choose **Start a thread**. Write a message and choose **Post thread**. Copy the thread URL.
4. Open it in a private window. The message should be hidden. Sign in as `sam.example` and approve the request. Reply to the message and refresh Kai's window to see the reply.

Ctrl+C clears the rehearsal. Restart after server edits and use the new URL. For real accounts, follow [live acceptance](docs/LIVE-ACCEPTANCE.md).

## Compare club skins

After `npm ci`, follow the [comparison guide](design/club-skins/README.md) to build a side-by-side review of the seven concepts and the designs in TV Club. The review uses fictional posts and local artwork. It needs no account or PDS.

For the original interactive studies, run `npm run dev:skins` and open the printed loopback URL. Try **Open reply** or compare the two **Friday Night** clubs. Stop with Ctrl+C.

For skin changes, install both browsers with `npx playwright install chromium webkit` and run `npm run test:skins`. The checks start and stop their own server.

## Test a change

For a quick check, run one file, such as `node --test test/view.test.mjs`. Run `npm run docs:build` first for route tests that read generated guides.

For the [CI checks](.github/workflows/ci.yml), use Python 3 on macOS or Linux. The suites start their own servers.

```sh
npm test
python3 -IB scripts/mac-security-passive-test.py
python3 -IB scripts/security/passive-resources-test.py
```

`npm test` checks browser syntax, builds the guides and runs the Node suite. Without `python3`, it skips the conformance checks. Run the two Python commands separately for the security tooling. For UI or sign-in changes, also run the [Chromium rehearsal](docs/PILOT.md#browser-rehearsal).

## Send a pull request

Branch from `main` and target `main`. Small editorial fixes can go straight to a pull request. For substantive changes, find or open a [GitHub issue](https://github.com/danhon/atproto-media/issues) and link it. Explain the change, how to reproduce it, test results and outstanding checks. Use synthetic examples. Keep credentials, session data and private links out of reports and commits.

## Schemas for review

Use the [Lexicon feedback thread](https://github.com/danhon/atproto-media/issues/24) for general feedback and [issues](docs/agents/issue-tracker.md) for specific proposals or implementation reports. Cite the commit or tag, the schema's namespaced identifier (`id`) and the field or rule. Include a minimal example, expected result and impact on existing readers and writers.

| Status | Lexicons |
| --- | --- |
| Published catalog | [series](lexicons/series.json), [season](lexicons/season.json), [episode](lexicons/episode.json), [mapping](lexicons/mapping.json) |
| Reaction and watch candidates | [reply](lexicons/reply.json), [watch](lexicons/watch.json), [watchspace](lexicons/watchspace.json) |
| [TV Club candidates](public/docs/club.md#candidate-contracts) | [clubspace](lexicons/clubspace.json), [clubpost](lexicons/clubpost.json), [getReplyAccess](lexicons/getReplyAccess.json) |
| [Collection candidates for evaluation in source](docs/research/franchise-collections.md) | [collection](lexicons/collection.json), [collectionMember](lexicons/collection-member.json) |

The media site serves the first two rows at [`/docs/lexicons`](http://127.0.0.1:3000/docs/lexicons) and TV Club definitions under `/docs/club/`. [Draft proposals](docs/drafts/tv-club/) cover future changes.

For a network discrepancy, include the public schema AT URI and CID if known. Check the [publisher and DNS authority](docs/RELEASING.md#first-catalog-publication). To inspect the episode schema independently, run `goat lex pull com.verylittlegravitas.media.episode` in a scratch directory. For an [implementation report](public/docs/conformance/agents.md), identify the client, revision, roles and fixture or live data used.

## Changes to a Lexicon

Preserve published identifiers. Check that old records validate under the new schema and existing readers can use new records. Add compatible fields as optional. Give incompatible changes a new NSID and explain how existing AT URIs remain usable. [Evolution policy](public/docs/evolution.md)

Update the [JSON](lexicons/), [public reference](public/docs/index.html), [client guide](public/docs/agents.md), examples and tests for both reader generations. Record the change in the [changelog](CHANGELOG.md#unreleased). Follow the [release guide](docs/RELEASING.md) when versioning the change.
