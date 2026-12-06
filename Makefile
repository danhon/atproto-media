.PHONY: run test

run:
	env -u COMPOSE_FILE docker compose -f compose.yml -f compose.override.yml -p atproto-media-local up --build

test:
	npm test

-include $(HOME)/dev/reverse-proxy/make/fleet.mk
