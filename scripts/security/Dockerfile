FROM mcr.microsoft.com/playwright:v1.65.0-noble@sha256:9beb546099e11f52d62e505537914870e01a67e0e6b00ae41da4775324e73dbe
WORKDIR /fixture
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
ENV TV_CLUB_PASSIVE_FIXTURE=1
USER pwuser
CMD ["node", "--test", "--test-name-pattern=^TV Club passive membership journey$", "scripts/security/passive-bootstrap.mjs"]
