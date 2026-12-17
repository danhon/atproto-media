# Reproduce a delayed Space delete with two clients

One disposable PDS, one synthetic owner, two separately authenticated sessions and one personal Space. This example uses the upstream `@atproto/dev-env` 0.9.1 network, `@atproto/pds` 0.7.1 and the bundled `@atproto/api` 0.34.1 client. It needs Docker with BuildKit. No application checkout, running services, credentials, host mounts or exposed ports are required.

Run from the directory containing `repro.mjs`, `repro.Dockerfile`, `repro.Dockerfile.dockerignore`, `package.json` and `package-lock.json`. The build needs network access to install locked dependencies and the native SQLite module. The experiment runs offline and refuses a non-loopback interface.

```sh
docker build -f repro.Dockerfile -t space-delete-repro:local .
docker run --rm --network none --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=128m \
  --memory 1g --memory-swap 1g --cpus=1 --cap-drop ALL \
  --security-opt no-new-privileges space-delete-repro:local
```

## Observed output

```text
edit | different CID | later write removed
changed-recreation | different CID | later write removed
identical-recreation | same CID | later write removed
restored-before-first-delete | same CID | later write removed
Reproduced all four cases. Control preserved. Network closed.
```

The cleanup session reads the original record. The writer edits it before the delayed delete, or recreates it after a successful delete whose acknowledgement we deliberately ignore. In the fourth case the writer itself deletes and restores the record before cleanup sends its **first** delete. The writer verifies absence before each recreation. Both clients use the same record address for each case. The writer checks the replacement’s CID, verifies `RecordNotFound` after the delayed or repeated delete, and checks an unrelated control record after every case.

Exit zero means the address-only operation removed all four later writes. Both sessions had permission. No conditional parameter was sent. The identical recreations show why checking only a content hash would miss a later write even with retries disabled. This example makes no claim about membership, OAuth consent, hard deletion of stored bytes, or a future conditional API.

The network shuts down after the checks. Docker discards the temporary data when the container exits and keeps the image for repeat runs.
