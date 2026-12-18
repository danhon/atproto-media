#!/bin/sh
# Build both images and run both suites offline. Usage: ./run.sh
# On ubuntuplex run it through the fleet gate:
#   ~/dev/reverse-proxy/scripts/box-gate -- nice -n 19 ./run.sh
set -eu
cd "$(dirname "$0")"
mkdir -p runs
docker build -q --target baseline -t atproto-137:baseline .
docker build -q --target patched -t atproto-137:patched .
docker build -q --target mutant-cid-only -t atproto-137:mutant-cid-only .
status=0
for target in baseline patched; do
  docker run --rm --name "atproto-137-$target" --network none --read-only \
    --tmpfs /tmp:rw,noexec,nosuid,size=128m --memory 1g --memory-swap 1g --cpus=1 \
    --cap-drop ALL --security-opt no-new-privileges "atproto-137:$target" \
    > "runs/$target.log" 2>&1 || status=$?
  echo "== $target (exit $status)"; grep -E '^(✔|✖|ℹ (tests|pass|fail))|cleanup requests|race outcomes|unsupported answers|recreate after' "runs/$target.log" || true
done
# The mutant must fail. Passing would mean the checks cannot tell a CID from a write.
if docker run --rm --name atproto-137-mutant --network none --read-only \
    --tmpfs /tmp:rw,noexec,nosuid,size=128m --memory 1g --memory-swap 1g --cpus=1 \
    --cap-drop ALL --security-opt no-new-privileges atproto-137:mutant-cid-only \
    > runs/mutant-cid-only.log 2>&1; then
  echo "== mutant-cid-only PASSED: the checks are too weak"; status=1
else
  rc=$?
  log=runs/mutant-cid-only.log
  if [ "$rc" -ne 1 ] || ! grep -q '^ℹ fail 2$' "$log" ||
    ! grep -q 'cover: identical recreation after lost acknowledgement' "$log" ||
    ! grep -q 'post: identical recreation after lost acknowledgement' "$log" ||
    [ "$(grep -c "'ok' !== 'conflict'" "$log")" -ne 2 ]; then
    echo "Unexpected control failure. See $log" >&2
    exit 1
  fi
  echo "== CID-only control failed both conflict checks as expected"
fi
docker image inspect --format '{{index .RepoTags 0}} {{.Id}}' atproto-137:baseline atproto-137:patched atproto-137:mutant-cid-only > runs/images.txt
exit $status
