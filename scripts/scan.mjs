// Looks for keys and private names in the files and in the commits since BASE. It never prints what it found. node scripts/scan.mjs [project root]
// PRIVATE_NAMES holds the names, one per line or comma separated; the list must never be committed.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = process.argv[2] || fileURLToPath(new URL('..', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256e6 })

// Real keys only, at their real lengths, so the made-up ones in the tests pass
const KEYS = [
  ['an AWS access key', /\b(AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['a GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60})/],
  ['an Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{32}/],
  ['an OpenAI key', /\bsk-(proj-[A-Za-z0-9_-]{40}|[A-Za-z0-9]{40})/],
  ['a Slack token or webhook', /\bxox[abposr]-\d{6,}-[A-Za-z0-9-]{10}|\bxapp-\d-[A-Z0-9]+-\d+-[a-f0-9]{32}|hooks\.slack\.com\/services\/T[A-Z0-9]{7,}\/B[A-Z0-9]{7,}\/[A-Za-z0-9]{20}/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}/],
  ['an npm token', /\bnpm_[A-Za-z0-9]{36}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----(\s|\\[rn])*[A-Za-z0-9+/=]{40}/],
]
// The words the tests and vendors' own examples use
const FAKE = /SECRETVALUE|EXAMPLE/
const names = (process.env.PRIVATE_NAMES || '').split(/[\n,]/).map(n => n.trim()).filter(n => n && !n.startsWith('#'))
// A whole word only: a short name must not match inside a longer one
const NAMES = names.map(n => new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'))
const hide = text => NAMES.reduce((s, re) => s.replace(re, '***'), text).replace(/[\x00-\x1f]/g, '?')

const found = []
function check(text, where) {
  for (const [what, re] of KEYS) {
    const hit = [...text.matchAll(new RegExp(re, 'g'))].find(m => !FAKE.test(m[0]))
    if (hit) found.push(`${where(text.slice(0, hit.index).split('\n').length)}: ${what}`)
  }
  text.split('\n').forEach((line, i) => {
    // Lockfile hashes are random letters that can spell anything
    if (/"integrity": "sha\d+-/.test(line)) return
    NAMES.forEach((re, n) => { if (line.search(re) >= 0) found.push(`${where(i + 1)}: private name #${n + 1}`) })
  })
}

const files = git('ls-files', '-z', '-co', '--exclude-standard').split('\0').filter(Boolean)
for (const name of files) {
  check(name, () => `${hide(name)} (the file's name)`)
  if (!fs.statSync(path.join(root, name), { throwIfNoEntry: false })?.isFile()) continue
  const data = fs.readFileSync(path.join(root, name))
  if (!data.includes(0)) check(data.toString('utf8'), line => `${hide(name)}:${line}`)
}
// A key that one commit adds and the next removes is still published
const base = process.env.BASE && !/^0+$/.test(process.env.BASE) ? process.env.BASE : ''
const commits = base ? git('rev-list', `${base}..HEAD`).split('\n').filter(Boolean) : []
for (const sha of commits) {
  const where = () => `commit ${sha.slice(0, 7)}`
  check(git('log', '-1', '--format=%an <%ae>%n%cn <%ce>%n%B', sha), () => `${where()} (author or message)`)
  const added = git('show', '--format=', '--unified=0', '--no-color', '--no-ext-diff', sha).split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++ '))
  check(added.map(l => l.slice(1)).join('\n'), () => `${where()} (added lines)`)
}

if (!names.length) console.log('::notice::PRIVATE_NAMES is not set, so private names were not checked. Keys were.')
for (const hit of new Set(found)) console.log('FAIL  ' + hit)
console.log(`${found.length ? 'FAIL' : 'ok  '}  ${files.length} files and ${commits.length} commits scanned for keys${names.length ? ` and ${names.length} private names` : ''}`)
process.exit(found.length ? 1 : 0)
