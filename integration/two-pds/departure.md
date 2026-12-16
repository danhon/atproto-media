# Club departure on two disposable PDSes

**Opening remains blocked under [ADR 0009](../../docs/adr/0009-club-departure-and-deletion.md).** On December 16, 2026, the [offline experiment](README.md#reproduce-the-departure-blocker) reproduced three cases where a delete erased newer work. Both servers ran `@atproto/pds` 0.7.1 with `@atproto/lex-space` 0.1.0 clients. All records and accounts were synthetic.

## What removal hides

The [comparison](rejoin.mjs) gave the same member one Reply in Introductions and another in Episode 1 in each of two private clubs. The counts below show earlier Replies visible to the Host through TV Club.

| Step | Club A | Club B | Host reads by saved address |
| --- | --- | --- | --- |
| Original membership | 2 | 2 | 4 of 4 |
| Remove from both | 0 | 0 | 4 of 4 |
| Invite back to both | 0 | 0 | 4 of 4 |
| Reply in Introductions in A only | 2 | 0 | 4 of 4 |
| Check again two seconds later | 2 | 0 | 4 of 4 |

Removal denied the member a fresh read of the Host’s Post. The Host still had access to every original Reply. TV Club [selects authors from the writer list](../../src/club-space.mjs). Removal changed the author to `repoRemoved` in both clubs. Only the club with a new write returned to `repoWrite`. This reproduces the [two-host observation](https://github.com/danhon/atproto-media/issues/67#issuecomment-7780621272) on the pinned provider. See also [previously issued credentials](revocation.md).

## What the author can delete

The [cleanup experiment](departure.mjs) tested two orders. In one club the author deleted contributions before roster removal. In another the Host revoked access first. Each club had a titled Opening post, a Reply and 200 Posts from a second client. TV Club reported a partial read. The author’s complete paginated inventory found all 202 in each club.

- A separate cleanup grant with `read_self` and `delete` covered the author’s Posts in one Space. The PDS denied attempts to read a Host Post, create a Post, list the other club’s Posts or delete there. The normal discussion grant could not delete.
- Both existing and newly seeded cleanup grants worked after removal. Independent readback found zero remaining author Posts in both clubs. The Host’s records and the author’s control Post in another club were unchanged. After rejoining and posting in only one club, no deleted Posts returned. A surviving Host Reply still contained the original parent address, including the former author’s identifier.
- A simulated timeout on page two aborted the inventory. Revoking a test grant at the issuer after page one caused HTTP 401 on continuation and deletion. A fresh seeded grant recovered the complete inventory while TV Club still denied discussion access.

## What prevents safe deletion

1. A second client edited a Post after cleanup read its record CID. Deleting by address erased the edit.
2. We discarded the acknowledgement of a successful delete and verified absence independently. After rejoining, the author created a different Post at that address. Repeating the old delete erased the replacement. The experiment deliberately replayed the request to test provider behavior.
3. We repeated the second case with the exact original record, including its timestamp. The new write had the same address and CID. Repeating the old delete erased it too.

Keep cleanup pending on uncertainty. A last-minute read leaves a window for another write. As with [cover withdrawal](covers.md#provider-requirement-for-safe-member-removal), require the provider to check the expected version inside the delete. A record CID alone cannot distinguish the two writes in case 3. Test a provider-enforced revision that changes on recreation or equivalent protection against reuse. A club-scoped address hash alone also cannot distinguish those writes when deciding what to hide.

The harness uses Host roster changes for both orderings. It does not implement voluntary departure, app suppression, profile and quotation cleanup, recovery UI or the rejoin gate. Direct grant issuance cannot establish that a former member can renew permission in a browser. Keep the [opening checks](../../docs/LIVE-ACCEPTANCE.md#verify-departure-and-deletion) open and the privacy statement in draft.
