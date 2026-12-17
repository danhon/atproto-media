# Two disposable Spaces servers

Run this optional check for [#98](https://github.com/danhon/atproto-media/issues/98) from the repository root with Docker and BuildKit. The build needs network access to install the locked Node dependencies and the native SQLite module. The test runs offline in one container. It does not need a checkout of the PDS, a database, environment variables, an account or a published port.

```sh
docker build --tag atproto-media-two-pds:local --file integration/two-pds/Dockerfile .
docker run --rm --network none --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=128m \
  --memory 1g --memory-swap 1g --cpus=1 --cap-drop ALL \
  --security-opt no-new-privileges atproto-media-two-pds:local
```

Rebuild after changes. Keep the network disabled and omit host mounts. The runner refuses to start if it sees a non-loopback interface. It uses the upstream [development network](https://github.com/bluesky-social/atproto/tree/main/packages/dev-env) with an in-memory PLC directory and two separate PDS instances on dynamically assigned ports. The network has no AppView or relay. The app dependencies and the test provider have separate lockfiles.

## Read the result

1. The runner starts both servers, checks that the ports differ and requires a version from each `/xrpc/_health` endpoint. Reaching `Checking synthetic accounts` means both are ready. It creates `rowan.test` on the authority’s PDS and `kai.test2` on the member’s PDS with new random passwords.
2. [TV Club](../../src/club-space.mjs) denies access before invitation. Rowan invites Kai and writes a private episode post. Kai reads it and replies from the other PDS. Rowan reads the reply and the test verifies both thread references.
3. Rowan revokes Kai’s access. TV Club checks the roster again. An independent read with a new Space client must also fail at the authority’s credential exchange. This PDS masks an inaccessible Space with `SpaceNotFound`. Rowan must still be able to read the original post. The runner reports a previously issued credential separately. A warm read may work until that credential expires. Revocation cannot retract prior copies.
4. [Watch history](../../src/watch.mjs) marks a synthetic episode for Kai. Another client with its own key and a read-and-delete grant reads and clears that mark. The original client checks the deletion. The second client must be denied creation. While each private post, reply and mark exists, unauthenticated public `com.atproto.repo.getRecord` must report `RecordNotFound` and `listRecords` must return an empty collection on the author’s PDS.
5. The quick run tests [member-only covers](covers.md) for [#132](https://github.com/danhon/atproto-media/issues/132). Two hosts upload synthetic JPEGs under the same key in separate clubs. A reader on the other PDS can read one. The check exercises access, replacement, revocation and removal with disposable candidate Lexicons.

Expect `PASS two PDSes, including teardown` and exit code zero. A failed check exits nonzero. Use the last named stage and error code to locate the failure in [the runner](run.mjs). Do not treat an unsupported method or timeout as a successful denial. The runner closes the servers on success or failure. The quick run above has a two-minute timeout. Docker removes its temporary databases and credentials on exit. Ctrl+C also stops the run. The local image remains available for another run.

## What this covers

Both servers run the same pinned reference PDS. The default harness seeds separate OAuth grants directly through each disposable issuer’s token manager. The PDS verifies the resulting DPoP requests and enforces scopes, membership and Space credentials. Run the [separate Chromium rehearsal](cleanup-consent.md) for author-only consent before and after removal. Public discovery, live providers, account migration and iPhone installation still need [live acceptance](../../docs/LIVE-ACCEPTANCE.md).

After the container exits, [run both sites](../../docs/agents/setup.md#check-both-sites), try the [fictional club](../../CONTRIBUTING.md#try-a-club-with-fictional-accounts) and run `npm test`. All three work independently of this image.

## Reproduce the departure blocker

Start with [what members should expect when they leave](../../docs/adr/0009-club-departure-and-deletion.md#what-members-should-know). The [shared deletion requirements](conditional-delete.md) connect the [cover experiments](covers.md) and [Post experiments](departure.md) to the [checks still required before opening](../../docs/LIVE-ACCEPTANCE.md#verify-departure-and-deletion).

For the smallest example, use the [standalone reproduction](REPRO.md). It uses one PDS and two sessions for the same owner. The [posted reply and discussion drafts](upstream.md) separate this concurrency question from access and writer discovery.

Use the build above. Run this separately from the quick and timing checks. A zero exit means the experiment reproduced the [documented results](departure.md), **including three unsafe deletes**. Revisit the expectations when a provider supports conditional deletion.

```sh
docker run --rm --network none --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=128m \
  --memory 1g --memory-swap 1g --cpus=1 --cap-drop ALL \
  --security-opt no-new-privileges atproto-media-two-pds:local \
  timeout 120 node integration/two-pds/run.mjs --departure
```

## Measure how long a removed member can still read

The quick check above samples a previously issued credential once. To follow two credentials through expiry, use the same build and replace the run command with this one. Allow about eleven minutes of real time. The longer timeout applies only to this run.

```sh
docker run --rm --network none --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=128m \
  --memory 1g --memory-swap 1g --cpus=1 --cap-drop ALL \
  --security-opt no-new-privileges atproto-media-two-pds:local \
  timeout 750 node integration/two-pds/run.mjs --measure-revocation
```

[Measured results and TV Club alpha guidance](revocation.md) explain the three decisions this test distinguishes. The [timing check](timing.mjs) uses the pinned provider's lifetime and explicitly expects expiry. Revisit these expectations after dependency changes, including if a provider starts denying access earlier.
