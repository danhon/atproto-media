#!/bin/sh
# Run from a disposable checkout against exactly the source revision under test.
set -eu
cd "$(dirname "$0")"
here=$PWD
fixture="$here/../conditional-delete-pds"
rev=a4a4374562e686b798037b77e615c35379f45e63
mkdir -p runs
logs=$(mktemp -d "$here/runs/result.XXXXXXXX")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
echo "Results: $logs"

# The PDS runtime and the archived tests come from the unmodified baseline.
# Mount a complete compiled dist over the published one, including for baseline.
image=$(docker build --quiet --target baseline "$fixture")
echo "$image" > "$logs/image.txt"
cp "$fixture/package.json" "$fixture/package-lock.json" "$work"
cd "$work"
git apply "$here/build-deps.patch"
npm ci --ignore-scripts --no-audit --no-fund
export PATH="$work/node_modules/.bin:$PATH" GOMAXPROCS=2 GOMEMLIMIT=1050MiB

git clone --quiet --depth=1 --branch @atproto/pds@0.7.1 https://github.com/bluesky-social/atproto.git upstream
cd upstream
test "$(git rev-parse HEAD)" = "$rev"
git rev-parse HEAD > "$logs/revision.txt"
cp "$here/tsconfig.experiment.json" packages/pds/
# Resolve the same nested dependencies as the installed server (notably @did-plc/lib).
ln -s "$work/node_modules/@atproto/pds/node_modules" packages/pds/node_modules

compile() (
  cd packages/pds
  echo "Building $1"
  lex install --ci
  lex build --clear --indexFile --lib @atproto/lex-schema
  node scripts/build.templates.js
  tsc --project tsconfig.experiment.json
  test -f dist/index.js
  mv dist "$work/$1"
)

run() {
  variant=$1
  shift
  log="$logs/$variant.log"
  code=0
  docker run --rm --network none --read-only --memory 1g --memory-swap 1g \
    --cpus=1 --cap-drop ALL --security-opt no-new-privileges \
    --tmpfs /tmp:rw,noexec,nosuid,size=128m \
    --mount "type=bind,src=$work/$variant,dst=/home/node/node_modules/@atproto/pds/dist,readonly" \
    "$image" timeout 300 node --test --test-reporter=spec "$@" > "$log" 2>&1 || code=$?
  echo "$variant exit $code"
  grep -E '^ℹ (tests|pass|fail)|cleanup requests|race outcomes' "$log" || true
  case $variant in
    mutant) sh "$fixture/check-cid-control.sh" "$code" "$log" ;;
    baseline) test "$code" = 0 && grep -q '^ℹ pass 4$' "$log" || exit 1 ;;
    patched) test "$code" = 0 && grep -q '^ℹ pass 12$' "$log" || exit 1 ;;
  esac
}

compile baseline
run baseline tests/baseline.case.mjs
git apply "$here/conditional-delete.patch"
compile patched
run patched tests/patched.case.mjs
# Remove just the write version predicate. Keep the CID check and authorization.
git apply "$here/cid-only.patch"
compile mutant
run mutant --test-name-pattern='shared qualification' tests/patched.case.mjs
echo 'Both CID-only failures confirmed.'
