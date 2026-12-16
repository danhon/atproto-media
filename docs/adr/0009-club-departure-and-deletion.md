# Delete a member’s contributions when they leave a TV Club

**Accepted for the Neuromancer alpha. Implementation and verification are pending.** During the [two-host rehearsal](https://github.com/danhon/atproto-media/issues/67#issuecomment-7780621272), a member’s earlier Replies disappeared on removal and reappeared across two Topics after they returned and posted again. We choose contributor privacy over an uninterrupted Discussion history. [Departure](../../GLOSSARY.md#discussion) ends membership. Confirming deletion requires separate evidence.

## What members should know

**Draft for the privacy statement. Publish only after the [opening checks](../LIVE-ACCEPTANCE.md#verify-departure-and-deletion) pass.**

> If you leave a club or its host removes you, you lose access to the discussion. Either action starts permanent deletion of everything you contributed to that club, including your posts, replies, thread titles, club profile and avatar. This includes posts you made in that club through another app. Your other clubs and public account profile are unaffected.
>
> Your posts live on your account server. When you join, we ask separately for permission to find and delete your own posts in this club. The host can trigger removal but never receives that permission. If you already belong to the club, we’ll ask you to accept this policy and renew permission before you participate again. We need your permission to delete existing posts from your server.
>
> We hide your contributions immediately. If your server is unavailable or needs your permission again, deletion can take longer. You can request deletion, check progress and renew permission privately from your account without rejoining. You can rejoin once cleanup is confirmed. Your old posts stay gone.
>
> Other people’s replies remain. TV Club removes linked quotations and replaces missing messages with anonymous placeholders. Another app may still show an account identifier in a reply reference. We cannot recall copies people saved or words they typed themselves. You can report a privacy concern even after leaving.
>
> We keep no separate discussion archive. While deletion is pending we protect the record identifiers, versions and permission references needed to finish. Afterwards we keep only club-specific fingerprints of removed record addresses for this purpose, so old content cannot return. They contain no message text. Hosts and members cannot inspect them. We keep them for the club’s lifetime unless we can establish that the records cannot return.

## What TV Club must enforce

- **Consent.** Require explicit acceptance and an author-only grant limited to listing and deleting the member’s own Posts in this Space. Keep it separate from reading the Discussion or posting. Existing members must accept and renew before participating again. Never delete existing PDS records without authorization.
- **Departure.** Use one module for leaving and Host removal. Before removal, show the Host the specific account and require confirmation of the permanent consequences. Revoke access and suppress contributions immediately, including profile fallbacks, attribution and local lookups. Preserve other authors’ records and [Thread relationships](0005-every-club-topic-supports-threads.md). Offer a private recovery path outside the club.
- **Verification.** Inventory every contribution from the departing membership on the author’s personal data server (PDS). The bounded Thread page and writer list cannot establish completeness. Confirm deletion and verify absence with a subsequent authorized read. A timeout, denial or partial scan leaves deletion pending. Stop and reconcile changed records and ambiguous retries. An old request must never delete a later contribution, even at the same address with identical bytes. Require [provider protection against reuse](../../integration/two-pds/conditional-delete.md).
- **Return.** Block renewed participation until cleanup is confirmed. Discard temporary deletion data on confirmation. Match previously removed addresses with club-scoped keyed hashes. Preserve neither message bodies nor a separate archive.

Use **Removal pending**, **Removed from TV Club, PDS deletion pending** and **Deletion confirmed** for contributions and [artwork](0007-host-uploaded-club-artwork.md). Each module verifies its own work. If a provider cannot meet these guarantees, keep opening blocked pending an explicit operator decision.
