// @ts-nocheck
// Hands new chats the team workflow and the way to explain, each only when the user turned it on in the settings file.
import fs from 'node:fs'
import path from 'node:path'
import { REVIEWS } from './paths.ts'
import { SETTINGS_FILE, settings } from './settings.ts'
import { codexReview, workflow } from './workflow-text.ts'

// A WORKFLOW.md next to the settings file replaces the built-in one
function readWorkflow() {
  try { return fs.readFileSync(path.join(path.dirname(SETTINGS_FILE), 'WORKFLOW.md'), 'utf8').trim() || workflow } catch { return workflow }
}
// One word for the shell, whatever the text holds
const quoteForShell = text => `'${text.replaceAll("'", `'\\''`)}'`
function fillReview() {
  const model = settings().codexModel
  const values = { REVIEWS: quoteForShell(REVIEWS), SETTINGS: quoteForShell(SETTINGS_FILE), MODEL: model && ` -m ${quoteForShell(model)}` }
  return codexReview.replace(/\{\{(REVIEWS|SETTINGS|MODEL)\}\}/g, (_, name) => values[name])
}
// The reader draws arrow lines as boxes, and in a terminal they still read as they are
export const EXPLAIN = `When the user asks you to explain something, make it short, visual and easy to read:
- Start with the answer in one short sentence.
- Then two to four short sections with ## headings, about 150 words in all. Go longer only when asked.
- Show, don't tell: a flow as one line of short steps, like "Request → Check → Save → Reply"; a comparison as a small table; an order of steps as a numbered list.
- Simple words and short sentences. Explain a technical term the first time, or leave it out.
- Never drop a warning, a risk or something the user must decide to make it shorter.
- End by offering more detail on one part, only if there is more worth saying.
If the user or the project's own instructions ask for another form, follow that. This is for explanations only. Code, plans, reviews and reports keep the form they need.`
export const PROGRESS = `When a task takes several steps, say where you are, so the user can see your progress:
- Before you start, split it into 2 to 8 steps of about the same size.
- When you begin a step, write one line of its own, before its first tool call, like this: "Step 2/5: Write the tests".
- Keep the same total to the end. If the plan changes, say so in one sentence and go on with the new total.
- Never announce a step you have not reached, and end only when the last one is done, or say why it is not.
- When you give a task of several steps to another agent, put this same rule in its brief, for its own steps.
Skip this for a quick answer or a task of one step.`
export function addWorkflow(config) {
  const isClaude = config.provider === 'claude', { workflow: isTeam, codexReview: isReviewed, explain, progress } = settings(), isAsked = isClaude || config.provider === 'codex'
  const added = [isTeam && isClaude && readWorkflow(), isTeam && isClaude && isReviewed && fillReview(), explain && isAsked && EXPLAIN, progress && isAsked && PROGRESS].filter(Boolean)
  return added.length ? { ...config, systemPrompt: [config.systemPrompt, ...added].filter(Boolean).join('\n\n') } : config
}
