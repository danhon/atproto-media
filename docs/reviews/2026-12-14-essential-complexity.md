# Which complexity does the Neuromancer launch need?

14 December 2026 · Architecture review · [Launch criteria](../../ROADMAP.md#neuromancer-alpha-launch)

## How we assessed it

[Fred Brooks](https://www.cs.unc.edu/techreports/86-020.pdf) distinguishes the complexity of the relationships a system must express from complexity introduced by its implementation. Conforming to other systems can itself be part of the problem. The [original brief](https://github.com/danhon/atproto-media/blob/f0f8772/ROADMAP.md#L3-L11) includes independent applications, portable identifiers and private viewing history.

For each boundary, ask what a viewer, host or publisher needs. Try removing the distinction. Find two cases that would look identical to the simpler system but require different outcomes. If the distinction matters, check whether we still need the mechanism we chose to preserve it.

## What survives that test

| Candidate simplification | Counterexample | What to keep |
| --- | --- | --- |
| Identify an episode by a premiere or club link | [73 Yards has two releases](../../data/episode-events.json). Two Neuromancer episodes share a premiere date. Two private clubs can discuss the same episode. | One stable episode URI. Keep releases and conversations separately addressable. Check [both parent references](../../src/neuromancer-catalog.mjs) when binding launch episodes. |
| Treat every sign-in as the same authority | A public post can lose visibility. A member can lose access to one club while retaining another. A host can participate in another club without managing it. | Keep [source visibility](../../src/bluesky-directory.mjs), [Space access](../../src/club-space.mjs) and [OAuth grants](../../src/atproto.mjs) distinct. A shared deployment can enforce all three. |
| Reconstruct all invitation history from the current roster | Both a never-invited person and someone invited then revoked are absent. Replaying the original successful request in the second case must leave them out. | A scoped [invitation receipt](../../src/club-invites.mjs) survives a [restart](../../test/club-invites.test.mjs). SQLite is one implementation. [Independent writers and old credentials](../adr/0003-space-membership-and-invite-writes.md) remain separate concerns. |
| Require every credited name to resolve to a person and job record | A documentary source may establish two jobs for a named person without identifying which person of that name. | [One sourced attribution per job](../research/television-credits.md#where-each-fact-belongs). Keep the credited name and role usable alone. A reusable identity can follow disambiguation. |

A spelling correction alone makes a weak case for a new Lexicon. Editing episode metadata can preserve its URI. The stronger test for separate credits is whether a second catalog can issue, correct and retract an attribution without writing to the original publisher’s repository. Try that in two readers before publishing any credit contract.

## What to simplify, in order

1. **Prove the smallest launch journey.** [Rehearse](../LIVE-ACCEPTANCE.md) on physical phones with two first-time hosts, same-name clubs and no Media Discussions session. Follow an invitation to an exact reply, revoke one member, and confirm the other club still works. Verify the twelve proposed records after publication and the ten episode destinations in both clubs. Keep [waitlist review](../PILOT.md#host-waitlist) manual. Count how often enrollment batches need a redeploy before designing an admin app.
2. **Separate launch decisions.** The [live checker](../../scripts/check-live-episode.mjs) labels individual checks but aggregates failures into one exit status. Preserve the full deployment check. Try reporting separate readiness results for the PoC, shared services and TV Club. Break a PoC social card in a fixture and expect only the PoC verdict to change. Break a shared episode binding and expect TV Club opening to be blocked.
3. **Retire rehearsal compatibility deliberately.** [ADR 0004](../adr/0004-public-launch-links.md) allows testers to authorize again. Once outstanding attempts expire, try removing [pilot cookie and callback adoption](../../src/club-consent.mjs) in isolation. Require stale callbacks to fail and fresh sign-in to return to the same reply. Preserve all ten published redirects, event URIs and calendar UIDs. Keep any path still needed by active clubs.
4. **Keep the premiere deadline distinct.** Before January 22, verify a viewer’s private watch mark follows them between clubs. A link covering an unwatched episode must warn before revealing content, including when progress cannot be verified. Entering the discussion must leave history unchanged. [Premiere checks](../LIVE-ACCEPTANCE.md#before-the-double-premiere)

This review examined source, tests and plans. The experiments above are proposed checks. The review established no live device, provider or host acceptance results.
