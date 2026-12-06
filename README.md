# AT Protocol TV discussions

Find conversations about a TV episode, share a link to it, or join a club watching a show together. The pilot pairs public episode discussions with portable catalog records and AT Protocol participation.

See the [project aims and architecture](public/docs/project-aims.md) for the roles of the catalog, resolver, TV Club, and other Atmosphere apps.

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
