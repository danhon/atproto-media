FROM node:24-slim
WORKDIR /home/node
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund && npm rebuild better-sqlite3
COPY --chown=node:node repro.mjs ./
ENV LOG_ENABLED=false
CMD ["timeout", "120", "node", "repro.mjs"]
