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

## Audience decisions still open

- **Members only.** Proposed default for private clubs. Keep the record and blob within the club Space. Never include private artwork in anonymous previews, metadata or public records. Revocation can stop future reads through TV Club. It cannot recall downloaded copies.
- **Signed-out visitors.** An unlisted club can already show a cover to anyone with its link. A signed-out visitor has no Space grant. One option is explicit host publication of a separate public rendition on the host’s PDS. A public record can reveal the artwork beyond the club link, even after a visibility change. Until the host approves public use, show built-in artwork or omit the decoration. Never fetch private artwork for a visitor using the host’s credentials.
- **Drafts and CSS.** A club Space record may be readable by members. Keep unpublished drafts host-only. Storage for drafts and published stylesheets, the asset Lexicon and the CSS reference syntax remain open. Neither [CSS architecture](https://github.com/danhon/atproto-media/issues/109) changes the access rules.

## Evidence required for alpha

Track implementation in [#110](https://github.com/danhon/atproto-media/issues/110). Decide how existing SQLite covers move and when that happens relative to [club creation opening](https://github.com/danhon/atproto-media/issues/118). Preserve existing visibility and get explicit consent before publishing anything publicly.

On a Spaces-capable PDS, use synthetic artwork and separate host and reader accounts. Verify upload, record readback, image display from a direct reply and replacement under the same key. Test a second club with the same key, a signed-out visitor, a revoked reader with a saved URL, missing artwork, removal and a failed edit. Confirm that private bytes never appear in public responses or another club and that a missing tile leaves the discussion readable.
