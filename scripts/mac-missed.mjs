// Sorts this run's Mac jobs, read as JSON on stdin, into parts to try again and parts that failed
import fs from 'node:fs'
import { text } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'

const MAC = /^macs \(([\w.-]+), (\d+\/\d+)\)$/

// GitHub ends a job it had no machine for as cancelled, with no runner and no steps
const isNeverStarted = job => job.conclusion === 'cancelled' && !job.runner_name && !job.steps?.length

export function sortMacJobs(jobs) {
  const missed = [], failed = []
  for (const job of jobs) {
    const [, os, part] = job.name.match(MAC) ?? []
    if (!os || job.conclusion === 'success') continue
    if (isNeverStarted(job)) missed.push({ os, part })
    else failed.push(job.name)
  }
  return { missed, failed }
}

async function reportMacJobs() {
  let jobs
  try { jobs = JSON.parse(await text(process.stdin)).jobs } catch {}
  // Reading nothing must be red, never green
  if (!jobs?.some(job => MAC.test(job.name))) {
    console.log('::error::No Mac job could be read from this run')
    process.exitCode = 1
    return
  }
  const { missed, failed } = sortMacJobs(jobs)
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `parts=${JSON.stringify(missed)}\n`)
  for (const { os, part } of missed) console.log(`::warning::GitHub had no Mac for ${os} ${part} in 15 minutes: it is tried once more`)
  for (const name of failed) console.log(`::error::A Mac test failed: ${name}`)
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Macs\n\nParts with no machine, tried once more: ${missed.length}\nParts that failed: ${failed.length}\n`)
  if (failed.length) process.exitCode = 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await reportMacJobs()
