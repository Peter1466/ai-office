# CI

Runs on every pull request and on main (`.github/workflows/ci.yml`). Require the single check named `ok`.

| Job | Fails when | Run it locally |
|---|---|---|
| `check` | install or typecheck fails, a generated file is stale, a walking route crosses the glass, a prop is lost, or the built page does not draw and open its panel | `npm run page`, `npx tsc --noEmit`, `node scripts/walls.mjs`, `node scripts/inventory.mjs`, `node scripts/boot.mjs` |
| `tests` | a test fails on Linux, macOS or Windows | `node --test scripts/server.test.mjs scripts/loop.test.mjs`, `node --test scripts/reach.test.mjs`, `node scripts/check.mjs` |
| `load` | installing the checkout from git into a fresh daemon of the oldest supported Paseo does not reach "running" | `node scripts/load.mjs` |
| `rules` | a key or private name is found, or shipped files changed without a new version and CHANGELOG.md section | `node scripts/scan.mjs`, `BASE=origin/main node scripts/release.mjs` |

`load-newest` does the same on the newest published Paseo. It is not part of `ok`: a failure is a warning on the run and in its summary, and blocks nothing.

## Test parts

`tests` runs `server.test.mjs` in three parts per system, each on its own runner. To run one part, as CI does: `TEST_SHARD=2/3 node --test scripts/server.test.mjs`. A test must not depend on an earlier one, or it fails in its part. The list in `matrix.part` must hold every part, or the missing tests never run.

A test of speed compares a size with a quarter of it (`assertLinear`), not with a fixed time, as runners differ widely in speed.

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
