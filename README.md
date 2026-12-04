# AT Protocol media discussions

Find and join conversations about an episode across sites. The pilot pairs a public episode directory with portable media references and AT Protocol participation. It uses *Doctor Who: 73 Yards* for the discussion flow and *Widow’s Bay* for the staged season catalog.

## Run locally

Install Node.js 22.13 or later, then run:

```sh
npm ci
npm test
npm start
```

Open [the local demo](http://127.0.0.1:3000/). See the [pilot guide](docs/PILOT.md) for local review and live verification. The [roadmap](ROADMAP.md) describes pilot scope and follow-on work. Follow progress in the [pilot tracking issue](https://github.com/danhon/atproto-media/issues/2).

The app serves the interoperability reference at `/docs`, the agent index at `/llms.txt`, and Lexicon JSON at `/docs/lexicons`. To run just the public reference locally with Docker, run `docker compose up --build` and open [the local documentation](http://127.0.0.1:3000/docs). See the [release guide](docs/RELEASING.md) and [changelog](CHANGELOG.md) for versioning.

The code, documentation, and Lexicon definitions are available under the [MIT license](LICENSE).
