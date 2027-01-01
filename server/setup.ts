// @ts-nocheck
// What the office can find on this machine, and what to do about it; read only when asked for.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { areSessionsUnsure, CLAUDE } from './claude.ts'
import { areHoldersUnknown, CODEX } from './codex.ts'
import { checkChat, isShown, listChats } from './office.ts'
import { run } from './run.ts'
import { CACHE } from './paths.ts'
import { readSettingsState, settings as readChoices } from './settings.ts'
import { mask } from './text.ts'
import { version } from './version.ts'

const LIMIT = 5000
const HUNG = new Error('no answer in time')
const SETTINGS = {
  none: ['There is no settings file, which is fine.', ''], ok: ['The settings file is read.', ''],
  invalid: ['Your settings file is not valid JSON, so it is not used and every switch is off.', 'Fix the JSON in the settings file.'],
  unreadable: ['Your settings file cannot be read, so every switch is off.', 'Check the permissions of the settings file.'],
  partial: ['Part of your settings file is not understood, so it is not used. A switch in that part is off.', 'Compare the settings file with the README.'],
}

const makeRow = (id, title, state, found, fix = '') => ({ id, title, state, found, fix })
const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`
const readVersion = text => /\d+\.\d+\.\d+/.exec(String(text))?.[0] || ''
// Under the home folder it is written with ~, and elsewhere only the setting is named: a path can hold an account's name
function showFolder(folder, setting) {
  // HOME may be set with a slash at its end
  const home = path.resolve(os.homedir())
  return folder === home || folder.startsWith(home + path.sep) ? mask('~' + folder.slice(home.length)) : `the folder set in ${setting}`
}
// What a program says is used only for its version number
const probe = (program, args, limit) => new Promise(resolve => {
  run(program, args, { timeout: limit, killSignal: 'SIGKILL', windowsHide: true }, (error, out) => resolve(
    !error ? { is: 'ok', version: readVersion(out) } : { is: error.code === 'ENOENT' ? 'missing' : error.killed ? 'hung' : 'failed', version: '' }))
})

// Only the exit code is used: what login status prints can hold part of a key
const isCodexSignedOut = limit => new Promise(resolve => {
  run('codex', ['login', 'status'], { timeout: limit, killSignal: 'SIGKILL', windowsHide: true }, error => resolve(error?.code === 1))
})

function describeChats(chats) {
  const found = chats.map(checkChat), of = kind => found.filter(f => f === kind).length
  return { unreadable: of('unreadable'), text: `${count(chats.length, 'chat')} open: ${of('read')} read, ${of('unreadable')} unreadable, ${of('unasked')} with nothing asked yet.` }
}

// Past this many logs the folder is not judged, so Check setup stays quick
const MOST_LOGS = 5000
// Claude Code deletes old chats by itself, so say it while they are still there. Only file times are read
function describeOldestChat() {
  try {
    const root = path.join(CLAUDE, 'projects')
    let logs = 0, oldest = Date.now()
    const kept = oldest - 30 * 86400000
    for (const project of fs.readdirSync(root, { withFileTypes: true })) {
      if (!project.isDirectory()) continue
      for (const entry of fs.readdirSync(path.join(root, project.name), { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue
        if (++logs > MOST_LOGS) return ''
        // Claude Code's clean-up can take a log between the listing and here
        const at = fs.statSync(path.join(root, project.name, entry.name), { throwIfNoEntry: false })?.mtimeMs
        // A log older than that is kept by something else, so it says nothing of the rest
        if (at >= kept) oldest = Math.min(oldest, at)
      }
    }
    const days = Math.floor((Date.now() - oldest) / 86400000)
    return days < 23 ? '' : `One of your chats was last used ${days} days ago. Claude Code deletes a chat 30 days after its last use, unless cleanupPeriodDays in its settings says otherwise.`
  } catch { return '' }
}

function checkClaude() {
  const folder = showFolder(CLAUDE, 'CLAUDE_CONFIG_DIR'), chats = listChats().filter(s => s.tool !== 'codex')
  // Asked after the chats were listed, which is what reads the list
  const age = describeOldestChat(), isUnsure = areSessionsUnsure()
  if (!chats.length && !isUnsure) return makeRow('claude', 'Claude Code', 'off', [`${fs.existsSync(CLAUDE) ? 'No chats open' : 'Nothing found'} in ${folder}.`, age].filter(Boolean).join(' '), 'If your Claude Code folder is elsewhere, set CLAUDE_CONFIG_DIR for Paseo.')
  const { unreadable, text } = describeChats(chats), versions = [...new Set(chats.map(s => readVersion(s.version)).filter(Boolean))]
  const found = [`Reads ${folder}.`, chats.length > 0 && text, isUnsure && 'Its list of open chats cannot be fully read, so some may be missing.', versions.length && `Claude Code ${versions.join(', ')}.`, age].filter(Boolean).join(' ')
  const fix = unreadable ? 'Update AI Office. If it stays, open the chat to see it.' : isUnsure ? 'Check again in a moment. If it stays, check the permissions of that folder, or update AI Office.' : ''
  return makeRow('claude', 'Claude Code', unreadable ? 'problem' : isUnsure ? 'unknown' : 'ok', found, fix)
}

async function checkCodex(askCodex, limit) {
  const off = (found, fix) => makeRow('codex', 'Codex', 'off', found, fix)
  if (process.platform === 'win32') return off("Codex chats can't be shown on Windows yet.")
  const folder = showFolder(CODEX, 'CODEX_HOME')
  if (!fs.existsSync(CODEX)) return off(`Nothing found in ${folder}.`, 'If you use Codex and its folder is elsewhere, set CODEX_HOME for Paseo.')
  const [lsof, codex] = await Promise.all([probe('lsof', ['-v'], limit), askCodex()])
  const { unreadable, text } = describeChats(listChats().filter(s => s.tool === 'codex'))
  const command = codex.is === 'ok' ? `codex ${codex.version}`.trim() + ` is installed${codex.isSignedOut ? ', but says it is not signed in. If Codex chats fail, run codex login in a terminal' : ''}.`
    : codex.is === 'missing' ? 'The codex command was not found. That is fine: chats are read from their logs.' : 'The codex command did not say its version.'
  // Asked after the chats were listed, which is what asks lsof
  const isUnknown = lsof.is === 'hung' || lsof.is === 'failed' || areHoldersUnknown()
  const holder = lsof.is === 'missing' ? 'lsof was not found, so a chat shows only while its log was written in the last 15 minutes.'
    : isUnknown ? 'Which chats are open is not known, as lsof gave no answer.' : ''
  const state = unreadable || lsof.is === 'missing' ? 'problem' : isUnknown ? 'unknown' : 'ok'
  const fix = unreadable ? 'Update AI Office. If it stays, open the chat to see it.' : lsof.is === 'missing' ? 'Install lsof.' : isUnknown ? 'Check again in a moment. If it stays, run lsof in a terminal to see why.' : ''
  return makeRow('codex', 'Codex', state, [`Reads ${folder}.`, !isUnknown && text, holder, command].filter(Boolean).join(' '), fix)
}

async function checkReview(askCodex) {
  const say = (state, found, fix) => makeRow('review', 'Codex review', state, found, fix), { workflow, codexModel } = readChoices()
  if (!workflow) return say('problem', 'It needs the team workflow, which is off.', 'Turn on Team workflow above.')
  const codex = await askCodex()
  if (codex.is !== 'ok') return say('unknown', codex.is === 'missing' ? 'The office did not find the codex command. Your chats look for it themselves.' : 'The codex command did not say its version.')
  if (codex.isSignedOut) return say('problem', "Codex is not signed in, so it can't review.", 'Run codex login in a terminal.')
  return say('ok', `On for new Claude chats in Paseo. Model: ${mask(codexModel) || "Codex's own default"}.`)
}

async function checkPaseo(paseo, limit) {
  let timer
  try {
    const late = new Promise((_, reject) => { timer = setTimeout(reject, limit, HUNG) })
    await Promise.race([paseo.agents.list({ page: { limit: 1 } }), late])
    return makeRow('paseo', 'Paseo', 'ok', 'Paseo answers.')
  } catch (error) {
    return makeRow('paseo', 'Paseo', error === HUNG ? 'unknown' : 'problem', 'Paseo did not answer.', 'Restart Paseo.')
  } finally { clearTimeout(timer) }
}

async function checkGithub(limit) {
  const [installed, signedIn] = await Promise.all([probe('gh', ['--version'], limit), probe('gh', ['auth', 'status', '--hostname', 'github.com'], limit)])
  const say = (state, found, fix) => makeRow('github', 'GitHub', state, found, fix), gh = `gh ${installed.version}`.trim()
  if (installed.is === 'missing') return say('off', 'The GitHub CLI (gh) was not found, so pull requests are not shown.', 'Install it from cli.github.com, then run gh auth login.')
  if (installed.is === 'hung' || signedIn.is === 'hung') return say('unknown', 'gh did not answer in time.', 'Run gh auth status in a terminal.')
  if (signedIn.is !== 'ok') return say('problem', `${gh} is installed, but its sign-in check failed.`, 'Run gh auth login in a terminal.')
  return say('ok', `${gh} is installed and signed in.`)
}

function isWritable(folder) {
  try {
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
    fs.accessSync(folder, fs.constants.W_OK)
    return true
  } catch { return false }
}

function checkOffice() {
  const [settings, settingsFix] = SETTINGS[readSettingsState()], isKept = isWritable(path.dirname(CACHE))
  const hidden = listChats().filter(s => !isShown(s)).length
  const fix = settingsFix || (isKept ? '' : `Make ${showFolder(path.dirname(CACHE), 'AGENT_OFFICE_CACHE')} writable.`)
  const found = [`Version ${version}.`, settings, `Its cache folder ${isKept ? 'can' : 'cannot'} be written.`, `${count(hidden, 'chat')} hidden by the "show" setting.`].join(' ')
  return makeRow('office', 'AI Office', fix ? 'problem' : 'ok', found, fix)
}

// One row that cannot be checked must not lose the others
async function checkSafely(id, title, check) {
  try { return await check() } catch { return makeRow(id, title, 'unknown', 'This could not be checked.') }
}

async function readRows(paseo, limit) {
  // Both Codex rows share the version and sign-in questions, asked only when one of them needs them
  let asked
  const askCodex = () => asked ||= probe('codex', ['--version'], limit)
    .then(async codex => ({ ...codex, isSignedOut: codex.is === 'ok' && await isCodexSignedOut(limit) }))
  return { rows: await Promise.all([
    checkSafely('claude', 'Claude Code', checkClaude),
    checkSafely('codex', 'Codex', () => checkCodex(askCodex, limit)),
    ...(readChoices().codexReview ? [checkSafely('review', 'Codex review', () => checkReview(askCodex))] : []),
    checkSafely('paseo', 'Paseo', () => checkPaseo(paseo, limit)),
    checkSafely('github', 'GitHub', () => checkGithub(limit)),
    checkSafely('office', 'AI Office', checkOffice),
  ]) }
}

// Callers who ask while a reading runs share it, so no program is started twice
let reading = null
export function readSetup(paseo, limit = LIMIT) {
  reading ||= readRows(paseo, limit).finally(() => { reading = null })
  return reading
}
