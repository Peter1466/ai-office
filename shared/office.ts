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

// Where a chat outside Paseo runs; app is empty when it can't be told
const place = z.object({ app: z.string(), folder: z.string() });

// "other" is any agent known only through Paseo; provider is its label, such as "OpenCode"
const tool = z.enum(["claude", "codex", "other"]).default("claude");

// A shell command an agent wants to run, shown in full or not offered at all. seal is a hash of the request and of everything
// shown; says is the agent's own description, never a fact
const permission = z.object({
  command: z.string(), folder: z.string(), says: z.string().default(""),
  isBackground: z.boolean().default(false), isOutsideSandbox: z.boolean().default(false), isRisky: z.boolean().default(false), seal: z.string(),
});

// Whether a stopped chat can be told to go on: "early" is before its limit resets, at that time; "sent" was asked before
const resume = z.object({ state: z.enum(["ready", "early", "sent", "codex", "terminal"]), at: z.number().default(0) });

// Something only you can answer; agentId is the Paseo chat to open, empty when the session has none
const need = z.object({
  tool, provider: z.string().default(""),
  id: z.string(), person: z.string(), agentId: z.string(), who: z.string(), session: z.string(),
  // "stopped": the last turn ended on an error of the provider or a usage limit, and the chat goes on only when told to
  kind: z.enum(["question", "plan", "permission", "reply", "background", "stopped"]),
  text: z.string(), context: z.string(), options: z.array(z.string()), at: z.number(),
  descriptions: z.array(z.string()).default([]),
  // What the panel may send: one of the options, a short text, allow or deny, or nothing, which leaves only opening the chat
  answer: z.enum(["options", "text", "decide", "none"]).default("none"), permission: permission.nullable().default(null), isOther: z.boolean().default(false),
  // An offer ("Want me to…?") counts, below real questions; an old one is folded away and not counted
  isOffer: z.boolean().default(false), isOld: z.boolean().default(false), canDismiss: z.boolean().default(false),
  place: place.nullable().default(null),
  resume: resume.nullable().default(null),
});

// Whether a check (test, build, lint) ran after the last edit; a fact from the log, never a judgement
const proof = z.object({
  state: z.enum(["passed", "failed", "stale", "none", "unknown"]), command: z.string(), checkedAt: z.number(), editedAt: z.number(),
  // Why an unknown one can't be told, with the check's short name; the page owns the words
  what: z.string().default(""), reason: z.enum(["", "pipe", "loop", "after", "script", "mixed", "tried", "empty", "folder", "background", "stopped", "write", "ci"]).default(""),
});
// What the review folder of a chat says about Codex's last review; the page owns the words
const review = z.object({
  state: z.enum(["asked", "approved", "changes", "unclear", "skipped"]), round: z.number(), count: z.number().default(0),
  reason: z.enum(["", "off", "no-git", "not-installed", "not-signed-in", "no-tokens", "model-refused", "too-long", "failed"]).default(""),
  // Whether the lead or the team changed a file after that review was asked for
  at: z.number(), isEdited: z.boolean().default(false),
});
// Where somebody works; an empty branch means detached or unknown, isLinked a worktree beside the main folder
const checkout = z.object({ branch: z.string(), folder: z.string(), isLinked: z.boolean() });
const file = z.object({ path: z.string(), at: z.number(), via: z.enum(["edit", "shell"]) });
// Tokens held in the conversation now, and at the last time it was compacted
const context = z.object({ used: z.number(), compactions: z.number(), tokensBeforeCompaction: z.number().optional() });
// Tokens a whole chat used, as its logs say; helpers counts everyone who used any, also those who left. isAtLeast: a log could not be read
const usage = z.object({ tokens: z.number(), byHelpers: z.number(), helpers: z.number(), isAtLeast: z.boolean() });
// A chat at rest past its cache time, whose next message reads about this many tokens again
const cold = z.object({ since: z.number(), tokens: z.number() });

// How far somebody is, from the steps they announced or listed; left is a range from the pace of this task, in milliseconds
const steps = z.object({ done: z.number(), total: z.number(), text: z.string(), left: z.object({ min: z.number(), max: z.number() }).nullable() });

// The last finished answer of a lead, when it is long enough to be worth opening in the reader
const longAnswer = z.object({ id: z.string(), at: z.number() }).nullable().default(null);

// Where a chat was left: what the person asked last, oldest first, and what it answered since, for nobody to ask it again
const recall = z.object({ asked: z.array(z.object({ text: z.string(), at: z.number() })), answered: z.object({ text: z.string(), at: z.number() }).nullable() }).nullable().default(null);

