import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const action = z.object({
  id: z.string().optional(),
  kind: z.string(), text: z.string(), at: z.number(),
  state: z.string().optional(), took: z.number().optional(),
  isWrite: z.boolean().optional(),
  peek: z.object({ title: z.string(), lines: z.array(z.string()), out: z.array(z.string()), isShell: z.boolean().optional() }).optional(),
});

// Why somebody is not moving: held up by you, by another agent, or by a step that takes far too long
const blocker = z.object({ kind: z.enum(["you", "agent", "stuck"]), text: z.string(), since: z.number(), on: z.array(z.string()).optional() });

// Something only you can answer; agentId is the Paseo chat to open, empty when the session has none
const need = z.object({
  id: z.string(), person: z.string(), agentId: z.string(), who: z.string(), session: z.string(),
  kind: z.enum(["question", "plan", "permission", "reply"]),
  text: z.string(), context: z.string(), options: z.array(z.string()), at: z.number(), isOther: z.boolean().default(false),
});

const warning = z.object({
  id: z.string(), kind: z.enum(["same-file", "pr-exists", "prod-write", "stuck", "failing"]),
  text: z.string(), people: z.array(z.string()), url: z.string().optional(), at: z.number(),
});

export const officeRpc = defineRpc({
  name: "office.state",
  input: z.object({ agentId: z.string(), session: z.string() }),
  output: z.object({
    now: z.number(), selected: z.string(), left: z.number(),
    needs: z.array(need).default([]), warnings: z.array(warning).default([]),
    prs: z.array(z.object({
      number: z.number(), title: z.string(), url: z.string(),
      state: z.enum(["draft", "open", "merged", "closed"]),
      checks: z.enum(["pass", "fail", "running", "none"]),
      review: z.enum(["approved", "changes", "waiting"]),
      // The one next step, and whose move it is
      next: z.string().optional(), turn: z.enum(["you", "agent", "reviewer", "ci", "nobody"]).optional(),
      reviewers: z.array(z.string()).optional(), updatedAt: z.number().optional(),
    })),
    sessions: z.array(z.object({ id: z.string(), name: z.string(), project: z.string() })),
    people: z.array(z.object({
      id: z.string(), lead: z.boolean(), name: z.string(), role: z.string(), task: z.string(),
      status: z.enum(["working", "thinking", "waiting", "idle", "done"]),
      now: action.nullable(), lastAction: action.nullable(), log: z.array(action),
      model: z.string(), tools: z.number(), startedAt: z.number(),
      agentId: z.string().default(""), blocker: blocker.nullable().default(null),
      tokens: z.object({ input: z.number(), cached: z.number(), output: z.number() }).optional(),
      cost: z.string().optional(), busyMs: z.number().optional(),
    })),
  }),
});

// The day in plain text, ready to paste; made only when asked for
export const summaryRpc = defineRpc({
  name: "office.summary",
  input: z.object({ session: z.string() }),
  output: z.object({ text: z.string() }),
});
