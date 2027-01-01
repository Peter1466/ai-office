See every Claude Code and Codex session on your computer as people in a 3D office, even ones you didn't start in Paseo, and which are waiting on you.

Each session is a team lead at a desk, and its subagents are teammates. You see each one's task, its current step, and who is stuck. Claude agents wear orange and Codex agents a black hoodie. A chat you started outside Paseo is shown with its app and folder, but you can't open or answer it from the office; its card says to answer it where it runs.

## How it works

Open it with the Office button above the message box, or full screen from the AI Office row in the sidebar; both count what needs you. The panel lists questions, plans, permission requests and replies that are waiting for you, then pull requests, warnings, the day so far and the team. Recap says on one page what every chat is on and what got done in the last 10 minutes. Click a person to see their recent actions and the files they changed. Anyone with nothing to do for 3 minutes goes home until they are needed. Other agents that Paseo runs, such as OpenCode or Copilot, get a desk too. With no sessions yet, See a demo fills the office with made-up people.

The office reads the Claude Code session files in `~/.claude`, the Codex ones in `~/.codex` and the chat records in `~/.paseo` on the computer that runs Paseo.

## Setup

- Paseo 0.22.4 or newer.
- Claude Code or Codex, signed in. Both work side by side.
- For the pull request list: the GitHub CLI (`gh`), signed in. Everything else works without it.
- Used on macOS. The tests also pass on Windows and Linux, but nobody has used it there yet.

Settings are optional. The gear in the office has a switch for each feature, and the rest lives in `~/.config/agent-office/settings.json`: which sessions show (a click in the office shows or hides one chat), short names for chats, the names of your production and staging databases, and your own scripts that count as a check.

On unless you turn them off:

- `progress`: every new Claude or Codex chat you start in Paseo is asked to say which step it is on, so the office can draw a progress bar. This adds a short text to its instructions.
- `replies`: type a reply to a chat's question from the office.
- `notify`: a notification when an agent is stuck, stops with a failed check, or a chat outside Paseo needs you.
- `checkUpdates`: ask GitHub once a day for the newest version number.

Off until you turn them on:

- `explain`: new Claude and Codex chats in Paseo keep explanations short and visual.
- `decide`: allow once or deny a waiting shell command from the office.
- `workflow`: add a team workflow to the instructions of every new Claude chat you start in Paseo. It can use more tokens.
- `codexReview`: with `workflow`, Codex reviews the medium and large tasks Claude Code built. It sends your code to OpenAI.

## What you can do

- See how far each agent is: a progress bar with one part for each step, and a rough time left from the pace of that same task. Without steps there is no bar.
- See where you left a chat: what you asked last and what it answered, without asking it again. It uses no tokens.
- See what a whole chat used, with its helpers and their share, for Claude Code and Codex. It is what the logs say, so side calls such as compacting are not in it.
- See which chats used the most tokens in the last 5 hours, on Today. They are tokens from the logs on this computer, not a share of your limit.
- See when your next message to a resting Claude Code chat would read a large conversation again. Codex logs name no cache time, so it has no such line.
- Find a chat by a file it changed or by words of your last request, in the list view.
- Read a long answer as a calm page, with each part folded under its heading, using the Read button above the message box.
- See finished answers you haven't looked at yet, under Ready to look at.
- Switch to a plain list view that works from the keyboard and with a screen reader. The office opens as that list when 3D can't start.
- Open Check setup to see what the office found on your computer and what to do about it. One line at the top of the settings says whether anything needs fixing, and takes you to it.
- Answer a Claude question with its option buttons, when the chat is in Paseo and the question is short enough to show in full. Plans are answered in the chat.
- With `decide` on, allow once or deny a shell command that a Claude Code or Codex chat in Paseo waits on. The office shows the whole command and its folder, and offers no buttons when it can't. Commands it recognizes as hard to undo ask for a second click. It never allows anything for good.
- See which chats stopped on a provider error or a usage limit; they count as needing you. **Continue** tells a Claude chat in Paseo to go on, or all of them after a second click; one whose model is not available says so instead.
- Change the model or effort of a chat in Paseo on its card. It only changes that chat, sends no message, and leaves your defaults for new chats alone.
- See the model and effort of every helper on its card, and tell its lead which ones the next helpers of that role should start with. The one at work keeps its own.
- Dismiss a reply you don't need to answer. Replies older than a day fold into Older by themselves.
- See Claude Code background agents that are blocked on you, and chats that wait for a command still running; a command over a minute says what it is and how long it has run. A Claude Code agent whose requests to the API fail says it is retrying.
- See whether tests or a build ran after an agent's last edit, and ask an idle Claude agent to check. When the office can't tell, it says why, for example that a pipe hid the result.
- See the next step for each pull request your agents opened, its size, and which others change the same files, also after the chat that opened it closed. If `gh` cannot read one of an open chat, the list says so.
- See the branch and worktree each agent works in.
- Open Worktrees to see the worktrees of every project with a live chat or an open workspace, up to 100, who works in it, and what deleting it would lose, and copy the command that removes it. When it can't read everything, it says it can't tell.
- Get a warning in Paseo's archive dialog about a changed `.env` file, another worktree inside, or an unfinished rebase or merge.
- Ask the idle Claude chat that opened a pull request to fix its failing checks or merge conflicts.
- Turn notifications on or off with the Alerts switch.
- Get warned when two agents change the same file, also in two worktrees of one repository, a step hangs, an agent stops with a failed check, or a command looks like a write on a production database.
- Ask Codex for a second opinion on what an idle Claude chat changed. The first click says the changes go to OpenAI, the second sends. Claude checks the findings and asks you what to fix.
- With `codexReview` on, or after Ask Codex, see on the lead's card whether Codex approved, asked for changes or was skipped. If Codex cannot run, the work goes on.
- Copy a summary of the day.

