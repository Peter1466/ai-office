// @ts-nocheck
// Hands the team workflow to new Claude chats, when the user turned it on in the settings file.
import fs from 'node:fs'
import path from 'node:path'
import { REVIEWS } from './review.ts'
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
export function addWorkflow(config) {
  if (!settings().workflow || config.provider !== 'claude') return config
  return { ...config, systemPrompt: [config.systemPrompt, readWorkflow(), settings().codexReview && fillReview()].filter(Boolean).join('\n\n') }
}
