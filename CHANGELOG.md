# What's new

To update: `paseo plugin update ai-office`

**From 0.1.0:** run `paseo plugin update agent-office`. Your copy keeps the id `agent-office`, shows the new name, and keeps your settings. Only if you want the new id too: `paseo plugin remove agent-office`, then `paseo plugin install git:Peter1466/ai-office`.

## 1.14.0

- **Recap button:** one page answers "what are we doing now?". For each chat: its state and step, what you asked, what it said and got done in the last 10 minutes, and how each helper is doing. Those who need you come first. Press **Recap** at the top or the R key, and **Copy** takes it along as bullet points. It is read from the logs on your computer and uses no tokens.
- **Tokens used fast:** when one chat and its helpers use more than 30 million tokens within 30 minutes, you get one alert and a line under Warnings. Change the number with `tokenAlert` in the settings file; 0 turns it off. In the first half hour after the update it can count too low.

## 1.13.0

- **Where your tokens went:** Today now starts with the chats that used the most tokens in the last 5 hours, and how much of that their helpers used. Counted from your logs when you open the tab; your limit may count differently. For Claude Code and Codex.
- **Helpers are named by their task:** "Sonnet · Fix login test" instead of "Sonnet Helper 7", so you can tell twelve helpers apart. Helpers with a job of their own keep their names.
- **Retrying says so:** when Claude Code's requests to the API fail, the person at the desk says "Retrying" and for how long, and whether the network is down. Before, they looked busy the whole time. Claude Code only.
- **When the office can't see everything, it says so:** if it can't read which chats are open, or your settings file, a line at the top tells you and leads to Check setup. When it can't read anything at the start, it says why and keeps trying, and you can open the demo meanwhile.
- **Before an old chat is gone:** Check setup now says when one of your Claude Code chats was last used 23 days ago or longer. Claude Code deletes a chat 30 days after its last use, unless you set another number of days.
- **The keyboard stays where you were:** after you answer, allow or dismiss something, the next one is focused, and N no longer skips one.
- **Plainer words:** a chat is called a chat everywhere, a skill a skill, and Continue tells you what it sends before you press it.
- **Opens faster:** the first picture of the office comes about a fifth sooner, and the office redraws in about half the time when people join.
- **Less reading of your disk:** helpers that finished a while ago are looked at every few seconds, not every second, and what was counted from logs that no longer exist is forgotten.

## 1.12.0

- **How long a command has run:** somebody in a long command now says so on the desk sign, the card and the Team tab, like "4 min · Run the cart tests". A command left running in the background shows too. Codex shows the time without the command's name.
- **Chats outside your view still count:** the sidebar now also says how many chats wait that your "show" setting leaves out, as a small "+2" beside the count. And the card of a chat started outside Paseo says where to answer it.
- **A model that is not available says so:** a chat that stopped because its model can't be used now reads "Stopped: model not available" and tells you to pick another. It no longer offers Continue, which could only fail again. For Claude Code and Codex.
- **Check setup, at a glance:** its result is now one line at the top of the gear tab, and a click takes you to the first thing to fix. It also says when Codex reports that it is not signed in, and the review row names the switch to turn on.
- **Pull requests that can't be read:** with the GitHub CLI signed out or missing, the pull requests tab now says how many it could not read and offers Check setup. Before, it said there were none yet.
- **A tap on an alert leads somewhere:** an alert about a chat that runs outside Paseo now opens the office. Before, the tap did nothing.
- **Lighter in the background:** finding a chat's helpers no longer looks through every other chat's logs, and a chat whose log grew a lot while nobody was looking no longer takes a gigabyte of memory to catch up.

## 1.11.1

- **Somebody walking is easy to click:** the click counts from the moment you press, and just beside them is enough. Before, zoomed out, it often missed.

## 1.11.0

- **Model and effort of helpers:** the card of a helper now shows both. Pick what the next ones in that role should use, and **Tell the lead** sends it to the lead's chat as a message. A helper that already exists keeps its own, because Claude Code can't change one that has started. For Claude chats in Paseo.
- **The view follows whoever you pick** while they walk, also after you turn or zoom. Move the view sideways or walk yourself to let go.

## 1.10.0

