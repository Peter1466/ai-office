# AI Office

Your Claude Code and Codex agents, working in a 3D office you can watch. Claude agents wear orange, Codex agents wear a black hoodie.

![Claude Code and Codex agents at work in a 3D office. One raises a question, it is answered with one click in the Needs you panel, and the agent goes back to work. Then a card shows an agent's progress, checks and tokens.](docs/office.webp)

Every working agent is a person with a desk. Idle ones go home after 3 minutes and come back when they are needed. You see who is working, who is stuck, and what is waiting for you. (Nabil, who brings the coffee, is not an agent.)

It is free and open source ([MIT](LICENSE)). It runs inside [Paseo](https://paseo.sh), and you need your own Claude Code or Codex.\
It has no server of its own and no telemetry. By itself it contacts only GitHub: your own `gh` for pull requests, and a daily look for a newer version. Paseo delivers its notifications, also to your phone if you set that up; they hold no chat text.\
It adds one way for your code, and any other file Codex opens, to reach OpenAI, a Codex review of Claude's work: only if you turn on Codex reviews or click **Ask Codex**.\
What you send to a chat from the office goes to that chat's provider, as if you had typed it there. See [Privacy](#privacy).

## Install

Open Claude Code in any folder and paste this:

```text
Set up https://github.com/Peter1466/ai-office for me.
```

Claude follows [SETUP.md](SETUP.md) and asks you before it installs an app or turns plugins on. With only Codex, or to do it by hand, see [Set it up yourself](#set-it-up-yourself).

## What you see

- **In the sidebar:** an AI Office row counts what needs you and opens the office full screen. It shows "?" when the count can't be read. **Open AI Office** in the Command Center does the same.
- **Other agents** that Paseo runs, such as OpenCode or Copilot, get a desk: working, waiting for you or stopped with an error. Answer them in their chat.
- **Needs you:** every question an agent is waiting on, also one without a question mark, such as "Let me know which one you prefer" (English and Arabic). Click an option to answer it there, or open the chat. Long questions open in the chat, so you never answer one you can't read in full. Most questions are plain text: type your answer there. A chat running outside Paseo is shown with its app and folder, but you can't open or answer it from here; its card says to answer it where it runs. **Dismiss** clears a reply you don't need to answer, and replies older than a day fold away.
- **Allow once or Deny:** if you turn on **Allow or deny commands here** in the settings, a shell command that a Claude Code or Codex chat in Paseo wants to run shows whole, with its folder and both buttons. It is off unless you turn it on; the rules are [below](#allow-once-or-deny).
- **Stopped:** a chat whose last turn ended on a provider error or a usage limit counts as needing you, until it goes on or you dismiss it. For a Claude chat in Paseo, **Continue** sends it "Continue where you stopped.", once for each stop. A chat stopped because its model is not available says so and has no **Continue**: pick another model in the chat. With two or more, **Continue all** names the chats and asks for a second click. Paseo closes a chat after an hour without work; one that stopped on an error or a limit stays listed for a week. Before a usage limit resets a chat would only stop again, so the row shows the reset time instead, when Claude's log says it. Continue a chat outside Paseo in its terminal, and a Codex chat in Paseo.
- **Ready to look at:** chats in view that finished an answer you haven't seen, from Claude Code or Codex. They never count as needing you. Writing in the chat, **Open chat** or **Looked at** clears one, and so does reading it in Paseo. For a chat in a terminal the office can't know you read it there. After a day it is old, and after 7 days it goes.
- **Read:** opens the last long answer as a calm page: the opening words first, each part folded under its heading, with room for steps, tables and code. Open it with the **Read** button above the message box of a Paseo chat, with **Read the answer from …** at the top of the office, or from a **Ready to look at** row or a card. It uses no tokens, and stays until the chat has a newer long answer.
- **What a chat used:** the card and the list show the tokens of a whole Claude Code or Codex chat with its helpers, and their share. It is what the logs say, so side calls such as compacting are not in it.
- **Most tokens, last 5 hours:** Today names the Claude Code and Codex chats that used the most, from the logs on this computer. These are tokens, not a share of your limit.
- **Tokens used fast:** a chat that used more than 30M tokens with its helpers in the last 30 minutes is listed under Warnings, and one alert says so. What is read again from the cache counts too. The time is the one in the logs, so an old log read late is no burst. Set the line with `tokenAlert`.
- **Cold chat:** a resting Claude Code chat that would read a large conversation again with your next message says so, with no alert. Codex logs name no cache time, so it is Claude Code only.
- **Follow somebody:** pick a person and the view goes with them while they walk, and stays when they sit down. Turn and zoom as you like. Moving the view sideways, walking with the keys, **Whole office** or closing the card lets go.
- **Model and effort:** change either one on the card of a chat in Paseo, without opening the chat. The lists come from Paseo, and only that chat changes. A turn that is running may finish on the old one. For a large chat the card says first that its next message may read the chat again.
- **Model and effort of helpers:** their card says what each one runs on. A helper keeps that until it goes home: Claude Code and Codex set it only when a helper starts. So the card lets you choose for the *next* ones of that role, and **Tell the lead** sends the lead the message it shows you. The lead then decides, as with anything you ask it; the card of the next helper says what it really got. For Claude chats in Paseo.
- **Where you left off:** the card of a chat shows what you asked last and what it answered, so you don't have to ask "where are we?" after a break. It is read from the chat's log and uses no tokens.
- **List view:** the same people as plain rows, grouped by project, those who need you first. Find somebody by the name of one of the last 30 files they changed or by words of your last request. It works from the keyboard and with a screen reader, and draws no 3D. The office opens as this list by itself when 3D can't start.
- **What it can't read:** a chat whose log is missing, fails or is in an unknown shape says so instead of disappearing, and old pull request details are marked. **Check setup** says what the office found on your computer and what to do about it, and one line at the top of the settings says whether anything needs fixing.
- **Was it checked?** Whether tests or a build ran after an agent's last edit. When the office can't tell, it says why, for example that a pipe hid the result. **Ask it to check** sends the agent a short message.
- **Branch:** the branch and worktree each agent works in, on its card and its row.
- **Files:** what each agent changed. Edits made through shell commands can be missing.
- **PRs:** the next step for each pull request your agents opened, its size, and which others change the same files. They stay after the chat closed: open ones for 14 days, merged ones for the rest of the day.
- **Worktrees:** the worktrees of every project with a live chat or an open Paseo workspace, up to 100, with its branch, who works in it, its pull request, and what deleting it would lose: "3 changed files, 2 commits on no remote". It says "Nothing to lose" only when it could read everything, and otherwise "Can't tell" and why. It copies the command that removes one, and never deletes anything itself.
- **Before you archive** a workspace in Paseo, it warns about what Paseo does not name: a changed `.env` file, another worktree inside, or a rebase or merge that is not finished.
- **Progress:** a small bar with one part for each step, over a head, on the card and in the list: "Step 3 of 5, about 8–20 min left". It comes from steps the agent announces or from its own task list or plan. The time is a rough range from the pace of that same task, once two steps are done and none took much longer than another; one bigger step can still make it too low. Without steps there is no bar: the office never makes up a percentage.
- **Long commands:** after one full minute a command says how long it has run, over the head, on the card and in the team list, and a waiting lead's card names what its helper runs. The time includes any wait for your OK. Codex commands show without their name, and only a lead's background command is shown once its turn is over. While requests to the API fail, a Claude Code agent says "Retrying" and for how long instead.
- **Codex review:** if you turn it on, Codex reviews what Claude built, and the lead's card says what it answered.
- **Ask Codex:** one click on the card of an idle Claude chat in Paseo that changed files gets a second opinion. The first click says that the changes go to OpenAI, the second sends. Your chat then runs Codex, read only, checks each finding, tells you which are real and asks what to fix. It needs a signed-in Codex, and uses your Claude and Codex limits.
- **Settings:** the gear at the top turns features on and off, and shows what the office found on your computer.
- **Ask it to fix:** for failing checks or merge conflicts, one click asks the idle Claude chat in Paseo that opened the pull request.
- **Warnings:** two agents editing the same file, also in two worktrees of one repository, a step that has hung, what looks like a write on a production database. They are hints, not a safety net: no warning does not mean nothing happened.
- **Recap:** one page for "what are we doing now?": each chat with its state and step, what you asked, what got done in the last 10 minutes and how each helper is doing, those who need you first. It is read from the logs, uses no tokens, and **Copy** gives it as bullet points.
- **Today:** what was merged, what is open and what is waiting, ready to copy.

It shows **your own** agents, read from the Claude Code and Codex sessions on your computer. It opens on everyone, or on the chat and view you chose last.

**What Codex can't do here yet:** you see its questions, but answer them in the chat, and there is no **Ask it to check**, **Ask Codex**, **Continue** or **Tell the lead**. Codex does not log that it waits for an approval, so for a chat outside Paseo the office can only say it *may* be waiting. The team workflow below is for Claude chats only. Codex agents do not show on Windows yet.

## Set it up with Claude

After you paste the line under [Install](#install), Claude installs [Paseo](https://paseo.sh) if you don't have it (or gives you the download), adds the office, and shows you where to open it.

**If you are Claude:** the exact steps are in [SETUP.md](SETUP.md) ([plain text](https://raw.githubusercontent.com/Peter1466/ai-office/main/SETUP.md)). Read all of it first, then follow it in order. You don't need to clone this repo.

## Set it up yourself

You need:

- [Claude Code](https://code.claude.com/docs/en/setup) or [Codex](https://developers.openai.com/codex/cli), signed in. Both work side by side.
- [Paseo](https://paseo.sh/download) 0.22.4 or newer. The office is a plugin that runs inside it.
- [git](https://git-scm.com/downloads). Paseo downloads the office with it.
- Optional: the [GitHub CLI](https://cli.github.com), signed in, for the PR list

Then:

1. In Paseo, open **Settings → Plugins → Installed** and choose **Turn on**.
2. Open the **···** menu at the top right, choose **Install from source**, enter `git:Peter1466/ai-office` and choose **Install**. It can take a minute.
3. Paseo asks **Allow plugin in this app?** Choose **Allow**. Without it the office stays "blocked" and nothing shows.
4. Click **AI Office** in the sidebar. No chats yet? **See a demo** shows made-up people. Beside a chat, **Office** above the message box opens it too.

Built and used on macOS. Every change also runs its tests on Windows and Linux, but nobody has used the office there yet.

Plugins are trusted code: they run with your user's access. Read the code first if you want to; it is small.

## Keys

| Key | What it does |
|---|---|
| Arrows or WASD | Walk around |
| E | Use what is next to you: coffee, couch, a person |
| N | Next thing that needs you |
| P | Pull requests |
| T | Team list; in the list view, to the list |
| V | List view and back |
| R | Recap of the last 10 minutes |
| J / K | List view: next and previous row |
| Enter | List view: open the chat, or the card when there is no chat |
| Space | List view: open or close the card |
| / | List view: filter |
| Esc | Leave the filter, close the card, then minimize the panel |

Keys work once you have clicked in the office. Walking keys and E do nothing in the list view.

## Settings (optional)

The gear in the office has a switch for each feature. **On for everyone:** progress bars, replies, notifications and the daily look for a new version. **Off until you turn them on:** short explanations, allow or deny, the team workflow and Codex reviews.

The switches and the rest live in `~/.config/agent-office/settings.json`. You can write it yourself:

```json
{
  "show": ["my project"],
  "nicknames": { "my very long session name": "Website" },
  "cannotMerge": ["my-company/app"],
  "workflow": true,
  "explain": true,
  "progress": false
}
```

- `show`: only sessions whose name contains one of these. The office says how many chats are hidden, and **Show this chat** or a switch under the gear adds one chat by its name; the same place hides it again. That chat's name goes into the settings file, and later chats whose name contains it show too. If its name changes later, it may be hidden again until you show it once more. A chat shown by a wider word of yours has no switch. Questions from hidden chats are still listed under "Other chats", and the sidebar row counts them and background jobs apart, as "+2". After you edit the list or hide a chat, pull requests of chats that are already closed leave the list.
- `nicknames`: a shorter name for a session. Without one, a chat has the name you gave it in Paseo. `show` and `nicknames` match that name or the one Claude Code or Codex gave it.
- `cannotMerge`: repos where someone else merges, so an approved PR there isn't shown as your move.
- `workflow`: give every new Claude chat you start in Paseo the team workflow below. Off unless you turn it on.
- `progress`: ask every new Claude or Codex chat you start in Paseo to split longer work into 2 to 8 steps and say "Step 2/5: Write the tests" as it goes, and to ask the same of its teammates. The office draws it as a bar. This adds a short text to the instructions of those chats. On unless you turn it off.
- `explain`: ask every new Claude or Codex chat you start in Paseo to explain things short and visual: the answer first, then small steps, tables and arrow lines, which **Read** draws as boxes. Off unless you turn it on.
- `codexReview`: after Claude's own review, let Codex review medium and large tasks, at most twice. Needs `workflow` and a signed-in Codex. **It sends your code to OpenAI.** Off unless you turn it on.
- `codexModel`: the model Codex reviews with. Empty means Codex's own default.
- `tokenAlert`: warn when one chat and its helpers use this many millions of tokens within 30 minutes. 30 unless you change it; `0` turns it off. A value that isn't a number of 0 or more turns it off too.
- `notify`: a notification when an agent is stuck, stops with a failed check or uses tokens fast, or a chat outside Paseo asks you something. It contains no chat text. On unless you turn it off, here, in the settings or with the **Alerts** switch at the top.
- `replies`: type a reply to a chat's question from the office. On unless you turn it off.
- `decide`: allow once or deny a waiting shell command from the office. Off unless you turn it on.
- `checks`: your own scripts that count as a check, for example `["scripts/verify.sh"]`.
- `databases`: which databases are production or staging, as text found in their address: `{ "production": ["db.example.com"], "staging": ["db-test"] }`. Without it, the office goes by names such as `prod`, `staging` or `test`.
- `checkUpdates`: set it to `false` to stop the daily look for a newer version.
- `standingTeams`: ids of sessions whose team keeps its desks between tasks. An id is the file name of the session in `~/.claude/projects`, without `.jsonl`.

If the file is not valid JSON, every switch counts as off until it is fixed, because the file may have said so. A switch with a value that isn't `true` or `false` counts as off too.

## Allow once or Deny

With `"decide": true`, a waiting shell command gets two buttons in **Needs you**:

- **Allow once** allows that one command, never "always". **Deny** tells the agent you denied it.
- You see the whole command, the folder it runs in, and whether it runs in the background or may run outside the sandbox. If the office can't show all of it exactly, there are no buttons and you answer in the chat.
- If the command changes before your click arrives, nothing is sent and you read it again.
- Commands it recognizes as hard to undo, such as `rm`, a forced push or a deploy, ask for a second click.
- A command that it sees reaching a production or unknown database gets no buttons.
- Only shell commands of Claude Code and Codex chats in Paseo. File edits, plans, web access and other tools stay in the chat.

It can't recognize every dangerous command, and a script can do anything. Read it before you allow it.

## Privacy

| | |
|---|---|
| **Reads** | Claude Code, Codex and Paseo files on your computer, its own settings and workflow files, and the Codex review files in its cache. In the projects your agents work in, git's own files, and `.env` files only when you archive a worktree, compared in memory and never shown or kept. It never edits your Claude Code, Codex or Paseo files and never opens your Codex or Claude login |
| **Runs** | `gh`, `git`, `lsof`, `ps`, `codex`, and no other program |
| **Contacts** | GitHub only: through your own GitHub CLI login to read pull requests and to check that you are signed in, and once a day to read the newest version number of the office. Paseo delivers its notifications, also to your phone if you set that up; they hold no chat text. With `codexReview` on, or when you click **Ask Codex**, your Claude chat, not the office, runs Codex, which sends code to OpenAI |
| **Stores** | Small files of its own in `~/.cache/agent-office`, readable only by you. With `codexReview` on, or after **Ask Codex**, your chats also save each request for a review, Codex's answer and its log of the run there, which can quote your code and any other file Codex opened |

A test reads the source and catches the ordinary ways of running another program or connecting somewhere else. It is a check on mistakes, not a sandbox, and it cannot see what the GitHub CLI itself contacts.

- It sends something to a chat only when you click an answer, send a reply, click **Ask it to check**, **Ask it to fix**, **Ask Codex**, **Continue** or **Tell the lead**, or, with `decide` on, click **Allow once** or **Deny**. New chats you start in Paseo get extra instructions from it for progress bars, and for explanations and the team workflow if you turn those on. A switch changes its own line in the office's settings file, and showing or hiding a chat changes `show`, and nothing else in it. It installs no Claude Code hooks and never edits your Claude or Codex settings.
- The programs: the GitHub CLI for pull requests; `git`, only to read and never over the network, when you open **Worktrees**, copy a remove command or archive a workspace; `ps` to say which app a chat runs in; `lsof` to see which program holds a Codex chat open; and, only when you open **Check setup**, the version of the Codex command and whether it is signed in. It never updates itself.
- What it stores from your session logs: the paths of changed files and their folders, the check commands it saw (passwords hidden) and whether they passed, folders commands ran in, token counts, ids and times. For a chat that opened a pull request: when it was last seen open and whether your settings showed it, never its name, for 14 days. From GitHub: pull request links, titles, states, sizes, changed file paths and reviewer names. Also what it already asked or notified you about, what you dismissed or looked at, and the view you chose. Apart from the Codex review files above, no chat messages and no command output.
- It tries to hide passwords and keys in the text it shows, but no filter catches everything. Be careful when you share your screen.

## The team workflow

With `"workflow": true`, every new Claude chat in Paseo, in any project, works like this: it first picks a size.

| Size | What happens |
|---|---|
| Small | Claude does it and runs it once |
| Medium | Claude builds it in a git worktree; a fresh agent reviews it |
| Large | Claude leads a team you can watch in the office: architect, builder, designer, tester, two reviewers |

Before building, it checks that the work isn't already done or declined and writes down what "done" means. After building, it proves that on the final version.

- A project's own rules win over it.
- Medium and large tasks use more tokens, because more than one agent works on them.
- Chats that are already open don't change, and a chat keeps what it started with.
- To change the steps, copy [WORKFLOW.md](WORKFLOW.md) to `~/.config/agent-office/WORKFLOW.md` and edit it.

### With Codex as the last reviewer

With `"codexReview": true` as well, **Claude Code** builds and **Codex** reviews. It is off unless you turn it on, and **it sends your code to OpenAI**.

1. After Claude's own review of a medium or large task that changed code, your Claude chat writes a short request and runs Codex, read only.
2. Claude checks each finding and fixes the real ones. There are two rounds at most.
3. The report says whether Codex approved. The lead's card shows the last answer. An approval is Codex's opinion, not proof.

- If Codex cannot run, for example it is missing, signed out or out of tokens, the work goes on without it and the report says why.
- Read only stops edits, not reading. Codex can open other files on your computer, and what it opens goes to OpenAI. It also uses your Codex limits.
- To leave a project out, write a line in its rules, such as "Do not send this code to Codex". Claude is asked to follow it; it is not a lock.
- To turn it off, set `codexReview` to `false`. Open chats stop before their next review.
- It does not work with a Codex that is set up to use its own provider.

## Work on it with Claude

You need Node 24 or newer. Run your own copy instead of the installed one:

```bash
git clone https://github.com/Peter1466/ai-office
cd ai-office
npm install
paseo plugin remove ai-office   # only if it is already installed (agent-office if you came from 0.1.0)
paseo plugin install "$PWD"
```

Then open the folder in Claude Code and type `/team <what you want>`. After a change, `npm run typecheck` and `paseo plugin reload ai-office` show it in Paseo. The repo has its own team of agents (architect, builder, designer, tester and two reviewers) in `.claude/`, so there is nothing else to install. See [CLAUDE.md](CLAUDE.md) for the rules, and copy `.claude/agents` and `.claude/skills/team` to use the same team in your other projects.

## Update or remove

```bash
paseo plugin update ai-office
paseo plugin remove ai-office
rm -r ~/.cache/agent-office        # its own small cache
```

If you installed it from Paseo's own plugin list, the update command gives you the newest version Paseo has approved, which can be behind the one on GitHub. A copy that runs from a folder is updated there, for example with `git pull`.

If you installed version 0.1.0, your copy is still called `agent-office`: use that name instead of `ai-office` in the commands here.

On a Mac, if `paseo` is not found, use `/Applications/Paseo.app/Contents/Resources/bin/paseo`, or do it in **Settings → Plugins**.

## If something is wrong

| What you see | What to do |
|---|---|
| The install fails | Run `git --version`. If git is missing, [install it](https://git-scm.com/downloads) and try again |
| `ai-office` is installed but not running | Read `paseo plugin logs ai-office` and fix the cause |
| Your Paseo is older than 0.22.4 | Update it: `brew upgrade --cask --greedy paseo` if Homebrew installed it, otherwise [download it](https://paseo.sh/download). Then reopen Paseo |
| `paseo` is not found | On a Mac, if Paseo is installed, use `/Applications/Paseo.app/Contents/Resources/bin/paseo`, or do it in **Settings → Plugins** |
| AI Office says "blocked", or there is no AI Office in the sidebar | Open it in **Settings → Plugins** and choose **Allow on this device** |
| No Office button | Check that plugins are on, and that `paseo plugin ls` shows `ai-office` as `running` |
| Nobody in the office | Start a Claude Code or Codex chat. Only running sessions show, and agents with nothing to do go home after 3 minutes (the Team list still shows chats that went home). **See a demo** shows made-up people |
| Something is missing | Open **Check setup** in the office |
| No pull requests | Run `gh auth status`; the list says when a pull request can't be read. Only pull requests your agents opened with `gh pr create` show |
| Something else | `paseo plugin logs ai-office` |

## License

[MIT](LICENSE)
