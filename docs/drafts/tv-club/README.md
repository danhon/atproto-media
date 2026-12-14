# Draft TV Club Lexicons

This draft explores portable topics, long illustrated posts and replies across clients. TV Club uses [topic-level spoiler controls](../../tv-club-threaded-discussions.md#spoiler-controls). The original examples include optional per-message declarations for a deferred experiment. TV Club does not ask authors for them or use them to decide what to show.

The [research note](../../research/tv-club-rich-posts.md) explains the proposed Leaflet body. The [flair and watch log draft](flair-and-watch-log.md) describes how private viewing progress affects topic entry.

| Draft | Role |
| --- | --- |
| [clubspace](clubspace.json) | Each club keeps its existing Space identity. Add the host’s topic collection alongside members’ posts. |
| [clubtopic](clubtopic.json) | Read the topic from the Space authority’s repository in that Space. Its record key matches the post’s existing `topic` string. It provides a title, threading mode, human and machine-readable spoiler policy, and optional catalog episode. |
| [clubpost](clubpost.json) | A thread starter or reply keeps its current address and required fields. Optional `body` carries formatted content. Optional `context` describes this particular message. |
| [discussionDefs](discussionDefs.json) | Shared definitions for the works a message is about and the author’s spoiler declaration. |
| [postContext](postContext.json) | In the author’s public repository, annotate an ordinary Bluesky post or reply using those same definitions. |

## An illustrated reply

Read the [topic](examples/topic.json), [thread starter](examples/root.json) and [illustrated reply](examples/reply.json) together. The synthetic club belongs to `did:web:host.example`, its Space key is `friday`, and the topic key is `episode-2`. Alex opens the thread at record key `3m22222222222`. Another member compares two episodes, formats the word “light” in bold, and places a green signal illustration between paragraphs. The Episode 2 topic policy applies throughout. In a nested reply, `root` continues to point to Alex’s message and `parent` points to the specific reply being answered.

## Topic spoiler policy

The host answers two questions independently. **Which TV episodes may people spoil here? May they also spoil books or other media?** The machine-readable `spoilerRules` and the human-readable `spoilerPolicy` travel on the same topic record. Hosts preview and save them together. A composer can generate “Episode 2 and earlier. No spoilers for books or other media.” from the chosen episode set and other-media choices, then let the host explain the rule in their own words.

| Example topic | Allowed TV episodes | Allowed other media |
| --- | --- | --- |
| [Introductions](examples/introductions.json) | None | None |
| [Episode 2 discussion](examples/topic.json) | The pilot and episode 2 | None, including books |
| [Episode 2 book discussion](examples/book-topic.json) | The same two episodes | Books |

A client implementing “through episode 2” expands the host’s chosen viewing order into explicit episode AT URIs at the time the host saves. This works for specials, double releases and clubs with different viewing orders. An empty episode list means no TV spoilers. When the complete set is unresolved, for example before a catalog record exists, omit `allowedEpisodes` and show the host’s guidance. The other-media rule still applies. An empty `allowedOtherMedia` list excludes every other medium. Selecting `book` permits spoilers for books in this topic, including when the book has no catalog identifier.

Apply the policy to the whole topic before showing any thread or reply. Compare the full set of allowed episodes with the reader’s private watch marks. An unresolved episode calls for a warning. A book topic still needs a book warning even when every episode is marked watched. When a new policy excludes material previously permitted in a populated topic, use a new topic key. Keep the original policy for entry and quotation checks on the old topic. See the [watch log cases](flair-and-watch-log.md#spoiler-behavior).

### Reader and writer agreement

- **Resolve the topic inside the club.** Use the host DID, Space and topic key together. Ignore a topic definition written by another member. A topic can exist before its episode has a verified catalog record. For new topics the host chooses a valid AT Protocol record key of at most 100 bytes. For legacy keys that cannot be addressed this way, skip the lookup and retain the pilot title and guidance. Use the same fallback for a missing definition. New writers always supply both rules and threading. Keep the title and prose when reading an older record without rules, and treat its policy as undetermined. If threading is missing, use the known pilot mode for an existing pilot key. If the policy is unknown, warn before showing any discussion content. For an unfamiliar key without a threading mode, withhold threaded composition until the host supplies a mode. Use the supplied mode even when a catalog URI is pending. A pilot episode topic is threaded and a pilot pre-premiere discussion is flat. Validate reply ancestry within the same Space and topic. An episode AT URI can occur in many clubs.
- **Use the topic as the boundary.** The composer shows the topic rule. A message field cannot weaken that rule. A plain-text post, a rich post and a reply all follow the same entry check, including links that bypass the topic page.
- **Protect previews.** Before entry, keep private thread titles, text, images, alt text and captions out of collapsed entries. Older clients use the opening post’s `subject` or the first line of `text` as a thread title. For every opening post in a topic that allows spoilers, use a safe subject or, if omitted, a safe first line. For an untitled plain-text post beginning with a reveal, supply a neutral subject such as “Episode 2 discussion” for older readers. The writer can leave the title blank. Rich bodies also need a spoiler-safe `text` fallback. Check the older client’s list with a supplied subject, an untitled plain-text reveal and a rich post without a subject.
- **Agree on a body both clients can display.** For this trial, write one inline Leaflet linear page containing text and image blocks. Support bold, italic and link facets, with offsets measured in UTF-8 bytes. Only make absolute HTTP or HTTPS destinations with a valid host clickable. Render the original text for other or malformed destinations. Use an image blob scoped to the author and Space, require descriptive alt text on illustrative images, and use a text block for a caption. Fetch the image with the member’s Space access. The profile supports linked text and passive image content. For unknown bodies, unsupported blocks or a Leaflet `blobPages` body, display the safe summary. Editors that cannot preserve the complete original should offer read-only viewing. [Leaflet schema revision used for this draft](https://github.com/hyperlink-academy/leaflet/tree/a4566273d6867733028ba133417f7c372172de40/lexicons/pub/leaflet) · [Space blob reads](https://atproto.com/guides/spaces-data#reading-records)

## Deferred experiment with message declarations

The optional `context.spoilers` examples explored a finer distinction between works a post discusses and works it reveals. The product currently skips this distinction. Preserve the examples for possible future interoperability tests. The public Bluesky experiment below is separate from TV Club topic entry.

### The same declaration on a public Bluesky post

The [public companion](examples/public-context.json) identifies the exact [synthetic source post](examples/public-post.json) by its AT URI and DAG-CBOR CID. A public reply uses the same mechanism with the reply’s own URI and CID. Accept an author declaration only if the companion and source share their repository DID and record key, the target collection is `app.bsky.feed.post`, and the CID matches the currently visible source revision. If the source changes, treat that revision as unmarked until its author updates the declaration. Follow source deletions and visibility changes. Clients that implement this companion can gate a preview. Anyone reading the original public post in another app may see it immediately. A member’s private Space messages and images stay within the club. [Source visibility decision](../../adr/0002-directory-entries-preserve-source-visibility.md)

## What to settle before adoption

Exercise a second client with the example records, an old plain-text message, a body longer than the legacy text limit, two different works with similar episode titles and a missing topic. Try a member-authored lookalike topic, a different-author public annotation, and a source edit. Upload the [example PNG](examples/signal.png) in the reply author’s Space repository. Verify that a member can fetch the exact bytes matching the reply’s CID and size, then attempt the same fetch as a nonmember and verify access is denied. Rehearse a threaded episode without a catalog URI and a flat introduction without one. While legacy clients can write to pilot topics, keep their built-in spoiler guidance and threading mode in agreement with the host record. Retain threaded episode topics and flat pre-premiere topics on those keys. Rehearse a mode change only on a new key or after retiring legacy writers. Trial a changed rule, such as allowing book spoilers, in a new opt-in topic that older clients cannot write to, or delay the change until old writers have been retired. Check writes from both clients before relying on that boundary. Confirm how older clients and the deployed Space service handle the expanded collection list and grants before publishing the candidate revision under the existing names.
