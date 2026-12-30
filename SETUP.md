# Setup steps for Claude or Codex

You are setting up AI Office (https://github.com/Peter1466/ai-office) for the user: a [Paseo](https://paseo.sh) plugin that shows their Claude Code and Codex agents as people in a 3D office. Nothing needs to be cloned. Do the steps in order and check each one before the next. Tell the user in one short line what you are doing. Skip what is already done.

**Ask first, every time:** before installing an app, and before turning plugins on. If the user says no, stop there and say what is left.

## 1. Check what is there

```bash
claude --version      # you need one of these two, signed in
claude auth status    # must show "loggedIn": true
codex --version
codex login status    # must not say "Not logged in"
git --version         # Paseo downloads the office with git
gh auth status        # optional, only for the PR list
paseo --version       # needs 0.22.4 or newer
```

- **No git:** give the user https://git-scm.com/downloads, wait, and check `git --version` again.
- **Neither Claude Code nor Codex:** ask which they want and give them https://code.claude.com/docs/en/setup or https://developers.openai.com/codex/cli. Wait, then check again.
- **Signed out:** ask the user to run `claude auth login` or `codex login` in their own terminal, then check again. Never sign in for them, and never ask for a password, code or key.

On macOS, if `paseo` is not found but the app is installed, use `/Applications/Paseo.app/Contents/Resources/bin/paseo` in its place below. On Windows or Linux, if `paseo` is not found, ask the user whether the app is already installed.

If Paseo is older than 0.22.4, ask to update it: `brew upgrade --cask --greedy paseo` if Homebrew installed it, otherwise https://paseo.sh/download. Then the user reopens Paseo.

On Windows or Linux, first tell the user that the tests pass there, but nobody has used the office there yet.

## 2. Install Paseo, if it is missing

Ask the user, then:

- **macOS with Homebrew:** `brew install --cask paseo`
- **macOS without Homebrew, Windows, Linux:** give the user https://paseo.sh/download, let them install it, and wait. Use only paseo.sh or github.com/getpaseo/paseo.
- **A server with no screen:** it needs Node 22.16 or newer (`node --version`; else https://nodejs.org/en/download). Then `npm install -g @getpaseo/cli`, and ask the user to run `paseo` in their own terminal, because it asks questions.

Do not use `sudo` unless the user agrees.

## 3. Open Paseo

macOS: `open -a Paseo`. Elsewhere, ask the user to open it. On a server with no screen, the user connects the Paseo app on another device to it (https://paseo.sh/docs/server/remote-access). The app starts its own background service. Wait until this reports `"localDaemon": "running"`:

```bash
paseo daemon status --json
```

If it is not running after a minute, ask the user what Paseo shows. If the `paseo` command is still not available, go to "Without the command line" below.

The same answer has a `providers` list. The entries with `"provider": "claude"` and `"provider": "codex"` need `"available": true` for whichever the user uses. It means Paseo found the command, not that it is signed in (step 1 checks that). If it is `false` although step 1 worked, tell the user that Paseo can't find it, so they can't start such a chat in Paseo yet, and ask them to restart Paseo. Then check again.

## 4. Turn plugins on

Read `pluginsEnabled` in `config.json`, inside the `home` folder that `paseo daemon status --json` prints. If it is `true`, go on. If it is `false` or missing, ask the user exactly this:

> Plugins are trusted, unsandboxed code. Backend plugin code can access your computer, including files, processes, credentials, and network services. Client plugin code runs inside the Paseo app. May I turn plugins on?

Only after a yes: set `pluginsEnabled` to `true`, change nothing else in the file, and run `paseo reload --json`. `appliedPaths` in the answer must contain `pluginsEnabled`.

## 5. Install the office

Tell the user that the office is a plugin and runs with their access. Then look at what is installed:

```bash
paseo plugin ls
```

If neither `ai-office` nor `agent-office` (its name before 0.2.0) is in the list, install it. If one is, run `paseo plugin update` with that name instead, show the user what it says before you accept anything, and use that name below.

```bash
paseo plugin install git:Peter1466/ai-office
paseo plugin ls
```

`ai-office` must say `running`. If it does not, read `paseo plugin logs ai-office` and fix the cause.

Only if the user wants to change the code: clone the repo, run `npm install` in the clone, run `paseo plugin remove ai-office` if it is already installed, then install that folder: `paseo plugin install "$PWD"`.

## 6. Show it

Tell the user:

> In Paseo, click **AI Office** in the sidebar. Beside a Claude or Codex chat, **Office** above the message box opens it too.

Paseo may first ask **Allow plugin in this app?** for AI Office. The office only shows after the user chooses **Allow**; that choice is theirs. If they closed the question, the plugin says "blocked": they open it in **Settings → Plugins** and choose **Allow on this device**.

You cannot click it for them. Ask whether they see the office, and use the table at the end of README.md if they don't. If they see it and Claude Code or Codex chats or pull requests are missing, ask them to open **Check setup** in the office and tell you what it says.

## 7. Offer the team workflow

Skip this step if the user has only Codex: the workflow is for Claude chats.

Ask the user:

> Should every new Claude chat in Paseo, in any project, use the office's team workflow? For bigger tasks it makes a worktree and has other agents review or share the work. It uses more tokens. To turn it off later, set `workflow` to `false`.

After a yes, set `"workflow": true` in `~/.config/agent-office/settings.json`. Create the file if it is missing, and keep what is already in it. On Windows it is `%USERPROFILE%\.config\agent-office\settings.json`.

After a yes to the workflow, and only if `codex` is installed, ask:

> Should Codex also review Claude's work on bigger tasks, in every project? This sends your code, and anything Codex opens while reading, to OpenAI, and uses your Codex limits. If it can't run, the work goes on without it. To turn it off later, set `codexReview` to `false`.

Skip this question if the user's Codex uses its own provider. After a yes, set `"codexReview": true` in the same file.

Then ask, also if the user has only Codex:

> When you ask for an explanation, should every new Claude and Codex chat in Paseo keep it short and visual? To turn it off later, set `explain` to `false`.

After a yes, set `"explain": true` in the same file. After a no to all, don't create the file.

Then tell the user what is on already, and that the gear in the office turns each one off:

> Three things are on: progress bars (new Claude and Codex chats in Paseo are asked to say which step they are on), notifications when an agent is stuck or needs you, and typing replies from the office.

If they don't want one, set `progress`, `notify` or `replies` to `false` in the same file.

## Without the command line

First ask the user the question from step 4 and wait for a yes. Then guide them in the app:

1. Open **Settings → Plugins → Installed** and choose **Turn on**.
2. Open the **···** menu at the top right, choose **Install from source**, enter `git:Peter1466/ai-office` and choose **Install**.
3. Check that `ai-office` shows as running.

Then continue with step 6 and go on to the end.

## Finish

Say what you installed, what you changed, and what was skipped. Offer `~/.config/agent-office/settings.json` (see README.md) only if they want fewer sessions in the office.
