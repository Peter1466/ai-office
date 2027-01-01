// @ts-nocheck
// Optional per-machine choices; the plugin writes only the switches in CHOICES, each on a click. Without the file every live session shows.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { z } from 'zod'

export const SETTINGS_FILE = process.env.AGENT_OFFICE_SETTINGS || path.join(os.homedir(), '.config', 'agent-office', 'settings.json')
const words = z.array(z.string()).default([])
const schema = z.object({ show: words, nicknames: z.record(z.string(), z.string()).default({}), standingTeams: words, cannotMerge: words, checks: words, workflow: z.boolean().default(false), explain: z.boolean().default(false), progress: z.boolean().default(true),
  codexReview: z.boolean().default(false), codexModel: z.string().max(80).regex(/^$|^\w[\w.:\/-]*$/).default(''),
  replies: z.boolean().default(true), decide: z.boolean().default(false), notify: z.boolean().default(true), checkUpdates: z.boolean().default(true),
  tokenAlert: z.number().min(0).default(30),
  databases: z.object({ production: words, staging: words }).default({ production: [], staging: [] }),
})
const DEFAULTS = schema.parse({})
// What the office may switch; anything else in the file is the user's to write
export const CHOICES = ['progress', 'explain', 'replies', 'notify', 'decide', 'workflow', 'codexReview', 'checkUpdates']
// A file that cannot be understood may have turned any of them off
const UNREADABLE = { ...DEFAULTS, ...Object.fromEntries(CHOICES.map(name => [name, false])), tokenAlert: 0 }

function readRaw() {
  try {
    const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null
  } catch { return null }
}
// A link that leads nowhere is a file that can't be read, not a missing one
function isMissing(error) {
  try { return error.code === 'ENOENT' && !fs.lstatSync(SETTINGS_FILE, { throwIfNoEntry: false }) } catch { return false }
}
// For Check setup: whether the file is there and understood
export function readSettingsState() {
  try { fs.readFileSync(SETTINGS_FILE) } catch (error) { return isMissing(error) ? 'none' : 'unreadable' }
  const raw = readRaw()
  if (!raw) return 'invalid'
  return Object.entries(schema.shape).every(([name, field]) => field.safeParse(raw[name]).success) ? 'ok' : 'partial'
}

// Each field stands on its own, so one typo does not drop the rest
function readSettings() {
  const raw = readRaw()
  if (!raw) return UNREADABLE
  const fields = Object.entries(schema.shape).map(([name, field]) => [name, field.safeParse(raw[name])])
  const values = Object.fromEntries(fields.map(([name, r]) => [name, r.success ? r.data : UNREADABLE[name]]))
  return values
}

let known = { stamp: '', values: DEFAULTS }
// Parsed again only when the file changes, so an edit shows on the next reading; a broken switch counts as off
export function settings() {
  let stamp = ''
  try { const { mtimeMs, size } = fs.statSync(SETTINGS_FILE); stamp = `${mtimeMs}:${size}` } catch (error) { return isMissing(error) ? DEFAULTS : UNREADABLE }
  if (stamp !== known.stamp) known = { stamp, values: readSettings() }
  return known.values
}

export const areSettingsUnread = () => settings() === UNREADABLE

// Plain text, any case; an empty entry matches nothing
export const mentions = (name, text) => !!text && String(name ?? '').toLowerCase().includes(text.toLowerCase())
export const isShownName = name => { const show = settings().show.filter(Boolean); return !show.length || show.some(t => mentions(name, t)) }
// Tells one "show" from another without saying what it holds
export const fingerprintShow = () => createHash('sha256').update(JSON.stringify(settings().show)).digest('hex').slice(0, 16)
export const nicknameOf = name => Object.entries(settings().nicknames).find(([text]) => mentions(name, text))?.[1]
export const isStandingTeam = session => settings().standingTeams.includes(session)
export const isMergedByOthers = url => settings().cannotMerge.some(repo => !!repo && String(url).toLowerCase().includes(`github.com/${repo.toLowerCase()}/pull/`))

// The real file behind the setting, when it can be changed without losing anything
function readEditable() {
  try {
    if (!fs.lstatSync(SETTINGS_FILE, { throwIfNoEntry: false })) return { target: SETTINGS_FILE, text: null, mode: 0o600, raw: {} }
    const target = fs.realpathSync(SETTINGS_FILE), { mode } = fs.statSync(target), text = fs.readFileSync(target, 'utf8'), raw = JSON.parse(text)
    // A file made read-only was not meant to be changed, and the new one is written beside it
    fs.accessSync(target, fs.constants.W_OK)
    fs.accessSync(path.dirname(target), fs.constants.W_OK)
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? { target, text, mode: mode & 0o777, raw } : null
  } catch { return null }
}
export function listChoices() {
  const values = settings()
  return { canChange: !!readEditable(), on: Object.fromEntries(CHOICES.map(name => [name, values[name]])) }
}
const readText = file => { try { return fs.readFileSync(file, 'utf8') } catch (e) { if (e.code === 'ENOENT') return null; throw e } }

// Written beside the file and renamed over it, unless the file changed meanwhile
function replaceSettings({ target, text, mode }, next): "sent" | "failed" {
  const temp = `${target}.${process.pid}.tmp`
  const indent = text === null ? 2 : /\n([ \t]+)"/.exec(text)?.[1] ?? 0
  const written = JSON.stringify(next, null, indent) + (text === null || text.endsWith('\n') ? '\n' : '')
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
    fs.writeFileSync(temp, written, { mode, flag: 'wx' })
    fs.chmodSync(temp, mode)
    if (readText(target) !== text) return 'failed'
    fs.renameSync(temp, target)
    return 'sent'
  } catch { return 'failed' } finally { fs.rmSync(temp, { force: true }) }
}
// Changes one switch alone
export function writeChoice(name: string, isOn: boolean): "sent" | "refused" | "failed" {
  const found = readEditable()
  if (!found || !CHOICES.includes(name)) return 'refused'
  return replaceSettings(found, { ...found.raw, [name]: isOn })
}
// Changes "show" alone; one that is not a list of words is the user's to fix
export function writeShow(change: (show: string[]) => string[]): "sent" | "refused" | "failed" {
  const found = readEditable(), show = found && words.safeParse(found.raw.show)
  if (!show?.success) return 'refused'
  return replaceSettings(found, { ...found.raw, show: change(show.data) })
}
