// @ts-nocheck
// Turns a tool call into words, and into the lines shown on a worker's screen.
import { createHash } from 'node:crypto'
import { settings } from './settings.ts'
import { base, clip, mask, screenLines, plainWords } from './text.ts'

// Turns a bare shell command into words: "cd x && W=y; go test -race ./z" reads "Running go test".
function describeCommand(command = '') {
  const isSetup = part => !part || /^(cd|export|set|echo|source|mkdir|sleep|true)\b/.test(part) || /^\w+=\S*$/.test(part)
  const part = command.split(/&&|\|\||[;\n|]/).map(p => p.trim().replace(/^[({\s]+/, '')).find(p => !isSetup(p))
  if (!part) return 'Running a command'
  const [tool, sub] = part.replace(/^(\w+=\S*\s+)+/, '').split(/\s+/), name = base(tool)
  if (/^(grep|rg|find|fd)$/.test(name)) return 'Searching the code'
  if (/^cat\s*>/.test(part)) return 'Writing files'
  if (/^(cat|sed|head|tail|less|awk|wc)$/.test(name)) return 'Reading files'
  if (/^mysql/.test(name)) return 'Querying the database'
  return `Running ${name}${/^[a-z][\w-]*$/.test(sub || '') ? ' ' + sub : ''}`
}

// Splits a script into its commands, keeping quoted text whole and handing each heredoc to the command reading it
function commandsOf(script) {
  const commands = [], heredocs = []
  let words = [], word = null, quote = '', isPiped = false, depth = 0, command = { stdin: '' }
  const add = c => { word = (word ?? '') + c }
  const endWord = () => { if (word !== null) words.push(word); word = null }
  const endCommand = (then = '') => {
    endWord()
    if (words.length) commands.push(Object.assign(command, { words, depth, from: isPiped ? commands.at(-1) : null, then }))
    else if (commands.length && then !== '\n') commands.at(-1).then += then
    isPiped = then === '|'; words = []; command = { stdin: '' }
  }
  for (let i = 0; i < script.length; i++) {
    const c = script[i], next = script[i + 1]
    if (quote) {
      if (c === quote) quote = ''
      else if (quote === '"' && c === '\\' && '"\\$`'.includes(next)) { add(next); i++ } else add(c)
    } else if (c === '"' || c === "'") { quote = c; add('') }
    else if (c === '\\') { if (next !== '\n') add(next || ''); i++ }
    else if (c === '#' && word === null) { while (i + 1 < script.length && script[i + 1] !== '\n') i++ }
    else if (c === '<' && next === '<' && script[i + 2] !== '<') {
      const tag = /^<<-?[ \t]*(['"]?)([\w-]+)\1/.exec(script.slice(i, i + 80))
      if (tag) { heredocs.push({ command, tag: tag[2] }); i += tag[0].length - 1 } else add(c)
    } else if (c === ' ' || c === '\t') endWord()
    else if (c === '\n') {
      endCommand('\n')
      for (const { command: reader, tag } of heredocs.splice(0)) {
        const end = new RegExp(`^[ \\t]*${tag}[ \\t]*$`, 'm').exec(script.slice(i + 1))
        const length = end ? end.index : script.length
        reader.stdin += script.slice(i + 1, i + 1 + length)
        i += length + (end ? end[0].length : 0)
      }
    } else if (c === '&' && (word?.endsWith('>') || next === '>')) add(c)
    else if (';&|()`'.includes(c) && !(c === '(' && word?.endsWith('$'))) {
      const isDouble = next === c && (c === '&' || c === '|')
      endCommand(isDouble ? c + c : c); if (isDouble) i++
      if (c === '(') depth++; else if (c === ')' && depth) depth--
    } else if (c === '(') { word = word.slice(0, -1) || null; endCommand(); depth++ }
    else add(c)
  }
  endCommand()
  return commands
}

const WRAPPERS = /^(env|time|timeout|nohup|sudo|exec|command|then|do|else|if|while|!|\{|xargs|\d+[smhd]?|-\S*|\w+=.*)$/
const SHELLS = /^(bash|sh|zsh|ssh|eval)$/
const LOCAL = /^(localhost|127\.0\.0\.1|::1|0\.0\.0\.0|host\.docker\.internal)$/
const CLIENT = /^(mysql|mariadb|psql|mongosh|mongo|redis-cli|python3?)$/
const WRITE = /^[\s(]*(insert\s+((low_priority|delayed|ignore)\s+)*into|update\s+[\w.`]+\s+(((as\s+)?\w+\s+)?set|((as\s+)?\w+\s+)?((inner|left|right|cross)\s+(outer\s+)?)?join\b[\s\S]*?\bset)|delete\s+([\w.`]+(\.\*)?(\s*,\s*[\w.`]+(\.\*)?)*\s+)?from|replace\s+into|alter\s+table|drop\s+(table|index|database|view)|truncate\s+(table\s+)?[\w.`]|create\s+(or\s+replace\s+)?(table|index|unique|view)|rename\s+table|load\s+(data|xml))\b/i
// A guess from the text: a statement that starts with a writing verb, so SHOW, EXPLAIN and DESCRIBE never count
const isWriting = sql => sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ').replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, "''").split(';').some(s => WRITE.test(s))

const valueAfter = (args, short, long) => {
  for (let i = 0; i < args.length; i++) {
    if (new RegExp(`^-[a-zA-Z]*${short}$`).test(args[i]) || args[i] === long) return args[i + 1] || ''
    if (args[i].startsWith(long + '=')) return args[i].slice(long.length + 1)
    if (args[i].startsWith('-' + short)) return args[i].slice(2)
  }
  return ''
}

// Words that only carry another command
const RUNNERS = /^(!|\{|if|while|until|env|time|nice|sudo|command|exec|then|do|else|npx|bunx|timeout|nohup|\d+[smhd]?|-\S*|\w+=.*)$/
// Their options that take the next word too
const VALUED = { env: /^(-u|--unset)$/, timeout: /^(-s|--signal|-k|--kill-after)$/ }
const LEADS = { uv: 'run', poetry: 'run', pipenv: 'run', bundle: 'exec', pnpm: 'exec', yarn: 'dlx' }
function unwrap(words) {
  let i = 0, runner = ''
  while (i < words.length) {
    if (VALUED[runner]?.test(words[i])) i += 2
    else if (RUNNERS.test(words[i])) { if (Object.hasOwn(VALUED, words[i])) runner = words[i]; i++ }
    else if (LEADS[words[i]] && LEADS[words[i]] === words[i + 1]) i += 2
    else if (/^python3?$/.test(base(words[i])) && words[i + 1] === '-m') i += 2
    else break
  }
  const rest = words.slice(i), redirect = rest.findIndex(w => /^(\d*>|&>|<)/.test(w))
  return redirect < 0 ? rest : rest.slice(0, redirect)
}
const SCRIPT = /^(test|tests|build|lint|typecheck|type-check|check|tsc|compile|verify|vet|ci)([:_.-].*)?$/
const has = (args, ...names) => names.includes(args.find(a => !a.startsWith('-')))
const TOOLS = {
  go: a => has(a, 'test', 'vet', 'build'), 'golangci-lint': a => has(a, 'run'), staticcheck: () => true,
  jest: () => true, vitest: () => true, mocha: () => true, tsc: () => true, eslint: () => true, biome: a => has(a, 'check', 'lint', 'ci'),
  prettier: a => a.includes('--check'), playwright: a => has(a, 'test'), cypress: a => has(a, 'run'), node: a => a.includes('--test'),
  pytest: () => true, unittest: () => true, mypy: () => true, pyright: () => true, ruff: a => has(a, 'check'), flake8: () => true, pylint: () => true, tox: () => true, nox: () => true,
  cargo: a => has(a, 'test', 'build', 'check', 'clippy', 'nextest'), rspec: () => true, rake: a => has(a, 'test', 'spec'), phpunit: () => true, phpstan: () => true, psalm: () => true,
  composer: a => has(a, 'test'), mvn: a => a.some(x => /^(test|verify|compile|package)$/.test(x)), gradle: a => a.some(x => /(^|:)(test|build|check|lint)$/.test(x)),
  sbt: a => a.some(x => /(^|[/:\s])(test|testOnly|testQuick|compile)(\s|$)/.test(x)),
  gradlew: a => TOOLS.gradle(a), dotnet: a => has(a, 'test', 'build'), swift: a => has(a, 'test', 'build'), xcodebuild: a => a.some(x => x === 'test' || x === 'build'),
  deno: a => has(a, 'test', 'check', 'lint'), flutter: a => has(a, 'test', 'analyze'), dart: a => has(a, 'test', 'analyze'), mix: a => has(a, 'test', 'compile'),
  ctest: () => true, cmake: a => a.includes('--build'), terraform: a => has(a, 'validate'), shellcheck: () => true,
  make: a => a.some(x => SCRIPT.test(x)), just: a => a.some(x => SCRIPT.test(x)),
}
function packageScript(name, args) {
  let i = 0
  while (args[i]?.startsWith('-')) i += /^(--filter|--prefix|--workspace|--cwd|-F|-C|-w)$/.test(args[i]) ? 2 : 1
  const at = /^(run|run-script)$/.test(args[i] || '') ? i + 1 : i
  // "npm ci" installs, "yarn ci" runs a script
  return (SCRIPT.test(args[at] || '') && !(at === i && args[at] === 'ci' && name !== 'yarn')) || (at === i && !!TOOLS[args[i]]?.(args.slice(i + 1)))
}
// Asking a tool about itself, or only listing what it would do, checks nothing
const ONLY_TELLS = /^--?(help|version|list|list-tests|listTests|dry-run|collect-only|showConfig|init)(=.*)?$/

const MAKE_ONLY_TELLS = /^(-[a-zA-Z]*[nq][a-zA-Z]*|--just-print|--recon|--question)$/

// Whether one command tests, builds, type-checks or lints; "extra" names a project's own scripts
export function isCheck(words, extra = []) {
  const [head = '', ...args] = unwrap(words), name = base(head)
  if (!head || args.some(a => ONLY_TELLS.test(a)) || (name === 'tsc' && args.includes('-v'))) return false
  if (/^(make|just)$/.test(name) && args.some(a => MAKE_ONLY_TELLS.test(a))) return false
  const script = /^(node|python3?|bash|sh|zsh|ruby|php)$/.test(name) ? args.find(a => !a.startsWith('-')) || '' : head
  const line = [head, ...args].join(' ')
  if (extra.some(e => e && (line === e || line.startsWith(e + ' ') || script.endsWith(e)))) return true
  return /^(npm|pnpm|yarn|bun)$/.test(name) ? packageScript(name, args) : !!TOOLS[name]?.(args)
}

export const SOURCE = /\.(go|ts|tsx|js|jsx|mjs|cjs|py|rs|java|kt|scala|cs|rb|php|sql|c|h|cc|cpp|swift|proto|sh|vue|svelte|css|scss)$/
export const EXTENSION = /\.[A-Za-z0-9]{1,8}$/
const CODE_WRITES = {
  python: /\bwrite(_text|_bytes|lines)?\s*\(|\bopen\([^)\n]*,\s*(mode\s*=\s*)?['"][wax]b?\+?['"]|\bshutil\.(copy\w*|move)\(|\bos\.(rename|replace|remove)\(/,
  node: /\b(writeFile|appendFile|copyFile|rename)(Sync)?\(|\bcreateWriteStream\(/,
}
// Commands that rewrite the files they are given, by the options that make them do so
const REWRITERS = {
  prettier: a => a.some(x => x === '--write' || x === '-w'), eslint: a => a.includes('--fix'), biome: a => a.some(x => /^--(write|fix|apply)/.test(x)),
  'golangci-lint': a => a.includes('--fix'), gofmt: a => a.includes('-w'), goimports: a => a.includes('-w'), gofumpt: a => a.includes('-w'),
  ruff: a => a.includes('--fix') || (has(a, 'format') && !a.some(x => /^--(check|diff)$/.test(x))),
  black: a => !a.some(x => /^--(check|diff)$/.test(x)), isort: a => !a.some(x => /^--(check|check-only|diff)$/.test(x)), rustfmt: a => !a.includes('--check'),
  cargo: a => (has(a, 'fmt') && !a.includes('--check')) || a.includes('--fix'), go: a => has(a, 'fmt', 'generate'),
  dart: a => has(a, 'format'), swiftformat: a => !a.includes('--lint'),
  make: a => a.some(x => /^(fmt|format|fix|lint-fix)$/.test(x)), just: a => REWRITERS.make(a),
}
const isRewritingScript = args => args.includes('--fix') || args.includes('--write') || args.some(a => /^(format|fmt|fix|lint:fix|format:write)$/.test(a))

// The files a git command rewrites; an empty name stands for files it does not spell out
function listGitWrites(args, wanted) {
  let i = 0
  while (args[i]?.startsWith('-')) i += args[i] === '-C' || args[i] === '-c' ? 2 : 1
  const sub = args[i], rest = args.slice(i + 1)
  if (!/^(checkout|switch|restore|stash|apply|am|revert|reset|pull|merge|rebase|cherry-pick)$/.test(sub || '')) return []
  if (sub === 'stash' && /^(list|show)$/.test(rest[0] || '')) return []
  if (sub === 'reset' && !rest.some(a => a === '--hard' || a === '--merge')) return []
  if (sub === 'apply' && rest.some(a => /^--(check|stat|numstat|cached)$/.test(a))) return []
  if (sub === 'restore' && rest.includes('--staged') && !rest.includes('--worktree')) return []
  // A new branch at the current commit leaves every file as it was
  if ((sub === 'checkout' || sub === 'switch') && /^(-b|-B|-c)$/.test(rest[0] || '') && rest.length === 2) return []
  const paths = rest.includes('--') ? rest.slice(rest.indexOf('--') + 1) : []
  return paths.length && paths.every(p => EXTENSION.test(p)) ? paths.filter(p => wanted.test(p)) : ['']
}
// The code files one command writes, by name where it spells them out, else an empty name
function listWrites({ words, stdin }, wanted = SOURCE) {
  const redirected = words.flatMap((w, i) => {
    const to = /^(\d*|&)>>?\|?(.*)$/.exec(w)
    const file = to && (to[2] || words[i + 1] || '')
    return file && wanted.test(file) ? [file] : []
  })
  const [head = '', ...args] = unwrap(words), name = base(head), plain = args.filter(a => !a.startsWith('-')), code = plain.filter(a => wanted.test(a))
  const named = () => (code.length ? code : [''])
  const writes = list => [...redirected, ...list]
  if (name === 'xargs') return writes(listWrites({ words: args, stdin: '' }, wanted).length ? [''] : [])
  if (name === 'find') { const at = args.findIndex(a => a === '-exec' || a === '-execdir'); return writes(at >= 0 && listWrites({ words: args.slice(at + 1), stdin: '' }, wanted).length ? [''] : []) }
  if (SHELLS.test(name) && name !== 'ssh') return writes(commandsOf(args[args.indexOf('-c') + 1] && args.includes('-c') ? args[args.indexOf('-c') + 1] : stdin).flatMap(c => listWrites(c, wanted)))
  if (name === 'patch') return writes([''])
  if (/^(sed|perl)$/.test(name) && args.some(a => /^-\w*i|^--in-place/.test(a))) return writes(code.length || !EXTENSION.test(plain.at(-1) || '') ? named() : [])
  if (name === 'tee' || name === 'truncate') return writes(code)
  if (name === 'dd') return writes(args.filter(a => a.startsWith('of=') && wanted.test(a)).map(a => a.slice(3)))
  if (name === 'ln') return writes(args.some(a => /^-\w*f/.test(a)) && wanted.test(plain.at(-1) || '') ? [plain.at(-1)] : [])
  if (name === 'rm' || name === 'mv') return writes(code)
  if (name === 'cp') {
    const to = plain.at(-1) || ''
    if (wanted.test(to)) return writes([to])
    return writes(/(\/|^\.\.?)$/.test(to) ? code.map(c => `${to.replace(/\/$/, '')}/${base(c)}`) : [])
  }
  if (name === 'git') return writes(listGitWrites(args, wanted))
  const language = /^python3?$/.test(name) ? 'python' : name === 'node' ? 'node' : ''
  if (language) {
    const flag = args.findIndex(a => a === '-c' || a === '-e'), program = flag >= 0 ? args[flag + 1] || '' : stdin
    if (CODE_WRITES[language].test(program)) {
      const spelled = [...program.matchAll(/['"`]([^'"`\s]+\.[A-Za-z0-9]{1,8}|\/(?:private\/)?tmp\/[^'"`\s]*)['"`]/g)].map(m => m[1])
      const inside = spelled.filter(f => wanted.test(f))
      if (inside.length || spelled.length) return writes(inside)
      // A program that names no file of its own writes the ones it is handed
      const handed = /\bsys\.argv|process\.argv/.test(program) ? plain.filter(a => a !== '-' && a !== program) : []
      return writes(handed.length ? handed.filter(a => !EXTENSION.test(a) || wanted.test(a)) : [''])
    }
  }
  if (/^(npm|pnpm|yarn|bun)$/.test(name)) return writes(isRewritingScript(args) ? [''] : [])
  return writes(REWRITERS[name]?.(args) ? (code.length || !plain.some(p => EXTENSION.test(p) && !p.includes('...')) ? named() : []) : [])
}
// Commands known to leave the project's files as they are
const READERS = /^(echo|printf|tail|head|grep|rg|cat|wc|exit|return|true|false|ls|sort|uniq|cut|tr|jq|awk|diff|cmp|test|\[|\[\[|pwd|date|sleep|which|stat|du|df|cd|export|set|unset|read|fi|done|esac|sed|tee|\})$/
function canWrite(command) {
  if (listWrites(command).length) return true
  const [head = '', ...args] = unwrap(command.words), name = base(head)
  if (!head || READERS.test(name)) return false
  if (name === 'find') return args.some(a => /^-(exec|execdir|delete)$/.test(a))
  if (name === 'git') return !/^(status|log|diff|show|add|commit|push|fetch|rev-parse|blame|ls-files|branch)$/.test(args.find(a => !a.startsWith('-')) || '')
  return true
}
// Follows "cd" and assignments: null is the chat's own folder, empty is a folder the script does not spell out
function followFolder(command, at) {
  const { words, depth } = command
  // A "cd" in brackets ends with them
  for (; at.closing && at.outer.length; at.closing--) at.folder = at.outer.pop()
  while (at.outer.length < depth) at.outer.push(at.folder)
  at.closing = countClosed(command)
  for (const w of words) {
    const eq = /^(\w+)=(.+)$/s.exec(w)
    if (eq) at.vars[eq[1]] = at.expand(eq[2])
  }
  if (words[0] === 'cd' && words[1]) { const to = at.expand(words[1]); at.folder = to.includes('$') ? '' : /^[/~]/.test(to) || at.folder === null ? to : at.folder && `${at.folder}/${to}` }
}
function startFolder() {
  const vars = {}
  return { folder: null, outer: [], closing: 0, vars, expand: w => w.replace(/\$\{?(\w+)\}?/g, (all, name) => vars[name] ?? all) }
}
const SECRET_NAME = /pass|pwd|token|secret|key|auth|credential|dsn/i
// What a quoted word may still hide once its quotes are gone
const UNSURE = /@|:\/\/|bearer|\s-p|pass|pwd|token|secret|key|auth|credential/i
function hideWord(word, before = '') {
  if (before.startsWith('-') && !before.includes('=') && SECRET_NAME.test(before) && !word.startsWith('-')) return '•••'
  const eq = word.indexOf('=')
  return eq >= 0 && (/[\s;'"]/.test(word) || SECRET_NAME.test(word.slice(0, eq))) ? word.slice(0, eq + 1) + '•••' : word
}
// The command as it may be shown; when a word cannot be masked for sure, only the program and subcommand are
function showCheck(words) {
  const shown = words.map((word, i) => hideWord(word, words[i - 1]))
  if (shown.some(w => /\s/.test(w) && UNSURE.test(w))) return words.slice(0, /^[\w:.-]+$/.test(words[1] || '') ? 2 : 1).join(' ')
  return shown.map(w => /\s/.test(w) ? `"${w.replace(/"/g, '\\"')}"` : w).join(' ')
}
// The name of a check in a sentence: the program and what it was told to do
function nameCheck(words) {
  const [head, ...args] = showCheck(words).split(' '), script = /^(node|python3?|bash|sh|zsh|ruby|php)$/.test(base(head)) && !args.includes('--test') && args.find(a => !a.startsWith('-'))
  if (script) return base(script)
  const isWord = a => /^[a-z][\w:-]*$/i.test(a || ''), count = args[0] === '--test' ? 1 : !isWord(args[0]) ? 0 : args[0] === 'run' && isWord(args[1]) ? 2 : 1
  return [base(head), ...args.slice(0, count)].join(' ')
}
const findChecks = (commands, extra) => commands.map((c, i) => (isCheck(c.words, extra) ? i : -1)).filter(i => i >= 0)

// The commands of a script; one that ends in "bash -c '...'" is read as what is inside
function unfoldShell(script) {
  const commands = commandsOf(script), last = commands.at(-1), [head = '', ...args] = last ? unwrap(last.words) : []
  const at = args.findIndex(a => /^-[a-z]*c$/.test(a)), options = args.slice(0, at)
  if (!/^(bash|sh|zsh)$/.test(base(head)) || at < 0 || !options.every((a, i) => /^[-+]/.test(a) || /^[-+]\w*o$/.test(options[i - 1]))) return commands
  if (last.words.includes('!') || isAfterOr(commands, commands.length - 1)) return commands
  const inner = commandsOf(args[at + 1] || '')
  if (!inner.length) return commands
  inner.at(-1).then += last.then
  // The inner shell starts with settings of its own
  const sets = { words: ['set', options.some((a, i) => a === 'pipefail' && /^-\w*o$/.test(options[i - 1])) ? '-o' : '+o', 'pipefail'], stdin: '', depth: last.depth, from: null, then: '&&' }
  return [...commands.slice(0, -1), sets, ...inner.map(c => ({ ...c, depth: c.depth + last.depth }))]
}
// The brackets a command ends, without a pair of its own or a pattern of "case"
function countClosed({ then, depth }) {
  let opened = 0, closed = 0
  for (const c of then) if (c === '(') opened++; else if (c === ')') { if (opened) opened--; else closed++ }
  return Math.min(closed, depth)
}
const isAfterOr = (commands, i) => /^\)*\|\|/.test(commands[i - 1]?.then || '')
// Which commands run with "set -o pipefail" on, where a pipe no longer hides a failure
function findPipefail(commands) {
  let isOn = false, since = 0
  return commands.map((command, i) => {
    const { words, depth } = command
    const at = words[0] === 'set' ? words.indexOf('pipefail') : -1
    if (at > 0 && /^[-+]\w*o$/.test(words[at - 1])) { isOn = words[at - 1][0] === '-' && !isAfterOr(commands, i); since = depth }
    const was = isOn
    // One set in brackets ends with them
    if (depth - countClosed(command) < since) isOn = false
    return was
  })
}
const CLOSERS = { if: 'fi', for: 'done', while: 'done', until: 'done', case: 'esac' }
// Which commands may not have run, or run more than once, or whose answer is turned around
function findConditional(commands) {
  const open = []
  return commands.map(({ words, depth, then }, i) => {
    const isElse = isAfterOr(commands, i), hasOpened = (commands[i - 1]?.then || '').includes('(')
    while (open.length && depth < open.at(-1).depth) open.pop()
    if (open.at(-1)?.end === words[0]) open.pop()
    if (isElse && hasOpened) open.push({ depth })
    for (const w of words) {
      if (CLOSERS[w]) open.push({ end: CLOSERS[w], depth })
      else if (w === '{') { if (isElse) open.push({ end: '}', depth }) } else if (!/^(do|then|else|!)$/.test(w)) break
    }
    // "! (" stands alone, before what it turns around
    if (words.at(-1) === '!' && then.startsWith('(')) open.push({ depth: depth + 1 })
    return open.length > 0 || (isElse && !hasOpened) || words.includes('!')
  })
}
// A script that may stop early with success never got to its check
function canStopEarly({ words }, i, commands) {
  const [head, code = '$?'] = unwrap(words)
  // After "||" the last status is a failure
  return head === 'exit' && !/^[1-9]/.test(code) && !(code === '$?' && isAfterOr(commands, i))
}
const isCiLook = ([head, ...args]) => base(head) === 'gh' && /^(pr checks|run (view|watch|list))\b|^pr view .*statusCheckRollup/.test(args.join(' '))

// What a script may write, and whether any of it comes after its last check
export function readWrites(script = '', extra = [], wanted = SOURCE) {
  const commands = unfoldShell(script), last = findChecks(commands, extra).at(-1) ?? -1, at = startFolder(), writes = []
  commands.forEach((command, i) => {
    followFolder(command, at)
    const [head = '', flag, dir] = unwrap(command.words), folder = base(head) === 'git' && flag === '-C' ? at.expand(dir || '') : at.folder
    for (const file of listWrites(command, wanted)) writes.push({ folder, file: at.expand(file), isAfter: i > last })
  })
  return { writes, isCiLook: commands.some(c => isCiLook(unwrap(c.words))), hasCheck: last >= 0, canWriteAfter: last >= 0 && commands.slice(last + 1).some(canWrite) }
}

// The last check a script runs, and what its exit status can be trusted to say about it
export function checkOf(script = '', extra = []) {
  const commands = unfoldShell(script)
  const found = findChecks(commands, extra)
  if (!found.length) return null
  const hasPipefail = findPipefail(commands), isConditional = findConditional(commands), before = commands.slice(0, found[0])
  const isLooping = found.some(i => isConditional[i]) || before.some(canStopEarly)
  const last = commands.length - 1, isEnd = then => /^[;\n)}]*$/.test(then)
  const carries = (c, i) => (i === last ? isEnd(c.then) : c.then === '&&' || (hasPipefail[i] && c.then === '|'))
  const hidingAt = commands.findIndex((c, i) => i >= found[0] && !carries(c, i)), hiding = commands[hidingAt]?.then || ''
  // These two never fail on their own, so a failure through them is the check's
  const isPassedOn = commands.slice(found.at(-1)).every((c, i) => carries(c, found.at(-1) + i) && c.then !== '&&' && (!i || (/^(tail|cat)$/.test(base(c.words[0])) && before.every(b => /^(cd|set|unset|export|\w+=.*)$/.test(b.words[0])))))
  // A sentence names one culprit only when it is surely that one
  const isHiddenHere = found.includes(hidingAt) && !/\$\?|pipestatus|\bexit\b/i.test(script)
  const hiddenBy = isHiddenHere && /(^|[^|])\|([^|]|$)/.test(hiding) ? 'pipe' : isLooping ? 'loop' : hidingAt < 0 ? '' : hiding === '&' && hidingAt === last ? 'background' : isHiddenHere && /^(;|\n|\|\|)/.test(hiding) ? 'after' : 'script'
  const at = startFolder()
  for (const command of commands.slice(0, found.at(-1) + 1)) followFolder(command, at)
  // Any of them may be the one that failed, so all are named
  const run = found.map(i => unwrap(commands[i].words))
  const label = [...new Set(run.map(showCheck))].join(', ')
  return {
    folder: at.folder,
    // Tells one check from another without keeping what its arguments hold
    id: createHash('sha1').update(JSON.stringify([...new Set(run.map(words => JSON.stringify(words)))])).digest('hex'),
    // A failure on files the same script rewrote is usually a test being tried against broken code
    isTried: commands.some(c => listWrites(c).length),
    command: clip(mask(label), 80),
    // Success of the whole script means every check in it succeeded
    isPassShown: !isLooping && hidingAt < 0,
    // Failure of the whole script means a check failed: the script ends on one
    isFailShown: !isLooping && isPassedOn,
    what: clip(mask([...new Set(run.filter((_, i) => !isHiddenHere || found[i] <= hidingAt).map(nameCheck))].join(', ')), 40),
    // What keeps the exit status from being the check's
    hiddenBy,
  }
}

const FAILURES = [
  /^[ \t]*--- FAIL:/m, /^FAIL(\s|$)/m, /^(# |ℹ )fail [1-9]/m, /^not ok \d/m, /\b[1-9]\d* (tests? |specs? |suites? )?(failed|failing)\b/i,
  /\berror TS\d+\b/, /^✖ [1-9]\d* problems?/m, /^BUILD FAIL(ED|URE)/m, /^npm (ERR!|error) /m, /^make(\[\d+\])?: \*\*\*/m, /^FAILED /m,
  /^error(\[E\d+\])?: (could not compile|aborting)/m, /^\S+\.go:\d+:\d+: /m,
]
const RAN_NOTHING = /\[no tests to run\]|\bno tests? (found|ran|collected)\b|\bNo tests (to run for|were executed)\b|^(# |ℹ )tests 0$/im
export const hasFailure = output => FAILURES.some(re => re.test(output))
export const ranNothing = output => RAN_NOTHING.test(output)

const MONGO_WRITE = /\.(insert|insertOne|insertMany|update|updateOne|updateMany|replaceOne|deleteOne|deleteMany|remove|drop|dropDatabase|createIndex|createCollection|renameCollection|bulkWrite|findOneAndUpdate|findOneAndReplace|findOneAndDelete)\s*\(|\$(out|merge)\b/
const REDIS_WRITE = /^(set|setex|setnx|mset|del|unlink|expire|persist|rename|incr|incrby|decr|decrby|append|hset|hmset|hdel|lpush|rpush|lpop|rpop|sadd|srem|zadd|zrem|xadd|flushall|flushdb|restore)$/i
const REDIS_VALUED = /^-(h|p|a|n|u|r|i)$|^--(user|pass)$/
// Both clients go to the local server unless told otherwise
function readStoreCall(name, args, stdin) {
  if (name === 'redis-cli') {
    let i = 0
    while (args[i]?.startsWith('-')) i += REDIS_VALUED.test(args[i]) ? 2 : 1
    return { host: valueAfter(args, 'h', '--host') || valueAfter(args, 'u', '--uri'), isWrite: REDIS_WRITE.test(args[i] || ''), isLocalByDefault: true }
  }
  const host = args.find(a => /^mongodb(\+srv)?:\/\//.test(a)) || valueAfter(args, 'h', '--host')
  return { host, isWrite: MONGO_WRITE.test(valueAfter(args, 'e', '--eval') + '\n' + stdin), isLocalByDefault: true }
}

// Every database call a script makes, each with its own host and its own SQL
function callsOf(script, vars = {}, depth = 0) {
  const calls = [], files = {}, functions = {}
  const expand = w => w.replace(/\$\{?(\w+)\}?/g, (all, name) => vars[name] ?? all)
  for (const command of commandsOf(script)) {
    let words = command.words.map(expand)
    const out = words.indexOf('>'), isCat = base(words[0]) === 'cat'
    if (isCat && out > 0 && command.stdin) files[words[out + 1]] = command.stdin
    // A shell function wrapping the client gets its SQL where it is called
    const shell = functions[words[0]]
    if (shell) calls.push({ host: shell.host, isWrite: words.slice(1).some(isWriting) })
    if (words.every((w, i) => /^\w+=/.test(w) || (i === 0 && w === 'export'))) {
      for (const w of words) { const at = w.indexOf('='); if (at > 0) vars[w.slice(0, at)] = w.slice(at + 1) }
    }
    if (depth < 3) for (const [i, w] of words.entries()) {
      const inner = /\$\(([\s\S]*)\)/.exec(w)?.[1] || (i && words.slice(0, i).some(x => SHELLS.test(base(x))) && /\b(mysql|psql)\b/.test(w) && /\s/.test(w) && w)
      if (inner) calls.push(...callsOf(inner, vars, depth + 1))
    }
    // A variable holding "mysql -h ..." is the command itself
    words = words.flatMap((w, i) => i === 0 && command.words[0].startsWith('$') ? w.split(/\s+/) : [w])
    const at = words.findIndex(w => CLIENT.test(base(w)) || /^\$\([\s\S]*\bmysql\b[\s\S]*\)$/.test(w))
    // "docker exec name mysql" runs the client too; "command -v mysql" only looks for it
    if (at < 0 || words[at - 1] === '-v' || !(/^(docker|kubectl)$/.test(words[0]) || words.slice(0, at).every(w => WRAPPERS.test(w)))) continue
    const name = words[at].startsWith('$') ? 'mysql' : base(words[at]), args = words.slice(at + 1), env = Object.fromEntries(words.slice(0, at).filter(w => /^\w+=/.test(w)).map(w => w.split('=')))
    if (name.startsWith('python')) {
      const code = command.stdin || valueAfter(args, 'c', '--command')
      if (!/(pymysql|connector)\.connect\(/.test(code)) continue
      const sql = [...code.matchAll(/("{3}|'{3})([\s\S]*?)\1|"((?:\\.|[^"\\\n])*)"|'((?:\\.|[^'\\\n])*)'/g)].map(m => m[2] ?? m[3] ?? m[4])
      const host = /[\w.-]{1,200}\.rds\.amazonaws\.com/.exec(code)?.[0] || /\bhost\s*=\s*['"]([\w.-]+)['"]/.exec(code)?.[1] || ''
      calls.push({ host, isWrite: sql.some(isWriting) })
      continue
    }
    if (/^(mongo|mongosh|redis-cli)$/.test(name)) { calls.push(readStoreCall(name, args, command.stdin)); continue }
    const isPg = name === 'psql', from = command.from
    const piped = from ? /^(echo|printf)$/.test(base(from.words[0])) ? from.words.slice(1).map(expand).join(' ') : from.stdin : ''
    const sql = [isPg ? valueAfter(args, 'c', '--command') : valueAfter(args, 'e', '--execute'), command.stdin, piped, files[args[args.indexOf('<') + 1]] || '']
    const host = valueAfter(args, 'h', '--host') || args.find(a => a.includes('://')) || env.MYSQL_HOST || env.PGHOST || vars.MYSQL_HOST || vars.PGHOST || ''
    // A connection string held in a variable the script never sets could point anywhere
    calls.push({ host, isWrite: sql.some(isWriting), isUnresolved: !host && args.some(a => /^\$\{?\w*(URL|URI|DSN)\b/.test(a)) })
    const wrapper = new RegExp(`\\b(\\w{1,80})\\s{0,20}\\(\\)\\s{0,20}\\{[^}]{0,2000}\\b${name}\\b`).exec(script)?.[1]
    if (wrapper && args.some(a => /^\$[@*1]/.test(a))) functions[wrapper] = { host }
  }
  return calls
}

const PROD_WORDS = /^(prod|production|live)$/i, STAGING_WORDS = /^(staging|stage|stg|dev|test|qa|uat|sandbox)$/i
// The host of a connection URL, or the text itself when it is a bare host
const hostOf = text => String(text).replace(/^[a-z+]+:\/\//i, '').replace(/^[^/@]*@/, '').replace(/[/:?].*$/, '')

// What the settings, then the host's own name, say about it; a host that says nothing gives nothing
function kindOf(address) {
  const { production, staging } = settings().databases, text = address.toLowerCase()
  const isNamed = list => list.some(w => w && text.includes(w.toLowerCase()))
  if (isNamed(staging)) return 'staging'
  if (isNamed(production)) return 'prod'
  const parts = hostOf(address).split(/[.\-_]/)
  return parts.some(p => PROD_WORDS.test(p)) ? 'prod' : parts.some(p => STAGING_WORDS.test(p)) ? 'staging' : null
}
// Which shared database a shell command talks to; a local or unknown one stays at the desk.
export function databaseOf(script = '', description = '') {
  if (!/mysql|psql|mariadb|connect\(|mongo|redis-cli/.test(script)) return null
  const bySaying = /\b(prod|production|live) (db|database)\b/i.test(description) ? 'prod' : /\bstaging\b/i.test(description) ? 'staging' : null
  // A host this cannot read (set by a file, say) is taken from the script only when the script names one kind
  const named = new Set((script.match(/[\w.-]{1,200}\.rds\.amazonaws\.com/g) || []).map(kindOf).filter(Boolean))
  const unread = bySaying || (named.size === 1 ? [...named][0] : null)
  const calls = callsOf(script).map(c => {
    if (c.isUnresolved || LOCAL.test(hostOf(c.host))) return { ...c, kind: null }
    const isReadable = c.host && !c.host.includes('$')
    return { ...c, kind: isReadable ? kindOf(c.host) || bySaying : c.isLocalByDefault ? null : unread }
  }).filter(c => c.kind)
  if (!calls.length) return null
  const kind = calls.some(c => c.kind === 'prod') ? 'prod' : 'staging'
  return { kind, isWrite: calls.some(c => c.kind === kind && c.isWrite) }
}

// The script's words without quotes, so a command split by them still reads as one
export const spellOut = script => commandsOf(script).map(c => c.words.join(' ')).join('\n')

const DATABASE = /(?<![\w.-])(mysql\w*|mariadb[\w-]*|psql|pg_\w+|mongo\w*|redis-cli|sqlcmd|sqlplus|clickhouse[\w-]*|cqlsh)(?![\w.-])/gi
const DATABASE_URL = /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|jdbc:\w+):\/\/[^\s"']*/gi
// A database reached from another machine, by code, or by an address the script does not spell out
const UNTOLD = /\bconnect\(|\$\{?\w*(DATABASE|DB|MYSQL|PG|POSTGRES|MONGO|REDIS)\w*|\$\{?\w*(DSN|_URI)\b/i
const isSafeHost = host => !!host && !host.includes('$') && (LOCAL.test(hostOf(host)) || kindOf(host) === 'staging')
// Whether a command may touch a production database, reading included; everything not surely elsewhere counts
export function canReachProduction(script) {
  const isNamed = word => settings().databases.production.some(w => w && word.toLowerCase().includes(w.toLowerCase()))
  if (script.split(/[\s"'=,;]+/).some(word => isNamed(word) && !isSafeHost(word))) return true
  const hosts = [...script.matchAll(DATABASE_URL), ...script.matchAll(/[\w.-]{1,200}\.rds\.amazonaws\.com/g)].map(m => m[0])
  if (UNTOLD.test(script) || !hosts.every(isSafeHost)) return true
  const named = [...script.matchAll(DATABASE)]
  if (!named.length) return false
  const calls = callsOf(script)
  return /\b(ssh|kubectl)\b/.test(script) || calls.length < named.length || calls.some(c => !isSafeHost(c.host))
}

export function describeTool(name, input = {}) {
  const at = (kind, text) => ({ kind, text: clip(mask(text)) })
  switch (name) {
    case 'Bash': {
      const does = describeCommand(input.command), db = databaseOf(input.command, input.description)
      if (db) return { ...at(db.kind, input.description || `Querying the ${db.kind} database`), isWrite: db.isWrite }
      return at(/^(Searching|Reading)/.test(does) ? 'read' : 'terminal', input.description || does)
    }
    case 'Read': return at('read', `Reading ${base(input.file_path)}`)
    case 'Edit': case 'NotebookEdit': return at('code', `Editing ${base(input.file_path || input.notebook_path)}`)
    case 'Write': return at('code', `Writing ${base(input.file_path)}`)
    case 'Grep': case 'Glob': return at('read', `Searching for ${input.pattern || 'files'}`)
    case 'Agent': case 'Task': return at('team', `Briefing a teammate: ${input.description || 'new task'}`)
    case 'SendMessage': return at('team', 'Messaging a teammate')
    case 'SubagentHandback': return at('team', 'Handing in the report')
    case 'AskUserQuestion': return { ...at('ask', plainWords(input.questions?.[0]?.question) || 'Has a question for you'), asks: true }
    case 'ExitPlanMode': return { ...at('ask', 'Waiting for plan approval'), asks: true }
    case 'WebSearch': return at('web', `Searching the web: ${input.query || ''}`)
    case 'WebFetch': return at('web', `Reading ${input.url || 'a web page'}`)
    case 'Skill': return at('read', `Following the ${input.skill || ''} playbook`)
    case 'ToolSearch': return at('read', 'Looking for the right tool')
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name)
  if (mcp) {
    const server = mcp[1].replace(/^claude_ai_|^plugin_/, '').replace(/_/g, ' ')
    return at('web', `${server}: ${mcp[2].replace(/_/g, ' ')}`)
  }
  return at('terminal', name)
}

// The part of a tool call worth putting on the worker's screen.
export function peekAt(name, input = {}) {
  const at = (title, lines = []) => ({ title: clip(mask(title), 80), lines, out: [] })
  switch (name) {
    case 'Bash': return { ...at(input.description || 'Terminal', screenLines(String(input.command ?? '').split('\n').map(l => l.replace(/^\s*cd [^&;|]+(&&|;)?\s*/, '')).join('\n'), 8)), isShell: true }
    case 'Edit': return at(base(input.file_path), [...screenLines(input.old_string, 3).map(l => '-' + l), ...screenLines(input.new_string, 9).map(l => '+' + l)])
    case 'Write': return at(base(input.file_path), screenLines(input.content, 9).map(l => '+' + l))
    case 'Read': return at(base(input.file_path))
    case 'Grep': case 'Glob': return at(input.path ? `Searching ${base(input.path)}` : 'Searching the project', screenLines(input.pattern, 1))
    case 'Agent': case 'Task': return at(input.description || 'New task', screenLines(plainWords(input.prompt), 6))
    case 'SendMessage': return at(`To ${input.to || 'a teammate'}`, screenLines(plainWords(typeof input.message === 'string' ? input.message : ''), 6))
    case 'SubagentHandback': return at('Report', screenLines(plainWords(input.message), 8))
    case 'WebSearch': return at('Web search', screenLines(input.query, 1))
    case 'WebFetch': return at('Browser', screenLines(input.url, 1))
  }
  return undefined
}
