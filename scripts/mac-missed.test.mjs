// Which Mac jobs are tried again and which turn a run red: node --test scripts/mac-missed.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sortMacJobs } from './mac-missed.mjs'

const SCRIPT = fileURLToPath(new URL('mac-missed.mjs', import.meta.url))
const buildJob = (name, over) => ({ name, conclusion: 'success', runner_name: 'GitHub Actions 1', steps: [{ name: 'Set up job' }], ...over })
const UNSTARTED = { conclusion: 'cancelled', runner_name: '', steps: [] }

function runScript(input) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-missed-'))
  try {
    const output = path.join(folder, 'output')
    fs.writeFileSync(output, '')
    const done = spawnSync(process.execPath, [SCRIPT], { input, encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: path.join(folder, 'summary') } })
    return { status: done.status, stdout: done.stdout, output: fs.readFileSync(output, 'utf8') }
  } finally { fs.rmSync(folder, { recursive: true, force: true }) }
}

test('Mac jobs that all passed leave nothing to try again', () => {
  const jobs = [buildJob('macs (macos-15, 1/2)'), buildJob('macs (macos-15, 2/2)')]
  assert.deepEqual(sortMacJobs(jobs), { missed: [], failed: [] })
})

test('a job that never got a machine is tried again, with its system and part', () => {
  const jobs = [buildJob('macs (macos-15, 1/2)'), buildJob('macs (macos-15-intel, 2/3)', UNSTARTED)]
  assert.deepEqual(sortMacJobs(jobs), { missed: [{ os: 'macos-15-intel', part: '2/3' }], failed: [] })
})

test('a job that failed, timed out or has no result counts as failed', () => {
  for (const conclusion of ['failure', 'timed_out', null]) {
    assert.deepEqual(sortMacJobs([buildJob('macs (macos-15, 1/2)', { conclusion })]), { missed: [], failed: ['macs (macos-15, 1/2)'] })
  }
})

test('a job cancelled after it had started counts as failed, not as missed', () => {
  for (const over of [{}, { runner_name: '' }, { steps: [] }]) {
    const jobs = [buildJob('macs (macos-15, 1/2)', { conclusion: 'cancelled', ...over })]
    assert.deepEqual(sortMacJobs(jobs), { missed: [], failed: ['macs (macos-15, 1/2)'] })
  }
})

test('other jobs with similar names are ignored', () => {
  const jobs = ['mac-again (macos-15, 1/2)', 'tests (ubuntu-24.04, 1/3)', 'mac-missed'].map(name => buildJob(name, { conclusion: 'failure' }))
  assert.deepEqual(sortMacJobs(jobs), { missed: [], failed: [] })
})

test('the script writes the missed parts and passes when nothing failed', () => {
  const done = runScript(JSON.stringify({ jobs: [buildJob('macs (macos-15, 2/2)', UNSTARTED)] }))
  assert.equal(done.status, 0)
  assert.equal(done.output, 'parts=[{"os":"macos-15","part":"2/2"}]\n')
  assert.match(done.stdout, /^::warning::GitHub had no Mac for macos-15 2\/2 /m)
})

test('the script fails when a Mac test failed', () => {
  const done = runScript(JSON.stringify({ jobs: [buildJob('macs (macos-15, 1/2)', { conclusion: 'failure' })] }))
  assert.equal(done.status, 1)
  assert.equal(done.output, 'parts=[]\n')
  assert.match(done.stdout, /^::error::A Mac test failed: macs \(macos-15, 1\/2\)$/m)
})

test('the script fails when it reads no Mac job', () => {
  for (const input of ['{"jobs":[]}', JSON.stringify({ jobs: [buildJob('tests (ubuntu-24.04, 1/3)')] }), '{"message":"Not Found"}', '']) {
    const done = runScript(input)
    assert.equal(done.status, 1, `passed on ${input}`)
    assert.equal(done.output, '')
  }
})