- **Lighter while people work:** with eight agents at their desks, the open office makes your computer do about a quarter less work. It also saves its reading of your logs far less often.
- **Show a hidden chat with one click:** Everyone and the list say how many chats your settings hide, and one click shows them.
- **Clearer when stuck:** the first steps, an empty office and an old Paseo version now say what to do next, and the note about a new version fits the way you installed.
- **Names hold still:** zoomed out, a name in a crowd stays under the pointer. Before, it could slip away and make all the others shake.
- **A stopped helper leaves at once.** Before, one you had stopped could seem at work for 15 more minutes.
- **Codex questions stay:** a question Codex asks while it keeps working now stays under **Needs you** until you write.
- **Logs that can't be read:** the office says sooner when it can't read a Claude Code log.

## 1.9.0

- **Change the model and the effort** of a chat on its card, without opening the chat. For Claude Code and Codex chats in Paseo. Only that chat changes, and no message is sent. For a large chat the card says first that its next message may read the chat again.

## 1.8.0

- **What a whole chat used:** the card and the list show the tokens of a chat with all its helpers, also those who left, and the helpers' share. Claude Code and Codex.
- **Costly to reopen:** a big Claude Code chat that has rested past its cache time says how much your next message will read again. No alerts.
- **Continue:** a Claude chat in Paseo that stopped on an error or a usage limit has a button that tells it to go on, once for each stop. With two or more, **Continue all** names them and takes a second click. Before a usage limit resets, it shows the reset time instead, when the log says it. A chat Paseo closed after such a stop stays listed for a week.
- **Was it checked, and why not:** when the office can't tell, it now says why, for example that a pipe hid the result or that the agent only looked at CI. The list shows it too. It recognizes more ways to run checks, and a check that only started in the background no longer counts as passed. **Ask it to check** now asks for each check on its own, so its result shows.

After this update the office reads your logs once more, which can take a few seconds.

## 1.7.0

- **Where you left off:** open somebody's card after a break and see what you asked last and what came of it. It takes the place of the empty screen of somebody at rest, comes from the chat's log and uses no tokens. Claude Code and Codex.
- **Find a chat by its work:** the filter in the list view also looks in the files somebody changed and in your last request.

## 1.6.0

- **Settings in the office:** the gear now has a switch for every feature, with the setup check below it. No file to edit.
- **On from the start:** progress bars, typing replies and notifications are now on, also if you said no to them during setup. A setting that already says `false` stays off. For progress bars, new Claude and Codex chats in Paseo get a short text in their instructions. Turn any of them off with its switch.
- **Ask Codex:** a button on the card of an idle Claude chat that changed files. Codex reads the changes, Claude checks what it found and asks you what to fix. It sends the changes to OpenAI, so it takes a second click.
- **A broken settings file turns nothing on:** if the file or a switch in it can't be understood, that switch counts as off, because it may have said so.

## 1.5.0

- **Progress bars:** see how far each agent is, over its head, on its card and in the list: "Step 3 of 5, about 8–20 min left". Turn on `progress`, and new Claude and Codex chats and their teammates announce their steps. Task lists and Codex plans count without it.
- **No invented numbers:** the bar moves only when a step is done, and the time is a range from the pace of that same task. With nothing to go on, there is no bar and no time.

## 1.4.0

- **The office follows you from chat to chat:** if it shows one chat, it now switches to the chat you open in Paseo. Before, it stayed on the last one picked in the office. **Everyone** stays everyone.
- **Your chat names:** the office shows the name a chat has in Paseo. When that is only a long first message cut short, it shows the name Claude Code or Codex gave it. `show` and `nicknames` match either name.

## 1.3.0

- **Read:** a long answer opens as a calm page beside the office. The opening words come first, each part is folded under its heading, and steps, tables and code have room. A line like "Request → Check → Reply" is drawn as boxes. Open it with **Read** above the message box of the chat, or at the top of the office. It stays when you write again, uses no tokens and works for Claude Code and Codex, also outside Paseo.
- **Short, visual explanations:** turn on `explain` and new Claude and Codex chats in Paseo answer an explanation with one short sentence first, then small steps, tables and arrow lines. It is off unless you turn it on.
- **Secrets in tables and Markdown are hidden too:** a password in a table row, or under a bold or code name, could show in the office before. Update if you use an older version.
- **Went home, still readable:** clicking somebody in the Team tab who went home with a long answer opens their card, with **Read** and **Open chat**.

