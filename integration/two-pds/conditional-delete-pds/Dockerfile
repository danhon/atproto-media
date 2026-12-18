# Two targets from one locked install: `baseline` is the pinned PDS as published,
# `patched` applies patches/pds-0.7.1-conditional-space-delete.patch to it.
FROM node:24-slim AS baseline
RUN apt-get update && apt-get install -y --no-install-recommends patch && rm -rf /var/lib/apt/lists/*
WORKDIR /home/node
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund && npm rebuild better-sqlite3
COPY --chown=node:node tests ./tests
ENV LOG_ENABLED=false
CMD ["timeout", "300", "node", "--test", "--test-reporter=spec", "tests/baseline.case.mjs"]

FROM baseline AS patched
COPY --chown=node:node patches ./patches
RUN patch -p2 --no-backup-if-mismatch -d node_modules/@atproto/pds/dist < patches/pds-0.7.1-conditional-space-delete.patch
CMD ["timeout", "300", "node", "--test", "--test-reporter=spec", "tests/patched.case.mjs"]

# Deliberately wrong: enforces only the record CID (the proposal in the title of
# bluesky-social/atproto#5736). The shared checks must FAIL here.
FROM patched AS mutant-cid-only
RUN sed -i -e 's/if (current.repoRev !== expectedVersion ||/if (/' \
      -e 's/writes.push({ ...write, swapCid, swapVersion: expectedVersion });/writes.push({ ...write, swapCid });/' \
      node_modules/@atproto/pds/dist/actor-store/space/transactor.js \
    && ! grep -q 'swapVersion: expectedVersion' node_modules/@atproto/pds/dist/actor-store/space/transactor.js
CMD ["timeout", "300", "node", "--test", "--test-reporter=spec", "--test-name-pattern=shared qualification", "tests/patched.case.mjs"]
