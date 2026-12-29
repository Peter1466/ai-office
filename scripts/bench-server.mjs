// Times the server: first reading, the steady 1 s poll, and the pull request scan. Run: node scripts/bench-server.mjs
import { officeState } from '../server/office.ts'
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000 }
const sleep = ms => new Promise(r => setTimeout(r, ms))
let c = cpu(), t = performance.now(), r = officeState('all')
console.log(`first reading: ${Math.round(performance.now() - t)} ms, ${r.people.length} people, reply ${Math.round(JSON.stringify(r).length / 1024)} KB`)
let waited = 0
while (!r.prs.length && waited < 60000) { await sleep(100); waited += 100; r = officeState('all') }
console.log(`board filled after ${Math.round(performance.now() - t)} ms with ${r.prs.length} PRs, cpu ${Math.round(cpu() - c)} ms`)
await sleep(8000)
const polls = []; c = cpu()
for (let i = 0; i < 20; i++) { t = performance.now(); officeState('all'); polls.push(performance.now() - t); await sleep(1000) }
polls.sort((a, b) => a - b)
console.log(`poll: median ${polls[10].toFixed(1)} ms, p90 ${polls[18].toFixed(1)} ms; ${((cpu() - c) / 20).toFixed(1)} ms cpu per second including background scans`)
process.exit(0)
