// @ts-nocheck
// Optional per-machine choices, read from a file the plugin never writes; without it every live session shows.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { z } from 'zod'

export const SETTINGS_FILE = process.env.AGENT_OFFICE_SETTINGS || path.join(os.homedir(), '.config', 'agent-office', 'settings.json')
const words = z.array(z.string()).default([])
const schema = z.object({ show: words, nicknames: z.record(z.string(), z.string()).default({}), standingTeams: words, cannotMerge: words, workflow: z.boolean().default(false) })
const DEFAULTS = schema.parse({})

let known = { stamp: '', values: DEFAULTS }
// Parsed again only when the file changes, so an edit shows on the next reading; a broken file means the defaults
export function settings() {
  let stamp = ''
  try { const { mtimeMs, size } = fs.statSync(SETTINGS_FILE); stamp = `${mtimeMs}:${size}` } catch { return DEFAULTS }
  if (stamp !== known.stamp) {
    let values = DEFAULTS
    try { values = schema.parse(JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))) } catch { /* broken or being written */ }
    known = { stamp, values }
  }
  return known.values
}

// Plain text, any case; an empty entry matches nothing
const mentions = (name, text) => !!text && String(name ?? '').toLowerCase().includes(text.toLowerCase())
export const isShownName = name => { const show = settings().show.filter(Boolean); return !show.length || show.some(t => mentions(name, t)) }
export const nicknameOf = name => Object.entries(settings().nicknames).find(([text]) => mentions(name, text))?.[1]
export const isStandingTeam = session => settings().standingTeams.includes(session)
export const isMergedByOthers = url => settings().cannotMerge.some(repo => !!repo && String(url).toLowerCase().includes(`github.com/${repo.toLowerCase()}/pull/`))
