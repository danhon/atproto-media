FROM node:24-alpine
WORKDIR /app
RUN apk upgrade --no-cache && mkdir /data && chown node:node /data
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY --chown=node:node src/ ./src/
COPY --chown=node:node copy/ ./copy/
COPY --chown=node:node public/ ./public/
COPY --chown=node:node scripts/build-docs.mjs ./scripts/
RUN npm run docs:build
COPY --chown=node:node lexicons/ ./lexicons/
COPY --chown=node:node data/episode-routes.json ./data/episode-routes.json
COPY --chown=node:node data/episode-share-paths.json ./data/episode-share-paths.json
COPY --chown=node:node data/episode-events.json ./data/episode-events.json
COPY --chown=node:node data/doctor-who/catalog.json ./data/doctor-who/catalog.json
COPY --chown=node:node data/doctor-who/bbc-pids.json ./data/doctor-who/bbc-pids.json
COPY --chown=node:node data/star-trek/television.json ./data/star-trek/television.json
COPY --chown=node:node data/star-trek/films.json data/star-trek/audio.json ./data/star-trek/
COPY --chown=node:node data/blade-runner-2099/catalog.json ./data/blade-runner-2099/catalog.json
COPY --chown=node:node data/television-fixtures/*.json ./data/television-fixtures/
ARG GIT_SHA=dev
ENV NODE_ENV=production PORT=3000 BIND_HOST=0.0.0.0 DB_PATH=/data/live.sqlite GIT_SHA=$GIT_SHA
USER node
EXPOSE 3000
HEALTHCHECK CMD wget -q -O /dev/null http://127.0.0.1:3000/api/healthz || exit 1
CMD ["node", "src/server.mjs"]
