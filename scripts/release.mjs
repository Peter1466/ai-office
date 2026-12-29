// When files that ship differ from BASE, the version must be higher and CHANGELOG.md must say what changed. node scripts/release.mjs [project root]
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = process.argv[2] || fileURLToPath(new URL('..', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
const read = name => fs.existsSync(path.join(root, name)) ? fs.readFileSync(path.join(root, name), 'utf8') : ''
const base = process.env.BASE || 'origin/main'
const list = text => text.split('\0').filter(Boolean)

const now = JSON.parse(read('package.json')), was = JSON.parse(git('show', `${base}:package.json`))
// package.json "files" is the list of what an install uses
const shipped = [...new Set([...now.files, ...was.files])].map(entry => new RegExp('^' + entry.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + (entry.endsWith('/') ? '' : '$')))
const from = git('merge-base', base, 'HEAD').trim()
const changed = [...list(git('diff', '--name-only', '--no-renames', '-z', from)), ...list(git('ls-files', '-o', '--exclude-standard', '-z'))].filter(name => shipped.some(re => re.test(name)))

function end(ok, message) {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${message}`)
  process.exit(ok ? 0 : 1)
}
if (!changed.length) end(true, 'no file that ships has changed')
if (process.env.SKIP_RELEASE === 'true') end(true, `${changed.length} shipped files changed, but the pull request is labelled no-release`)

console.log('Shipped files that changed:\n' + changed.slice(0, 20).map(name => '  ' + name.replace(/[\x00-\x1f]/g, '?')).join('\n'))
const HELP = 'If users will not notice this change, add the label "no-release" to the pull request.'
const VERSION = /^\d+\.\d+\.\d+$/
if (!VERSION.test(now.version)) end(false, 'The version in package.json must look like 1.2.3.')
const [a, b] = [now.version, was.version].map(v => v.split('.').map(Number)), at = a.findIndex((n, i) => n !== b[i])
if (at < 0 || a[at] < b[at]) end(false, `Raise the version in package.json: it is ${now.version} and main has ${was.version}. Then run npm run page. ${HELP}`)

const lines = read('CHANGELOG.md').split('\n'), heading = new RegExp(`^##\\s+\\[?v?${now.version.replaceAll('.', '\\.')}(?![\\d.])`)
const start = lines.findIndex(l => heading.test(l))
const body = start < 0 ? [] : lines.slice(start + 1), next = body.findIndex(l => /^##\s/.test(l))
if (!body.slice(0, next < 0 ? undefined : next).some(l => l.trim())) end(false, `Add a "## ${now.version}" section to CHANGELOG.md that says what users will notice. ${HELP}`)
end(true, `version ${was.version} -> ${now.version}, with its CHANGELOG section`)
