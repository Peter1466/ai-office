// Sorts this run's Mac jobs, read as JSON on stdin, into parts to try again and parts that failed
import fs from 'node:fs'
import { text } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'

const MAC = /^macs \(([\w.-]+), (\d+\/\d+)\)$/

// GitHub ends a job it had no machine for as cancelled, with no runner and no steps
const isNeverStarted = job => job.conclusion === 'cancelled' && !job.runner_name && !job.steps?.length

export function sortMacJobs(jobs) {
  const macs = jobs.filter(job => job.name.startsWith('macs'))
  // No answer yet: GitHub can list a job as open for a moment after it ended
  if (!macs.length || macs.some(job => !job.conclusion)) return null
  const missed = [], failed = []
  for (const job of macs) {
    if (job.conclusion === 'success') continue
    const [, os, part] = job.name.match(MAC) ?? []
    if (os && isNeverStarted(job)) missed.push({ os, part })
    else failed.push(job.name)
  }
  return { missed, failed }
}

async function reportMacJobs() {
  let sorted
  try { sorted = sortMacJobs(JSON.parse(await text(process.stdin)).jobs) } catch {}
  // 2 asks the step to read again: reading nothing must never be green
  if (!sorted) {
    console.log('How the Macs went can not be told from this reading')
    process.exitCode = 2
    return
  }
  const { missed, failed } = sorted
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `parts=${JSON.stringify(missed)}\n`)
  for (const { os, part } of missed) console.log(`::warning::GitHub had no Mac for ${os} ${part} in 15 minutes: it is tried once more`)
  for (const name of failed) console.log(`::error::A Mac job failed: ${name}`)
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Macs\n\nParts with no machine, tried once more: ${missed.length}\nJobs that failed: ${failed.length}\n`)
  if (failed.length) process.exitCode = 1
}

if (fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await reportMacJobs()
