# Claude Office

Your Claude Code agents, working in a 3D office you can watch.

![The office](docs/office.png)

Every agent is a person with a desk. You see who is working, who is stuck, and what is waiting for you:

- **Needs you:** every question an agent is waiting on. Click it to open the chat.
- **PRs:** the next step for each pull request your agents opened.
- **Warnings:** two agents editing the same file, a step that has hung, what looks like a write on a production database. They are hints, not a safety net: no warning does not mean nothing happened.
- **Today:** what was merged, what is open and what is waiting, ready to copy.

It shows **your own** agents, read from the Claude Code sessions on your computer.

## Set it up with Claude

Open Claude Code in any folder and paste this:

> Set up https://github.com/Peter1466/claude-office for me. Clone it, then follow SETUP.md step by step.

Claude installs [Paseo](https://paseo.sh) if you don't have it, adds the office, and opens it. It asks you before it installs an app or turns plugins on.

## Set it up yourself

You need:

- [Claude Code](https://code.claude.com/docs/en/setup), signed in
- [Paseo](https://paseo.sh/download) 0.22.4 or newer. The office is a plugin that runs inside it.
- Optional: the [GitHub CLI](https://cli.github.com), signed in, for the PR list

Then:

1. In Paseo, open **Settings → Plugins** and turn on **Enable plugins**.
2. Under **Plugin source**, enter `git:Peter1466/claude-office` and choose **Install plugin**.
3. Open a Claude chat in Paseo and click **Office** above the message box.

Built and tested on macOS. It has not been tried on Linux or Windows yet.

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

Without settings, every running Claude Code session shows. To change that, create `~/.config/agent-office/settings.json`:

```json
{
  "show": ["my project"],
  "nicknames": { "my very long session name": "Website" },
  "cannotMerge": ["my-company/app"],
  "workflow": true
}
```

- `show`: only sessions whose name contains one of these. Questions from the others are still listed under "Other chats".
- `nicknames`: a shorter name for a session.
- `cannotMerge`: repos where someone else merges, so an approved PR there isn't shown as your move.
- `workflow`: give every new Claude chat you start in Paseo the team workflow below. Off unless you turn it on.
- `standingTeams`: ids of sessions whose team keeps its desks between tasks. An id is the file name of the session in `~/.claude/projects`, without `.jsonl`.

## Privacy

- It only reads your Claude Code and Paseo files, and never changes them. It keeps one small file of its own, `~/.cache/agent-office/pulls.json`, with pull request titles and links.
- It tries to hide passwords and keys in the text it shows, but no filter catches everything. Be careful when you share your screen.
- The only thing it contacts is GitHub, through your own `gh` login, to read pull requests.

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
git clone https://github.com/Peter1466/claude-office
cd claude-office
npm install
paseo plugin remove agent-office   # only if it is already installed
paseo plugin install "$PWD"
```

Then open the folder in Claude Code and type `/team <what you want>`. After a change, `npm run typecheck` and `paseo plugin reload agent-office` show it in Paseo. The repo has its own team of agents (architect, builder, designer, tester and two reviewers) in `.claude/`, so there is nothing else to install. See [CLAUDE.md](CLAUDE.md) for the rules, and copy `.claude/agents` and `.claude/skills/team` to use the same team in your other projects.

## Update or remove

```bash
paseo plugin update agent-office
paseo plugin remove agent-office
rm -r ~/.cache/agent-office        # its own small cache
```

On a Mac, if `paseo` is not found, use `/Applications/Paseo.app/Contents/Resources/bin/paseo`, or do it in **Settings → Plugins**.

## If something is wrong

| What you see | What to do |
|---|---|
| No Office button | Check that plugins are on, and that `paseo plugin ls` shows `agent-office` as `running` |
| Nobody in the office | Start a Claude Code chat. Only running sessions show |
| No pull requests | Run `gh auth status`. Only pull requests your agents opened with `gh pr create` show |
| Something else | `paseo plugin logs agent-office` |

## License

[MIT](LICENSE)
