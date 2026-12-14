# TV Club and Media Discussions

**TV Club** lets invited groups watch *Neuromancer* on their own schedules and discuss each episode. **Media Discussions** gives episodes public links and helps fans find conversations across communities. Two clubs can share an episode link while keeping their posts private.

## Prerequisites

Install Git and **Node.js 22.19 or newer in the 22.x line** with npm. The locked dependencies require a newer Node version than the minimum in `package.json`. If you use nvm, run `nvm install` after `cd atproto-media`. Node includes SQLite. Neither demo needs credentials or an `.env` file.

## Run locally

```sh
git clone https://github.com/danhon/atproto-media.git
cd atproto-media
npm ci
npm run dev
```

One server selects the site by hostname. If port 3000 is busy, use `npm run dev -- 3100` and follow the printed URLs.

- [TV Club](http://localhost:3000/) — open the pilot club for the schedule and topics. To try invitations and replies, [start a club with fictional accounts](CONTRIBUTING.md#try-a-club-with-fictional-accounts).
- [Media Discussions](http://127.0.0.1:3000/) — enter the [*73 Yards* demo](http://127.0.0.1:3000/episodes/73-yards) as `pilot-one.example` or browse the [developer reference](http://127.0.0.1:3000/docs).

Make and Docker are optional. In the [Makefile](Makefile), `make test` runs `npm test` and `make run` starts [Docker Compose in documentation-only mode](docs/PILOT.md#local-review) by default.

[Contribute and test](CONTRIBUTING.md) · [Architecture](public/docs/project-aims.md#how-the-pieces-fit) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
