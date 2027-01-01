# CI

Runs on every pull request and on main (`.github/workflows/ci.yml`). Require the single check named `ok`.

| Job | Fails when | Run it locally |
|---|---|---|
| `check` | install or typecheck fails, a generated file is stale, the workflow leaves out a test file, a test part or a job, the parts of `walls` miss a plan, a prop is lost, the built page does not draw and open its panel, the Paseo side does not register and send what it should, or the listing icon does not ship | `npm run page`, `npx tsc --noEmit`, `node --test scripts/ci.test.mjs`, `node scripts/inventory.mjs`, `node scripts/boot.mjs`, `TABS=1 ONLY=client,icon node scripts/bench.mjs panel` |
| `walls` | a walking route or keyboard step crosses the glass | `node scripts/walls.mjs` |
| `tests` | a test fails on Linux or Windows | `node --test scripts/server.test.mjs scripts/loop.test.mjs scripts/logs.test.mjs scripts/mac-missed.test.mjs`, `node --test scripts/reach.test.mjs`, `node scripts/check.mjs` |
| `load` | installing the checkout from git into a fresh daemon of the oldest supported Paseo does not reach "running", or the installed plugin does not answer with a made-up chat as a person and serve its page bundle, or an update from the newest release to the checkout does not run the checkout or no longer uses a nickname from the settings file | `npm ci --prefix .github/paseo --ignore-scripts`, then `PASEO_BIN=.github/paseo/node_modules/.bin/paseo node scripts/load.mjs` |
| `rules` | a key or private name is found, or shipped files changed without a new version and CHANGELOG.md section | `node scripts/scan.mjs`, `BASE=origin/main node scripts/release.mjs` |

On main, `macs` also runs the `load` check on an arm and an Intel Mac, in part 2 of each. Pull requests do not run it on a Mac.

`load-newest` does the same as `load` on the newest published Paseo. It is not part of `ok`: a failure is a warning on the run and in its summary, and blocks nothing.

`ok` passes only when every job it needs says `success`. A failed, cancelled or skipped one makes it red. It needs `if: ${{ always() }}`, and no job it needs may have `continue-on-error`. A new job that must pass goes in its `needs` and adds one `success` to the string it compares. A job that must not block goes in the `REPORTS` list of `scripts/ci.test.mjs`, with the reason. `check` fails when a job is in neither, when the two counts differ, or when one of those two rules is broken.

## Test parts

`tests` runs `server.test.mjs` in three parts on Linux and Windows, each on its own runner; `macs` has two parts on arm64 and three on Intel. To run one part, as CI does: `TEST_SHARD=2/3 node --test scripts/server.test.mjs`. A test must not depend on an earlier one, or it fails in its part. `scripts/ci.test.mjs`, run by `check`, fails when `walls` or a system in `tests` or `macs` does not list each of its parts once, when `walls` is not handed its part, when Linux, Windows or one of the two kinds of Mac is gone, when `macs` would not run on a push, or when a command step there or in `check` has an `if:` other than `startsWith(matrix.part, 'K/')` (the page step of `tests` may also skip Linux). It also fails when a `scripts/*.test.mjs` file is not on a `node --test` line of both jobs (its own file runs in `check` only), and when an action in a workflow is not pinned to a commit or a checkout keeps its token.

`walls` is the slowest check, so it runs in two parts on Linux, each on its own runner and each with every second office plan. One part: `WALLS_PART=1/2 node scripts/walls.mjs`. Without the variable every plan is checked.

A test of speed compares a size with a quarter of it (`assertLinear`), not with a fixed time, as runners differ widely in speed.

## Machines

