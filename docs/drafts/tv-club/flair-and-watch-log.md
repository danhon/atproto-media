# TV Club flair, watch log, and spoiler controls

Review draft · 8 December 2026 · [Flair issue #43](https://github.com/danhon/atproto-media/issues/43)

A member can pick a badge such as **📼 Read the book first**, privately mark which episodes they’ve seen, and open a club thread without giving away what happens next. Each choice has its own audience.

| Data | Authority | Audience |
| --- | --- | --- |
| Club flair choices | The club host defines the available badges | Eligible club members |
| Selected flair | The member chooses or clears their badge | Eligible members of that club |
| Watch log | The viewer marks or clears an episode | The viewer and their authorized clients |
| Topic spoiler policy | The host sets what may be spoiled in a topic | Readers with access to the topic |
| Message spoiler declaration | The post or reply author names what the message reveals | Readers with access to that message |

## Flair

In **Edit club profile**, a member picks one badge from the host’s list or clears it. Before saving, preview the badge on the club profile and a discussion byline and show who can see it. After saving, display it in both places. Use a short plain-text title and optional emoji, with the text remaining readable on its own. Hosts can add, rename, reorder, and retire badges. A cosmetic correction keeps the same badge ID and updates its appearance on older posts. A change in meaning requires a new ID and a fresh selection by the member. Retiring hides the badge and reserves its ID. Hosts keep titles and emoji spoiler-safe when they create or edit badges. If a badge is flagged as revealing, hide it from bylines and previews pending review. Membership roles such as **Host** have their own display and authority.

Store the badge definitions in host-authorized club data. Store the selection in member-authored club data as a reference to a stable badge ID in that Space. Readers check current club access and resolve the ID against the host’s current definitions. Missing, retired, or invalid IDs render without a badge. A member can edit or clear their own choice. Check current club access before serving club flair or membership information through profiles, previews, APIs, or caches. Revocation governs new responses. A client may already have received a copy. For the first version, badge choices remain club-scoped even when a club has a public landing page.

**Representation decision for this draft.** Start with a field on a member’s club profile contract, or a small member-authored Space record if a shared profile contract is still pending. Evaluate existing **Space label records** before fixing that wire shape. A conformance spike should prove that two clients can read the same member-selected token, resolve the same host definition, clear it, and deny access after revocation. AT Protocol label values are tokens. Display titles and emoji belong in the host’s badge definition. For a future public opt-in, compare a member-owned public record, which can carry a verified series AT URI, with a labeler that publishes fixed badge tokens on the member’s DID. Keep show references and progress data in structured records. Publish only the badge the member approved, and issue a negation when they remove it. Verify display and removal in each participating client before offering it there. [AT Protocol Labels spec](https://atproto.com/specs/label)

## Private watch log

On an episode page or in a club’s episode index, **Mark watched** sets a private checkmark. **Clear watched mark** reverses it. A signed-in viewer can open **Watch log** to see their marked episodes across clubs and filter by series. Start with one mark per exact episode. The current timestamp records when they first marked it, so use wording such as **Marked watched Dec 8**. Actual viewing dates, rewatches, and partial playback are candidates for future extensions.

Reuse [`watch`](../../../lexicons/watch.json) and [`watchspace`](../../../lexicons/watchspace.json), including the existing key derived from the complete episode AT URI. The same exact episode shares a mark across clubs regardless of title, numbering, or watch order. An unresolved episode can still have discussion, with watch marking unavailable until its catalog identity resolves. Before a read or write, verify the viewer’s authorization, account ownership, exact Space address, and Personal Space policy. A wrong policy yields unknown and blocks writes. A confirmed missing mark in an authorized Personal Space means **unwatched**. Missing authorization, unconfirmed storage, or a failed read means **unknown**. A mark or clear affects spoiler warnings only after the write is confirmed. Duplicate marks preserve the first mark time. If a write response is lost, read back before offering another attempt. An ambiguous outcome, including an absent mark that may have been cleared by another client, requires fresh user intent before another write.

A club may offer **Mark earlier episodes watched** as a deliberate bulk action. It previews the precise episodes in that club’s order, including any specials, and confirms only the successful writes. Skipping an episode leaves a gap. Releases, participation, and the latest episode marked watched provide no evidence that the viewer watched the preceding episodes.

## Spoiler behavior

Use the [draft topic rules and message declarations](README.md#topic-spoiler-policy). The host sets what people may discuss. The author declares which works the message reveals. The viewer’s watch log supplies a private comparison for exact episode targets. The composer and preview use the host rule independently of what the author has watched. A post outside the topic rule remains outside it even when the reader has seen everything it mentions.

| Message declaration | Reader experience |
| --- | --- |
| Explicitly spoiler-free | Show normally. |
| Episode targets, all confirmed watched | Show **Spoilers for episodes you’ve marked watched** and offer **Reveal**. |
| Any confirmed unwatched episode target | Show **Spoilers for an episode you haven’t marked watched** and offer **Reveal anyway**. |
| An unresolved episode, unknown watch status, or a non-TV target | Keep the body covered and explain the relevant warning, such as **Book spoilers** or **Viewing progress unavailable**. A TV mark cannot clear a book warning. |
| Unmarked or unfamiliar declaration | Show the host’s guidance and **Spoiler status unknown** before revealing the message. Treat legacy subjects and text as potentially revealing when they lack a safe summary. |

A mixed declaration keeps all applicable warnings. Reveal is specific to the message and separate from marking an episode watched. Default to one explicit reveal even for watched episodes. Evaluate a reply independently of its parent, and apply the same checks to a quoted excerpt as to its source. While a message is covered, show only a safe summary and warning. Exclude revealing material from bylines, page previews, search excerpts, notifications, share cards, alt text, captions, and image requests made before reveal. Use generic warnings on shared surfaces and keep watch-based warnings in the viewer’s authenticated response. Check current Space access before retrieving private content or honoring a reveal. Older clients can display fallback fields directly, so new authors should use a safe title and summary for a warned post.

## Optional progress flair

Ship selectable badges first. A later option can let a member explicitly share a snapshot such as **Watched episode 3** in one club. Preview exactly what others will see. Write only the selected claim visible to that club’s members to the club profile, without the watch timestamp or a link to the Personal Space. “Watched through episode 3” requires every episode in the club’s chosen order through that point to be marked watched. Start with manual sharing and removal. An automatic badge that follows private watch activity would need separate, persistent consent and clear behavior when the viewer clears a mark or the order changes. Flair has no role in spoiler evaluation.

## Worked example

Jo joins two Neuromancer clubs and chooses **📼 Read the book first** in one. Jo has marked episodes 1 and 3, with episode 2 still unwatched. In an episode 3 thread where earlier episode spoilers are allowed, a post revealing episodes 2 and 3 is within the host rule and still shows an unwatched-episode warning to Jo. A reply revealing the novel adds a book warning and falls outside an episode-only topic policy. Jo can reveal either message without changing their log. Other members see Jo’s chosen badge in the first club. They learn about Jo’s viewing progress only if Jo chooses to share it.

## Checks before publishing a client contract

- Use two authorized clients to mark, read, and clear the same episode. Repeat with a duplicate mark, a special listed in two sequences, a missing catalog URI, an unavailable PDS, and the wrong Space policy. Simulate a lost create response followed by a clear from the second client, then verify the first client needs a fresh mark action. Existing watch records still work without migration.
- Verify that guests and people without access to club A receive no flair for A. Revoke a viewer’s membership in A and verify that new TV Club responses omit A’s flair while the viewer can still use their own watch log in club B. An authorized fellow member can see club flair and cannot read the viewer’s log. Test fresh and previously issued Space credentials separately, recording the timing and results. Try direct links, APIs, cached pages, notification text, and a shared URL. Compare shared previews for two viewers with different marks.
- Compare spoiler outcomes in web and native clients for skipped episodes, mixed TV and book spoilers, unspecified declarations, nested replies, and a viewer whose watch log is unavailable. Verify that revealing a post writes no watch mark.
- Check that members can preview ordinary badges and see them on the profile and byline. Give the same member different badges in two clubs, then change or clear one and check the other. Verify that removing or retiring flair changes old threads without rewriting posts. Before selecting a wire representation, rehearse expansion of the club’s supported collections and grants with the current pilot and a second client.
