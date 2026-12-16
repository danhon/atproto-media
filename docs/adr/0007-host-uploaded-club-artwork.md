# Store host-uploaded club artwork on the host’s PDS

**Web alpha decision.** The host’s personal data server (PDS) is the source of record for uploaded club covers, background tiles, badge images and other decorations. A host can change the [club skin](0006-club-skins-and-content.md) without uploading the club’s artwork again. TV Club ships its built-in designs and their bundled artwork. Publishing a reusable skin is [separate work after alpha](https://github.com/danhon/atproto-media/issues/92).

**Current implementation.** The [PDS cover rehearsal](../PILOT.md#pds-cover-rehearsal) is opt-in. With it disabled, the existing SQLite upload path remains in use. TV Club never converts an existing upload automatically. With it enabled, the [cover publication module](../../src/club-cover-publication.mjs) saves a reference to the verified PDS record. [Member covers](../../lexicons/clubcover.json) belong to the club Space. [Public covers](../../lexicons/clubpubliccover.json) use a separate host repository collection. The [CSS prototypes](../../design/club-skins/README.md#compare-the-two-css-prototypes) still use fictional local files.

## Member-only upload and read

Rae uploads a star tile for Friday Night. Sam can use it in Rae’s club. A second club named Friday Night can have its own tile called `stars`.

```mermaid
sequenceDiagram
    actor Host as Rae
    participant App as TV Club
    participant PDS as Rae’s PDS
    actor Reader as Sam
    Host->>App: Upload stars and choose its audience
    App->>App: Verify host and process the image
    App->>PDS: Upload the processed blob as Rae
    PDS-->>App: Blob reference with CID, type and size
    App->>PDS: Write a versioned asset record in Rae’s repo for this Space
    Reader->>App: Open a club page
    App->>PDS: Verify Sam’s current Space access
    alt Authorized
        App->>PDS: Read Rae’s asset record and fetch the blob as Sam
        PDS-->>App: Image bytes
        App-->>Reader: Serve the verified image through TV Club
    else Denied or unverifiable
        App-->>Reader: Withhold private content and artwork
    end
```

1. **Upload.** Check file type, dimensions and byte limits, strip metadata and preserve transparency where needed. Upload the processed bytes with `com.atproto.repo.uploadBlob`. A blob needs a record reference to survive temporary storage. Extend the club Space definition with an asset collection and request the necessary permissions. Recheck host authority and the expected revision at the write. A failed or stale edit must leave the previous version usable. [Blob lifecycle](https://atproto.com/specs/blob#blob-lifecycle)
2. **Reference.** Give each asset a stable key in the host’s repository for this Space. The proposed record holds a typed blob reference, role and relevant description or credit. Resolve an illustrative CSS reference such as `url("asset:stars")` against this club’s approved assets. Replacing an image preserves its logical name. The current cover has one stable TV Club endpoint with a different version parameter for each approved rendition. The app supplies the URL and rejects unknown keys and remote image or font URLs.
3. **Read.** Verify the exact Space, host DID and [current reader access](0003-space-membership-and-invite-writes.md). Use the reader’s grant to call `space.getBlob({ repo: hostDid, cid })` for the referenced blob. Verify the bytes and serve a safe derivative through an app-controlled endpoint. Keep credentials out of CSS and the reading pane. Recheck access on private image requests, including cache hits. Send private responses with `Cache-Control: private, no-store`. A CID alone grants no access. [Space records and blob reads](https://atproto.com/guides/spaces-data#reading-records) · [Browser delivery](https://atproto.com/specs/blob#security-considerations)

## Limits observed on the test PDS

An invited reader whose grant named only club posts could also read the cover record and its JPEG. Treat the entire Space membership as the audience for published artwork. Keep draft artwork outside that Space.

The [two-PDS rehearsal](../../integration/two-pds/covers.md) distinguishes a fresh access check from a previously issued credential. After revocation the test PDS refused fresh authorization but still served the image with a retained credential until removal. TV Club must check current membership on every private request and withhold bytes if it cannot verify access. Tell hosts that revocation through TV Club cannot invalidate all earlier copies or credentials.

The original experiment also uses an atomic batch to record the previous revision and change the cover. Two writers following this rule cannot both spend the same revision. A client writing directly without this check can bypass it. For this reason [TV Club](../../src/club-cover-pds.mjs) creates a fresh record key for each version and verifies the exact record and bytes before changing the club’s current reference in one local transaction. A stale edit cannot overwrite the working image. An independent edit to the PDS record fails the stored CID check. Other Space readers may see earlier or in-flight versions before cleanup. Only submit artwork suitable for all members.

The cleanup queue records the intended blob and record CIDs before each record creation. Removal of superseded public records uses the exact record CID as a write precondition. Retry on authorized editor visits or with **Retry removal**. A lost write response also requires a later check after the write deadline. This needs the host’s working grant. A warning remains until TV Club can confirm the record is gone.

**Space deletion limit.** TV Club immediately stops serving replaced and removed member versions. The pinned Space API lacks the [conditional deletion required for covers and Posts](../../integration/two-pds/conditional-delete.md). A record CID can repeat after recreation. TV Club therefore checks for absence and warns the host while the old record may still be available to Space members. It never deletes by key alone. Independent owner removal is exercised only in the disposable test. Safe remote cleanup of member records remains open under [#133](https://github.com/danhon/atproto-media/issues/133).

## Cover audience and consent at opening

The cover publication module decides which version and audience apply to the club page, link preview and image URL. It consults the [private access module](0003-space-membership-and-invite-writes.md#private-reads-in-the-web-alpha) for each members-only read. A host can make a page visible to anyone with the link while keeping its cover private.

- **Members only.** Required for private clubs and the default for uploaded artwork in unlisted clubs. Keep the record and blob within the club Space. Never include private artwork or its alt text in anonymous previews, metadata or public records. Never use host credentials to fetch private artwork for a visitor.
- **Public sharing.** At opening, an unlisted club’s host can publish a separate [public rendition](../../GLOSSARY.md#discussion) of the current cover on their PDS. Show the exact image and alt text before approval. Explain that public records can spread beyond the link and saved copies may persist. A replacement image needs new approval. Even an alt-text-only edit requires explicit approval before the changed text can go public. Without an approved rendition, use bundled art or omit the image.
- **Withdrawal.** When the host withdraws the rendition or makes the club private, immediately stop serving the public copy and its metadata through TV Club. Invalidate the approval and old public image URLs. Private pages and link previews stay generic. Returning to **Anyone with the link** requires fresh approval to share artwork.
- **Deletion on the host’s PDS.** Request deletion of the withdrawn public record. If deletion is unconfirmed, keep the privacy change in effect, warn the host that the copy may still be public on their PDS, retry removal and show confirmation when it succeeds. Retrying an old withdrawal must leave any newer publication intact.
- **Drafts and CSS.** A club Space record may be readable by members. Keep unpublished drafts host-only. Storage for drafts and published stylesheets, the asset Lexicon and the CSS reference syntax remain open. Neither [CSS architecture](https://github.com/danhon/atproto-media/issues/109) changes the access rules.

## Evidence required for alpha

**Opening decision, December 15, 2026.** [PDS covers and the migration of existing covers](https://github.com/danhon/atproto-media/issues/131) block [opening](https://github.com/danhon/atproto-media/issues/57). Backgrounds, badges and other editorial features stay in [#110](https://github.com/danhon/atproto-media/issues/110). Cover storage and consent must work with standard appearance and bundled designs independently of custom CSS.

Inventory the original TV Club and every hosted club privately. For each active SQLite cover, verify migration to the host’s PDS or obtain the host’s explicit approval to retire the upload and return to bundled art. Preserve audience and alt text. Existing link visibility is not permission to create a public record. If the host cannot be reached, leave the cover unresolved and block opening. Never silently remove a cover or publish its bytes. Verify the new reference and image before switching readers, guard against changed revisions and rehearse resumable retries and rollback. Keep the previous working version on failure. Record aggregate counts and require zero unresolved covers.

On a Spaces-capable PDS, use synthetic artwork and separate host and reader accounts. Verify upload, record readback, image display from a direct reply and replacement at the same club endpoint with a new version. Test a second club with the same key, a signed-out visitor, a revoked reader with a saved URL, missing artwork, removal and a failed edit. Confirm that private bytes never appear in public responses or another club and that a missing tile leaves the discussion readable.

Approve a public rendition, edit only the members’ alt text and check that the new description stays out of public metadata until approved. Switch to private with PDS deletion unavailable. Check the signed-out page, link preview, saved image URL and host warning. Restore deletion, verify confirmation and check that making the club unlisted again does not restore the old approval.
