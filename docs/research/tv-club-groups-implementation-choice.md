# Should TV Club start over for Atmosphere Groups?

17 December 2026 · [Code reviewed at 57d0b50](https://github.com/danhon/atproto-media/tree/57d0b503562c7e547cfd211a2d03b8f4b3d8528b) · Recommendation

**Evolve TV Club for production. Build the Groups authorization and membership code afresh inside it.** If we can fund only one effort and the [Neuromancer opening](../../ROADMAP.md#neuromancer-alpha-launch) remains the priority, keep working on its existing blockers. Rehearse Groups with fictional accounts before committing to adoption.

**Start from scratch to test the specification.** Only a builder isolated from this app can show what someone can infer from the [builder packet](../drafts/tv-club-groups-alpha/builder/README.md) alone. Have a [separate evaluator](../drafts/tv-club-groups-alpha/EVALUATOR.md) distinguish ambiguities, implementation defects and provider limits. Keep the resulting app as an independent reader and interoperability check if it earns that role.

The scopes differ. The [reference alpha](../drafts/tv-club-groups-alpha/README.md) includes existing Groups, multiple clubs per Group, Group-owned artwork and private moderation cases. It omits mandatory skins and migration. The [migration proposal](../drafts/neuromancer-groups-migration.md) starts with one new club per fresh Group and retains personal cover ownership. Passing either exercise leaves the [deployed phone and launch checks](../LIVE-ACCEPTANCE.md) open.

## Compare the same product outcomes

| Outcome | Fresh production app | Evolve TV Club |
| --- | --- | --- |
| Two organizers can hand over a club without gaining discussion rights | Model the Group, approving person and participant separately from day one. | Replace [Host equality](../../src/server.mjs#L691), [automatic posting rights](../../src/club-space.mjs#L234-L249) and [grant storage by subject](../../src/atproto.mjs#L172-L214). Keep personal Spaces on their own policy. |
| A viewer returns to the exact Reply on a phone | Reproduce sign-in return, missing parents, pagination, revocation during loading and required skins. | Reuse [Thread selection](../../src/club-threads.mjs) and extend [Reply](../../test/club-discussion-view.test.mjs), [access](../../test/club-access-freshness.test.mjs) and [skin](../../test/club-trusted-skins.test.mjs) tests across both policies. |
| A second client reconstructs the season | Build directly against Group-authored profiles and ordered Topics. | Replace the [fixed Neuromancer schedule](../../src/club-topics.mjs) for Groups. The [current](../../lexicons/) and [draft](../drafts/tv-club-groups-alpha/builder/lexicons/) Post, Episode and watch Lexicons match byte for byte. The [draft Space](../drafts/tv-club-groups-alpha/builder/RECORDS.md) adds profile and Topic collections. |
| Existing links and cleanup still work | Operate the old app too or provide equivalent support. | Retain old clubs in place. [Changing the authority](tv-club-atmosphere-groups-comparison.md#what-happened-when-tv-club-read-a-group-policy) changes Post addresses and breaks old parent references. Neither approach justifies copying private history. |

**The strongest case for a rewrite** is that TV Club assumes the Host, Space authority and author of the Host’s Posts are the same person. Even the [final roster check](../../src/club-access.mjs#L30-L40) treats the authority specially. If both policies spread through every screen and write, a dedicated Groups app may be easier to verify.

The [host trial](atmosphere-groups-host-trial.md) gives a reason to try a smaller change first. Personal Posts and Replies crossed two PDSes under native roles via [independent Space clients](../../integration/atmosphere-groups/run.mjs#L198-L220), while TV Club stopped at policy verification. Reusing direct invitations would undermine revocation. They survived Group departure.

An in-memory check at 57d0b50 used 17 synthetic Posts already cleared for reading, first under a personal DID and then under two distinct Space keys on a Group DID. In all three cases, [link handling](../../public/club-destination.mjs) and [Thread selection](../../src/club-threads.mjs) recovered Reply 16 on page two and its parent’s author on page one despite a stale page and conflicting fragment. [Club](../../src/club-onboarding.mjs#L27-L31), Thread and Reply identifiers changed across Spaces. This checked the reading logic only. It exercised no provider, browser or authorization.

## Where to make the change

The [application architecture diagrams and eight-area audit](tv-club-groups-architecture-map.md) show which parts can stay and which still depend on a personal Host.

**Kai can edit the welcome message and still be unable to read Episode 1.** Make that the first test of the new access module. Select the personal or Group adapter from the club’s verified authority and expected policy. Fail closed on a mismatch. The module owns the evidence required for each action, including current consent, the approving person and fresh role checks. Keep management and personal posting separate. Recheck permissions at the actual write and before releasing private content. A screen should never have to interpret Group grants or borrow an organizer’s session.

Run the same personal posting, link and revocation tests through both adapters. Use the [existing two-host rehearsal](https://github.com/danhon/atproto-media/issues/67#issuecomment-7780621272) as a control. Before estimating ongoing support, privately inventory which clubs, external links and pending cleanup operations must survive. If all are disposable, the cost of changing direction falls. Support for two policies can then have a definite end.

## What would change the recommendation?

1. **Test the provider first.** Rehearse [departure during an outage](atmosphere-groups-privacy.md#sam-leaves-while-tv-club-is-offline), blocked re-entry and [safe deletion after identical recreation](../../integration/two-pds/conditional-delete.md). Missing guarantees block enrollment for either implementation. Separately establish whether people accept that [fellow Group members can see even silent readers’ roles](atmosphere-groups-privacy.md#who-learns-that-sam-joined).
2. **Try one Episode in TV Club.** Repeat the [read-only issuer trial](atmosphere-groups-browser.md) through the real callback and persistent store. Refresh two organizers across restart, disconnect one and verify the other can edit. Reject stale edits after demotion. Have two people post personally with both organizers offline. Reopen the exact Reply after handover and withhold a delayed read after revocation. Repeat applicable checks in a personal club as a control.
3. **Compare the work left.** Continue if one discussion implementation can rely on explicit rights with no fallback between policies. If integration requires duplicate discussion flows or weakens existing guarantees, try the same cases in a separate app. Switch only if it passes with less remaining work, including legacy support. The [10–19 engineer-day estimate](atmosphere-groups-architecture.md#next-browser-rehearsal-and-cost) covers a narrower rehearsal with external administration. Neither production option has a measured delivery date.

Keep Groups independent of the [December 28 opening decision](../../ROADMAP.md#opening-dependencies). If Groups becomes mandatory, revisit the December 30 target and January 1 deadline. [Safe deletion](https://github.com/danhon/atproto-media/issues/137) and [departure](https://github.com/danhon/atproto-media/issues/138) remain open for the current launch too.
