# Rehearse moving TV Club covers

Use [ADR 0007](adr/0007-host-uploaded-club-artwork.md) for the audience rules. A real-provider rehearsal with synthetic artwork belongs to [#133](https://github.com/danhon/atproto-media/issues/133). Moving existing uploads is separate work under [#134](https://github.com/danhon/atproto-media/issues/134). Keep live settings unchanged during rehearsal.

## Dry run

Use a consistent, private SQLite backup made with the SQLite backup API. Keep the backup and any sidecars outside the checkout in a directory accessible only to its owner. Copying the database file alone while the app is running can miss recent writes. Identify the source database and backup time privately.

From the project root with Node 22.19 or later in the 22.x line, supply the backup path explicitly.

```sh
node scripts/club-cover-inventory.mjs "$PRIVATE_BACKUP"
```

The [inventory](../scripts/club-cover-inventory.mjs) opens SQLite read-only without contacting a PDS. It counts the original TV Club once under its storage key, all ready hosted clubs, and any unassociated saved appearance as an exception. A pending setup without artwork adds no club. The counts describe one snapshot.

| Counts | Meaning |
| --- | --- |
| `clubs`, `noUpload` | Published clubs examined and clubs without an active upload. An empty slot alone cannot establish that its host approved retirement. |
| `privateUploads`, `unlistedUploads` | Active SQLite uploads with a saved page revision, artwork version, description and encoded image, grouped by club visibility. Both require host decisions. |
| `incomplete` | Needs private review. Examples include an orphaned appearance, missing revision or description, inconsistent visibility or an unexpected public rendition. |
| `pdsReferences`, `publicRenditions` | Local references with expected fields. The second count is a subset of the first. Verify actual bytes and access separately. |
| `pendingMemberChecks`, `pendingPublicRemovals` | Outstanding record checks, including writes in progress. Retry after they settle. |

Exit **2** means the inventory failed. Exit **1** means local uploads, exceptions or outstanding checks remain. Exit **0** means no such rows appeared in this snapshot. A clean inventory alone cannot prove migration, approval, deletion or readiness to open.

## Provider rehearsal

Use an isolated TV Club instance and disposable clubs on a Spaces-capable provider. Use two host accounts, an invited reader and a signed-out browser. Keep the original and the hosted club distinct. Run the [offline check](../integration/two-pds/covers.md) first.

1. With local storage enabled, save distinct synthetic covers and descriptions in a private club and an unlisted club. Save a backup and run the inventory. Keep a second editor tab open with the old form.
2. [Enable PDS covers](PILOT.md#pds-cover-rehearsal) on the rehearsal instance. Renew the host and reader grants. The old upload form must reject edits until refreshed. Guests must see neither image nor description. Confirm a private link looks like an unknown club to a guest.
3. As the host, choose **Move saved cover to my PDS**. Interrupt readback in a controlled fixture and confirm the old member image, description and revision remain usable. Retry after restoring access. Verify the JPEG byte digest and exact description match the saved original privately. Resubmitting the old revision must leave the verified version unchanged.
4. In each trusted skin and standard appearance, open a direct Reply as the reader. Test GET and HEAD with the saved URL. Revoke the reader and repeat after a warm read. Check the other club and the guest view. None should receive the member image. Check that the discussion stays readable when the image is unavailable.
5. For the unlisted club only, approve the exact saved image and description. Verify anonymous page, Open Graph and public image delivery. Change only the description. Check that both the old public URL and public metadata disappear. Approve again, interrupt public deletion and switch to private. Check the warning, restore access and retry. Verify confirmation and ensure changing back leaves the cover members-only.
6. Replace a members-only cover. Confirm that TV Club stops serving the old URL immediately. With the [pinned provider](../integration/two-pds/covers.md#provider-requirement-for-safe-member-removal), expect the old record to stay pending while it exists. A timeout, access denial or unavailable Space must leave the warning in place. After the owner independently removes the disposable record, retry and confirm the warning clears. This proves an absence check only.
7. On a fresh disposable copy, rehearse retirement through **Use a solid background** with host approval. Leave another upload untouched. The inventory must still flag that upload. Repeat after the outstanding host authorizes migration or retirement.

## Qualify a provider for automatic removal

Use the [shared qualification checks](../integration/two-pds/conditional-delete.md) with disposable records. Track provider support in [#137](https://github.com/danhon/atproto-media/issues/137) and cover integration in [#133](https://github.com/danhon/atproto-media/issues/133). Continue other rehearsals with member deletion disabled.

| Case | Required observation |
| --- | --- |
| Matching record | The host authorizes deletion of the exact write, including its provider revision. The record is absent on a fresh read. A same-key record in another club still reads correctly. |
| Concurrent replacement | Pause after TV Club reads the record. Another owner client replaces the bytes under the same key, version and description. The provider rejects the stale delete and the replacement record and bytes still match the second client’s edit. |
| Identical recreation | Restore the exact image, version and alt text under the deleted key. The CID repeats. The old request must fail and the restored bytes must remain readable. |
| Lost response | Interrupt the response and retry from a second editor. Confirm only after a fresh read reports the record missing. A late response cannot clear a newer failed check. |

Record the provider build and outcome for each case. Confirming a record is gone says nothing about a blob referenced elsewhere or copies that readers saved.

## Rollback and evidence

Before cutover, a failed verification leaves the previous reference active. After cutover, rehearse recovery on an isolated copy with traffic and outbound writes disabled. Compare the saved revision with the latest host edits. Verify the backup restores the original image and description without undoing a newer decision or revealing a private cover. Reconcile any remote records and pending withdrawals separately. Turning the feature off hides PDS covers and can expose an older unlisted SQLite upload. Never treat the switch as a restore operation.

For the real migration, reconcile every baseline upload privately with its host’s decision, current revision and readback or retirement result. Refresh the inventory after any intervening edit. An unreachable host remains unresolved. Record aggregate totals, exceptions, rollback result, candidate revision and provider outcome in [#131](https://github.com/danhon/atproto-media/issues/131). Keep account identifiers, URLs, CIDs, descriptions, image bytes and backups out of that report. Opening requires zero unresolved uploads and the provider checks above.
