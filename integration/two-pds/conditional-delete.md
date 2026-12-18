# Conditional deletion of Space records

**18 December 2026.** A [disposable PDS patch](conditional-delete-pds/README.md) passed both sets of checks. A CID-only control failed on identical replacements. The unmodified build still lacks the operation. [Maintainer questions](../../docs/drafts/groups-and-spaces-requirements.md) include how to advertise support and handle versions across migration.

[Shared opening blocker #137](https://github.com/danhon/atproto-media/issues/137) covers [members-only artwork #133](https://github.com/danhon/atproto-media/issues/133) and [departing authors’ Posts #138](https://github.com/danhon/atproto-media/issues/138). Public renditions use the separate public repository operation. The current Space provider fails these requirements. [Cover evidence](covers.md#provider-requirement-for-safe-member-removal) · [Post evidence](departure.md#what-prevents-safe-deletion)

## Upstream request

[Upstream issue #5736](https://github.com/bluesky-social/atproto/issues/5736) proposes a record CID check. [Dan’s reply](https://github.com/bluesky-social/atproto/issues/5736#issuecomment-7792944020) explains why the [standalone example](REPRO.md) of identical recreation needs a stronger check. [Reply and separate questions](upstream.md)

Rae removes a cover just as another client edits its description. Sam leaves a club, rejoins and restores a Post at the same address. A delayed cleanup request must preserve each new write, even when Sam restores the exact original bytes, including the timestamp. In that case the content identifier (CID) repeats.

Provide a documented conditional Space delete that older servers cannot silently treat as unconditional. Return a revision with the record in authorized reads and inventory. It must distinguish writes across deletion and recreation. A transactionally checked repository revision that advances on every mutation is one option. Equivalent protection is acceptable.

1. Authorize deletion for the exact Space, owner repository, collection and key before disclosing presence or conflict. Keep the host’s cover permission separate from each author’s permission to list and delete their own Posts.
2. In the transaction that deletes the record, check the expected write. A mismatch must return a recognizable conflict and preserve the current record and blob references. An already absent target may return success. Preserve records in other locations. Require the same protection for any batch delete used by the client.
3. Document how to detect support, obtain the precondition and reconcile lost acknowledgements. A caller must never silently downgrade to address-only deletion.

## Qualification

Run `node --test test/club-cover-conditional-delete.test.mjs` to exercise the [shared checks](conditional-delete.mjs) on an in-memory model and deliberately incorrect implementations. This tests the checks themselves. It does not qualify any PDS.

On a candidate build, use disposable accounts and call `checkConditionalDelete(adapter, kind)` separately for `cover` and `post`. Start with three empty locations using the same collection and key. Bind `club` to the authorized target, `otherSpace` to another Space for the same owner and `otherOwner` to another owner. Use valid cover and Post keys. Check the actual addresses, owners and grants.

- `put(location, value)` uses an independent authorized writer. Keep all supplied fields identical across restorations, including cover version or Post timestamp.
- `eraseAsWriter(location)` deletes the disposable fixture through that independent writer. The harness checks absence and restores identical content before sending the first cleanup request for this version. The [one-PDS reproduction](REPRO.md) shows why deduplicating retries alone cannot protect this write.
- `read(location)` checks the exact record and, for covers, the downloaded JPEG. Return a fresh `{ recordCid, revision, value }` with string identifiers and the normalized input fields. Return `null` only after authorized confirmation of absence.
- `remove(location, { recordCid, revision })` always uses the original grant limited to the target. Map provider outcomes to `ok`, `denied` or `conflict`. Propagate unexpected failures. A local preflight comparison cannot stand in for a provider condition.

Verify the provider’s transaction and the requests delivered to it. Include concurrent edits, a lost response followed by different and identical recreations, and an unauthorized caller facing absent, matching and changed records. Record build and aggregate outcomes in #137. Do not publish identifiers or private material.

Keep local withdrawal and suppression effective during outages. Leave remote deletion pending on unsupported providers, conflict, incomplete inventory, denial or uncertainty. Never adopt the replacement’s revision just to make a retry succeed. Confirm absence with a fresh authorized read before discarding retry data. Separately rehearse [cover consent](../../docs/club-cover-rehearsal.md#qualify-a-provider-for-automatic-removal) and [departure and recovery](../../docs/LIVE-ACCEPTANCE.md#verify-departure-and-deletion).
