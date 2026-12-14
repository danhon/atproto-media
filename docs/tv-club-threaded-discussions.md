# Posts, replies and threads in TV Club

This specification describes the full product for a club of 8–20 people who watch on their own schedules. The conversation model, reading and writing experiences, and spoiler controls are agreed. We will select the December alpha subset separately. Voting and moderation remain proposals. The [club guide](../public/docs/club.md) describes the current pilot.

## Conversation model

Each club has a permanent, spoiler-free **General** topic for conversation such as show news and watch parties. Keep Introductions, Teaser impressions and Expectations spoiler-free. Give each episode its own topic, even when two episodes premiere together. In an episode topic, discuss that episode and earlier ones without revealing book spoilers.

Every topic supports the same two ways to contribute. Members with posting rights can do either.

- **Post.** Write a standalone reaction or a longer piece. A title is optional. Publishing starts a thread immediately, even if nobody replies. The author never has to choose between posting a message and creating a thread.
- **Reply.** Choose a particular post. A reply belongs to the same club, topic and thread as the post it answers. A reply can itself receive replies at any depth. Each reply identifies both its immediate parent and the opening post. Reading order and indentation can vary without changing either relationship.

### Example for web and iPhone

In Introductions, Noor posts “I’m new here” without a title. Jules welcomes Noor. Sam asks Noor a question. Noor then replies to Jules. All four posts belong to one thread. Noor’s last post answers Jules even though Sam posted more recently. A reader who opens the same conversation in another client should be able to follow that relationship.

If Sam posts “Who’s coming on Friday?” in General, that starts a separate thread. The event can be discussed without opening an episode topic. A reply in General cannot target Noor’s introduction.

### Pilot compatibility

The web pilot supports threads only in episode topics. Its three pre-premiere topics have standalone messages and no direct replies. General is new. The two-host rehearsal currently calls for a reply in Introductions. Until that topic supports replies, use an episode topic with spoiler-free test text to exercise a direct reply and record the gap separately.

