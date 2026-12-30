// Runs panel parts side by side: each in a process of its own, with its own tab of the one Chrome
import { spawn } from 'node:child_process'

const STUCK_AFTER = 5 * 60_000

export async function runInTabs(names, { tabs, port, args }) {
  const queue = [...names], total = { ok: 0, failed: 0, broken: [] }
  const runPart = name => new Promise(done => {
    const child = spawn(process.execPath, args, { env: { ...process.env, ONLY: name, BENCH_CHROME_PORT: port }, timeout: STUCK_AFTER, killSignal: 'SIGKILL' })
    let said = ''
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', text => said += text)
    child.on('close', (code, signal) => {
      const lines = said.split('\n').filter(line => line && line !== 'no page errors' && !/^\d+ checks/.test(line))
      const ok = lines.filter(line => line.startsWith('ok    ')).length, failed = lines.filter(line => line.startsWith('FAIL  ')).length
      console.log(lines.join('\n'))
      total.ok += ok; total.failed += failed
      // A part that crashed, hung or checked nothing fails the run even without a FAIL line
      if (code !== 0 || !ok && !failed) total.broken.push(`${name} (${signal || 'exit ' + code})`)
      done()
    })
  })
  await Promise.all(Array.from({ length: tabs }, async () => { while (queue.length) await runPart(queue.shift()) }))
  return total
}
