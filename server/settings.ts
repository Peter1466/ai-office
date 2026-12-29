// @ts-nocheck
// Optional per-machine choices, read from a file the plugin never writes; without it every live session shows.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { z } from 'zod'

export const SETTINGS_FILE = process.env.AGENT_OFFICE_SETTINGS || path.join(os.homedir(), '.config', 'agent-office', 'settings.json')
const words = z.array(z.string()).default([])
const schema = z.object({ show: words, nicknames: z.record(z.string(), z.string()).default({}), standingTeams: words, cannotMerge: words, checks: words, workflow: z.boolean().default(false),
  replies: z.boolean().default(false), notify: z.boolean().default(false), checkUpdates: z.boolean().default(true),
  databases: z.object({ production: words, staging: words }).default({ production: [], staging: [] }),
})
const DEFAULTS = schema.parse({})
// A file that cannot be understood may have said not to look for updates
const UNREADABLE = { ...DEFAULTS, checkUpdates: false }

// Each field stands on its own, so one typo does not drop the rest
function readSettings() {
  let raw
  try { raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) } catch { return UNREADABLE }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return UNREADABLE
  const fields = Object.entries(schema.shape).map(([name, field]) => [name, field.safeParse(raw[name])])
  const values = Object.fromEntries(fields.map(([name, r]) => [name, r.success ? r.data : DEFAULTS[name]]))
  return fields.every(([, r]) => r.success) ? values : { ...values, checkUpdates: false }
}

let known = { stamp: '', values: DEFAULTS }
// Parsed again only when the file changes, so an edit shows on the next reading; a broken field means its default
export function settings() {
  let stamp = ''
  try { const { mtimeMs, size } = fs.statSync(SETTINGS_FILE); stamp = `${mtimeMs}:${size}` } catch { return DEFAULTS }
  if (stamp !== known.stamp) known = { stamp, values: readSettings() }
  return known.values
}

// Plain text, any case; an empty entry matches nothing
const mentions = (name, text) => !!text && String(name ?? '').toLowerCase().includes(text.toLowerCase())
export const isShownName = name => { const show = settings().show.filter(Boolean); return !show.length || show.some(t => mentions(name, t)) }
export const nicknameOf = name => Object.entries(settings().nicknames).find(([text]) => mentions(name, text))?.[1]
export const isStandingTeam = session => settings().standingTeams.includes(session)
export const isMergedByOthers = url => settings().cannotMerge.some(repo => !!repo && String(url).toLowerCase().includes(`github.com/${repo.toLowerCase()}/pull/`))