## 1.2.0

- **What everyone is on, under their name:** a teammate's job or a lead's current step, in one short line while they work. Point at the name to read it whole. "Needs you", "Stuck" and the other states still come first.

## 1.1.1

- **No more false "The 3D view could not start"** in the list view: a harmless resize notice from the browser was shown as a crash and made the header flicker.

## 1.1.0

- **Minimize the panel:** a button beside the tabs shrinks it to one line, so the office gets the room. The line keeps what needs you and every tab with a count, and a click on one opens it. It stays minimized the next time you open the office.

## 1.0.0

- **Requests without a question mark count:** "Let me know which one you prefer" or "Tell me to go ahead" now needs you, in English and Arabic. Finished answers stay under Ready to look at.
- **Stopped chats count too:** a chat that ended on a provider error or a usage limit needs you. With **Alerts** on, you are told once about a chat outside Paseo.
- **Pull requests outlive their chat:** open ones stay for 14 days, merged and closed ones for the rest of the day.
- **One file in two worktrees:** a quiet warning names both branches.
- **Every chat, whatever you look at:** finished answers and warnings no longer shrink when you look at one chat.
- **"?" instead of nothing** in the sidebar when the count can't be read.
- **Setup:** clearer steps when git, Claude Code or Codex is missing or signed out. Every change is now also loaded on the newest Paseo.

## 0.9.0

- **Allow once or Deny:** turn on `decide` and a shell command that a Claude Code or Codex chat in Paseo waits on shows whole in the office, with both buttons. It is off unless you turn it on, and never allows anything for good.
- **When in doubt, no buttons:** a command the office can't show exactly, or that reaches a production or unknown database, is answered in the chat. Commands it recognizes as hard to undo ask for a second click.
- **Stopped chats say so:** a turn that ended on a provider error or a usage limit no longer looks like a break.
- **No 3D, no problem:** when 3D can't start or is lost, the office opens as the list and says why.

## 0.8.0

- **Worktrees:** a new tab lists the worktrees of every project with a live chat or an open Paseo workspace, up to 100, with its branch, who works in it, its pull request, and what deleting it would lose. It says "Nothing to lose" only when it could read everything.
- **Copy the remove command** for those. The office never deletes anything itself.
- **Before you archive** a workspace in Paseo, it warns about a changed `.env` file, another worktree inside, or an unfinished rebase or merge.
- **Branch and worktree** on every card and row, for Claude Code and Codex.
- It now also runs `git`, only to read and never over the network.

## 0.7.0

- **Claude builds, Codex reviews:** turn on `codexReview` and, after its own review, your Claude Code chat asks Codex to review medium and large tasks, at most twice. It needs `workflow` and a signed-in Codex.
- **It sends your code to OpenAI,** and it is off unless you turn it on.
- **Never in the way:** if Codex cannot run, the work goes on and the report says why.
- **On the lead's card:** approved, changes asked, no answer yet or why it was skipped.
- **Check setup** has a row for it while it is on.

## 0.6.0

- **Ready to look at:** Claude Code and Codex chats that finished an answer you haven't seen are listed under what needs you. They are never counted, and they clear when you write, open the chat or click **Looked at**.
- **List view:** press V or click **List** for plain rows grouped by project, with keys to move, filter and open. It draws no 3D.
- **It remembers** the chat and view you chose. The **Office** button above a chat no longer opens on that chat: it opens on what you chose last, or everyone.
- **Show at desk** now always does something, also for people who went home or are outside the view.
- **Nothing vanishes quietly:** a chat whose log is missing, can't be read or is in a new shape keeps its row and says so. A status the office doesn't know is no longer shown as a break, and old pull request details and old readings are marked.
- **Check setup:** what the office found for Claude Code, Codex, Paseo, GitHub and itself, and what to do about each problem.
- **What it touches:** the README lists it, and a test catches the ordinary ways of running another program or connecting anywhere else.

## 0.5.0

