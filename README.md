# TV Club and Media Discussions

This repository serves two sites from one Node.js app. **TV Club** lets invited groups watch *Neuromancer* on their own schedules and discuss each episode. **Media Discussions** gives episodes stable public links and helps fans find conversations across communities. Two clubs can share the same episode link while keeping separate membership and posts.

Start with the [TV Club overview](docs/tv-club-overview.md) and [architecture diagram](public/docs/project-aims.md#how-the-pieces-fit). The [changelog](CHANGELOG.md) records shipped changes. The [roadmap](ROADMAP.md) covers planned work and the [alpha launch tracker](https://github.com/danhon/atproto-media/issues/57).

## Prerequisites

Install **Git** and **Node.js 22** with npm. Use 22.19 or newer in the 22.x line to satisfy the locked dependencies. If you use nvm, run `nvm install` after cloning and entering the directory. Node includes SQLite. Both local demos work without accounts, keys or an `.env` file.

| Optional task | Extra tools |
| --- | --- |
| [Full test suite](CONTRIBUTING.md#test-a-change) | Python 3 on macOS or Linux for conformance and security checks |
| [Browser tests](docs/PILOT.md#browser-rehearsal) | Chromium installed through the project's Playwright |
| [Documentation-only container](docs/PILOT.md#local-review) | Docker with Compose |

## Run locally

```sh
git clone https://github.com/danhon/atproto-media.git
cd atproto-media
npm ci
npm run dev
```

Use npm for local development. The [Makefile](Makefile) is optional. `make test` runs `npm test`, and `make run` starts Docker Compose with documentation-only defaults. Deployment and live verification targets are for maintainers.

Use the exact hostnames below. The app chooses the site by hostname.

- [TV Club](http://localhost:3000/) — choose **Open the pilot club** to see the schedule and topics. For sign-in, invitations and posts, [run a club with fictional accounts](CONTRIBUTING.md#try-a-club-with-fictional-accounts).
- [Media Discussions](http://127.0.0.1:3000/) — open [*73 Yards*](http://127.0.0.1:3000/episodes/73-yards) and enter the demo as `pilot-one.example`.
- [Developer reference](http://127.0.0.1:3000/docs) — browse the [UI patterns](http://127.0.0.1:3000/docs/patterns), [Lexicon index](http://127.0.0.1:3000/docs/lexicons) or [agent index](http://127.0.0.1:3000/llms.txt).

**Making a change?** [Contributing](CONTRIBUTING.md) covers the edit and test cycle, where to find the code, and how to submit a pull request. For deployment and live checks, see the [pilot guide](docs/PILOT.md) and [release guide](docs/RELEASING.md).

The code, documentation, and Lexicon definitions are available under the [MIT license](LICENSE).