## Limits

- A Claude Code background agent with no live session shows only when it is blocked on you.
- Codex questions are shown, and you answer them in the chat. Codex does not log that it waits for an approval: in Paseo the office asks Paseo, elsewhere it can only say the chat may be waiting.
- Codex agents do not show on Windows: the office cannot tell there which Codex chats are open.
- Codex changes its log format often. When the office can't read a newer one, it says so.
- Edits made through shell commands can be missing from the file list.
- Worktrees counts commits as pushed by what git last fetched, and does not see a terminal or server that runs in a worktree without a chat.
- Warnings are hints. No warning does not mean nothing happened, and nothing is blocked.
- With `decide` on, the office can't recognize every dangerous command. Other permission requests, such as file edits, are answered in the chat.

## Data access

- It installs no Claude Code hooks and never edits your Claude or Codex settings.
- It does not edit your Claude Code, Codex or Paseo files, and never opens a login file. It sends something to a chat only when you click an answer, send a reply, ask it to check, to fix, to ask Codex, to continue or how to start its next helpers, or, with `decide` on, allow or deny a command, and then that agent's provider receives it. With `workflow` on, the provider also receives the workflow text. With `codexReview` on, your Claude chat, not the office, runs Codex, which sends code to OpenAI, including other files it opens while reading.
- What the panel shows, including text from your chats, is sent to the Paseo app you view it in.
- It keeps small files of its own in `~/.cache/agent-office`: what it has read from session logs, such as changed file paths, when a chat that opened a pull request was last open, check commands and pull request links, titles and changed file paths, what it already asked or notified you about, what you dismissed or looked at, and the view you chose. With `codexReview` on, or after Ask Codex, your chats also save each request for a review, Codex's answer and its log of the run there, which can quote your code and any other file Codex opened.
- It runs only `gh`, `git`, `lsof`, `ps` and `codex`. `git` only reads, never uses the network, and runs when you open Worktrees, copy a remove command or archive a workspace. Then `.env` files are compared in memory with those of the main folder, and never shown or kept. `ps` and `lsof` find which app a chat outside Paseo runs in and which Codex chats are open. In Check setup the office asks `codex` for its version and whether it is signed in; of the second question only the exit code is used.
- It runs `gh pr view`, read only, with your own GitHub login, for pull requests your sessions opened, and `gh auth status` in Check setup, whose output is never shown.
- Once a day it reads the newest version number from GitHub. You can turn this off with `checkUpdates`. It never updates itself.
- It tries to hide passwords and keys in the text it shows, but no filter catches everything. Be careful when you share your screen.
