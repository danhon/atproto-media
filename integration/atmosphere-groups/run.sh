#!/usr/bin/env bash
# From the repo root, pass the Linux amd64 binary extracted from the release.
set -euo pipefail
binary=${1:?Pass the path to the group-host 0.15.0 binary}
[[ -f "$binary" && ! -L "$binary" && "${binary##*/}" == group-host ]] || exit 2
tar -cf - integration/atmosphere-groups/{run,audience,personal}.mjs src/*.mjs lexicons/club*.json public/club-destination.mjs copy/en/messages.json data/episode-*.json \
  -C "$(dirname -- "$binary")" group-host |
docker run -i --rm --network none --read-only --tmpfs /tmp:rw,exec,nosuid,size=180m --memory 1g --memory-swap 1g --cpus=1 --cap-drop ALL --security-opt no-new-privileges atproto-media-two-pds:local timeout 95 sh -ec '
cd /tmp
tar x
echo "74b7bd165c0196398120750390a50b5cf7b795b7d588d7ae18ac81e773a70043  group-host" | sha256sum -c -
ln -s /home/node/node_modules node_modules
ln -s /home/node/integration/two-pds/node_modules integration/atmosphere-groups/node_modules
node --version
node integration/atmosphere-groups/run.mjs'
