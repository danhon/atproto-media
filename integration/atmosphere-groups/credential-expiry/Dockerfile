# Disposable two-PDS network and probes for atproto-media #141. Dependencies pinned by package-lock.json.
FROM node:24.22.1-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
ENV STATE_DIR=/state
