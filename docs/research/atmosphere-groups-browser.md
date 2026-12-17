# Can two organizers authorize the same group independently?

17 December 2026 · [Comparison](tv-club-atmosphere-groups-comparison.md) · [Earlier Space trial](atmosphere-groups-host-trial.md) · [Browser test](../../integration/atmosphere-groups/browser.mjs)

**Yes, on the reference host.** Rowan and Kai signed in separately and each approved the same app for the same society. After the app disconnected Rowan’s grant, Kai could still read the private TV Club Space’s policy, renew the grant and read again. Both grants named the same group. The [host-specific `member` field](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/oauth.rs#L491-L504) identified the individual who approved each one.

## What passed

| Step | Evidence |
| --- | --- |
| Sign in | A founder and a steward each used a clean Chromium context. Each signed in on the PDS’s page, approved the console and approved the app in the console. Neither browser received a preloaded session. |
| Exchange | Both callbacks returned to the same public loopback client. The fixture checked issuer and state before code exchange. Each response had the society’s `sub`, the correct organizer’s `member` and read scope for the same TV Club Space. |
| Renew | Both grants were active together. Each could call `com.atproto.space.getSpace` before and after refresh. Each refresh rotated its refresh token and preserved the approver, group, Space key and read action. The fixture’s local identity check rejected both renewed responses when compared with the other organizer. |
| Disconnect Rowan | The app called `/oauth/revoke` with Rowan’s current refresh token. The next policy read failed with HTTP 401 `invalid_token` and the next refresh failed with HTTP 400 `invalid_grant`. |
| Keep Kai connected | Kai’s existing grant still read the policy. Another refresh and read also succeeded. |

**What TV Club needs to prove next.** Repeat with TV Club’s browser callback and persistent grant store. The [offline SDK check](atmosphere-groups-architecture.md#split-authority-from-participation) found that the installed client drops the approver after parsing the response. Preserve the verified approver on exchange and renewal. Keep grants separate by client, group and person. Decline an unexpected approver even when the group matches. Disconnecting Rowan must leave Kai connected after a restart too.

## Evidence and limits

The [release’s test client](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/harness/oauth-app.mjs) made the authorization requests, exchanged codes and called the host with separate proof keys. We used one local PLC directory, one reference PDS 0.7.1 with two synthetic accounts, group-host and console 0.15.0, Node 24 and headless Chromium 156.0.8078.149. The setup used service authorization to create the society and a private memberspace. The browser grants were read-only. The tested operation fetched Space policy metadata. It did not access Posts or modify the roster.

This tests a known local issuer with a public client in memory. It leaves production discovery, confidential clients, organizer demotion, concurrent edits, migration, departure and deletion open. A grant disconnect does not remove a member from the group or the club. Keep the [opening checks](../../ROADMAP.md#opening-dependencies) in place.

## Repeat on Linux amd64

Run from the repository root after `npm ci`. Use the fleet gate and resource limits for each build and test on a shared server. The [browser image](../../integration/atmosphere-groups/browser.Dockerfile) adds OpenSSL and Chromium to the existing two-PDS test image. Its Debian package versions may advance. The [runner](../../integration/atmosphere-groups/browser.sh) checks both downloaded files against pinned hashes before using them. All sign-ins run inside one disposable container with no external network or published ports. The console’s test certificate and all credentials last only for that run.

```bash
(
  set -eu
  docker build -f integration/two-pds/Dockerfile -t atproto-media-two-pds:local .
  docker build -t atproto-media-two-pds:browser - < integration/atmosphere-groups/browser.Dockerfile
  dir=$(mktemp -d)
  trap 'rm -f "$dir/host.tar.gz" "$dir/oauth-app.mjs"; rmdir "$dir"' EXIT
  curl -fsSL https://knotless.dev/v2/chadtmiller.com/group-host/blobs/sha256:6d65e929f7dafba09f467d4c72b099323d3b5829f15af37e1a7a1a8de65db1dd -o "$dir/host.tar.gz"
  curl -fsSL https://raw.githubusercontent.com/bluesky-social/group-host/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/harness/oauth-app.mjs -o "$dir/oauth-app.mjs"
  bash integration/atmosphere-groups/browser.sh "$dir/host.tar.gz" "$dir/oauth-app.mjs"
)
```

A successful run ends with `First grant revoked. Second grant still reads and refreshes.` and exit status zero.