// A finished turn nobody has looked at yet; quieter than a need and never counted with them. id is what office.dismiss takes
const ready = z.object({
  tool, provider: z.string().default(""),
  id: z.string(), person: z.string(), agentId: z.string(), who: z.string(), session: z.string(),
  text: z.string(), at: z.number(), isOld: z.boolean().default(false), place: place.nullable().default(null), answer: longAnswer,
});

// "other-branch": the same file of one repository changed in two worktrees; listed, never counted
const warning = z.object({
  id: z.string(), kind: z.enum(["same-file", "other-branch", "prod-write", "stuck", "failing", "tokens"]), used: z.string().optional(),
  text: z.string(), people: z.array(z.string()), url: z.string().optional(), at: z.number(),
});

// model is how the lead's tool names the helper's own; asked is what the lead was last told for this role
const hire = z.object({
  role: z.string(), model: z.string(), state: z.enum(["ready", "fork", "nested", "outside", "codex"]),
  asked: z.object({ model: z.string(), effort: z.string(), isUnsure: z.boolean().default(false) }).nullable(),
});

export const officeRpc = defineRpc({
  name: "office.state",
  // An empty session means what was chosen last, or everyone; "selected" says which one it became
  input: z.object({ session: z.string().default(""), isPanel: z.boolean().default(false), agentId: z.string().default("") }),
  output: z.object({
    now: z.number(), selected: z.string(), left: z.number(),
    // What the office itself could not read for a while; the page owns the words
    unread: z.array(z.enum(["claude", "codex", "settings"])).default([]),
    // Leads who went home: no desk, still listed with their chat
    home: z.array(z.object({ id: z.string(), name: z.string(), task: z.string(), agentId: z.string(), at: z.number(), last: z.string(), place: place.nullable().default(null), review: review.nullable().default(null), checkout: checkout.nullable().default(null), answer: longAnswer, recall, files: z.array(file).default([]), usage: usage.nullable().default(null), cold: cold.nullable().default(null), context: context.nullable().default(null) })).default([]),
    // Set when a newer version is published
    // way: how this office was installed, as each way gets a new version differently; command is empty when none is known to fit
    update: z.object({ current: z.string(), latest: z.string(), way: z.enum(["git", "list", "folder", "unknown"]).default("unknown"), command: z.string().default("") }).nullable().default(null),
    // The view chosen last: the plain list, or the office
    isList: z.boolean().default(false),
    // The panel was minimized with its button
    isFolded: z.boolean().default(false),
    // Both cover every chat shown, also those outside the view
    ready: z.array(ready).default([]),
    // The last long answer of every chat shown, newest first
    answers: z.array(z.object({ person: z.string(), name: z.string(), agentId: z.string(), answer: z.object({ id: z.string(), at: z.number() }) })).default([]),
    needs: z.array(need).default([]), warnings: z.array(warning).default([]),
    // Pull requests of open chats that GitHub could not be read for, so they are not in prs
    prsUnread: z.number().default(0),
    prs: z.array(z.object({
      number: z.number(), title: z.string(), url: z.string(),
      state: z.enum(["draft", "open", "merged", "closed"]),
      checks: z.enum(["pass", "fail", "running", "none"]),
      review: z.enum(["approved", "changes", "waiting"]),
      // The one next step, and whose move it is
      next: z.string().optional(), turn: z.enum(["you", "agent", "reviewer", "ci", "nobody"]).optional(),
      // What its author's chat can be asked to fix, and which person that is; null shows no button
      fix: z.enum(["checks", "conflicts"]).nullable().default(null), fixPerson: z.string().default(""),
      reviewers: z.array(z.string()).optional(), updatedAt: z.number().optional(),
      additions: z.number().optional(), deletions: z.number().optional(), changedFiles: z.number().optional(),
      // Other open pull requests of the same repository that change the same files; at most 3 names each
      sameFiles: z.array(z.object({ number: z.number(), files: z.array(z.string()), total: z.number() })).default([]),
      // When GitHub last answered about this one, and whether the last try failed
      readAt: z.number().default(0), isStale: z.boolean().default(false),
      // The chat that opened it is no longer open
      isChatClosed: z.boolean().default(false),
    })),
    isHidden: z.boolean().default(false),
    // The switches of the settings file by name; canChange is false when the file cannot be written safely
    choices: z.object({ canChange: z.boolean(), on: z.record(z.string(), z.boolean()) }).default({ canChange: false, on: {} }),
    // Chats the "show" setting hides, and those shown by their own name alone, which one click hides again. others: how many more chats that click shows or hides
    shows: z.array(z.object({ id: z.string(), name: z.string(), project: z.string(), isOn: z.boolean(), isHere: z.boolean(), others: z.number(), canChange: z.boolean() })).default([]),
    sessions: z.array(z.object({ id: z.string(), name: z.string(), project: z.string() })),
    people: z.array(z.object({
      id: z.string(), lead: z.boolean(), name: z.string(), role: z.string(), task: z.string(),
      tool, provider: z.string().default(""),
      // Whose team, so a teammate keeps their place while the lead is away
      session: z.string().default(""),
      status: z.enum(["working", "thinking", "waiting", "idle", "done"]),
      now: action.nullable(), lastAction: action.nullable(), log: z.array(action),
      model: z.string(), tools: z.number(), startedAt: z.number(),
      // The effort of the last request, empty when the log says none
      effort: z.string().default(""),
      // Only for a helper: what the next one of its role can be told, or why not
      hire: hire.nullable().default(null),
      agentId: z.string().default(""), blocker: blocker.nullable().default(null),
      answer: longAnswer, recall,
      tokens: z.object({ input: z.number(), cached: z.number(), output: z.number() }).optional(),
      cost: z.string().optional(), busyMs: z.number().optional(),
      proof: proof.nullable().default(null), canAskCheck: z.boolean().default(false), canAskCodex: z.boolean().default(false), changedAt: z.number().default(0), context: context.nullable().default(null),
      // Both only for a lead
      usage: usage.nullable().default(null), cold: cold.nullable().default(null),
      review: review.nullable().default(null), checkout: checkout.nullable().default(null), steps: steps.nullable().default(null),
      files: z.array(file).default([]), fileCount: z.number().default(0),
      // The turn is over, but a command it started in the background still runs
      isShellRunning: z.boolean().default(false),
      // The newest command still running in the background: its start, and its words (empty when not known)
      shell: z.object({ text: z.string(), at: z.number() }).nullable().default(null),
      retry: z.object({ at: z.number(), attempt: z.number(), max: z.number(), isOffline: z.boolean() }).nullable().default(null),
      // The last turn did not finish: an error of the provider, a usage limit, no sign-in or no model. An answer from before it is not its result
      stopped: z.enum(["", "error", "limit", "login", "model"]).default(""),
      // Codex only: it may be waiting for an approval, which its log never says; or its log is in a shape not read yet
      isMaybeWaiting: z.boolean().default(false), isUnreadable: z.boolean().default(false),
      // Why this may not be true: no log, a log that failed or is in an unknown shape, an unknown state, or Paseo not answering
      doubt: z.enum(["", "missing", "failed", "format", "state", "paseo"]).default(""), place: place.nullable().default(null),
    })),
  }),
});

