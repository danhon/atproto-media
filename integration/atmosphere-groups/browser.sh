#!/usr/bin/env bash
# Run at repository root with the 0.15.0 release layer and upstream OAuth helper.
set -euo pipefail
layer=${1:?Pass the path to the 0.15.0 amd64 release layer}
client=${2:?Pass the path to the release harness/oauth-app.mjs}
[[ -f "$layer" && ! -L "$layer" && -f "$client" && ! -L "$client" ]] || exit 2
[[ "${layer##*/}" == host.tar.gz && "${client##*/}" == oauth-app.mjs ]] || exit 2
trial=${3:-organizers}
[[ "$trial" == organizers || "$trial" == imported ]] || exit 2
tar -cf - integration/atmosphere-groups/{browser,organizer-browser,imported,personal}.mjs node_modules/playwright-core lexicons/{clubspace,clubpost}.json \
  src/{store,record-contract,club-organizer}.mjs \
  -C "$(realpath -- "$(dirname -- "$layer")")" host.tar.gz \
  -C "$(realpath -- "$(dirname -- "$client")")" oauth-app.mjs |
docker run --rm -i -e "TRIAL=$trial" --network none --read-only --tmpfs /tmp:rw,exec,nosuid,size=320m \
  --add-host console.group-host.internal:127.0.0.1 --memory 1536m --memory-swap 1536m --cpus=1 \
  --cap-drop ALL --security-opt no-new-privileges atproto-media-two-pds:browser timeout 170 sh -ec '
cd /tmp
tar x
echo "6d65e929f7dafba09f467d4c72b099323d3b5829f15af37e1a7a1a8de65db1dd  host.tar.gz" | sha256sum -c -
echo "c72ed99b49f513494b7baeddeb3996863bf42bc6ab66a3ef0d73565d38978d1f  oauth-app.mjs" | sha256sum -c -
tar xzf host.tar.gz app usr/local/bin/group-host
ln -s /home/node/integration/two-pds/node_modules integration/atmosphere-groups/node_modules
ln -s /home/node/node_modules/@atproto node_modules/@atproto
umask 077
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout key.pem -out cert.pem \
  -days 1 -subj /CN=console.group-host.internal -addext subjectAltName=DNS:console.group-host.internal
chromium-headless-shell --version
NODE_EXTRA_CA_CERTS=/tmp/cert.pem node integration/atmosphere-groups/browser.mjs'