- **Macs run on main only**, in `macs`: arm64 (`macos-15`) in two parts and Intel in three. Part 2 on each also installs the plugin, as `load` does. GitHub often lets a Mac job wait 5 or 10 minutes for a machine, while the tests take 3. At most five macOS jobs run at once on the free plan, across all runs. `macs`, `mac-missed` and `mac-again` are not part of `ok`, so they block no pull request. `release` waits 3 minutes at most for `macs` (`scripts/wait-macs.sh`) and stops when one of those jobs failed in that time; a failure in `mac-again` never stops it. When GitHub has no Mac free it releases with a warning, and the run stays open until they ran or were given up after 15 to 20 minutes. Run the tests on a Mac before a merge that could break them.
- **A Mac part that got no machine is tried once more.** GitHub gives up on such a job after 15 to 20 minutes ("was not acquired by Runner"). `macs` is set to `continue-on-error` so that such a part alone need not turn the run red; whether GitHub then counts the run as passed has not been seen yet. A part without a machine can't be made on purpose. It happened for real while this was built: the part passed on its second try three minutes later. When every Mac job is over, `mac-missed` reads them (`scripts/mac-missed.mjs`): a part that never started gets a warning on the run and runs again in `mac-again`, with the same steps. A cancelled run starts no second try.
- **A red run on main because of Macs:** `mac-missed` red: a Mac job failed: a test, its install or its time limit; read its log. A flaky test looks the same. It is also red when GitHub did not say how the Macs went, after three readings. After a red `mac-missed`, "Re-run failed jobs" runs the failed Mac part and `mac-missed` again. `mac-again` red means the part failed there, or got no machine twice: use "Re-run failed jobs".
- **Any other job that "was not acquired by Runner"** never ran. Use "Re-run failed jobs". Only Macs are retried by themselves.

The times and failures these choices rest on are in the pull request that made them.

## Caching

`check`, `walls`, `tests` and `macs` keep npm's downloads between runs (`cache: npm`, and `load` the same for the pinned Paseo). `npm ci` checks every package against the hash in the lockfile, so a changed download fails the install. A run of a pull request can't write the cache that main reads. `rules`, `load-newest` and `release` use no cache.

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

Two parts of `panel` draw nothing: `client` (the Paseo side) and `icon`. `check` runs them on every pull request, and `scripts/ci.test.mjs` fails when that step is gone, has an `if:` or may fail without blocking. The other parts stay here: on GitHub's Linux no full run ended in 21 minutes.

Also look at the screenshots (`node scripts/bench.mjs shots`).

`panel` runs every file in `scripts/panel`; `ONLY=name,name` runs only those. Parts run side by side in four tabs of one Chrome; `TABS=1` runs them one after another. A new check goes there, in a file of its own that exports `default async function (check)` and opens its own page. What several parts share is in `scripts/bench`.

## Private names

Add a repository secret `PRIVATE_NAMES`: one name per line (company, people, internal projects, work email domain). Lines starting with `#` are ignored. A hit is reported by its place and its number in the list, never by the name. Without the secret, as on forks, the job passes with a note. Images are not scanned.

## Releases

A pull request that changes a file listed under `files` in `package.json` needs a higher `version` and a `## x.y.z` section in `CHANGELOG.md`. If users will not notice the change, add the label `no-release`, best when opening it (`gh pr create --label no-release`). Adding it later starts no run: use "Re-run failed jobs", which reads the labels as they are then. Removing a label does start a run.

After a merge, the same checks run on `main`. When they pass, on Intel Macs too, and the version is new, the `release` job publishes `v<version>` on GitHub with that CHANGELOG.md section as its text. A merge that keeps the version publishes nothing.

## Upkeep

- The Paseo version used by `load` is pinned in `.github/paseo/`. To move it, change the version there and run `npm install --package-lock-only --ignore-scripts`. It must equal the oldest version in `paseo-plugin.json`, or `load` fails.
- `load` asks the plugin through the client library that comes with the pinned CLI, which that package marks as internal. `load-newest` runs the same script, so if the newest Paseo moved that library it shows a warning, as for any failure of that job.
- `load` then installs the newest release, the highest `v<x.y.z>` tag of the repository in `package.json`, and updates it to the checkout. It fetches that tag from GitHub and fails without it, so it needs the network. To tell the new code from a release with the same version, it marks the version in its own throwaway copy. A release that does not run on the pinned Paseo gives a warning, and the update is then not checked.
- A pull request runs its own copy of the workflow and scripts, so read changes to `.github/` and `scripts/` with care.
