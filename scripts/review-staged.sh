#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
review_base=$(git rev-parse HEAD)
review_tree=$(git write-tree)
if [[ "$review_tree" == "$(git rev-parse "$review_base^{tree}")" ]]; then
  echo 'Stage the changes you want to review first.' >&2
  exit 1
fi

review_workspace=$(mktemp -d "${TMPDIR:-/tmp}/atproto-media-review.XXXXXX")
trap 'rm -rf -- "$review_workspace"' EXIT
review_source="$review_workspace/source"
review_objects=$(git rev-parse --path-format=absolute --git-path objects)
mkdir "$review_source"

in_review_checkout() (
  while IFS= read -r review_git_variable; do
    unset "$review_git_variable"
  done < <(git rev-parse --local-env-vars)
  cd "$review_source" || exit 1
  "$@"
)

checkout_snapshot() {
  git init --quiet
  printf '%s\n' "$review_objects" > .git/objects/info/alternates
  git update-ref --no-deref HEAD "$review_base"
  git read-tree "$review_tree"
  git checkout-index --all
}

run_tests() {
  local review_test_command='npm ci --no-audit --no-fund && npm test && python3 -B scripts/mac-security-passive-test.py && python3 -B scripts/security/passive-resources-test.py'
  if [[ "$(hostname -s)" == ubuntuplex ]]; then
    "$HOME/dev/reverse-proxy/scripts/box-gate" -- nice -n 19 bash -e -c "$review_test_command"
  else
    bash -e -c "$review_test_command"
  fi
}

in_review_checkout checkout_snapshot
printf 'Testing staged tree %s\n' "$review_tree"
if ! in_review_checkout run_tests > "$review_workspace/tests.log" 2>&1; then
  tail -n 80 "$review_workspace/tests.log" >&2
  exit 1
fi

review_counts=$(awk '/^# (tests|pass|fail|cancelled|skipped) [0-9]+$|^Ran [0-9]+ tests? in /' "$review_workspace/tests.log")
if ! grep -Eq '^# tests [1-9][0-9]*$' <<< "$review_counts" ||
   [[ $(awk '/^Ran [1-9][0-9]* tests? in / {n++} END {print n+0}' <<< "$review_counts") != 2 ]]; then
  echo 'Expected counts for the Node suite and both Python security suites.' >&2
  exit 1
fi

check_snapshot() {
  if [[ "$(git rev-parse HEAD)" != "$review_base" || "$(git write-tree)" != "$review_tree" ]]; then
    echo 'HEAD or the staged files changed. Run the review again for the new snapshot.' >&2
    exit 1
  fi
}

check_snapshot
printf '%s\n' "$review_counts"
in_review_checkout codex review - <<EOF
Review the staged snapshot against its base, using these immutable Git objects.
Base commit: $review_base
Staged tree: $review_tree
Read the diff with: git diff $review_base $review_tree
Read snapshot files with: git show $review_tree:<path>
This is a private review checkout of the staged files.

Verification of this exact tree completed in this private checkout.
Commands: npm ci --no-audit --no-fund && npm test && python3 -B scripts/mac-security-passive-test.py && python3 -B scripts/security/passive-resources-test.py
$review_counts

Use this run as evidence for the standard suite. The review sandbox can deny
local listeners and the fleet gate's state files. Focus on the staged changes,
their behavior, and gaps in the checks.
EOF
check_snapshot
