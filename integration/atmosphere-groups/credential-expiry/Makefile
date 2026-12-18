# atproto-media #141 provider measurement. Everything runs in one Compose project with no published ports.
SHELL := /bin/bash
GATE := $(shell test -x $(HOME)/dev/reverse-proxy/scripts/box-gate && echo "$(HOME)/dev/reverse-proxy/scripts/box-gate --")
DC := docker compose

.PHONY: build up down probe logs
build:   ## build the image (dependencies pinned by package-lock.json)
	$(GATE) nice -n 19 $(DC) build net
	$(GATE) nice -n 19 $(DC) --profile probe build probe
up:      ## start an empty world
	$(DC) up -d --wait net
	$(DC) up -d grouphost console
down:    ## stop everything and delete every volume
	$(DC) --profile probe down -v --remove-orphans
probe:   ## make probe S=expiry.mjs [ARGS=...]: run one probe inside the world
	mkdir -p runs
	$(GATE) nice -n 19 $(DC) --profile probe run --rm --user "$$(id -u):$$(id -g)" probe nice -n 19 node probe/$(S) $(ARGS)
logs:
	$(DC) logs --tail 200 grouphost
