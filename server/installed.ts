// @ts-nocheck
// How the office was installed, from Paseo's own record of installs, as each way gets a new version differently.
import fs from 'node:fs'
import path from 'node:path'
import { PASEO } from './paths.ts'

const SOURCES = path.join(PASEO, 'plugins', 'sources.json')
const OURS = 'peter1466/ai-office'
const NAMES = ['ai-office', 'agent-office']
// Any way git spells the address: https, ssh, git@host:path
const REMOTE = /^(?:(?:git\+)?(?:https?|ssh|git):\/\/)?(?:[^/@]+@)?(?:www\.)?github\.com(?::\d+\/|[:/])peter1466\/ai-office(?:\.git)?\/?$/i
const UNKNOWN = { way: 'unknown', command: '' }

const isOurs = entry => ((entry?.kind ?? 'git') === 'git' && REMOTE.test(String(entry?.remote))) || String(entry?.registry?.id).toLowerCase() === OURS

function findWay(sources) {
  if (!sources || typeof sources !== 'object' || Array.isArray(sources)) return UNKNOWN
  const ours = Object.entries(sources).filter(([, entry]) => isOurs(entry))
  // Under our name but from somewhere else
  if (!ours.length) return NAMES.some(name => Object.hasOwn(sources, name)) ? UNKNOWN : { way: 'folder', command: '' }
  const ways = new Set(ours.map(([, entry]) => entry.registry ? 'list' : 'git'))
  const [id] = ours.find(([name]) => name === NAMES[0]) || ours[0]
  // The id goes into a command the person pastes
  return ways.size === 1 && /^[\w-]+$/.test(id) ? { way: [...ways][0], command: `paseo plugin update ${id}` } : UNKNOWN
}

// A folder install leaves no entry, and may leave no file
function readWay() {
  try {
    if (!fs.lstatSync(SOURCES, { throwIfNoEntry: false })) return fs.existsSync(PASEO) ? findWay({}) : UNKNOWN
    return findWay(JSON.parse(fs.readFileSync(SOURCES, 'utf8')))
  } catch { return UNKNOWN }
}

let known = { stamp: null, found: UNKNOWN }
// Read again only when the record changes
export function readInstall(): { way: "git" | "list" | "folder" | "unknown", command: string } {
  let stamp = ''
  try { const { mtimeMs, size } = fs.statSync(SOURCES); stamp = `${mtimeMs}:${size}` } catch { /* none, or unreadable */ }
  if (!stamp || stamp !== known.stamp) known = { stamp, found: readWay() }
  return known.found
}
