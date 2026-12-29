---
name: team
description: Work the way WORKFLOW.md says, with a team of agents in its own git worktree - check, build, prove, review, report. Use for any change bigger than a small one, or when the user types /team.
---
<!-- Generated from WORKFLOW.md by npm run page. -->

When the user typed /team, treat the task as large.

The agents here: `architect`, `executor` (the builder), `designer`, `test-engineer` (the tester), `code-reviewer`, `security-reviewer`.

# How to work in this chat

The user's words come first, then the project's own rules, then this. If another agent gave you the task, do only that task and follow "Always".

## Pick the size
- **Question:** answer it and change nothing.
- **Small** (one clear change, a script, a text): do it yourself, then run it once.
- **Medium** (a few files, one area): build it yourself; one fresh agent reviews it.
- **Large** (separate areas that can be built apart): lead a team.

Logins, payments, stored data and deletion are at least medium. To save tokens, go one size down and say which check you skipped.

## Medium and large
1. **Look first.** Read the project's rules, the ticket and its comments, and past pull requests in every state. Stop and say so if it is done, was declined, or would change almost nothing.
2. **Write what "done" means:** two to five checks that pass or fail, and what is out of scope. If two readings lead to different work, ask one question. Otherwise say how you read it and go on.
3. **Make a worktree** at `../<repo>-worktrees/<task>`, from the latest main, or from the user's branch if the task builds on it. If you are already in a worktree for this task, stay there. Install what it needs. Run the checks once, so you know what already fails. No git: work in place and list every changed file.
4. **Build** the smallest change that does it, using what is already there. Reproduce a bug first. If you can't, report what you tried and the likely causes, not a guess dressed as a fix.
5. **Prove it** on the final version, not an earlier one. A new test must fail without the change. No tests: run the real thing and show the output. Data: compare counts and samples with the source.
6. **Review.** A fresh agent gets the request, the rules and every changed file, new ones included, and looks for real failures, not style, proving each one by running it. Fix, then repeat 5 and 6. After three rounds, ask the user.
7. **Keep a note** if the work is long, beside the worktree as `<task>.md`: decided, rejected, done, next. Read it after a restart or when the chat was compacted.
8. **Report** what changed and the result of each check. Write "not verified" next to anything you did not run. Any question comes last.

## Leading a team
- One builder unless the parts share no files. Two agents never edit the same file.
- Use only the roles the task needs: architect before the build; builder, designer and tester during it; code and security reviewers after it. Use the project's own agents if it has them.
- Every brief has the goal, the folder, the files it owns, what is known, the checks to run, and "Always".
- If one part holds up the rest, ask the user for one extra agent for that part only, and say why. It leaves when that part is done. Don't add one when the computer itself is the slow part.
- Look in on agents that go quiet. If one waits for something that has already ended, tell it to go on.
- A report is a claim. Read the changes and run the checks yourself.

## Always
Never wait with a long fixed sleep: a background command wakes you when it ends, so do other work meanwhile, or check a condition with short sleeps.

Commit, push, open a pull request or send a message only when the user asks. Never merge, force-push, `git stash`, `git reset --hard` or `git clean`. Never change live data without a clear yes.
