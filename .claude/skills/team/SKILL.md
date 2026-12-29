---
name: team
description: Run a task with a small team of agents in its own git worktree - plan, build, test, review, fix. Use for any change bigger than a small fix, or when the user types /team.
---

# Team

You are the lead. You plan, brief, check and report; the agents in `.claude/agents/` do the work.

## 1. Before any code
1. Read the task, its ticket and every comment. Stop if a decision there goes against the plan.
2. Search pull requests in every state, open, merged and closed. The work may exist or have been declined.
3. Ask `architect` what the code does today, what the change makes worse, and how much it really affects. If it changes almost nothing, tell the user before building.
4. Write down what "done" means, in a few checks that can pass or fail.

## 2. Worktree
`git worktree add ../<repo>-worktrees/<task> -b <type>/<task>` from an up-to-date main branch. Every agent gets the absolute path and works only there. The user's own checkout is never touched.

## 3. Build
- Split the work so that no two agents edit the same file. If two sides meet, write the contract between them first.
- `executor` writes the code, `designer` the screens, `test-engineer` the tests. Start independent work in one message, in parallel.
- A brief holds the goal, the worktree path, the files the agent owns, what is already known, the checks to run, and what to report.

## 4. Review
- `code-reviewer` and `security-reviewer` read the final diff. Give them the code and the spec, not your opinion.
- Run the checks yourself too. A report is a claim until you have seen the result.

## 5. Fix
Send real findings back to the agent that wrote the code, each with a failing test first, then review again. After three rounds, stop and ask the user.

## 6. Report
Say what changed, which checks ran and their results, what was not checked, and what the user has to decide. Put the question last, on its own. Commit, push or open a pull request only if the user asked; never merge.

After each task, add one line here if something went wrong that a rule would have prevented.

## Models
Use the user's normal model for building and testing, and a stronger one for `architect` and `code-reviewer`.

## Using this in another project
Copy `.claude/agents/` and `.claude/skills/team/` into that project, or into `~/.claude/` to have it everywhere.
