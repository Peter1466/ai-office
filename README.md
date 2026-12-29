# AI Office

Your Claude Code and Codex agents, working in a 3D office you can watch. Claude agents wear orange, Codex agents wear a black hoodie.

![The office](docs/office.png)

Every working agent is a person with a desk. Idle ones go home after 3 minutes and come back when they are needed. You see who is working, who is stuck, and what is waiting for you:

- **In the sidebar:** an AI Office row counts what needs you and opens the office full screen. **Open AI Office** in the Command Center does the same.
- **Other agents** that Paseo runs, such as OpenCode or Copilot, get a desk: working, waiting for you or stopped with an error. Answer them in their chat.
- **Needs you:** every question an agent is waiting on. Click an option to answer it there, or open the chat. Long questions open in the chat, so you never answer one you can't read in full. Most questions are plain text: to answer those from the office, set `"replies": true`. A chat running outside Paseo is shown with its app and folder, but you can't open or answer it from here. **Dismiss** clears a reply you don't need to answer, and replies older than a day fold away.
- **Was it checked?** Whether tests or a build ran after an agent's last edit. When the office can't tell, it says so. **Ask it to check** sends the agent a short message.
- **Files:** what each agent changed. Edits made through shell commands can be missing.
- **PRs:** the next step for each pull request your agents opened, its size, and which others change the same files.
- **Ask it to fix:** for failing checks or merge conflicts, one click asks the idle Claude chat in Paseo that opened the pull request.
- **Warnings:** two agents editing the same file, a step that has hung, what looks like a write on a production database. They are hints, not a safety net: no warning does not mean nothing happened.
- **Today:** what was merged, what is open and what is waiting, ready to copy.

It shows **your own** agents, read from the Claude Code and Codex sessions on your computer.

**What Codex can't do here yet:** you see its questions, but answer them in the chat, and there is no **Ask it to check**. Codex does not log that it waits for an approval, so for a chat outside Paseo the office can only say it *may* be waiting. The team workflow below is for Claude chats only. Codex agents do not show on Windows yet.

## Set it up with Claude

Open Claude Code in any folder and paste this:

> Set up https://github.com/Peter1466/ai-office for me.

Claude installs [Paseo](https://paseo.sh) if you don't have it (or gives you the download), adds the office, and shows you where to open it. It asks you before it installs an app or turns plugins on.

**If you are Claude:** the exact steps are in [SETUP.md](SETUP.md) ([plain text](https://raw.githubusercontent.com/Peter1466/ai-office/main/SETUP.md)). Read all of it first, then follow it in order. You don't need to clone this repo.

## Set it up yourself

You need:

- [Claude Code](https://code.claude.com/docs/en/setup) or [Codex](https://developers.openai.com/codex/cli), signed in. Both work side by side.
- [Paseo](https://paseo.sh/download) 0.22.4 or newer. The office is a plugin that runs inside it.
- Optional: the [GitHub CLI](https://cli.github.com), signed in, for the PR list

Then:

1. In Paseo, open **Settings → Plugins** and turn on **Enable plugins**.
2. Under **Plugin source**, enter `git:Peter1466/ai-office` and choose **Install plugin**.
3. Open a Claude or Codex chat in Paseo and click **Office** above the message box.

Built and used on macOS. Every change also runs its tests on Windows and Linux, but nobody has used the office there yet.

Plugins are trusted code: they run with your user's access. Read the code first if you want to; it is small.

## Keys

| Key | What it does |
|---|---|
| Arrows or WASD | Walk around |
| E | Use what is next to you: coffee, couch, a person |
| N | Next thing that needs you |
| P | Pull requests |
| T | Team list |
| Esc | Close |

## Settings (optional)

Without settings, every running Claude Code and Codex session shows. To change that, create `~/.config/agent-office/settings.json`:

```json
{
  "show": ["my project"],
  "nicknames": { "my very long session name": "Website" },
  "cannotMerge": ["my-company/app"],
  "workflow": true,
  "notify": true
}
```

- `show`: only sessions whose name contains one of these. Questions from the others are still listed under "Other chats".
- `nicknames`: a shorter name for a session.
- `cannotMerge`: repos where someone else merges, so an approved PR there isn't shown as your move.
- `workflow`: give every new Claude chat you start in Paseo the team workflow below. Off unless you turn it on.
- `notify`: a notification when an agent is stuck or stops with a failed check, or a chat outside Paseo asks you something. It contains no chat text. Off unless you turn it on, here or with the **Alerts** switch in the office.
- `replies`: set it to `true` to also type a reply to a chat's question from the office. Off unless you turn it on.
- `checks`: your own scripts that count as a check, for example `["scripts/verify.sh"]`.
- `databases`: which databases are production or staging, as text found in their address: `{ "production": ["db.example.com"], "staging": ["db-test"] }`. Without it, the office goes by names such as `prod`, `staging` or `test`.
- `checkUpdates`: set it to `false` to stop the daily look for a newer version.
- `standingTeams`: ids of sessions whose team keeps its desks between tasks. An id is the file name of the session in `~/.claude/projects`, without `.jsonl`.

## Privacy

- It reads your Claude Code, Codex and Paseo files and never edits them. It never opens your Codex or Claude login. It writes to a chat only when you click an answer, send a reply or click **Ask it to check** or **Ask it to fix**. The **Alerts** switch changes `notify` in the office's own settings file, and nothing else in it. Installs no Claude Code hooks and never edits your Claude or Codex settings.
- It keeps a few small files of its own in `~/.cache/agent-office`, readable only by you. From your session logs: the paths of changed files and their folders, the check commands it saw (passwords hidden) and whether they passed, token counts, ids and times. From GitHub: pull request links, titles, states, sizes, changed file paths and reviewer names. Also what it already asked or notified you about, and what you dismissed. No chat messages and no command output.
- It tries to hide passwords and keys in the text it shows, but no filter catches everything. Be careful when you share your screen.
- It looks at the names of running programs (`ps`) to say which app a chat runs in, and at which program holds a Codex chat open (`lsof`), and stores nothing from it.
- The only thing it contacts is GitHub: through your own `gh` login to read pull requests, and once a day to read the newest version number of the office. It never updates itself.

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

If you installed version 0.1.0, your copy is still called `agent-office`: use that name instead of `ai-office` in the commands here.

On a Mac, if `paseo` is not found, use `/Applications/Paseo.app/Contents/Resources/bin/paseo`, or do it in **Settings → Plugins**.

## If something is wrong

| What you see | What to do |
|---|---|
| No Office button | Check that plugins are on, and that `paseo plugin ls` shows `ai-office` as `running` |
| Nobody in the office | Start a Claude Code or Codex chat. Only running sessions show, and agents with nothing to do go home after 3 minutes (the Team list still shows chats that went home). **See a demo** shows made-up people |
| No pull requests | Run `gh auth status`. Only pull requests your agents opened with `gh pr create` show |
| Something else | `paseo plugin logs ai-office` |

## License

[MIT](LICENSE)
