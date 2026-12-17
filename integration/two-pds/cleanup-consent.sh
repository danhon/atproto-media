#!/usr/bin/env bash
set -euo pipefail
tar -cf - integration/two-pds/cleanup-consent.mjs node_modules/playwright-core |
docker run --pull never --rm -i --network none --read-only --tmpfs /tmp:rw,noexec,nosuid,size=256m \
  --memory 1536m --memory-swap 1536m --cpus=1 --cap-drop ALL --security-opt no-new-privileges \
  atproto-media-two-pds:browser timeout 100 sh -ec '
cd /tmp
tar x
ln -s /home/node/integration/two-pds/node_modules integration/two-pds/node_modules
ln -s /home/node/src src
mkdir -p node_modules/@atproto
for name in lex-space oauth-client-node; do
  ln -s /home/node/node_modules/@atproto/$name node_modules/@atproto/$name
done
chromium-headless-shell --version
node integration/two-pds/cleanup-consent.mjs'
