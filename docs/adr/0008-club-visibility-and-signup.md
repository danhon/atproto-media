# Choose visibility before publication and offer signup from private links

**Decided for the Neuromancer web opening, December 15, 2026.** Track [setup](https://github.com/danhon/atproto-media/issues/129) and [signup](https://github.com/danhon/atproto-media/issues/130) separately. The [live checklist](../LIVE-ACCEPTANCE.md#before-opening-tv-club) records what to prove.

## The first publication sets the audience

Rae names a club *Friday Night*. Before creating it, Rae must choose **Invited members only** or **Anyone with the link**. Neither is preselected. Show how the landing page and shared link will appear to a signed-out visitor for each choice. A private club shows generic TV Club information. An unlisted club can show its name, welcome message, schedule and [approved public artwork](0007-host-uploaded-club-artwork.md). In both cases discussions require membership.

A link preview can outlive a visibility change. Store the choice with the creation attempt, including across consent renewal and retries. Make the audience effective when the club first becomes reachable. Never publish an unlisted page as a step toward a private one. Reject missing or invalid choices. A conflicting retry must show the saved result or an explicit conflict without overwriting it. Preserve existing club URLs, Space identities and visibility.

## Account creation is available without proving the club exists

Sam follows a reply link without an account. With provider signup enabled, the same generic entry screen offers sign-in and account creation for private, unknown and unpublished club addresses of the same valid form. A different response at any step could disclose a private club. Preserve parity in status, metadata, links, signup requests, cancellations and return from the provider. Never disclose the host, name, schedule, artwork, skin or messages before access is verified.

Use site account authorization and preserve the validated original destination, including the selected reply. After registration Sam can copy their stable account identifier (DID) on the generic screen and send it privately to whoever shared the link. An account grants no membership and the waitlist is bypassed. After the host invites that account, Sam reopens the link, consents to the Space and sees the exact reply. Recheck access on return. A missing invitation, wrong account or revocation must reveal no private details. Keep the [membership guarantees](0003-space-membership-and-invite-writes.md) and [permanent addresses](0004-public-launch-links.md).

Rehearse both visibility modes with a fresh provider account before general enablement. A generic entry screen can also start account creation for a well-formed link to a nonexistent club. That is intentional. Continue rejecting unsupported destinations, arbitrary return URLs and expired or replayed attempts.

## Returning to a Reply

The browser captures the original address, including its fragment. The [destination module](../../public/club-destination.mjs) preserves the [Reply destination](../../GLOSSARY.md#discussion) through sign-in, signup, Space consent, cancellation and retry. Each step still validates its own return paths and permissions. Preserve the validated URL, query order and sorting through consent.

| Link | Expected result |
| --- | --- |
| The validated `message` selects Sam’s reply 16, but the fragment points to Rae’s reply 15. | Correct only the conflicting `#message-…` fragment. Highlight and scroll to Sam’s reply. |
| The link has no fragment or has an unrelated anchor such as `#club-access`. | Preserve the absence of a fragment or keep the supplied anchor. |
| Only the fragment identifies a reply. | Scroll locally if the post is on the page. Do not search other pages. |
| The reply moved since the link was shared. | Display the page containing the reply even if `page` is stale. New shared links include both `thread` and `message` and work independently of page number. |

If the linked reply is missing, follow the [Thread page rules](../tv-club-threaded-discussions.md#thread-pages-in-the-web-alpha). **Retry** requests the original thread and reply together and checks access again. If access still holds, retain the available posts and notice until the reply is found. Otherwise return the usual access response for that club.
