// @ts-nocheck
// Hands the team workflow to new Claude chats, when the user turned it on in the settings file.
import fs from 'node:fs'
import path from 'node:path'
import { SETTINGS_FILE, settings } from './settings.ts'
import { workflow } from './workflow-text.ts'

// A WORKFLOW.md next to the settings file replaces the built-in one
function readWorkflow() {
  try { return fs.readFileSync(path.join(path.dirname(SETTINGS_FILE), 'WORKFLOW.md'), 'utf8').trim() || workflow } catch { return workflow }
}
export function addWorkflow(config) {
  if (!settings().workflow || config.provider !== 'claude') return config
  return { ...config, systemPrompt: [config.systemPrompt, readWorkflow()].filter(Boolean).join('\n\n') }
}
