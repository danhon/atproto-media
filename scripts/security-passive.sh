#!/usr/bin/env bash
# Inspect only the synthetic, loopback-only browser journey in the checked-out commit.
set -euo pipefail
umask 077
if [[ $# == 1 ]]; then
  exec python3 "$(dirname "$0")/security/passive-resources.py" lock "$0" "$1"
fi
if [[ $# != 3 || $1 != --under-lock || ! $2 =~ ^[a-f0-9]{32}$ || $3 != /* || -e $3 || -L $3 ]]; then
  echo 'Usage: security-passive.sh /absolute/path/to/new-summary.json' >&2
  exit 1
fi
run_id=$2
summary=$3
owner_label="com.verylittlegravitas.tvclub.passive.owner=$TVCLUB_FIXTURE_OWNER"
run_label="com.verylittlegravitas.tvclub.passive.run=$run_id"
role_label=com.verylittlegravitas.tvclub.passive.role
cd "$(git rev-parse --show-toplevel)"
revision=$(git rev-parse --verify HEAD)
scanner=ghcr.io/zaproxy/zaproxy:2.17.0@sha256:9624669db72f54d86c4b46a7064518bd9bf79d8c61a4c31befa9923489f328af
tmp=$(mktemp -d)
owns_resources=0
stage=image-build
reason=
cleanup() {
  local rc=$?
  set +e
  if [[ $owns_resources == 1 ]] && ! python3 scripts/security/passive-resources.py reconcile "$run_id"; then
    rc=1
    stage=report
    reason=report
  fi
  if [[ $rc != 0 ]]; then
    printf 'TVCLUB_PASSIVE_STAGE %s\n' "$stage"
    python3 - "$summary" "${reason:-$stage}" <<'PY'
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
  exit "$rc"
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
stage=report
python3 scripts/security/passive-resources.py reconcile all
owns_resources=1
stage=image-build
image="tvclub-passive-fixture:$run_id"
git archive "$revision" package.json package-lock.json scripts/security/Dockerfile |
  docker build -q --label "$owner_label" --label "$run_label" -t "$image" -f scripts/security/Dockerfile - > /dev/null
stage=scanner-start
api_key=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
zap_id=$(docker run -d --label "$owner_label" --label "$run_label" --label "$role_label=observer" --network none --no-healthcheck --log-driver none --memory 1536m --cpus 2 \
  --tmpfs /tmp:rw,exec,size=512m "$scanner" zap.sh -Xmx512m -daemon -host 127.0.0.1 -port 8080 \
  -dir /tmp/fixture-zap -config view.mode=safe -config "api.key=$api_key" -config autoupdate.checkOnStart=false)
stage=fixture-start
export ZAP_API_KEY=$api_key
browser_id=$(docker create --label "$owner_label" --label "$run_label" --label "$role_label=browser" --network "container:$zap_id" --log-driver none --memory 1536m --cpus 2 \
  --shm-size 256m -e ZAP_API_KEY -e "FIXTURE_REVISION=$revision" "$image")
git archive "$revision" src data lexicons public scripts | docker cp - "$browser_id:/fixture"
docker start "$browser_id" >/dev/null
test_exit=$(docker wait "$browser_id")
# Raw browser output, ZAP history, alerts, and session data stay inside the disposable containers.
stage=fixture-start
reason=fixture-process
if docker cp "$browser_id:/tmp/passive-stage" "$tmp/stage" >/dev/null 2>&1; then
  marker=$(cat "$tmp/stage")
  case "$marker" in
    fixture-import|fixture-module-missing|fixture-native-library|fixture-data-missing|fixture-permissions|fixture-initialize)
      stage=fixture-start; reason=$marker ;;
    observer-connect|observer-version|observer-mode)
      stage=observer-ready; reason=$marker ;;
    browser-start|browser-libraries)
      stage=journey; reason=$marker ;;
    signed-out|invited|revoked|journey|passive-drain|passive-control|report)
      stage=$marker; reason=$marker ;;
  esac
fi
if [[ $test_exit != 0 ]]; then
  if [[ $(docker inspect --format '{{.State.OOMKilled}}' "$browser_id") == true ]]; then
    stage=fixture-start; reason=fixture-oom
  elif [[ $(docker inspect --format '{{.State.OOMKilled}}' "$zap_id") == true ]]; then
    stage=scanner-start; reason=scanner-oom
  elif [[ $(docker inspect --format '{{.State.Running}}' "$zap_id") == false ]]; then
    stage=scanner-start; reason=scanner-exit
  fi
fi
docker cp "$browser_id:/tmp/passive-summary.json" "$tmp/result" >/dev/null 2>&1 || exit 1
# The Mac scheduler and hosted job use this same projection before sharing a result.
validated=0
python3 scripts/mac-security-passive.py summary "$tmp/result" "$revision" > "$tmp/checked" || validated=$?
if [[ ! -s $tmp/checked ]]; then stage=report; reason=report; exit 1; fi
python3 - "$tmp/checked" "$summary" <<'PY'
import os, shutil, sys, tempfile
source, target = sys.argv[1:]
with open(source, 'rb') as report, tempfile.NamedTemporaryFile(dir=os.path.dirname(target), delete=False) as output:
    shutil.copyfileobj(report, output)
os.replace(output.name, target)
PY
[[ $test_exit == 0 && $validated == 0 ]]
