#!/bin/sh
# Only the two lost-acknowledgement assertions qualify as the negative control.
set -eu
if [ "$1" != 1 ] || ! awk -v diff="'ok' !== 'conflict'" '
  /^ℹ fail / { failures++; count = $3 }
  /^[[:space:]]*$/ { next }
  {
    if (pending) {
      sub(/^[[:space:]]+/, "")
      if ($0 == diff) matched[kind]++
      pending = 0
    }
  }
  /AssertionError \[ERR_ASSERTION\]:/ {
    assertions++
    if ($0 ~ /: (cover|post): identical recreation after lost acknowledgement$/) {
      kind = $3
      pending = 1
    }
  }
  END {
    exit !(failures == 1 && count == "2" && assertions == 2 &&
           matched["cover:"] == 1 && matched["post:"] == 1)
  }
' "$2"; then
  echo "Unexpected CID-only control result. See $2" >&2
  exit 1
fi
