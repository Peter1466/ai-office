# CI

Runs on every pull request and on main (`.github/workflows/ci.yml`). Require the single check named `ok`.

| Job | Fails when | Run it locally |
|---|---|---|
| `check` | install or typecheck fails, a generated file is stale, a walking route crosses the glass, a prop is lost, or the built page does not draw and open its panel | `npm run page`, `npx tsc --noEmit`, `node scripts/walls.mjs`, `node scripts/inventory.mjs`, `node scripts/boot.mjs` |
| `tests` | a test fails on Linux, macOS or Windows | `node --test scripts/server.test.mjs scripts/loop.test.mjs scripts/logs.test.mjs`, `node --test scripts/reach.test.mjs`, `node scripts/check.mjs` |
| `load` | installing the checkout from git into a fresh daemon of the oldest supported Paseo does not reach "running" | `node scripts/load.mjs` |
| `rules` | a key or private name is found, or shipped files changed without a new version and CHANGELOG.md section | `node scripts/scan.mjs`, `BASE=origin/main node scripts/release.mjs` |

`load-newest` does the same on the newest published Paseo. It is not part of `ok`: a failure is a warning on the run and in its summary, and blocks nothing.

## Test parts

`tests` runs `server.test.mjs` in three parts per system, each on its own runner. To run one part, as CI does: `TEST_SHARD=2/3 node --test scripts/server.test.mjs`. A test must not depend on an earlier one, or it fails in its part. The list in `matrix.part` must hold every part, or the missing tests never run.

A test of speed compares a size with a quarter of it (`assertLinear`), not with a fixed time, as runners differ widely in speed.

## The newest Claude Code and Codex

`logs.yml` runs every day and by hand (Actions, Logs, Run workflow). It is no part of a pull request or a release. It installs the newest Claude Code and Codex, and lets each play one fixed task against a made-up model on localhost: no account, no key, no network. At each step it compares what the office's own code reads from the logs with what really happened.

- **Something can't be read:** the run stays green and one issue opens, naming the tool, its version and the broken parts. It is rewritten while that lasts, and closes by itself.
- **No result** (a failed install, a tool that did not start, a changed command line): the run is red and no issue opens. After three days without a result one does.
- **New row types and fields** are a note in the run's summary. To take them as known, commit what `--write` changes in `scripts/logs/known.json`.
- What the last run knew is kept as the artifact `log-memory`. A file in the repository would need the right to push.
- GitHub stops scheduled runs after 60 days without activity in the repository. Nothing here can tell you then.

By hand, with nothing installed globally. On a Mac both tools are kept off the network and out of your home folder:

```bash
npm install --prefix /tmp/log-tools --ignore-scripts @anthropic-ai/claude-code@latest @openai/codex@latest
node scripts/logs/run.mjs /tmp/log-tools     # --keep leaves the logs in the temporary folder
node scripts/logs/prove.mjs /tmp/log-tools   # changes the shape of real logs and shows that it is noticed
```

## Not in CI: run before a release

The full browser benches need a graphics card. In software they take many minutes, so run them on a real machine:

```bash
node scripts/bench.mjs smoke
node scripts/bench.mjs panel
```

Also look at the screenshots (`node scripts/bench.mjs shots`).

`panel` runs every file in `scripts/panel`; `ONLY=name,name` runs only those. Parts run side by side in four tabs of one Chrome; `TABS=1` runs them one after another. A new check goes there, in a file of its own that exports `default async function (check)` and opens its own page. What several parts share is in `scripts/bench`.

## Private names

Add a repository secret `PRIVATE_NAMES`: one name per line (company, people, internal projects, work email domain). Lines starting with `#` are ignored. A hit is reported by its place and its number in the list, never by the name. Without the secret, as on forks, the job passes with a note. Images are not scanned.

## Releases

A pull request that changes a file listed under `files` in `package.json` needs a higher `version` and a `## x.y.z` section in `CHANGELOG.md`. If users will not notice the change, add the label `no-release`.

After a merge, the same checks run on `main`. When they pass and the version is new, the `release` job publishes `v<version>` on GitHub with that CHANGELOG.md section as its text. A merge that keeps the version publishes nothing.

## Upkeep

- The Paseo version used by `load` is pinned in `.github/paseo/`. To move it, change the version there and run `npm install --package-lock-only --ignore-scripts`. It must equal the oldest version in `paseo-plugin.json`, or `load` fails.
- A pull request runs its own copy of the workflow and scripts, so read changes to `.github/` and `scripts/` with care.
