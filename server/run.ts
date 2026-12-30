// @ts-nocheck
// The only place that starts a program, and only one of these.
import { execFile } from 'node:child_process'

export const PROGRAMS = ['gh', 'git', 'lsof', 'ps', 'codex']
// An app opened from the Dock often has a short PATH, which misses Homebrew
export const ELSEWHERE = { gh: '/opt/homebrew/bin/gh' }

export function run(program, args, options, done) {
  if (!PROGRAMS.includes(program)) throw new Error(`AI Office does not run ${program}`)
  execFile(program, args, options, (error, out, err) => {
    if (error?.code === 'ENOENT' && ELSEWHERE[program]) return void execFile(ELSEWHERE[program], args, options, done)
    done(error, out, err)
  })
}