const spentRest = z.object({ chats: z.number(), tokens: z.number() });
// Who used the tokens of the last 5 hours, per tool; a chat that "show" leaves out is only counted in hidden
const spent = z.object({
  at: z.number(),
  tools: z.array(z.object({
    tool: z.enum(["claude", "codex"]), tokens: z.number(), isAtLeast: z.boolean(),
    chats: z.array(z.object({ id: z.string(), name: z.string(), isClosed: z.boolean(), tokens: z.number(), byHelpers: z.number(), helpers: z.number(), most: z.object({ task: z.string(), tokens: z.number() }).nullable() })),
    more: spentRest, hidden: spentRest,
  })),
});

// The day in plain text, ready to paste; made only when asked for
export const summaryRpc = defineRpc({
  name: "office.summary",
  input: z.object({ session: z.string() }),
  output: z.object({ text: z.string(), spent: spent.nullable().default(null) }),
});

// What happened in the last minutes and where everybody is now, for one look; made from the logs when asked for, and uses no tokens. The page owns the words
const recapState = z.enum(["you", "stopped", "working", "waiting", "finished", "resting", "unknown"]);
const recapDid = z.discriminatedUnion("kind", [
  // names are the newest few, total counts every file
  z.object({ kind: z.literal("files"), at: z.number(), names: z.array(z.string()), total: z.number() }),
  z.object({ kind: z.literal("check"), at: z.number(), command: z.string(), result: z.enum(["passed", "failed"]) }),
  z.object({ kind: z.literal("pr"), at: z.number(), number: z.number(), title: z.string(), url: z.string(), state: z.enum(["draft", "open", "merged", "closed"]) }),
]);
// doing: the question when it waits on you, else the step at hand, else empty. since: how long it has been in that state
const recapPerson = z.object({ id: z.string(), name: z.string(), task: z.string(), state: recapState, doing: z.string(), since: z.number(), steps: steps.nullable() });
export const recapRpc = defineRpc({
  name: "office.recap",
  input: z.object({ session: z.string().max(200).default("") }),
  output: z.object({
    now: z.number(), minutes: z.number(),
    // Chats in view that are at rest and did nothing in these minutes
    quiet: z.number(),
    chats: z.array(recapPerson.extend({
      tool, provider: z.string().default(""), agentId: z.string(),
      asked: z.object({ text: z.string(), at: z.number() }).nullable(),
      // How the lead itself told it: the first sentence of its newest messages, newest first
      said: z.array(z.object({ text: z.string(), at: z.number() })),
      // Of the whole team, newest first
      did: z.array(recapDid),
      // Who is at work, and who finished in these minutes; moreHelpers are not listed
      helpers: z.array(recapPerson), moreHelpers: z.number(),
    })),
  }),
});

