FROM node:24-slim
WORKDIR /home/node
COPY --chown=node:node integration/two-pds/package*.json ./integration/two-pds/
USER node
RUN npm ci --prefix integration/two-pds --no-audit --no-fund --ignore-scripts \
    && npm rebuild --prefix integration/two-pds better-sqlite3
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund --ignore-scripts
# Dockerfile.dockerignore limits this context to application and test inputs.
COPY . ./
ENV LOG_ENABLED=false
CMD ["timeout", "120", "node", "integration/two-pds/run.mjs"]
