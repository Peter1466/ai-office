// Checks real office data against the RPC contract the app enforces, and the licence inside the page.
import fs from 'node:fs'
import { page } from '../client/page.ts'
import { officeRpc } from '../shared/office.ts'
import { officeState } from '../server/office.ts'
const t = performance.now(), r = officeRpc.output.safeParse(officeState('all'))
console.log(r.success ? `contract ok, ${r.data.people.length} people, ${Math.round(performance.now() - t)} ms` : r.error.issues.slice(0, 5))
if (!r.success) process.exitCode = 1
const licence = fs.readFileSync(new URL('../node_modules/three/LICENSE', import.meta.url), 'utf8').trim()
if (!page.includes(licence)) { console.log('the page is missing the three.js licence'); process.exitCode = 1 }