// Answers a waiting question on the user's click; the server finds the real question again and never trusts the page's text
export const answerRpc = defineRpc({
  name: "office.answer",
  input: z.object({ needId: z.string(), option: z.number().int().min(0).optional(), text: z.string().max(2000).optional() }),
  output: z.object({ status: z.enum(["sent", "gone", "refused", "busy", "failed", "unsure"]) }),
});

// Asks an agent's chat, on the user's click, to run its checks and show the output; the words are fixed on the server
export const askCheckRpc = defineRpc({
  name: "office.ask_check",
  input: z.object({ person: z.string() }),
  output: z.object({ status: z.enum(["sent", "gone", "refused", "busy", "failed", "unsure"]) }),
});

// Asks a Claude chat, on the user's second click, to let Codex read its changes and say what it found
export const askCodexRpc = defineRpc({
  name: "office.ask_codex",
  input: z.object({ person: z.string() }),
  output: z.object({ status: z.enum(["sent", "gone", "refused", "busy", "failed", "unsure"]) }),
});

// Tells a stopped chat, on the user's click, to go on; the words are fixed on the server, and each stop is answered once
export const resumeRpc = defineRpc({
  name: "office.resume",
  input: z.object({ needId: z.string() }),
  // "gone": it went on by itself; "again": asked before; "asking": it waits for an OK; "queued": a message already waits in the chat
  output: z.object({ status: z.enum(["sent", "gone", "again", "early", "busy", "asking", "queued", "refused", "failed", "unsure"]) }),
});

// Clears a reply or an old background job from the list, on the user's click; never something that holds a chat
export const dismissRpc = defineRpc({
  name: "office.dismiss",
  input: z.object({ needId: z.string() }),
  output: z.object({ status: z.enum(["sent", "gone", "refused", "failed"]) }),
});

// How many things wait on you, for the sidebar and the pill; never asks GitHub
export const countRpc = defineRpc({
  name: "office.count",
  input: z.object({}),
  // answers: the chats in Paseo with a long answer to read, for the pill over their message box
  // others: all the panel lists under "Other chats": left-out chats, unlisted agents and background jobs
  output: z.object({ needs: z.number(), others: z.number().default(0), answers: z.array(z.object({ agentId: z.string(), person: z.string(), id: z.string() })).default([]) }),
});

// Asks the chat that opened a pull request to fix it, on the user's click; the words are fixed on the server
export const askFixRpc = defineRpc({
  name: "office.ask_fix",
  input: z.object({ url: z.string().max(300) }),
  output: z.object({ status: z.enum(["sent", "gone", "refused", "busy", "failed", "unsure"]) }),
});

// Turns one switch of the settings file on or off, on the user's click; the server knows which names count
export const chooseRpc = defineRpc({
  name: "office.choose",
  input: z.object({ name: z.string().max(40), isOn: z.boolean() }),
  output: z.object({ status: z.enum(["sent", "refused", "failed"]) }),
});

// Shows a hidden chat, or hides one shown by its own name, on the user's click; "changed" when it would touch more chats than the page said
export const showChatRpc = defineRpc({
  name: "office.show_chat",
  input: z.object({ id: z.string().max(300), isOn: z.boolean(), others: z.number().int().min(0) }),
  output: z.object({ status: z.enum(["sent", "gone", "refused", "changed", "failed"]) }),
});

