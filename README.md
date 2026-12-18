# ATProto Media

ATProto Media gives developers [Lexicons](lexicons/), a catalog, a link resolver and release events. Two apps use those shared episode references.

- **[Media Discussions](https://media.experiments.verylittlegravitas.com/shows/doctor-who-2023/episodes/73-yards)** is a proof of concept (PoC). Can someone who watched *73 Yards* find a conversation in another community? Visitors can browse. Only the designated tester can sign in on the live site.
- **[TV Club](https://tvclub.verylittlegravitas.com/)** is the consumer alpha. Friends watch *Neuromancer* on their own schedules and discuss it privately. Each club has its own Space. [Contribute to the launch](docs/launch.md)

## Prerequisites

Install Git and **Node.js 22.19 or newer in the 22.x line** with npm. The locked dependencies require a newer Node version than the minimum in `package.json`. If you use nvm, run `nvm install` after `cd atproto-media`. Node includes SQLite. Both demos run without credentials, an `.env` file or a personal data server (PDS).

## Run locally

```sh
git clone https://github.com/danhon/atproto-media.git
cd atproto-media
npm ci
npm run dev
```

One server selects the site by hostname. If port 3000 is busy, use `npm run dev -- 3100` and follow the printed URLs.

- [TV Club](http://localhost:3000/) — open the Neuromancer club for the schedule and topics. To try invitations and replies, [start a club with fictional accounts](CONTRIBUTING.md#try-a-club-with-fictional-accounts).
- [Media Discussions PoC](http://127.0.0.1:3000/) — enter the [*73 Yards* demo](http://127.0.0.1:3000/episodes/73-yards) as `pilot-one.example` or browse the [developer reference](http://127.0.0.1:3000/docs).

Make and Docker are optional. In the [Makefile](Makefile), `make test` runs `npm test` and `make run` starts [Docker Compose in documentation-only mode](docs/PILOT.md#local-review) by default.

[Contribute and test](CONTRIBUTING.md) · [Architecture](public/docs/project-aims.md#how-the-pieces-fit) · [Roadmap](ROADMAP.md) · [Interoperability research](docs/research/README.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
