# Can an author renew cleanup permission after removal?

**Yes on two disposable reference PDSes.** On 17 December 2026, Kai authorized cleanup in Chromium 156.0.8078.149, lost membership and renewed permission without rejoining. The [test](cleanup-consent.mjs) ran against the local development network with PDS 0.7.1. It did not delete any Posts.

| Stage | Observed |
| --- | --- |
| Kai is a member | A separate browser sign-in and consent returned the exact requested scope for Kai’s account, one Space and the Post collection, with only `read_self` and `delete` alongside `atproto`. |
| Rowan removes Kai | The Host’s roster no longer listed Kai. The original cleanup grant still worked. Its refresh succeeded. |
| Revoke the renewed grant | The issuer refused another refresh with `invalid_grant`. |
| Kai signs in again in a fresh browser context | A new grant worked without another invitation. Kai remained absent from the roster and TV Club returned the invitation state for the episode. |

At each successful grant check, listing Kai’s records returned exactly the expected Reply. An attempt to read Rowan’s Opening post through that same grant returned HTTP 403 `ScopeMissingError`.

## Reproduce

From the repository root, install the locked app dependencies with `npm ci` if needed. Use the existing [two-PDS image](README.md) and [browser layer](../atmosphere-groups/browser.Dockerfile) or build them as below. Apply the fleet gate and resource limits to each build and test on a shared server.

```sh
docker build -f integration/two-pds/Dockerfile -t atproto-media-two-pds:local .
docker build -t atproto-media-two-pds:browser - < integration/atmosphere-groups/browser.Dockerfile
bash integration/two-pds/cleanup-consent.sh
```

The [runner](cleanup-consent.sh) streams the test and Playwright into a disposable container with only loopback networking. No host mounts, published ports or external accounts are needed. Success ends with `PASS author-only browser grant, renewal and fresh consent after removal` and exit zero.

## Remaining work for [#138](https://github.com/danhon/atproto-media/issues/138)

The two ordinary discussion grants are seeded for setup. Both cleanup grants use browser sign-in and consent, proof keys and an authorization code exchange. The test uses a public loopback client and a known local issuer. It checks the granted scope and read boundary. [Prior tests with seeded grants](departure.md) separately exercised deletion.

TV Club still needs a production cleanup adapter. Its [authorization and recovery code](../../src/club-departure.mjs) expects an opaque grant reference. Bind the return to the same browser, author, Space, scope and pending recovery revision before saving it. Exercise decline, expiry and renewal from **My clubs** with a supported provider and verify no discussion access returns. Repeat for voluntary departure. The [safe deletion requirement](conditional-delete.md) remains open for Posts and artwork.