Preserve existing posts and their addresses. The [draft compatibility rules](drafts/tv-club/README.md#what-to-settle-before-adoption) keep existing pre-premiere keys flat while older clients can write to them. Before enabling threaded replies there, decide how to transition those clients and topics. A flat presentation alone does not establish that a client can preserve reply relationships.

[Glossary](../GLOSSARY.md#discussion) · [Decision on threading](adr/0005-every-club-topic-supports-threads.md) · [Small-club governance research](research/small-tv-club-governance.md) · [Forum prior art](research/tv-club-forum-prior-art.md)

## Reading a conversation

### Episode, thread, and replies

Opening a topic shows a feed of opening posts. Show the author, optional title, post, reply count and a way to open the conversation. Show short posts in full and let the reader expand longer ones. Apply spoiler protections before showing any title, text or media. An empty topic shows its spoiler policy and invites members with posting rights to write the first post.

Default to **Recent activity**. A new reply brings its thread to the top, even six weeks after the episode aired. Keep older threads open indefinitely. **Newest first** and **Oldest first** order threads by their opening posts, so a new reply leaves both orders unchanged.

**Latest** brings together activity across one club, including General, pre-premiere topics and episodes. Identify the topic and link back to the conversation. Respect the reader’s spoiler boundaries throughout. For example, someone caught up through Episode 1 can browse Latest on a double-release day without seeing an Episode 2 reveal in a title, excerpt or image. Members can still open each topic directly.

```text
Episode 2                                      Back to schedule
Episode 2 and earlier spoilers. Keep book spoilers out.

[Post]                                  [Recent activity ▾]

Noor · Friday
That last call
I took the pause before the call as hesitation.
[4 replies]  [Reply]

Jules · Saturday
Did anyone catch the station announcement?
[1 reply]    [Reply]
```

### Two views of one thread

Open a thread in **Nested** view by default. Group each reply with the post it answers. Limit indentation on narrow screens and keep a link to the exact parent at every depth. In **Chronological** view, show the opening post followed by replies oldest first with the same parent links. Switching views preserves the identity of each post and its reply target.

In Nested view, readers can collapse a branch and return later to find it still collapsed. Show how many replies are hidden and whether any are unread. Collapsing a branch leaves reading progress unchanged. A member can expand it again without changing anyone else’s view.

```text
That last call                                  Back to Episode 2
[Nested ✓] [Chronological]

Noor · Friday
I took the pause before the call as hesitation.          [Reply]

  Jules · Saturday · In reply to Noor ↗
  I read the pause as waiting for a signal.             [Reply]
    [Show 2 replies · Unread]

  Sam · Sunday · In reply to Noor ↗
  Was the clock still running?                          [Reply]
```

### Private reading progress

Remember which posts a member has read across their devices. Keep progress private to that member and separate for each club and thread. Reading a thread never marks an episode watched. Opening a later reply leaves any earlier unread posts unread, even if the reader switches views.

For example, Noor reads replies 1–23 on a phone, then follows a direct link to reply 47. The link opens 47. When Noor resumes the thread on a laptop, take Noor to reply 24. Replies 24–46 remain unread until read. The numbers describe the order in this example. The same posts keep their read state if a new reply changes their position.

The web pilot currently lists episode threads by title or first line and shows chronological replies. The opening-post feed, Latest, nested view, saved branch choices and cross-device reading progress describe the target experience.

Guest pages, share previews and calendar entries carry no thread names, replies, authors, counts or moderation messages. [Club guide](../public/docs/club.md) · [Discussion visibility decision](adr/0002-directory-entries-preserve-source-visibility.md)

## Writing a post or reply

### One editor for short reactions and essays

Start with a compact editor in the topic or beside the post being answered. Show the club, topic, spoiler guidance and, for a reply, the post it answers. Let the writer expand into a dedicated writing view without losing their work or place in the conversation.

Opening posts and replies support the same content and an initial limit of 20,000 characters each. Only an opening post can have a title, and the title is optional. Provide rich-text controls for bold, italic, strikethrough, links, blockquotes and lists. Recognize familiar Markdown shortcuts as the author types. Preserve the resulting structure when another compatible client opens the post.

### Images and captions

Place an image at the insertion point by pasting, dragging or choosing it from Photos or a file picker. Require alternative text for each image and allow an optional visible caption. Keep the image, description and caption together in reading order. Apply the same club access checks and spoiler protections to the image, its previews, alt text and caption as to the surrounding post.

For example, Noor writes a long reply on the web comparing two shots. On iPhone, Jules sees the first image after the opening paragraph, Noor’s analysis between the two images, and a caption beneath the second. Both images remain private to the club.

### Quoting a passage

Select a passage and choose **Quote and reply**. Open a reply to that post with the selected passage, attribution and a link to the original. The writer can add further linked quotations without changing the reply’s parent. An ordinary blockquote or text pasted by hand carries no automatic attribution.

For example, Jules selects a line from Noor’s post, quotes a second line from Sam and replies. The reply answers Noor. If Sam’s post is later hidden, deleted or inaccessible, withhold Sam’s passage wherever the reply appears. Keep Jules’s own words and any still-visible quotation from Noor. Respect the source’s spoiler warning before displaying an excerpt. If the source changes, never attribute replacement words to the original selection.

### Preview and publication

**Preview** is optional. Show the member-facing result, including collapsed spoilers, formatted text, quotations and images. A preview must be understandable without knowing another member’s private viewing history. **Post** or **Post reply** publishes immediately when valid, with no routine confirmation. If an image lacks alt text, for example, identify the image and let the writer fix it in place.

### Drafts and interrupted sends

Autosave the draft privately for the author. Restore the correct club, topic, reply target, title, formatted body, images, quotations and spoiler choices after the writer closes the app or signs back in after expiry. Never show a previous account’s draft to the next person using the device. Check current access and the intended destination again before publishing. Restoring a draft never sends it.

| What happened | What the writer should see |
| --- | --- |
| The send definitely failed | Keep the draft available for correction or retry. |
| The connection dropped after submission | Say that publication is unconfirmed. Check for the original post before offering a retry. Keep the draft while the outcome is unknown. |
| The service confirms the original post | Open that post once, with the correct parent for a reply. Clear only the submitted draft version so later edits survive. |
| Someone edited the same draft elsewhere | Preserve both versions and explain the conflict before replacing either one. |

Cross-device drafts are a product goal subject to a separate privacy and storage decision. Settle where to store drafts and pending images, who can recover them, retention, and what happens on sign-out or loss of club access before enabling sync. The [web app’s offline rules](tv-club-pwa.md#installation-authorization-and-offline-behavior) still exclude draft text from offline storage.

### Compatibility checks

The pilot accepts plain text up to 1,000 graphemes and 4,000 UTF-8 bytes. The [rich-post draft](drafts/tv-club/README.md#reader-and-writer-agreement) proposes a separate body and a spoiler-safe plain-text fallback. Its first trial covers only part of the agreed formatting. The 20,000-character goal applies to the full contribution. Keep the existing fallback within its limits.

Before settling the portable format, agree how to count characters, captions and quotations. Test a long illustrated reply in both directions between web and iPhone, including every formatting control, a link after an emoji and two linked quotations. Check that an older client shows a safe fallback and that an editor unable to preserve the full post cannot silently discard content. [Rich-post research](research/tv-club-rich-posts.md)

## Spoiler controls

The host sets what a topic permits. The author declares what a post reveals. Each reader decides what to uncover. A reader’s private watch history informs warnings and has no effect on what the author can publish.

### Writing within a topic

Show an editable spoiler declaration on every opening post and reply. Start with the topic’s rule, such as **Spoiler-free** in General or **Through Episode 2** in Episode 2. Let the writer narrow the selection to the episodes or works the post actually spoils, or choose **Spoiler-free**. A comparison of the music in two episodes might give away only the ending of the second.

Authors can cover the entire post or just selected passages and images. Include the protected parts and linked quotations when checking the declaration against the current topic policy at publication. Covering a spoiler never permits an exception to the policy.

If a member declares an Episode 2 spoiler in a reply in Episode 1, stop publication and preserve the draft. Offer to start a new thread in Episode 2. Only move the draft if the writer chooses that option, then show the new destination and recheck the policy before posting. The new opening post has no reply parent. A book spoiler needs a topic that permits books. If none exists, keep the draft available to revise.

### Revealing content

Show spoiler-free material normally. Keep protected material covered until the reader chooses to reveal it. Offer one action per visit for spoilers through a chosen episode, such as **Show spoilers through Episode 2**. Apply that choice only to confirmed watched episodes within the selected range. A new visit starts with spoilers covered again.

Keep separate warnings for skipped episodes, books, unknown viewing progress and unmarked posts. A mixed passage stays covered while any warning still applies. The reader can choose to reveal that specific passage or post without changing the visit’s broader choice. Neither action marks an episode watched or shares viewing progress with anyone else.

Evaluate each reply independently, including when opened from a direct link. A spoiler-free “Exactly!” can be visible while its parent stays covered. A linked quotation retains the source warning even when the surrounding words are safe. Protect image bytes, alternative text and captions together. Never fetch a covered image before the reader reveals it.

### Safe titles and previews

Keep titles and previews spoiler-free even after a reader reveals a post. Use a safe title or a neutral label and let the author supply an optional safe summary. Never extract the first line of a warned or unmarked post for Latest, search, notifications or link previews. Keep private club content out of public previews entirely.

### Acceptance examples

| Situation | Expected result |
| --- | --- |
| Episodes 1 and 2 premiere together. Noor has marked only Episode 1 watched. | One choice uncovers Episode 1 spoilers throughout the visit. An Episode 2 still, its caption and alt text stay covered, including on a direct link. |
| Jules has watched Episodes 1 and 3 and chooses to show spoilers through Episode 3. | A passage about Episode 3 alone opens. A passage revealing both 2 and 3 still warns about Episode 2. |
| Sam follows a link to a spoiler-free reply quoting a covered passage. | Sam can read the reply’s own words. The quote, its parent and any protected images retain their warnings. |
| A member opens a post from an older client with no declaration. | Show a neutral label and **Spoiler status unknown** before revealing its original title or text. |

The pilot currently displays topic reminders. The [draft record format](drafts/tv-club/README.md#reader-and-writer-agreement) describes whole-post declarations. A shared format for individual passages and images still needs cross-client verification. Until a reader can identify protected parts reliably, cover the entire warned body and offer a safe fallback. See the [watch log and warning cases](drafts/tv-club/flair-and-watch-log.md#spoiler-behavior).

## Voting

This proposal shows a badge in the thread detail after the tally described below. Every invited reader, including the author and a host browsing as a member, sees the same badge. Only the signed-in viewer sees their own selection.

```text
Noor · Friday
I took the pause before the call as hesitation.
Helpful to several members
Voting closed · Your vote was Less helpful [Delete vote] [Reply]

Jules · Saturday · In reply to Noor ↗
I read the pause as waiting for a signal.
[↑ Helpful] [↓ Less helpful] [Reply]     Voting closes Saturday

Reply to Jules  [Your reply                         ] [Post reply]
```

Use one vote per member per post or reply. **Helpful** and **Less helpful** describe the contribution to the conversation. The author cannot vote on their own message. Members can change direction or press the selected button again to withdraw. The app saves the current choice, shows it privately after reload, and replaces it on change. Use an explicit vote value or a clear request so a retry cannot flip a vote. Neither direction sends a notification, changes order or visibility, or opens a moderation case.

Try a single delayed tally per post. Members have seven days from posting to vote. After that window, publish the result at the next weekly club-wide tally. Show **Helpful to several members** only when at least eight members other than the author cast a vote and at least three quarters vote up. A downvote counts against that threshold. For example, six up and two down qualify, while five up and three down yield no badge. These figures are proposed prototype settings. Show the voting deadline and let members delete their saved ballot after closing. The published badge reflects a snapshot and does not change in response to later ballot deletions. A reviewer can remove the badge if it is being used to target someone.

Members, authors, hosts, and reviewers have no totals or voter lists in their views. The hosted service stores an account identifier and choice per post, accessible to authorized infrastructure operators. Keep ballots out of reports, logs, and notifications, and set an expiry before opening voting. Even a delayed badge can reveal something when friends compare votes or know who was there. Prototype the badge and a version showing only the viewer's ballot before exposing a shared signal in the real club.

## Report and moderator review

Every post and reply has **Report**. Keep a club contact near the discussion for concerns without a post, including patterns of behavior. Let the reporter see who will receive the report before sending, choose the named alternate directly, and route a report about a reviewer away from them without a notification. Use a signed-in private receipt and publish an alternate contact that invited people can reach outside the Space, including after leaving or losing access. Recognize that the post, timing, or details can identify a reporter in a close group even when a reviewer keeps their name private. [Small-club governance research](research/small-tv-club-governance.md)

```text
Report this reply privately
What happened? [Spoiler outside this topic ▾]
Anything the reviewer should know? [                           ]
Send to [Mira · on duty ▾]             [Choose alternate Sam]
Your selected reviewer can see your account and this report.
People may work out who reported it from the situation.
[Send report] [Cancel]

Report received · C-014
Mira will respond by the next staffed day.
[My report] [Contact the alternate]
```

```text
Case C-014 · Assigned to Mira · New
Episode 2 → That last call → Jules’s reply    [Open in context]
Reason · Spoiler outside this topic         Reporter · Noor
Reporter’s note and minimal evidence, visible to assigned reviewers

[Acknowledge] [Hand off] [Ask author to remedy] [Hide in this app]
[Request access action] [Close with no action]

Reporter update · We reviewed your report and acted on the spoiler.
Author notice · This reply was hidden here under the episode spoiler
rule. You can ask Sam, who was outside this decision, to review it.
Thread notice · A reply was hidden under the club’s spoiler rule.
```

An assigned reviewer sees the author and reporter, the post in context, the reason, and any supplied detail. Ordinary posts show their author. The host sees case details only when assigned and free of conflict. An authority asked to apply an access change gets the target and minimum rationale needed. Give the author the rule, decision, duration where relevant, and an appeal contact. Give the reporter a brief outcome. A hidden post leaves a plain placeholder for replies.

Name a reviewer, backup, staffed hours, and an appeal contact who took no part in the original decision. Recuse reviewers for their own conduct, close relationships, or prior decisions. If everyone has a conflict, send the minimum case details to an agreed outside person. Restrict case access to assigned reviewers. Retain the post reference and version, reporter and reviewer identifiers, reason, action, and a deletion date. Copy a short excerpt only when needed as evidence. [Small-club governance research](research/small-tv-club-governance.md)

## Space records and hosted policy

Keep the current invitation-only `memberspace`, authority DID and Space key. In the pilot, existing standalone episode posts serve as opening posts in place. The `clubpost` record allows an optional short subject on an opening post. A reply carries two full Space record URIs. Its `root` identifies the opening post and its `parent` identifies the post it answers. When someone replies directly to the opening post, both references identify that post.

Use the URI for a stable post or thread link and, where a report needs a specific version, retain the CID separately. Validate that parents and roots resolve within the same Space, topic, and thread. Reject new cross-topic references and cycles. A reader encountering a missing root or parent can keep accessible replies under a placeholder with a link when the target becomes available. Preserve existing public topic links and gate thread and reply links through Space membership. [Post Lexicon](../lexicons/clubpost.json) · [Spaces Data](https://atproto.com/guides/spaces-data#addressing-space-records)

Authors write to their own Space repos. Compatible authorized clients can read posts and use the thread fields once they know the contract. Older clients may display those records flat. A Space controls its audience and does not encrypt records or impose per-topic spoiler barriers. Another authorized client can see any topic within it, and readers can keep their own copies. Keep ballots, report cases, and case evidence in the hosted database with distinct access controls. Writing them into the member Space would make them available to other authorized readers. Gate private reads and mutations on the current applicable membership or case role, including retries. After Space access ends, use the alternate contact for an appeal or report follow-up. [Spaces guide](https://atproto.com/guides/spaces) · [Club reader and membership code](../src/club-space.mjs)

The first hosted moderation action hides a specific post in this app. The author's record remains in their repo. An authority can revoke membership in the existing pilot, and the official moderation guide describes authority-issued `!takedown` labels that compatible clients and sync services are expected to honor. Test the label, its reversal, and warm versus fresh credentials in two clients before relying on cross-client removals. The pilot's authority is one DID, so backup review and app-level hiding do not convey authority over Space access. Rehearse how an urgent access change gets applied during a recusal or absence. Keep app hiding available to the alternate and make the limits of a hosted decision clear in the notice. Private votes and reports can stay outside any future shared thread contract. [Moderating Spaces](https://atproto.com/guides/moderating-spaces) · [Club reader and membership code](../src/club-space.mjs)

## Prototype and growth checks

The pilot scans up to six pages of 25 writer entries and four pages of 50 records per writer across all topics. The scan retains up to 2,000 matching posts. Flat pre-premiere topics show only the latest 50. Test replies across page boundaries, late arrivals, an unavailable writer and a missing parent. Check that readers see a partial history notice when the app cannot load the full conversation. Consider a private Space sync index, with membership checked on reads, when direct reads can no longer keep up. [Club reader](../src/club-space.mjs) · [Space sync](https://atproto.com/guides/space-sync)

Start with one club of 8–20 invitees and check it across two releases, including a double release or similarly busy window. Ask late readers to find an early thread and reply in context. Simulate a split vote and have participants explain what a badge, its absence, and a downvote reveal. Compare the badge view with a view that shows only the member's own vote. If readers treat a missing badge as disapproval or can infer a particular friend's vote, keep the shared badge off and test whether voting still earns its place. A quiet queue could mean few problems or a report path people distrust. Have members find the alternate, then rehearse a report about the host, a hidden post with replies, and an appeal after removal.

Open one invitation wave at a time when members can find their place in the conversation, history stays reliable, reports receive acknowledgment by the next staffed day, and an independent reviewer and a working access handoff are available. Treat 150 invitees as a cap for the exercise. Repeat the checks at each wave and grow only as far as the club can sustain them. [Small-club governance research](research/small-tv-club-governance.md)
