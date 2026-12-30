// Reads one tool's folder with the office's own code and compares it with what really happened. Its folders come from the
// environment, which the office reads once, so every look is a process of its own: node scripts/logs/look.mjs <moment> <want as JSON>
import fs from 'node:fs'
import path from 'node:path'
import { findBroken } from './parts.mjs'

const [moment, want] = [process.argv[2], JSON.parse(process.argv[3])]
// The office asks for its newest version; a look asks nobody
globalThis.fetch = async () => { throw new Error('offline') }
// In a copy nobody holds the chats of Codex open, so this does
if (process.env.IS_COPY) { const locks = path.join(process.env.CODEX_HOME, 'thread-writer-locks'); for (const f of fs.existsSync(locks) ? fs.readdirSync(locks) : []) fs.openSync(path.join(locks, f), 'r') }
const { officeState } = await import('../../server/office.ts')

// Whole logs and the holders of Codex chats are read in the background, so a part counts as wrong only when it stays so
const PATIENCE = 8000, from = Date.now()
let broken = []
do {
  broken = findBroken(officeState('all'), moment, want)
  if (broken.length) await new Promise(r => setTimeout(r, 100))
} while (broken.length && Date.now() - from < PATIENCE)
console.log(JSON.stringify(broken))
process.exit(0)
