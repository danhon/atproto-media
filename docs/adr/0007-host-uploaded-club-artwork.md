# Store host-uploaded club artwork on the host’s PDS

**Web alpha decision.** The host’s personal data server (PDS) is the source of record for uploaded club covers, background tiles, badge images and other decorations. A host can change the [club skin](0006-club-skins-and-content.md) without uploading the club’s artwork again. TV Club ships its built-in designs and their bundled artwork. Publishing a reusable skin is [separate work after alpha](https://github.com/danhon/atproto-media/issues/92).

**Current implementation.** TV Club [saves a processed JPEG](../../src/club-appearance.mjs) in the club’s SQLite appearance entry and [serves a versioned cover](../../src/server.mjs). The [two CSS prototypes](../../design/club-skins/README.md#compare-the-two-css-prototypes) use fictional local files. Neither exercises PDS uploads. The [club Space Lexicon](../../lexicons/clubspace.json) currently lists only club posts.

## Proposed member-only upload and read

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
2. **Reference.** Give each asset a stable key in the host’s repository for this Space. The proposed record holds a typed blob reference, role and relevant description or credit. Resolve an illustrative CSS reference such as `url("asset:stars")` against this club’s approved assets. Replacing the tile changes its content identifier (CID) while keeping the key. The app supplies the URL and rejects unknown keys and remote image or font URLs.
3. **Read.** Verify the exact Space, host DID and [current reader access](0003-space-membership-and-invite-writes.md). Use the reader’s grant to call `space.getBlob({ repo: hostDid, cid })` for the referenced blob. Verify the bytes and serve a safe derivative through an app-controlled endpoint. Keep credentials out of CSS and the reading pane. Recheck access on private image requests, including cache hits. Send private responses with `Cache-Control: private, no-store`. A CID alone grants no access. [Space records and blob reads](https://atproto.com/guides/spaces-data#reading-records) · [Browser delivery](https://atproto.com/specs/blob#security-considerations)

## Limits observed on the test PDS

An invited reader whose grant named only club posts could also read the cover record and its JPEG. Treat the entire Space membership as the audience for published artwork. Keep draft artwork outside that Space.

The [two-PDS rehearsal](../../integration/two-pds/covers.md) distinguishes a fresh access check from a previously issued credential. After revocation the test PDS refused fresh authorization but still served the image with a retained credential until removal. TV Club must check current membership on every private request and withhold bytes if it cannot verify access. Tell hosts that revocation through TV Club cannot invalidate all earlier copies or credentials.

The experiment also uses an atomic batch to record the previous revision and change the cover. Two writers following this rule cannot both spend the same revision. A client writing directly without this check can bypass it. [Production integration](https://github.com/danhon/atproto-media/issues/133) must account for that limitation before relying on a revision check.

## Cover audience and consent at opening

- **Members only.** Required for private clubs and the default for uploaded artwork in unlisted clubs. Keep the record and blob within the club Space. Never include private artwork in anonymous previews, metadata or public records. Revocation can stop future reads through TV Club. It cannot recall downloaded copies.
- **Signed-out visitors.** An unlisted club’s host can explicitly publish a separate public rendition on their PDS. Explain before confirmation that a public record can spread beyond the link and that saved copies may persist. Tie consent to the specific artwork. A new upload or a visibility change never grants public permission. Without approval use bundled art or omit the image. Private club pages and link previews stay generic. Stop serving a withdrawn rendition through TV Club and explain the limits of recalling public copies. Never use host credentials to fetch private artwork for a visitor.
- **Drafts and CSS.** A club Space record may be readable by members. Keep unpublished drafts host-only. Storage for drafts and published stylesheets, the asset Lexicon and the CSS reference syntax remain open. Neither [CSS architecture](https://github.com/danhon/atproto-media/issues/109) changes the access rules.

## Evidence required for alpha

**Opening decision, December 15, 2026.** [PDS covers and the migration of existing covers](https://github.com/danhon/atproto-media/issues/131) block [opening](https://github.com/danhon/atproto-media/issues/57). Backgrounds, badges and other editorial features stay in [#110](https://github.com/danhon/atproto-media/issues/110). Cover storage and consent must work with standard appearance and bundled designs independently of custom CSS.

Inventory the original TV Club and every hosted club privately. For each active SQLite cover, verify migration to the host’s PDS or obtain the host’s explicit approval to retire the upload and return to bundled art. Preserve audience and alt text. Existing link visibility is not permission to create a public record. If the host cannot be reached, leave the cover unresolved and block opening. Never silently remove a cover or publish its bytes. Verify the new reference and image before switching readers, guard against changed revisions and rehearse resumable retries and rollback. Keep the previous working version on failure. Record aggregate counts and require zero unresolved covers.

On a Spaces-capable PDS, use synthetic artwork and separate host and reader accounts. Verify upload, record readback, image display from a direct reply and replacement under the same key. Test a second club with the same key, a signed-out visitor, a revoked reader with a saved URL, missing artwork, removal and a failed edit. Confirm that private bytes never appear in public responses or another club and that a missing tile leaves the discussion readable.
