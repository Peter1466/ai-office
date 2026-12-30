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
export function addWorkflow(config) {
  const isClaude = config.provider === 'claude', { workflow: isTeam, codexReview: isReviewed, explain } = settings()
  const added = [isTeam && isClaude && readWorkflow(), isTeam && isClaude && isReviewed && fillReview(), explain && (isClaude || config.provider === 'codex') && EXPLAIN].filter(Boolean)
  return added.length ? { ...config, systemPrompt: [config.systemPrompt, ...added].filter(Boolean).join('\n\n') } : config
}
