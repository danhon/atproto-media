#!/usr/bin/env bash
# Inspect only the synthetic, loopback-only browser journey in the checked-out commit.
set -euo pipefail
umask 077
if [[ $# != 1 || $1 != /* || -e $1 || -L $1 ]]; then
  echo 'Usage: security-passive.sh /absolute/path/to/new-summary.json' >&2
  exit 1
fi
summary=$1
cd "$(git rev-parse --show-toplevel)"
revision=$(git rev-parse --verify HEAD)
scanner=ghcr.io/zaproxy/zaproxy:2.17.0@sha256:9624669db72f54d86c4b46a7064518bd9bf79d8c61a4c31befa9923489f328af
tmp=$(mktemp -d)
zap_id=
browser_id=
image=
stage=image-build
cleanup() {
  local rc=$?
  set +e
  if [[ -n $browser_id ]]; then docker rm -fv "$browser_id" >/dev/null 2>&1; fi
  if [[ -n $zap_id ]]; then docker rm -fv "$zap_id" >/dev/null 2>&1; fi
  if [[ -n $image ]]; then docker image rm "$image" >/dev/null 2>&1; fi
  if [[ $rc != 0 ]]; then
    printf 'TVCLUB_PASSIVE_STAGE %s\n' "$stage"
    python3 - "$summary" "$stage" <<'PY'
import json, os, sys, tempfile
path, reason = sys.argv[1:]
with open(path) as source:
    result = json.load(source)
result.update(state='incomplete', reason=reason)
with tempfile.NamedTemporaryFile(dir=os.path.dirname(path), mode='w', delete=False) as output:
    json.dump(result, output)
    output.write('\n')
os.replace(output.name, path)
PY
  fi
  rm -rf -- "$tmp"
}
# Leave a valid incomplete result even if Docker is unavailable or the test times out.
( set -C; printf '{"revision":"%s","scannerVersion":"2.17.0","journeys":{"signedOut":0,"invited":0,"revoked":0},"state":"incomplete","rules":[]}\n' "$revision" > "$summary" )
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
if [[ $(hostname -s) == ubuntuplex ]]; then
  echo 'Run the passive fixture on the Mac or a disposable CI runner.' >&2
  exit 1
fi

# Only dependency installation needs network access. No workspace or secret bind mounts.
# Cache only pinned dependencies, then copy the committed sources into the disposable runtime
# container. A changed fixture revision produces no new source image or BuildKit layer.
image="tvclub-passive-fixture:$(python3 -c 'import uuid; print(uuid.uuid4().hex)')"
git archive "$revision" package.json package-lock.json scripts/security/Dockerfile |
  docker build -q -t "$image" -f scripts/security/Dockerfile - > /dev/null
stage=scanner-start
api_key=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
zap_id=$(docker run -d --network none --no-healthcheck --log-driver none --memory 1536m --cpus 2 \
  --tmpfs /tmp:rw,exec,size=512m "$scanner" zap.sh -daemon -host 127.0.0.1 -port 8080 \
  -dir /tmp/fixture-zap -config "api.key=$api_key" -config autoupdate.checkOnStart=false)
stage=fixture-start
export ZAP_API_KEY=$api_key
browser_id=$(docker create --network "container:$zap_id" --log-driver none --memory 1536m --cpus 2 \
  --shm-size 256m -e ZAP_API_KEY -e "FIXTURE_REVISION=$revision" "$image")
git archive "$revision" src data lexicons public scripts | docker cp - "$browser_id:/fixture"
docker start "$browser_id" >/dev/null
test_exit=$(docker wait "$browser_id")
# Raw browser output, ZAP history, alerts, and session data stay inside the disposable containers.
stage=observer-ready
if docker cp "$browser_id:/tmp/passive-stage" "$tmp/stage" >/dev/null 2>&1; then
  case "$(cat "$tmp/stage")" in
    observer-ready|signed-out|invited|revoked|journey|passive-drain|passive-control|report) stage=$(cat "$tmp/stage") ;;
  esac
fi
docker cp "$browser_id:/tmp/passive-summary.json" "$tmp/result" >/dev/null 2>&1 || exit 1
# The Mac scheduler and hosted job use this same projection before sharing a result.
validated=0
python3 scripts/mac-security-passive.py summary "$tmp/result" "$revision" > "$tmp/checked" || validated=$?
if [[ ! -s $tmp/checked ]]; then stage=report; exit 1; fi
python3 - "$tmp/checked" "$summary" <<'PY'
import os, shutil, sys, tempfile
source, target = sys.argv[1:]
with open(source, 'rb') as report, tempfile.NamedTemporaryFile(dir=os.path.dirname(target), delete=False) as output:
    shutil.copyfileobj(report, output)
os.replace(output.name, target)
PY
[[ $test_exit == 0 && $validated == 0 ]]
