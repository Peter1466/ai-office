// Checks real office data against the RPC contract the app enforces.
import { officeRpc } from '../shared/office.ts'
import { officeState } from '../server/office.ts'
const t = performance.now(), r = officeRpc.output.safeParse(officeState('all'))
console.log(r.success ? `contract ok, ${r.data.people.length} people, ${Math.round(performance.now() - t)} ms` : r.error.issues.slice(0, 5))
if (!r.success) process.exitCode = 1
