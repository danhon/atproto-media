# Cover access and withdrawal on two disposable PDSes

Run the [quick Docker check](README.md) for [#132](https://github.com/danhon/atproto-media/issues/132). Keep the network disabled. The [cover proof](covers.mjs) runs after the existing post and watch checks. The longer revocation timing command measures posts separately.

The quick run passed on December 15, 2026 with `@atproto/pds` 0.7.1 and `@atproto/lex-space` 0.1.0. It adds two candidate records to an in-memory copy of the [club Space Lexicon](../../lexicons/clubspace.json). The SDK builds and uses that schema for discussion and artwork. Rae and Jo have distinct DIDs on one PDS. Sam uses the other PDS. Each club has the same Space key `covers` and the same record key `cover`. The club host is both the Space authority and the repository owner.

## Grants and consent

**An existing discussion reader can read the cover.** Sam's grant naming only `clubpost` with `read` and `create` also reads the host's `clubasset` record and JPEG after invitation. A Space credential allows reads beyond the named collection here. Treat every member with Space read access as a potential reader of all published artwork. Keep host-only drafts elsewhere. Explain this audience before upload.

The host uses a separate test grant with `blob:image/jpeg`, self-authority Space access for `clubasset` (`read_self`, `create`, `update`, `delete`) and `clubedit` (`create`). The blob permission is account-wide for that MIME type. Sam's separate reader grant names the host DID, Space key and `clubasset` with `read`. An attempted upload with that grant fails with HTTP 403 `ScopeMissingError`. A host consent flow must explain and obtain the new upload and mutation permissions. These experiments leave TV Club's grants unchanged.

## What the proof checks

- **Upload and readback.** Generate small solid-color JPEGs with Sharp. Each host calls `com.atproto.repo.uploadBlob`, checks MIME type, size and CID against the bytes and creates a [clubasset](clubasset.json) record with the typed blob reference, alt text and a fresh revision UUID. The key fixes the role. Read the exact record URI back with host and member credentials. Check the metadata, verify the bytes through `space.getBlob` and compare against the generated image.
- **Audience.** Anonymous public repository lookups and listings reveal neither record. Anonymous `space.getBlob` returns HTTP 401. Public `sync.getBlob` returns `BlobNotFound` even with the correct host DID and CID. Before invitation, TV Club's policy and roster check fails for Sam and the authority refuses a new Space credential. After invitation Sam reads Rae's cover and replies to Rae's post. Substituting Jo's repo or blob in Rae's Space fails. Even with a separate OAuth grant for Jo's Space, Sam cannot obtain its Space credential. Jo can still read the same image.
- **Revocation.** Removing Sam immediately fails TV Club's roster check. Fresh clients with the same OAuth grant fail at `authorizeSpaceSync` with `SpaceNotFound` for both record and saved CID. The client holding an earlier Space credential can still fetch the record and bytes. Removing the only reference makes both unavailable even to that client. This samples a warm credential once. [The timing run](revocation.md) measures posts, not blobs.

## Replacing or removing a cover

The pinned Space write methods have no expected record CID precondition. Reading the revision just before a write still allows another writer to commit in between. The experiment uses a single `com.atproto.space.applyWrites` batch for clients that follow the same rule.

1. Create a [clubedit](clubedit.json) record keyed by the exact previous **record CID** from the host's edit. Keep this marker. A second attempt to consume the same revision must fail.
2. In that same batch, update the stable cover record with a fresh UUID or delete it. A new UUID keeps the record CID distinct even if the host restores a previous image and alt text.

Two separately authorized clients start with the same cover. Referencing Jo's blob in Rae's edit fails with `BlobNotFound`. The original still reads, and the next edit can claim that revision successfully. After the first client replaces it, both a stale replacement and a stale removal fail with `RecordAlreadyExists`. Readback verifies the winning record and image. The old CID is unavailable from the Space when its last reference is gone.

This only protects cooperating clients starting with a genuine revision of that exact cover. A separate writer can still call unconditional `putRecord` or `deleteRecord`. The proof exercises both on Jo's Space. The candidate adds one durable, member-readable marker per edit. Removing markers would reopen stale writes. A shipping design needs a provider-enforced precondition or coordination across every writer, plus a way to validate revision provenance, reconcile a lost response and report conflicts to hosts.

## TV Club record and blob checks

The [application transport](../../src/club-cover-pds.mjs) takes a different approach to concurrent edits. Each Space or public version gets a fresh UUID key. TV Club verifies readback before switching the local reference in a transaction. The stable `cover` key and edit markers above are confined to the earlier experiment.

An independent owner client can reuse that UUID. On December 16, 2026 the owner-edit check changed the purple JPEG to orange while preserving the exact Space, host, key, version and description. A stale read and a cleanup attempt from TV Club both failed. The replacement record retained its new CID and orange bytes until the disposable owner removed it.

The application check also passed on December 15 with a synthetic purple JPEG and separate host and reader grants. The reader fetched a members-only [Space cover](../../lexicons/clubcover.json). Mismatched alt text and a duplicate create failed. The host created a separate [public record](../../lexicons/clubpubliccover.json). An anonymous client fetched it without an Authorization header. After repeated withdrawal, the anonymous record was gone and `com.atproto.sync.getBlob` returned `BlobNotFound` while the member could still fetch the image. TV Club refused to remove the Space record without a conditional write. A separate fixture owner removed it, then TV Club verified absence. This says nothing about copies made elsewhere.

## Provider requirement for safe member removal

On December 16, 2026, the latest published [PDS 0.7.1](https://www.npmjs.com/package/@atproto/pds/v/0.7.1) matched the fixture. Its [Space delete handler](https://github.com/bluesky-social/atproto/blob/a0c2f47a56d4fb335e5f93a60a6cab85a19a0b7d/packages/pds/src/api/com/atproto/space/deleteRecord.ts) checks only existence inside the transaction. The [batch handler](https://github.com/bluesky-social/atproto/blob/a0c2f47a56d4fb335e5f93a60a6cab85a19a0b7d/packages/pds/src/api/com/atproto/space/applyWrites.ts) accepts no record or commit precondition. Upgrading `@atproto/lex-space` from 0.1.0 to [0.1.2](https://www.npmjs.com/package/@atproto/lex-space/v/0.1.2) cannot fix this. Both clients send only the address for a delete. Adding `swapRecord` to the options leaves the [request body](https://github.com/bluesky-social/atproto/blob/a0c2f47a56d4fb335e5f93a60a6cab85a19a0b7d/packages/lex/lex-space/src/space-client.ts) unchanged. The [public repository procedure](https://github.com/bluesky-social/atproto/blob/a0c2f47a56d4fb335e5f93a60a6cab85a19a0b7d/lexicons/com/atproto/repo/deleteRecord.json) cannot address a Space.

### Upstream request for [#133](https://github.com/danhon/atproto-media/issues/133) · Support conditional deletion of a Space record

Rae removes a club cover. Before the queued delete reaches the PDS, another client edits its description under the same key. A preliminary read cannot protect that edit. The blob CID and application version can both stay the same.

Please provide a distinct Space deletion procedure requiring the expected **record CID** so an older provider rejects the operation. Apply normal Space delete authorization before disclosing whether a record exists. Within one write transaction, look up the exact Space, repository, collection and key, compare the CID and delete only on a match. Return an identifiable conflict on mismatch and preserve the replacement and its blob references. Permit safe repetition when the record is already absent. Never fall back to a key-only delete.

### How to check a future implementation

Run `node --test test/club-cover-conditional-delete.test.mjs` to exercise the [contract](conditional-delete.mjs) with an [in-memory model and deliberately faulty implementations](../../test/club-cover-conditional-delete.test.mjs). These tests make no provider calls. Start with empty locations. A caller without permission must receive the same denial whether the record is absent, matches the expected CID or has changed. The lost-response case discards the acknowledgement after a completed delete and retries after another owner client reuses the key.

A future provider test can call `checkConditionalDelete({ put, read, remove })` in an isolated fixture with disposable accounts. Verify the provider build, authenticated writer DID, grants and actual record addresses during setup. Use one collection, UUID key and version across three locations. Bind `club` to Rae’s Space, `otherSpace` to a second Space owned by Rae, and `otherOwner` to Jo’s Space with the first Space’s key. Clean up the fixture even on failure.

- `put(location, bytes, alt)` creates or replaces through an independent owner client.
- `read(location)` independently verifies the complete address and blob, returning a fresh `{ recordCid, version, bytes, alt }` with a CID string and JPEG Buffer. Return `null` only for verified record absence.
- `remove(location, expectedRecordCid)` always uses Rae’s grant limited to the first Space. Map documented outcomes to `ok` (deleted or already absent), `conflict` or `denied`. Propagate unexpected failures. The signal must come from the provider, never from a client-side comparison.

Passing these examples cannot establish atomicity alone. Verify the provider’s comparison and mutation share a transaction, including under a competing writer, before the [provider rehearsal](../../docs/club-cover-rehearsal.md#qualify-a-provider-for-automatic-removal).

Until that passes, keep [the current host grant](../../src/club-cover-pds.mjs) and check only for absence. A version string alone cannot establish support on a host’s PDS. Before enabling deletion, verify the signed-in host and Space on the host’s current PDS, obtain fresh host consent for `delete` on the cover collection and leave reader grants unchanged. Never retry by key alone. Keep cleanup pending until an authorized read confirms `RecordNotFound`.

## What remains before opening

The fixture seeds grants directly. The [browser](../../scripts/verify-tv-club-browser.mjs) and [HTTP](../../test/club-rehearsal-hosts.test.mjs) tests use a simulated cover service. Rehearse [real provider consent and delivery](../../docs/PILOT.md#pds-cover-rehearsal) separately. Run the [private inventory and migration rehearsal](../../docs/club-cover-rehearsal.md) under [ADR 0007](../../docs/adr/0007-host-uploaded-club-artwork.md).