- **In the sidebar:** an AI Office row with the number of things that need you. It opens the office full screen, as does **Open AI Office** in the Command Center.
- **Other agents** that Paseo runs, such as OpenCode or Copilot, get a desk. You see whether they work, wait for you or stopped with an error, and you answer them in their chat.
- **Ask it to fix:** for failing checks or merge conflicts, one click asks the idle Claude chat that opened the pull request.
- **Alerts switch:** turn notifications on or off in the office, without editing the settings file.

## 0.4.0

- **Codex agents work in the office too,** next to your Claude ones, from Paseo or a terminal. They wear a black hoodie. You see their step, files, checks, pull requests and team.
- **Codex needs you:** questions, replies and approvals held by Paseo show in the list, and you answer them in the chat. For an approval outside Paseo the office can only say the chat may be waiting.
- Not for Codex yet: answering from the office, **Ask it to check**, the team workflow, and Windows.
- **Windows:** the files and checks of Claude chats now show, since Windows paths are read correctly. Every change is tested on macOS and Windows too.
- **Fixed:** an office that opens out of sight kept reading the logs.

## 0.3.2

**Much lighter on the battery**

- **Another app in front:** the office slows to one picture a second and reads the logs every 5 seconds, not every second. It wakes at once when you come back.
- **Office not on screen:** nothing is drawn and nothing is read.
- **Office in front of you:** the pulsing dot on names no longer makes the whole window redraw at full speed. While everyone sits at their desk, the office draws a quarter fewer pictures and about half the shadows.

## 0.3.1

- **Claude agents have their own look:** a terracotta jumper with cream trim and a four-point sparkle, and a small sparkle that twinkles over a desk while its agent thinks. It stands still when your system asks for reduced motion.
- **Team workflow:** agents no longer wait with long fixed sleeps, and the lead looks in on quiet ones. This applies only if you turned `workflow` on, and to new chats.

## 0.3.0

- **Dismiss** a reply you don't need to answer. A new question from the same chat still shows.
- **A calmer Needs you list.** The chat you opened the office from comes first. "Want me to…?" endings are marked **Offer** and sit below real questions. Replies older than a day fold into **Older** and raise no sign.
- **Background jobs:** a Claude Code background agent that is blocked on you now shows, with the command to open it.
- **Command still running:** a chat that waits for a background command says so, and no longer looks idle.
- **Where a chat runs:** a chat outside Paseo shows its app and folder.
- **Pull request size,** and which open pull requests change the same files.
- **Easier to read:** larger text and clearer labels in the panel.
- **Lighter:** less work for the graphics card, and a slow computer gets a simpler picture until it keeps up again.
- **Glass rooms for leads.** A lead with a team sits at a bigger desk behind glass, next to that team, with the session's name on the wall.

## 0.2.0

- **New name:** the office is now AI Office, plugin id `ai-office`. Your settings stay where they are. It shows Claude Code agents today.
- **Was it checked?** Each agent shows whether tests or a build ran after its last edit, or that it can't tell, and one click asks an idle chat to run them.
- **Answer from the office.** Click an option, without opening the chat. It never interrupts a working agent.
- **Needs you** lists chats stuck on a question first, then replies, newest first. Text shows without Markdown marks.
- **Files changed** by each agent. Edits made through shell commands can be missing.
- **Chat size:** how many tokens a chat holds, and how often it was compacted.
- **Alerts on your computer** when an agent is stuck, stops with a failed check, or a chat outside Paseo needs you. Off until you turn them on.
- **Databases of any kind** find the right cabinet, with your own names in the settings.
- **Idle agents go home** after 3 minutes and come back when they are needed. Anyone who needs you stays.
- **Demo office** when no agent is running.
- **Update note** when a newer version is out.
- **Fewer calls to GitHub:** a pull request finished more than a day ago is not asked about again, and open ones are asked less while the office is closed.
- **Removed:** the warnings for several failed steps in a row and for a pull request that already exists.
- **Fixed:** a chat hidden by your `show` setting no longer reads as ended, the card keeps the keyboard focus, long names and right-to-left text lay out properly, and more.

## 0.1.0

- The 3D office, the "Needs you" list, pull requests with their next step, warnings, the day's summary, and the team workflow.
