# Finding the right conversation for an episode

**Product proposal · 14 December 2026**

Based on the [Colibri](research/tv-club-colibri-comparison.md) and [atmoBB](research/tv-club-atmobb-comparison.md) comparisons. The [launch plan](../ROADMAP.md#what-must-be-ready) requires canonical episodes before opening and private watch marks with spoiler checks by premiere. The discovery integrations below are proposals.

Give fans a reason to use our episode links even if their whole group already talks elsewhere. Media Discussions can help them find public conversations. TV Club can help invited friends catch up privately, each at their own pace. Both use the [same episode identity](adr/0004-public-launch-links.md).

## Start with a viewer coming back late

Two *Neuromancer* episodes premiered on Friday. On Monday, Noor has watched only the first. From the episode page, Noor wants to find a viewing link, check what they have watched, return to their friends’ conversation and see where else people are discussing the show.

| Where Noor looks | What to show |
| --- | --- |
| Public ATProto Media episode page | The release date and viewing link. Optionally link to reviewed public conversations via the Media Discussions PoC. Label each source and its spoiler policy, including “Unknown” when necessary. Link to the original thread or exact reply. |
| Signed-in TV Club view of the episode | Noor’s private watch marks and a way back to each club’s topic after checking current access. Keep those details off the public page and out of previews. |
| Latest in one club | Show Episode 1 activity. Collapse Episode 2 behind a safe topic label. A direct reply link goes through the same topic warning. |

If Noor later watches Episode 3 but skips Episode 2, a topic covering all three still warns. A book discussion still warns after the season ends. Entering a topic leaves watch history unchanged. Apply the [topic policy](tv-club-threaded-discussions.md#spoiler-controls) to titles, images, quotations and notifications. Treat an external community’s description as guidance. Its own client controls what appears after the click.

## What to build first

1. **Protect the December alpha.** Keep one host-controlled Space per club and existing post addresses. Concentrate on creation, invitations, revocation, reliable replies and returning from the installed web app. Keep topic guidance visible.
2. **Make returning easy.** Start with an opening-post feed, chronological replies and links to the exact parent. Preserve the root and parent so [Nested can become the default](tv-club-threaded-discussions.md#two-views-of-one-thread) when it ships. Prioritize spoiler-aware Latest and private reading progress. After reading replies 1–23 and jumping to 47, Noor should resume at 24 on another device.
3. **Improve writing.** Compare atmoBB’s Tiptap editor and conversion tests with our [Leaflet body trial](drafts/tv-club/README.md). Answer Noor while quoting Sam. The reply should still answer Noor. Replace a quotation from a broader spoiler topic with a labelled link and withhold the passage if access ends.

Defer voting, elaborate profiles, flair, badges and advanced administration. Keep a way to [report a problem privately](tv-club-reporting-and-hosts.md). Leave live chat and voice to services such as Colibri.

## What to reuse or test

Before expanding `clubpost`, compare [shared threading work](https://discourse.atmosphere.community/t/drafting-a-threads-lexicon/1418) with both implementations. Test conversation records (posts, replies, quotations and formatting) separately from community rules (access and moderation) and television references (episodes, viewing order and topic policies). An independent client should be able to use an episode reference without joining a club.

| Trial | Evidence to look for |
| --- | --- |
| [Public atmoBB discussions](research/tv-club-atmobb-comparison.md#smallest-useful-integration) | Start with a curator reviewing a public reply that links to an episode. Verify the entry disappears when the link is edited away, the reply is deleted or the forum hides the discussion. If hosts want explicit attribution, try an extension that associates a public thread with an episode AT URI. |
| [Colibri release announcements](research/tv-club-colibri-comparison.md#first-integration) | Share public links manually first. If a group wants reminders, try an invited bot. Send one announcement per release and destination, including after a retry on double-premiere day. Keep membership and messages separate. |
| [Colibri synchronization](research/tv-club-colibri-comparison.md#sync-when-repeated-reads-become-expensive) | Measure incomplete histories and load times in a club of 8–20 people. If needed, try the sync libraries with real Space credentials. Check missed updates, deletions and revoked access with a warm cache. |
| [Notifications and moderation](research/tv-club-atmobb-comparison.md#what-to-borrow-for-private-discussions) | Evaluate atmo.pub for generic alerts before building delivery infrastructure. Borrow Colibri’s checks for hidden posts across counts, previews and notifications. Keep reports and evidence out of shared records. |

The comparisons used synthetic records and isolated functions. Live interoperability remains open. The strongest signal would be a group that keeps its own forum or chat and comes back for the next episode link.