// The last finished answer of a chat, laid out for reading; asked for on a click, never part of the regular reading
const span = z.object({ text: z.string(), style: z.enum(["plain", "strong", "code"]) });
const block = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), spans: z.array(span) }),
  z.object({ kind: z.literal("list"), isOrdered: z.boolean(), start: z.number().default(1), items: z.array(z.array(span)) }),
  z.object({ kind: z.literal("code"), language: z.string(), text: z.string() }),
  z.object({ kind: z.literal("table"), head: z.array(z.string()), rows: z.array(z.array(z.string())) }),
]);
export const readAnswerRpc = defineRpc({
  name: "office.read_answer",
  input: z.object({ person: z.string().max(300), id: z.string().max(400) }),
  // "gone": the chat has a newer answer or was written to again. intro is what stands before the first heading
  output: z.object({ status: z.enum(["ready", "gone"]), at: z.number(), isCut: z.boolean(), intro: z.array(block), sections: z.array(z.object({ title: z.string(), blocks: z.array(block) })) }),
});

// Keeps the view the user chose, for the next time the office opens
export const rememberRpc = defineRpc({
  name: "office.remember",
  input: z.object({ session: z.string().max(200).optional(), isList: z.boolean().optional(), isFolded: z.boolean().optional() }),
  output: z.object({ status: z.enum(["sent", "failed"]) }),
});

// What the office found on this machine, and what to do about each problem; read only when asked for
export const setupRpc = defineRpc({
  name: "office.setup",
  input: z.object({}),
  output: z.object({ rows: z.array(z.object({ id: z.string(), state: z.enum(["ok", "problem", "off", "unknown"]), title: z.string(), found: z.string(), fix: z.string() })) }),
});

// Every worktree of the projects seen, and what deleting it would lose; read only when the tab is open. The page owns the words
export const worktreesRpc = defineRpc({
  name: "office.worktrees",
  // isFresh reads again instead of using the last reading
  input: z.object({ isFresh: z.boolean().default(false) }),
  output: z.object({
    // left counts the worktrees that are not listed
    at: z.number(), left: z.number(),
    rows: z.array(z.object({
      id: z.string(), project: z.string(), folder: z.string(), branch: z.string(),
      chats: z.array(z.object({ person: z.string(), name: z.string(), agentId: z.string() })), hiddenChats: z.number(),
      pr: z.object({ number: z.number(), url: z.string(), state: z.enum(["draft", "open", "merged", "closed"]) }).nullable(),
      // "nothing" is said only when everything was read; any doubt makes it "unknown"
      verdict: z.enum(["main", "use", "work", "nothing", "unknown"]),
      work: z.object({ changed: z.number(), unpushed: z.number(), stashes: z.number(), env: z.number(), ignored: z.number() }),
      doubts: z.array(z.enum(["git", "slow", "missing", "locked", "detached", "operation", "shallow", "partial", "submodule", "hidden-edits", "nested", "no-remote", "ignored", "chats", "path"])),
      remove: z.enum(["copy", "paseo", "none"]),
    })),
  }),
});

// The command that removes one worktree, after reading it once more; the office never runs it
export const removeCommandRpc = defineRpc({
  name: "office.remove_command",
  input: z.object({ id: z.string().max(64) }),
  output: z.object({ status: z.enum(["ready", "changed", "failed"]), command: z.string() }),
});

// Allows once or denies one waiting command, on the user's click. The server finds the request again, rebuilds the seal and
// decides anew; "confirm" asks for a second click on a risky one, "changed" means it no longer reads as it was shown
export const decideRpc = defineRpc({
  name: "office.decide",
  input: z.object({ needId: z.string(), seal: z.string().max(100), decision: z.enum(["allow", "deny"]), isConfirmed: z.boolean().default(false) }),
  output: z.object({ status: z.enum(["sent", "gone", "changed", "confirm", "refused", "failed", "unsure"]) }),
});

// Tells a helper's lead which model and effort to start the next helpers of that role with; empty hands the choice back.
// "waiting": it sits in the lead's queue until its turn ends; "asking": the lead waits for the user's own answer
export const hireRpc = defineRpc({
  name: "office.hire",
  input: z.object({ person: z.string().max(300), model: z.string().max(100), effort: z.string().max(30) }),
  output: z.object({ status: z.enum(["sent", "waiting", "asking", "again", "gone", "refused", "failed", "unsure"]) }),
});
