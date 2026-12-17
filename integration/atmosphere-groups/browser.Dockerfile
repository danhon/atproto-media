FROM atproto-media-two-pds:local
USER root
RUN apt-get update && apt-get install -y --no-install-recommends openssl chromium-headless-shell \
    && rm -rf /var/lib/apt/lists/*
USER node
