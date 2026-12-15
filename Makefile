.PHONY: run test deploy-verified verify-live verify-live-tv-club verify-live-poc verify-live-all

run:
	env -u COMPOSE_FILE docker compose -f compose.yml -f compose.override.yml -p atproto-media-local up --build

test:
	npm test

deploy-verified: deploy
	$(MAKE) verify-live

verify-live: verify-live-tv-club

verify-live-tv-club verify-live-poc verify-live-all:
	EXPECTED_GIT_SHA=$$(git rev-parse HEAD) && export EXPECTED_GIT_SHA && node scripts/check-live-episode.mjs --$(@:verify-live-%=%)

-include $(HOME)/dev/reverse-proxy/make/fleet.mk
