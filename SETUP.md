# Setup steps for Claude

You are setting up Claude Office for the user. Do the steps in order and check each one before the next. Tell the user in one short line what you are doing. Skip what is already done.

**Ask first, every time:** before installing an app, and before turning plugins on. If the user says no, stop there and say what is left.

## 1. Check what is there

```bash
claude --version      # the user must also be signed in: run `claude auth status`
gh auth status        # optional, only for the PR list
paseo --version       # needs 0.22.4 or newer
```

On macOS, if `paseo` is not found but the app is installed, use `/Applications/Paseo.app/Contents/Resources/bin/paseo` in its place below.

## 2. Install Paseo, if it is missing

Ask the user, then:

- **macOS with Homebrew:** `brew install --cask paseo`
- **macOS without Homebrew, Windows, Linux:** open https://paseo.sh/download and let the user install it. Use only paseo.sh or github.com/getpaseo/paseo.
- **A server with no screen:** `npm install -g @getpaseo/cli`, then `paseo`.

Do not use `sudo` unless the user agrees. If Paseo is older than 0.22.4, ask to update it.

## 3. Open Paseo

macOS: `open -a Paseo`. Elsewhere, ask the user to open it. On a server with no screen, the user connects the Paseo app on another device to it (https://paseo.sh/docs/server/remote-access). The app starts its own background service. Wait until this reports `"localDaemon": "running"`:

```bash
paseo daemon status --json
```

If the `paseo` command is still not available, go to "Without the command line" below.

## 4. Turn plugins on

Read `pluginsEnabled` in `config.json`, inside the `home` folder that `paseo daemon status --json` prints. If it is `true`, go on. If it is `false` or missing, ask the user exactly this:

> Plugins are trusted, unsandboxed code. Backend plugin code can access your computer, including files, processes, credentials, and network services. Client plugin code runs inside the Paseo app. May I turn plugins on?

Only after a yes: set `pluginsEnabled` to `true`, change nothing else in the file, and run `paseo reload --json`. `appliedPaths` in the answer must contain `pluginsEnabled`.

## 5. Install the office

```bash
paseo plugin ls
paseo plugin install git:Peter1466/claude-office
paseo plugin ls
```

`agent-office` must say `running`. If it does not, read `paseo plugin logs agent-office` and fix the cause. If it was already installed, use `paseo plugin update agent-office`.

To change the code instead of only using it, run `npm install` in the clone, run `paseo plugin remove agent-office` if it is already installed, then install that folder: `paseo plugin install "$PWD"`.

## 6. Show it

The office opens from a Claude chat inside Paseo. Tell the user:

> In Paseo, open or start a Claude chat, then click **Office** above the message box.

You cannot click it for them. Ask whether they see the office, and use the table at the end of README.md if they don't.

## 7. Offer the team workflow

Ask the user:

> Should every new Claude chat in Paseo use the office's team workflow? For bigger tasks it makes a worktree and has other agents review or share the work. It uses more tokens. You can turn it off at any time.

After a yes, set `"workflow": true` in `~/.config/agent-office/settings.json`, keeping what is already in the file.

## Without the command line

In the app: **Settings → Plugins**, turn on **Enable plugins**, enter `git:Peter1466/claude-office` under **Plugin source**, choose **Install plugin**. Then do step 6.

## Finish

Say what you installed, what you changed, and what was skipped. Offer `~/.config/agent-office/settings.json` (see README.md) only if they want fewer sessions in the office.
